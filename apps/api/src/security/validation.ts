import { z } from "zod";

export const password = z
  .string()
  .min(12, "Usa al menos 12 caracteres.")
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "La contraseña no puede superar 72 bytes en UTF-8.",
  );
export const email = z
  .string()
  .trim()
  .email()
  .max(191)
  .transform((value) => value.toLowerCase());

export const registrationSchema = z
  .object({
    name: z.string().trim().min(2).max(191),
    email,
    password,
    confirmPassword: z.string(),
    termsAccepted: z.literal(true),
    privacyAccepted: z.literal(true),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(1024),
});
