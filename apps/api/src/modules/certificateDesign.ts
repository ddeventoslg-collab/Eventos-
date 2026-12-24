import { z } from "zod";
export const kinds = [
  "Asistencia",
  "Participación",
  "Reconocimiento",
  "Ponente",
  "Organizador",
] as const;
export const variables = [
  "nombre",
  "identificacion",
  "evento",
  "organizacion",
  "fecha",
  "expedicion",
  "horas",
  "asistencia",
  "codigo",
  "tipo",
] as const;
const image = z
  .string()
  .max(3000000)
  .regex(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/);
const percent = z.number().min(0).max(100);
const layer = z
  .object({
    type: z.enum(["Texto", "Imagen", "Logo", "Firma"]),
    x: percent,
    y: percent,
    w: percent.min(2),
    h: percent.min(2),
    text: z.string().max(1600),
    font: z.enum(["Helvetica", "Times", "Courier"]),
    size: z.number().min(5).max(160),
    bold: z.boolean(),
    align: z.enum(["left", "center", "right"]),
    color: z.string().regex(/^#[a-f0-9]{6}$/i),
    src: image.or(z.literal("")),
  })
  .strict()
  .refine(
    (l) =>
      l.x + l.w <= 100.001 &&
      l.y + l.h <= 100.001 &&
      (l.type === "Texto" ? !l.src : !!l.src),
  );
export const designSchema = z
  .object({
    width: z.number().min(100).max(600),
    height: z.number().min(100).max(600),
    background: image.or(z.literal("")),
    layers: z.array(layer).min(1).max(40),
  })
  .strict()
  .refine((d) =>
    d.layers.some((l) => l.type === "Texto" && l.text.includes("{{nombre}}")),
  );
export type Design = z.infer<typeof designSchema>;
export type Layer = Design["layers"][number];
export function substitute(text: string, values: Record<string, string>) {
  return text.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) =>
    Object.hasOwn(values, key) ? values[key]! : "",
  );
}
