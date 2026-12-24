import { z } from "zod";
export const labels = {
  RECEIVED: "Inscripción recibida",
  CONFIRMED: "Participación confirmada",
  QR: "Tu código QR",
  REJECTED: "Inscripción rechazada",
  REMINDER: "Recordatorio",
  CHANGED: "Cambio de horario o ubicación",
  CANCELLED: "Evento cancelado",
  CERTIFICATE: "Tu certificado",
  THANKS: "Gracias por participar",
};
export type Trigger = keyof typeof labels;
export const triggers = Object.keys(labels) as [Trigger, ...Trigger[]];
export const variables = [
  "nombre",
  "evento",
  "organizacion",
  "fecha",
  "fin",
  "ubicacion",
  "qr",
  "certificado",
  "enlace",
  "verificacion",
];
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const image = z.union([
  z.literal(""),
  z
    .string()
    .max(1500000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
]);
export const mailDesign = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^\r\n]+$/),
    body: z.string().trim().min(1).max(6000),
    logo: image,
    image,
    color,
    background: color,
    center: z.boolean(),
    bold: z.boolean(),
    button: z.string().max(64),
    url: z.union([
      z.literal(""),
      z.enum(["{{enlace}}", "{{verificacion}}"]),
      z
        .string()
        .max(500)
        .url()
        .refine((v) => v.startsWith("https://") && !new URL(v).username),
    ]),
    attachment: z.union([
      z.literal(""),
      z
        .string()
        .max(2800000)
        .regex(
          /^data:(application\/pdf|image\/png);base64,[A-Za-z0-9+/]+={0,2}$/,
        ),
    ]),
  })
  .strict();
export type Layout = z.infer<typeof mailDesign>;
export function defaultLayout(kind: string): Layout {
  const title = labels[kind as Trigger] ?? "Comunicación";
  return {
    subject: title + " · {{evento}}",
    body:
      "Hola {{nombre}},\n\n" +
      title +
      " · {{evento}}\n" +
      (kind === "QR"
        ? "Presenta el código PNG adjunto."
        : kind === "CERTIFICATE"
          ? "Adjuntamos tu certificado. Verifica su autenticidad en {{verificacion}}"
          : kind === "RECEIVED"
            ? "Tu solicitud está pendiente de confirmación."
            : kind === "REJECTED" || kind === "CANCELLED" || kind === "THANKS"
              ? ""
              : "Inicio · {{fecha}}\nFin · {{fin}}\nUbicación · {{ubicacion}}") +
      "\n\n{{organizacion}}",
    color: "#394ed2",
    background: "#f3f5fc",
    center: false,
    bold: false,
    logo: "",
    image: "",
    url: "",
    button: "",
    attachment: "",
  };
}
export function mergeMail(s: string, v: Record<string, string>) {
  return s.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) =>
    Object.hasOwn(v, key) ? v[key]! : "",
  );
}
