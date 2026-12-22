import { ClientError, ResponseBodyError } from "openid-client";
import { Prisma } from "@prisma/client";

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
