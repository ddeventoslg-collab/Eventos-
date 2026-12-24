import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import * as oidc from "openid-client";
import nodemailer from "nodemailer";
import { z } from "zod";
import type { EmailAccount } from "@prisma/client";
import { env } from "../config/env.js";
export const local =
  env.NODE_ENV !== "production" && process.env.EVENT_MAIL_MODE !== "external";
export const external =
  process.env.EVENT_MAIL_MODE === "external" &&
  env.MAIL_REAL_SEND_ENABLED === "1" &&
  env.NODE_ENV !== "test";
const key = () => {
  const k = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw Error("KEY");
  return k;
};
export function seal(text: string, context: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(context));
  const enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64");
}
export function unseal(text: string, context: string) {
  const bytes = Buffer.from(text, "base64"),
    dec = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  dec.setAAD(Buffer.from(context));
  dec.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([
    dec.update(bytes.subarray(28)),
    dec.final(),
  ]).toString();
}
export const hosts = (process.env.EVENT_SMTP_HOSTS ?? "")
  .split(",")
  .map((x) => x.trim().toLowerCase())
  .filter((x) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x));
export const smtpInput = z
  .object({
    email: z.string().email().max(191).toLowerCase(),
    host: z.string().refine((h) => hosts.includes(h)),
    port: z.union([z.literal(465), z.literal(587)]),
    password: z.string().min(1).max(500),
  })
  .strict();
export function smtp(input: z.infer<typeof smtpInput>) {
  const { host, port, email, password } = smtpInput.parse(input);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: email, pass: password },
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
  });
}
const client = process.env.GMAIL_CLIENT_ID,
  secret = process.env.GMAIL_CLIENT_SECRET;
export const gmailReady = !!(client && secret);
const scope = "https://www.googleapis.com/auth/gmail.send";
const redirect_uri = env.PUBLIC_APP_URL + "/app/correos/cuentas";
async function config() {
  if (!client || !secret) throw Error();
  return oidc.discovery(
    new URL("https://accounts.google.com"),
    client,
    secret,
    undefined,
    { execute: [oidc.enableNonRepudiationChecks], timeout: 10 },
  );
}
const attempts = new Map<
  string,
  { nonce: string; verifier: string; session: string; expires: number }
>();
export async function startGmail(session: string) {
  const state = oidc.randomState(),
    nonce = oidc.randomNonce(),
    verifier = oidc.randomPKCECodeVerifier();
  const url = oidc.buildAuthorizationUrl(await config(), {
    redirect_uri,
    scope: "openid email " + scope,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    state,
    nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
  });
  for (const [id, a] of attempts)
    if (a.expires < Date.now()) attempts.delete(id);
  attempts.set(state, {
    nonce,
    verifier,
    session,
    expires: Date.now() + 300000,
  });
  return url.href;
}
export async function finishGmail(
  session: string,
  state: string,
  code: string,
) {
  const attempt = attempts.get(state);
  if (!attempt || attempt.session !== session || attempt.expires < Date.now())
    throw Error();
  attempts.delete(state);
  const url = new URL(redirect_uri);
  url.search = new URLSearchParams({ state, code }).toString();
  const out = await oidc.authorizationCodeGrant(await config(), url, {
    expectedState: state,
    expectedNonce: attempt.nonce,
    pkceCodeVerifier: attempt.verifier,
    idTokenExpected: true,
  });
  const claims = out.claims();
  if (
    !claims?.email_verified ||
    claims.email_verified !== true ||
    !out.scope?.split(" ").includes(scope) ||
    !out.refresh_token
  )
    throw Error();
  return {
    email: z.string().email().max(191).toLowerCase().parse(claims.email),
    refresh: out.refresh_token,
  };
}
export class ProviderError extends Error {}
export async function deliver(
  account: EmailAccount,
  to: string,
  raw: Buffer,
  id: string,
) {
  if (!external || account.localOnly) throw new ProviderError("PAUSED");
  const context = account.organizationId + ":" + account.senderEmail;
  if (account.provider === "SMTP") {
    const input = smtpInput.parse(
      JSON.parse(unseal(account.smtpConfigEncrypted!, context)),
    );
    if (input.email !== account.senderEmail) throw new ProviderError("PAUSED");
    try {
      const result = await smtp(input).sendMail({
        envelope: { from: input.email, to: [to] },
        raw,
      });
      if (!result.accepted.length) throw new ProviderError("FAILED");
    } catch (e) {
      const err = e as { responseCode?: number; code?: string };
      if (err.code === "EAUTH") throw new ProviderError("REAUTH");
      if (err.responseCode)
        throw new ProviderError(
          err.responseCode >= 400 && err.responseCode < 500 ? "TEMP" : "FAILED",
        );
      throw e;
    }
  } else if (account.provider === "GOOGLE") {
    const refresh = unseal(account.refreshTokenEncrypted!, context);
    const tokens = await oidc
      .refreshTokenGrant(await config(), refresh)
      .catch((e) => {
        throw new ProviderError(
          e.error === "invalid_grant" ? "REAUTH" : "TEMP",
        );
      });
    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + tokens.access_token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw: raw.toString("base64url") }),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!response.ok)
      throw new ProviderError(
        response.status === 429
          ? "TEMP"
          : [401, 403].includes(response.status)
            ? "REAUTH"
            : response.status >= 500
              ? "UNKNOWN"
              : "FAILED",
      );
  } else throw new ProviderError("PAUSED");
  return id;
}
