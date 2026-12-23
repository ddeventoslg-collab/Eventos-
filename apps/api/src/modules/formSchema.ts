import { z } from "zod";

export const types = {
  text: "Texto corto",
  long: "Texto largo",
  email: "Correo electrónico",
  tel: "Número de teléfono",
  identity: "Número de identificación",
  number: "Campo numérico",
  radio: "Selección única",
  multiple: "Selección múltiple",
  select: "Lista desplegable",
  date: "Fecha",
  time: "Hora",
  accept: "Casilla de aceptación",
  heading: "Título de sección",
  divider: "Separador",
};
export type Kind = keyof typeof types;
export const choices = (type: Kind) =>
  ["radio", "multiple", "select"].includes(type);
export const decorative = (type: Kind) =>
  type === "heading" || type === "divider";
const field = z
  .object({
    id: z.string().uuid(),
    type: z.enum(Object.keys(types) as [Kind, ...Kind[]]),
    label: z.string().trim().max(300),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(150)).max(50),
  })
  .strict()
  .refine(
    (q) => q.type === "divider" || q.label.length > 0,
    "Escribe el enunciado de cada pregunta.",
  )
  .refine(
    (q) => !decorative(q.type) || !q.required,
    "Los elementos de sección no admiten respuestas.",
  )
  .refine(
    (q) =>
      choices(q.type)
        ? q.options.length >= 2 &&
          new Set(q.options.map((o) => o.toLowerCase())).size ===
            q.options.length
        : q.options.length === 0,
    "Usa entre 2 y 50 opciones distintas y sin líneas vacías.",
  );
const image = z.union([
  z.literal(""),
  z
    .string()
    .max(400000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
]);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const definition = z
  .object({
    title: z.string().trim().min(1, "Escribe un título.").max(160),
    description: z.string().trim().max(2000),
    instructions: z.string().trim().max(2000),
    welcome: z.string().trim().max(500),
    confirmation: z
      .string()
      .trim()
      .min(1, "Escribe un mensaje de confirmación.")
      .max(500),
    button: z.string().trim().min(1, "Escribe el texto del botón.").max(60),
    primary: color,
    accent: color,
    logo: image,
    header: image,
    fields: z.array(field).max(100, "El límite es de 100 elementos."),
  })
  .strict()
  .refine(
    (d) => new Set(d.fields.map((f) => f.id)).size === d.fields.length,
    "Cada pregunta debe tener un identificador diferente.",
  )
  .refine(
    (d) => new TextEncoder().encode(JSON.stringify(d)).length <= 410000,
    "Reduce el tamaño de las imágenes o las opciones.",
  );
export type Definition = z.infer<typeof definition>;
export type Field = Definition["fields"][number];
export const publishable = definition.refine(
  (d) => d.fields.some((q) => !decorative(q.type)),
  "Añade al menos una pregunta para publicar.",
);
