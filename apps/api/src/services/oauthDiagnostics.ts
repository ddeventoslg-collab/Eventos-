import { ClientError, ResponseBodyError } from "openid-client";
import { Prisma } from "@prisma/client";

type OAuthDenialReason =
  | "link_session_invalid"
  | "identity_linked_elsewhere"
  | "registration_disabled"
  | "consent_missing"
  | "email_missing"
  | "email_unverified"
  | "email_in_use"
  | "user_inactive"
  | "identity_changed";

export class OAuthDeniedError extends Error {
  constructor(readonly reason: OAuthDenialReason) {
    super("DENIED");
  }
}

export function oauthDenialReason(
  error: unknown,
): OAuthDenialReason | undefined {
  return error instanceof OAuthDeniedError ? error.reason : undefined;
}

// No registrar el objeto de error: puede contener respuestas o parámetros sensibles.
export function oauthFailureCategory(error: unknown): string {
  if (error instanceof ResponseBodyError) {
    if (error.error === "invalid_client") return "invalid_client";
    if (error.error === "invalid_grant") return "invalid_grant";
    return "provider_response";
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientUnknownRequestError
  )
    return "database";
  if (error instanceof ClientError) return "protocol_validation";
  if (error instanceof Error && error.message === "DENIED") return "denied";
  return "unexpected";
}
