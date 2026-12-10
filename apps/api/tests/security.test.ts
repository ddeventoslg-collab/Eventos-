import { describe, expect, it } from "vitest";
import {
  createOneTimeToken,
  hashPassword,
  matchesToken,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from "../src/security/tokens.js";

describe("primitivas de autenticación", () => {
  it("aplica bcrypt y rechaza contraseñas diferentes y mayores de 72 bytes", async () => {
    const hash = await hashPassword("Contraseña-segura-2026");
    expect(hash).not.toContain("Contraseña-segura-2026");
    expect(await verifyPassword("Contraseña-segura-2026", hash)).toBe(true);
    expect(await verifyPassword("incorrecta", hash)).toBe(false);
    await expect(hashPassword("a".repeat(73))).rejects.toThrow();
  });
  it("genera tokens aleatorios y almacena solo el hash", () => {
    const first = createOneTimeToken();
    const second = createOneTimeToken();
    expect(first.token).not.toBe(second.token);
    expect(first.hash).not.toBe(first.token);
    expect(matchesToken(first.token, first.hash)).toBe(true);
    expect(matchesToken(second.token, first.hash)).toBe(false);
    expect(matchesToken(first.token, "inválido")).toBe(false);
  });
  it("valida firma y metadatos del token de acceso", () => {
    const secret = "una-clave-de-pruebas-ficticia-muy-larga";
    const token = signAccessToken(
      "usuario-ficticio",
      "sesion-ficticia",
      secret,
    );
    expect(verifyAccessToken(token, secret)).toEqual({
      userId: "usuario-ficticio",
      sessionId: "sesion-ficticia",
    });
    expect(() =>
      verifyAccessToken(token, "otra-clave-de-pruebas-muy-larga-segura"),
    ).toThrow();
  });
});
