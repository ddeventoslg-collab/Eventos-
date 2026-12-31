const { existsSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { parse } = require("dotenv");

const [mode] = process.argv.slice(2);
const apiRoot = resolve(__dirname, "..");
const configPath = resolve(apiRoot, ".env.demo");

if (!existsSync(configPath)) {
  throw new Error(
    "Falta apps/api/.env.demo; no se cargaron variables locales.",
  );
}

const config = parse(readFileSync(configPath));

function validateDatabase(value, account) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("La conexión demo no tiene formato válido.");
  }
  if (
    url.protocol !== "mysql:" ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "3307" ||
    url.pathname !== "/eventflow_qr_demo" ||
    url.username !== account ||
    !url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "La conexión demo no coincide con la base aislada esperada.",
    );
  }
  let decodedPassword;
  try {
    decodedPassword = decodeURIComponent(url.password);
  } catch {
    throw new Error(
      "La clave demo en la URL no está codificada correctamente.",
    );
  }
  if (decodedPassword.length < 20)
    throw new Error("La clave demo debe tener al menos 20 caracteres.");
  return value;
}

const appUrl = validateDatabase(config.DEMO_DATABASE_URL, "eventflow_demo_app");
const migrateUrl = validateDatabase(
  config.DEMO_MIGRATE_DATABASE_URL,
  "eventflow_demo_migrate",
);
if (new URL(appUrl).password === new URL(migrateUrl).password)
  throw new Error(
    "Las cuentas de aplicación y migración deben tener claves distintas.",
  );

const childEnv = {
  ...process.env,
  ...config,
  DATABASE_URL: mode === "seed" ? appUrl : migrateUrl,
  // migrate deploy/status do not use a shadow database. The schema requires the
  // variable to exist, so point it to the same isolated demo database.
  SHADOW_DATABASE_URL: migrateUrl,
  NODE_ENV: "production",
  MAIL_TRANSPORT: "disabled",
  LOCAL_MAILBOX_ENABLED: "0",
  MAIL_REAL_SEND_ENABLED: "0",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  GMAIL_CLIENT_ID: "",
  GMAIL_CLIENT_SECRET: "",
  SMTP_HOST: "",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
};

let command;
if (mode === "status" || mode === "deploy") {
  command = [
    require.resolve("prisma/build/index.js", { paths: [apiRoot] }),
    "migrate",
    mode,
    "--schema",
    resolve(apiRoot, "prisma/schema.prisma"),
  ];
} else if (mode === "seed") {
  command = [resolve(__dirname, "seed-demo.cjs")];
} else {
  throw new Error("Usa demo:status, demo:migrate o demo:seed.");
}

const [entry, ...args] = command;
const result = spawnSync(process.execPath, [entry, ...args], {
  cwd: apiRoot,
  env: childEnv,
  stdio: "inherit",
});
process.exitCode = result.status ?? 1;
