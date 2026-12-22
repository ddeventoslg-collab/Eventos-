import * as oidc from "openid-client";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";

export type Provider = "google" | "microsoft";
export type OidcIdentity = {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  emailAuthoritative: boolean;
  name: string | null;
};
export type OidcAttempt = { state: string; nonce: string; verifier: string };
export interface OidcAdapter {
  configured(provider: Provider): boolean;
  authorizationUrl(provider: Provider, attempt: OidcAttempt): Promise<string>;
  exchange(
    provider: Provider,
    callback: URL,
    attempt: OidcAttempt,
  ): Promise<OidcIdentity>;
}
const emailSchema = z
  .string()
  .trim()
  .email()
  .max(191)
  .transform((value) => value.toLowerCase());
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isGoogleAuthoritativeEmail(
  email: string,
  hostedDomain: unknown,
): boolean {
  return (
    email.toLowerCase().endsWith("@gmail.com") ||
    (typeof hostedDomain === "string" && hostedDomain.length > 0)
  );
}

/** Se llama después de que openid-client haya validado la firma y los claims OIDC. */
export function validateMicrosoftKeyScope(
  tenant: unknown,
  issuer: unknown,
  kid: string,
  document: unknown,
): string {
  if (
    typeof tenant !== "string" ||
    !guid.test(tenant) ||
    issuer !== `https://login.microsoftonline.com/${tenant}/v2.0`
  )
    throw new Error("INVALID_ISSUER");
  const parsed = z
    .object({
      keys: z.array(
        z.object({ kid: z.string(), issuer: z.string() }).passthrough(),
      ),
    })
    .parse(document);
  const keys = parsed.keys.filter((key) => key.kid === kid);
  if (
    keys.length !== 1 ||
    keys[0]!.issuer.replace("{tenantid}", tenant) !== issuer
  )
    throw new Error("INVALID_KEY_ISSUER");
  return tenant.toLowerCase();
}

export function createOidcAdapter(): OidcAdapter {
  const cache = new Map<Provider, Promise<oidc.Configuration>>();
  const details = (provider: Provider) =>
    provider === "google"
      ? {
          issuer: "https://accounts.google.com",
          id: env.GOOGLE_CLIENT_ID,
          secret: env.GOOGLE_CLIENT_SECRET,
          redirect: env.GOOGLE_REDIRECT_URI,
        }
      : {
          issuer: `https://login.microsoftonline.com/${env.MICROSOFT_TENANT_ID}/v2.0`,
          id: env.MICROSOFT_CLIENT_ID,
          secret: env.MICROSOFT_CLIENT_SECRET,
          redirect: env.MICROSOFT_REDIRECT_URI,
        };
  function configured(provider: Provider) {
    const info = details(provider);
    return Boolean(info.id && info.secret);
  }
  async function configuration(provider: Provider) {
    if (!configured(provider)) throw new Error("PROVIDER_UNCONFIGURED");
    const info = details(provider);
    if (!cache.has(provider)) {
      const discovery = oidc.discovery(
        new URL(info.issuer),
        info.id,
        info.secret,
        undefined,
        { execute: [oidc.enableNonRepudiationChecks], timeout: 10 },
      );
      cache.set(provider, discovery);
      discovery.catch(() => cache.delete(provider));
    }
    return cache.get(provider)!;
  }
  return {
    configured,
    async authorizationUrl(provider, attempt) {
      const config = await configuration(provider);
      return oidc.buildAuthorizationUrl(config, {
        redirect_uri: details(provider).redirect,
        scope: "openid profile email",
        response_type: "code",
        state: attempt.state,
        nonce: attempt.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
        code_challenge_method: "S256",
        ...(provider === "google" ? { access_type: "online" } : {}),
      }).href;
    },
    async exchange(provider, callback, attempt) {
      const config = await configuration(provider);
      const tokens = await oidc.authorizationCodeGrant(config, callback, {
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        pkceCodeVerifier: attempt.verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (
        !claims ||
        typeof claims.sub !== "string" ||
        !claims.sub ||
        claims.sub.length > 140
      )
        throw new Error("INVALID_IDENTITY");
      const parsedEmail = emailSchema.safeParse(claims.email);
      if (!parsedEmail.success && provider === "google")
        throw new Error("EMAIL_REQUIRED");
      let subject = claims.sub;
      let verified = false;
      let authoritative = false;
      if (provider === "google") {
        if (claims.email_verified !== true) throw new Error("EMAIL_UNVERIFIED");
        verified = true;
        authoritative =
          parsedEmail.success &&
          isGoogleAuthoritativeEmail(parsedEmail.data, claims.hd);
      } else {
        const tenant = claims.tid;
        if (
          typeof tenant !== "string" ||
          !guid.test(tenant) ||
          claims.iss !== `https://login.microsoftonline.com/${tenant}/v2.0`
        )
          throw new Error("INVALID_ISSUER");
        const header = tokens.id_token
          ? jwt.decode(tokens.id_token, { complete: true })?.header
          : null;
        if (!header || typeof header.kid !== "string" || header.alg !== "RS256")
          throw new Error("INVALID_KEY");
        const jwksUrl = new URL(config.serverMetadata().jwks_uri || "");
        if (
          jwksUrl.protocol !== "https:" ||
          jwksUrl.hostname !== "login.microsoftonline.com" ||
          !jwksUrl.pathname.endsWith("/discovery/v2.0/keys")
        )
          throw new Error("INVALID_KEYS_URL");
        const response = await fetch(jwksUrl, {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error("KEYS_UNAVAILABLE");
        const scopedTenant = validateMicrosoftKeyScope(
          tenant,
          claims.iss,
          header.kid,
          await response.json(),
        );
        subject = `${scopedTenant}:${claims.sub}`;
      }
      return {
        subject,
        email: parsedEmail.success ? parsedEmail.data : null,
        emailVerified: verified,
        emailAuthoritative: authoritative,
        name:
          typeof claims.name === "string"
            ? claims.name.trim().slice(0, 191)
            : null,
      };
    },
  };
}
