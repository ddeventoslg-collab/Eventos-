const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { parse } = require("dotenv");

const [mode, ...args] = process.argv.slice(2);
const testing = ["vitest", "playwright"].includes(mode);
const file = testing ? ".env.testing" : ".env.migration";
const config = testing && process.env.EVENTFLOW_TEST_DATABASE_URL
  ? { EVENTFLOW_TEST_DATABASE_URL: process.env.EVENTFLOW_TEST_DATABASE_URL }
  : parse(readFileSync(resolve(__dirname, "..", file)));

function connection(value, database, account) {
  const url = URL.parse(value);
  if (
    !url ||
    url.protocol !== "mysql:" ||
    !["127.0.0.1:3307", "127.0.0.1:3306"].includes(url.host) ||
    url.pathname !== "/" + database ||
    url.username !== account ||
    !url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Revisa la conexión local de " + file);
  return value;
}

let command;
if (testing) {
  const database = connection(
    config.EVENTFLOW_TEST_DATABASE_URL,
    "eventflow_qr_test",
    "eventflow_test",
  );
  const port =
    mode === "playwright" ? process.env.PLAYWRIGHT_PORT || "5174" : "5173";
  const origin = "http://localhost:" + port;
  Object.assign(process.env, {
    EVENTFLOW_TEST_MODE: "1",
    DATABASE_URL: database,
    EVENTFLOW_TEST_DATABASE_URL: database,
    PLAYWRIGHT_PORT: port,
    PLAYWRIGHT_REUSE_SERVER: "0",
    VITE_API_PROXY_TARGET: "http://localhost:3001",
    PORT: "3001",
    CORS_ORIGIN: origin,
    PUBLIC_APP_URL: origin,
    EVENT_MAIL_MODE: "local",
    EVENT_GMAIL_TEST_ONLY: "0",
    EVENT_GMAIL_TEST_ADDRESS: "",
    TOKEN_ENCRYPTION_KEY: require("node:crypto")
      .randomBytes(32)
      .toString("base64"),
    GMAIL_CLIENT_ID: "",
    GMAIL_CLIENT_SECRET: "",
    EVENT_SMTP_HOSTS: "",
    MAIL_TRANSPORT: "local",
    LOCAL_MAILBOX_ENABLED: "1",
    MAIL_REAL_SEND_ENABLED: "0",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
  });
  command =
    mode === "vitest"
      ? [
          resolve(require.resolve("vitest/package.json"), "../vitest.mjs"),
          "run",
        ]
      : ["@playwright/test/cli", "test"];
} else {
  if (!["dev", "deploy", "status"].includes(mode))
    throw new Error("Operación desconocida");
  process.env.DATABASE_URL = connection(
    config.DATABASE_URL,
    "eventflow_qr",
    "eventflow_migrate",
  );
  process.env.SHADOW_DATABASE_URL = connection(
    config.SHADOW_DATABASE_URL,
    "eventflow_qr_shadow",
    "eventflow_migrate",
  );
  command = [
    "prisma/build/index.js",
    "migrate",
    mode,
    "--schema",
    "prisma/schema.prisma",
  ];
}
const [entry, ...params] = command;
const result = spawnSync(
  process.execPath,
  [require.resolve(entry, { paths: [process.cwd()] }), ...params, ...args],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
