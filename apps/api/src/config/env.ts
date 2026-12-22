import "dotenv/config";

import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  PUBLIC_APP_URL: z
    .string()
    .url()
    .default(
      process.env.CORS_ORIGIN?.split(",")[0]?.trim() || "http://localhost:5173",
    ),
  MAIL_TRANSPORT: z.enum(["local", "smtp", "disabled"]).default("disabled"),
  LOCAL_MAILBOX_ENABLED: z.enum(["0", "1"]).default("0"),
  MAIL_REAL_SEND_ENABLED: z.enum(["0", "1"]).default("0"),
  MAIL_FROM: z.union([z.string().email(), z.literal("")]).optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  VERIFICATION_TOKEN_MINUTES: z.coerce
    .number()
    .int()
    .min(5)
    .max(1440)
    .default(60),
  RESET_TOKEN_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  DATABASE_URL: z
    .string()
    .min(1)
    .default(
      "mysql://eventflow_app:change_me_local_only@127.0.0.1:3306/eventflow_qr",
    ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(
    `Configuración inválida: ${parsed.error.issues.map((issue) => issue.message).join(", ")}`,
  );
}

if (parsed.data.NODE_ENV === "production") {
  const origins = parsed.data.CORS_ORIGIN.split(",").map((origin) =>
    origin.trim(),
  );
  if (
    origins.some((origin) => {
      try {
        const url = new URL(origin);
        return url.protocol !== "https:" || url.origin !== origin;
      } catch {
        return true;
      }
    })
  ) {
    throw new Error(
      "En producción CORS_ORIGIN debe contener únicamente orígenes HTTPS válidos.",
    );
  }
  if (new URL(parsed.data.PUBLIC_APP_URL).protocol !== "https:")
    throw new Error("PUBLIC_APP_URL debe usar HTTPS en producción.");
  if (
    parsed.data.MAIL_TRANSPORT === "local" ||
    parsed.data.LOCAL_MAILBOX_ENABLED === "1"
  )
    throw new Error("El buzón local no está disponible en producción.");
}

if (
  new URL(parsed.data.PUBLIC_APP_URL).origin !== parsed.data.PUBLIC_APP_URL ||
  !["http:", "https:"].includes(new URL(parsed.data.PUBLIC_APP_URL).protocol) ||
  (new URL(parsed.data.PUBLIC_APP_URL).protocol === "http:" &&
    !["localhost", "127.0.0.1"].includes(
      new URL(parsed.data.PUBLIC_APP_URL).hostname,
    )) ||
  !parsed.data.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .includes(parsed.data.PUBLIC_APP_URL)
)
  throw new Error("PUBLIC_APP_URL debe ser un origen autorizado.");

export const env = parsed.data;
export const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) =>
  origin.trim(),
);
