import { describe, expect, it } from "vitest";
import { registrationSchema } from "../src/security/validation.js";

describe("validación de registro", () => {
  const valid = {
    name: "Persona ficticia",
    email: " PRUEBA@example.test ",
    password: "Clave-ficticia-2026",
    confirmPassword: "Clave-ficticia-2026",
    termsAccepted: true,
    privacyAccepted: true,
  };
  it("normaliza el correo y valida los consentimientos", () => {
    expect(registrationSchema.parse(valid).email).toBe("prueba@example.test");
    expect(
      registrationSchema.safeParse({ ...valid, privacyAccepted: false })
        .success,
    ).toBe(false);
    expect(
      registrationSchema.safeParse({ ...valid, termsAccepted: false }).success,
    ).toBe(false);
  });
  it("rechaza contraseñas distintas o que superan el límite de bcrypt", () => {
    expect(
      registrationSchema.safeParse({ ...valid, confirmPassword: "distinta" })
        .success,
    ).toBe(false);
    expect(
      registrationSchema.safeParse({
        ...valid,
        password: "é".repeat(37),
        confirmPassword: "é".repeat(37),
      }).success,
    ).toBe(false);
  });
});
