import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  if (Buffer.byteLength(password, "utf8") > 72)
    throw new Error("La contraseña supera el límite de 72 bytes de bcrypt.");
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  if (Buffer.byteLength(password, "utf8") > 72) return false;
  return bcrypt.compare(password, hash);
}

export function createOneTimeToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function matchesToken(token: string, storedHash: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(storedHash)) return false;
  return timingSafeEqual(
    Buffer.from(hashToken(token), "hex"),
    Buffer.from(storedHash, "hex"),
  );
}

export function signAccessToken(
  userId: string,
  sessionId: string,
  secret: string,
): string {
  if (Buffer.byteLength(secret) < 32)
    throw new Error("El secreto de acceso debe tener al menos 32 bytes.");
  return jwt.sign({ sid: sessionId }, secret, {
    algorithm: "HS256",
    expiresIn: "15m",
    subject: userId,
    issuer: "eventflow-qr",
    audience: "eventflow-api",
  });
}

export function verifyAccessToken(
  token: string,
  secret: string,
): { userId: string; sessionId: string } {
  if (Buffer.byteLength(secret) < 32)
    throw new Error("Secreto de acceso inválido.");
  const payload = jwt.verify(token, secret, {
    algorithms: ["HS256"],
    issuer: "eventflow-qr",
    audience: "eventflow-api",
  });
  if (
    typeof payload === "string" ||
    typeof payload.sub !== "string" ||
    typeof payload.sid !== "string"
  )
    throw new Error("Token inválido.");
  return { userId: payload.sub, sessionId: payload.sid };
}
