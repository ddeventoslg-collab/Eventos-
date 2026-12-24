import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import * as oidc from "openid-client";
import nodemailer from "nodemailer";
import { z } from "zod";
import type { EmailAccount } from "@prisma/client";
import { env } from "../config/env.js";
import { gmailTrialPolicy } from "./gmailTrial.js";
export const trial = gmailTrialPolicy(
  env.NODE_ENV,
  process.env.EVENT_GMAIL_TEST_ONLY,
  process.env.EVENT_GMAIL_TEST_ADDRESS,
);
export const local =
  !trial.active &&
  env.NODE_ENV !== "production" &&
  process.env.EVENT_MAIL_MODE !== "external";
export const external = trial.active
  ? trial.ready
  : process.env.EVENT_MAIL_MODE === "external" &&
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
export const gmailReady = !!(
  client &&
  secret &&
  client !== env.GOOGLE_CLIENT_ID &&
  (!trial.active || trial.ready)
);
const scope = "https://www.googleapis.com/auth/gmail.send";
const gmailErrors = {
  state:
    "El intento ya se usó o la API se reinició. Inicia una nueva autorización.",
  session:
    "Cambió la sesión o la organización durante el retorno. Reintenta desde la cuenta original.",
  expired: "La autorización caducó. Vuelve a iniciarla.",
  discovery: "No se pudo consultar la configuración de Google.",
  invalid_client:
    "Google rechazó el cliente de envío. Revisa el ID y el secreto del mismo cliente web.",
  invalid_grant:
    "Google rechazó el código de autorización. Vuelve a autorizar Gmail.",
  redirect_uri_mismatch:
    "La URI de retorno no coincide con la del cliente de envío.",
  access_denied: "Google no autorizó el acceso.",
  exchange: "Google no completó el intercambio o la validación de identidad.",
  identity: "Google no confirmó la dirección de correo.",
  address: "Selecciona la dirección Gmail autorizada para las pruebas.",
  scope:
    "Falta el permiso para enviar correo. Selecciona la casilla de envío en Google.",
  refresh:
    "Google no devolvió la autorización para renovar el acceso. Repite el consentimiento.",
  encryption:
    "No se pudo proteger la autorización. Revisa la clave de cifrado de la API.",
} as const;
export class GmailFailure extends Error {
  constructor(readonly stage: keyof typeof gmailErrors) {
    super(gmailErrors[stage]);
  }
}
const redirect_uri = env.PUBLIC_APP_URL + "/app/correos/cuentas";
async function config() {
  if (!gmailReady || !client || !secret) throw Error();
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
    prompt: "select_account consent",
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
  iss: string,
) {
  const attempt = attempts.get(state);
  if (!attempt) throw new GmailFailure("state");
  if (attempt.session !== session) throw new GmailFailure("session");
  attempts.delete(state);
  if (attempt.expires < Date.now()) throw new GmailFailure("expired");
  const url = new URL(redirect_uri);
  url.search = new URLSearchParams({ state, code, iss }).toString();
  const settings = await config().catch(() => {
    throw new GmailFailure("discovery");
  });
  const out = await oidc
    .authorizationCodeGrant(settings, url, {
      expectedState: state,
      expectedNonce: attempt.nonce,
      pkceCodeVerifier: attempt.verifier,
      idTokenExpected: true,
    })
    .catch((e: unknown) => {
      const reason = z
        .object({
          error: z.enum([
            "invalid_client",
            "invalid_grant",
            "redirect_uri_mismatch",
            "access_denied",
          ]),
        })
        .safeParse(e);
      throw new GmailFailure(reason.success ? reason.data.error : "exchange");
    });
  const claims = out.claims();
  const address = z
    .string()
    .email()
    .max(191)
    .toLowerCase()
    .safeParse(claims?.email);
  if (claims?.email_verified !== true || !address.success)
    throw new GmailFailure("identity");
  if (!trial.recipient(address.data)) throw new GmailFailure("address");
  if (!out.scope?.split(/\s+/).includes(scope)) throw new GmailFailure("scope");
  if (!out.refresh_token) throw new GmailFailure("refresh");
  return {
    email: address.data,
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
  if (
    !external ||
    account.localOnly ||
    !trial.permits(account.provider, account.senderEmail, to)
  )
    throw new ProviderError("PAUSED");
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
    const tokens = await config()
      .then((client) => oidc.refreshTokenGrant(client, refresh))
      .catch((e) => {
        throw new ProviderError(
          e?.error === "invalid_grant"
            ? "REAUTH"
            : e?.error === "invalid_client"
              ? "CLIENT"
              : "TEMP",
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
    if (response.status === 403) {
      const details = await response.json().catch(() => null);
      const reason = z
        .object({
          error: z.object({
            errors: z.array(z.object({ reason: z.string() })),
          }),
        })
        .safeParse(details).data?.error.errors[0]?.reason;
      if (
        [
          "rateLimitExceeded",
          "userRateLimitExceeded",
          "dailyLimitExceeded",
        ].includes(reason ?? "")
      )
        throw new ProviderError("TEMP");
      if (reason === "accessNotConfigured") throw new ProviderError("CLIENT");
    }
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
