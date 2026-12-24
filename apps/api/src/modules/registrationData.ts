import { z } from "zod";
export const manualConsent =
  "Confirmo que el participante autorizó el tratamiento de datos para gestionar su inscripción y participación.";
import { decorative, type Definition } from "./formSchema.js";

export const statusLabels = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmada",
  REJECTED: "Rechazada",
  CANCELLED: "Cancelada",
};
export const statusChange = z
  .object({ status: z.enum(["CONFIRMED", "REJECTED", "CANCELLED"]) })
  .strict();
export const settings = z
  .object({
    registrationFormId: z.string().min(1).max(191).nullable(),
    accepting: z.boolean(),
    uniqueEmail: z.boolean(),
    opensAt: z.iso.datetime().nullable(),
    closesAt: z.iso.datetime().nullable(),
  })
  .strict()
  .refine(
    (v) => !v.accepting || v.registrationFormId,
    "Selecciona un formulario publicado.",
  )
  .refine(
    (v) =>
      !v.opensAt ||
      !v.closesAt ||
      Date.parse(v.opensAt) < Date.parse(v.closesAt),
    "El cierre debe ser posterior a la apertura.",
  );
export const participant = z
  .object({
    name: z.string().trim().min(2).max(160),
    email: z.string().trim().email().max(191).toLowerCase(),
    answers: z.record(
      z.string().uuid(),
      z.array(z.string().trim().max(4000)).max(50),
    ),
  })
  .strict();
export const submission = participant
  .extend({
    versionId: z.string().max(191),
    consent: z.literal(true),
    promo: z.boolean().optional(),
  })
  .strict();
export type Person = z.infer<typeof participant>;
export function validateAnswers(data: Definition, answers: Person["answers"]) {
  const questions = data.fields.filter((q) => !decorative(q.type));
  if (Object.keys(answers).some((id) => !questions.some((q) => q.id === id)))
    return false;
  return questions.every((q) => {
    const values = answers[q.id] ?? [];
    if (!values.length) return !q.required;
    if (q.type === "multiple")
      return (
        new Set(values).size === values.length &&
        values.every((v) => q.options.includes(v))
      );
    const value = values[0];
    if (!value || values.length !== 1) return false;
    switch (q.type) {
      case "select":
      case "radio":
        return q.options.includes(value);
      case "accept":
        return value === "on";
      case "date":
        return z.iso.date().safeParse(value).success;
      case "time":
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
      case "identity":
        return /^[a-zA-Z0-9]{3,30}$/.test(value);
      case "email":
        return z.string().email().max(250).safeParse(value).success;
      case "tel":
        return (
          /^\+?[0-9 ]{7,24}$/.test(value) &&
          value.replace(/\D/g, "").length >= 7
        );
      case "number":
        return (
          /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value) &&
          Number.isFinite(Number(value))
        );
      case "long":
        return value.length <= 4000;
      case "text":
        return value.length <= 250;
      default:
        return false;
    }
  });
}
