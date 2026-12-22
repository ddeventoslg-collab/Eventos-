import * as oidc from "openid-client";
import { z } from "zod";
import { env } from "../config/env.js";

export type Provider = "google";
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

export function isGoogleAuthoritativeEmail(
  email: string,
  hostedDomain: unknown,
): boolean {
  return (
    email.toLowerCase().endsWith("@gmail.com") ||
    (typeof hostedDomain === "string" && hostedDomain.length > 0)
  );
}

export function createOidcAdapter(): OidcAdapter {
  const cache = new Map<Provider, Promise<oidc.Configuration>>();
  function configured() {
    return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  }
  async function configuration(provider: Provider) {
    if (!configured()) throw new Error("PROVIDER_UNCONFIGURED");
    if (!cache.has(provider)) {
      const discovery = oidc.discovery(
        new URL("https://accounts.google.com"),
        env.GOOGLE_CLIENT_ID,
        env.GOOGLE_CLIENT_SECRET,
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
        redirect_uri: env.GOOGLE_REDIRECT_URI,
        scope: "openid profile email",
        response_type: "code",
        state: attempt.state,
        nonce: attempt.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
        code_challenge_method: "S256",
        access_type: "online",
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
      if (!parsedEmail.success) throw new Error("EMAIL_REQUIRED");
      if (claims.email_verified !== true) throw new Error("EMAIL_UNVERIFIED");
      return {
        subject: claims.sub,
        email: parsedEmail.data,
        emailVerified: true,
        emailAuthoritative: isGoogleAuthoritativeEmail(
          parsedEmail.data,
          claims.hd,
        ),
        name:
          typeof claims.name === "string"
            ? claims.name.trim().slice(0, 191)
            : null,
      };
    },
  };
}
