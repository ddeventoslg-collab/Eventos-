import "dotenv/config";

import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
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
}

export const env = parsed.data;
export const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) =>
  origin.trim(),
);
