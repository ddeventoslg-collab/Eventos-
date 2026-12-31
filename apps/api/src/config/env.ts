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
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  GOOGLE_REDIRECT_URI: z
    .string()
    .url()
    .default("http://localhost:3000/api/auth/google/callback"),
  QR_SIGNING_KEY: z.string().default(""),
  TOKEN_ENCRYPTION_KEY: z.string().default(""),
  GMAIL_CLIENT_ID: z.string().default(""),
  GMAIL_CLIENT_SECRET: z.string().default(""),
  EVENT_SMTP_HOSTS: z.string().default(""),
  DATABASE_URL: z
    .string()
    .min(1)
    .default(
      process.env.NODE_ENV === "production"
        ? ""
        : "mysql://eventflow_app:change_me_local_only@127.0.0.1:3307/eventflow_qr",
    ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(
    `Configuración inválida: ${parsed.error.issues.map((issue) => issue.message).join(", ")}`,
  );
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = parsed.data.DATABASE_URL;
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
  const database = new URL(parsed.data.DATABASE_URL);
  if (
    database.protocol !== "mysql:" ||
    !database.hostname ||
    !database.pathname.slice(1) ||
    !database.username ||
    !database.password
  )
    throw new Error("DATABASE_URL debe ser una conexión MariaDB completa.");
  if (parsed.data.TOKEN_ENCRYPTION_KEY) {
    const encryptionKey = Buffer.from(parsed.data.TOKEN_ENCRYPTION_KEY, "base64");
    if (encryptionKey.length !== 32)
      throw new Error("TOKEN_ENCRYPTION_KEY debe codificar 32 bytes.");
  }
  if (
    !/^[a-f0-9]{64}$/i.test(parsed.data.QR_SIGNING_KEY)
  )
    throw new Error("QR_SIGNING_KEY debe contener 64 caracteres hexadecimales.");
  const googleConfigured = Boolean(
    parsed.data.GOOGLE_CLIENT_ID || parsed.data.GOOGLE_CLIENT_SECRET,
  );
  if (
    googleConfigured &&
    (!parsed.data.GOOGLE_CLIENT_ID || !parsed.data.GOOGLE_CLIENT_SECRET)
  )
    throw new Error("La configuración OAuth de Google está incompleta.");
  if (googleConfigured && !parsed.data.TOKEN_ENCRYPTION_KEY)
    throw new Error("OAuth requiere TOKEN_ENCRYPTION_KEY.");
  const mailOAuthConfigured = Boolean(
    parsed.data.GMAIL_CLIENT_ID || parsed.data.GMAIL_CLIENT_SECRET,
  );
  if (
    mailOAuthConfigured &&
    (!parsed.data.GMAIL_CLIENT_ID || !parsed.data.GMAIL_CLIENT_SECRET)
  )
    throw new Error("La autorización OAuth de correo está incompleta.");
  if (mailOAuthConfigured && !parsed.data.TOKEN_ENCRYPTION_KEY)
    throw new Error("OAuth de correo requiere TOKEN_ENCRYPTION_KEY.");
  const smtpConfigured = Boolean(
    parsed.data.SMTP_HOST || parsed.data.SMTP_USER || parsed.data.SMTP_PASSWORD,
  );
  if (parsed.data.MAIL_TRANSPORT === "smtp") {
    if (
      parsed.data.MAIL_REAL_SEND_ENABLED !== "1" ||
      !parsed.data.MAIL_FROM ||
      !parsed.data.SMTP_HOST ||
      !parsed.data.SMTP_USER ||
      !parsed.data.SMTP_PASSWORD
    )
      throw new Error("SMTP real requiere activación y configuración completa.");
  } else if (parsed.data.MAIL_REAL_SEND_ENABLED === "1" || smtpConfigured) {
    throw new Error("La configuración SMTP no coincide con MAIL_TRANSPORT.");
  }
  if (parsed.data.MAIL_TRANSPORT === "smtp" && !parsed.data.TOKEN_ENCRYPTION_KEY)
    throw new Error("SMTP requiere TOKEN_ENCRYPTION_KEY.");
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

for (const [provider, configured, value] of [
  [
    "google",
    Boolean(parsed.data.GOOGLE_CLIENT_ID && parsed.data.GOOGLE_CLIENT_SECRET),
    parsed.data.GOOGLE_REDIRECT_URI,
  ],
] as const) {
  if (!configured) continue;
  const uri = new URL(value);
  if (
    uri.pathname !== `/api/auth/${provider}/callback` ||
    uri.search ||
    uri.hash ||
    uri.username ||
    uri.password ||
    uri.hostname !== new URL(parsed.data.PUBLIC_APP_URL).hostname ||
    (uri.protocol !== "https:" &&
      !(
        parsed.data.NODE_ENV !== "production" &&
        uri.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(uri.hostname)
      ))
  )
    throw new Error(`URI de retorno ${provider} inválida.`);
}

export const env = parsed.data;
export const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) =>
  origin.trim(),
);
