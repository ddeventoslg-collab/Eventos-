const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { parse } = require("dotenv");
const { PrismaClient } = require("@prisma/client");

const apiRoot = path.resolve(__dirname, "..");
const migrationFile = path.join(apiRoot, ".env.migration");
const adminPassword = process.env.EVENTFLOW_ROOT_PASSWORD;
if (!adminPassword) {
  console.log("rotation=admin_password_required");
  process.exit(2);
}

const migrationText = fs.readFileSync(migrationFile, "utf8");
const migrationConfig = parse(migrationText);
const accountFiles = [];

function expectedUrl(value, database, username) {
  const url = new URL(value);
  if (
    url.protocol !== "mysql:" ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "3307" ||
    url.pathname !== `/${database}` ||
    url.username !== username ||
    !url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("config");
  }
  return url;
}

const primary = expectedUrl(
  migrationConfig.DATABASE_URL,
  "eventflow_qr",
  "eventflow_migrate",
);
const shadow = expectedUrl(
  migrationConfig.SHADOW_DATABASE_URL,
  "eventflow_qr_shadow",
  "eventflow_migrate",
);
const oldPassword = decodeURIComponent(primary.password);
const newPassword = crypto.randomBytes(36).toString("base64url");

for (const name of fs.readdirSync(apiRoot)) {
  if (!name.startsWith(".env") || name.endsWith(".example")) continue;
  const file = path.join(apiRoot, name);
  if (!fs.statSync(file).isFile()) continue;
  const content = fs.readFileSync(file, "utf8");
  const values = parse(content);
  const replacements = [];
  for (const [key, value] of Object.entries(values)) {
    if (!key.endsWith("URL") || !value.startsWith("mysql://")) continue;
    let url;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    if (url.username !== "eventflow_migrate") continue;
    if (
      url.hostname !== "127.0.0.1" ||
      url.port !== "3307" ||
      !url.password
    ) {
      throw new Error("local_config");
    }
    url.password = newPassword;
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^(\\s*(?:export\\s+)?${escaped}\\s*=\\s*)(.*)$`, "m");
    if (!pattern.test(content)) throw new Error("local_config");
    replacements.push([pattern, url.toString()]);
  }
  if (replacements.length) {
    let nextContent = content;
    for (const [pattern, value] of replacements)
      nextContent = nextContent.replace(pattern, `$1${value}`);
    accountFiles.push({ file, content, nextContent });
  }
}

if (!accountFiles.some((entry) => entry.file === migrationFile))
  throw new Error("local_config");

function normalizeGrant(value) {
  return String(value)
    .replace(/IDENTIFIED BY PASSWORD\s+'[^']*'/gi, "IDENTIFIED BY PASSWORD <redacted>")
    .replace(/\s+/g, " ")
    .trim();
}

function grantSnapshot(rows) {
  return rows.flatMap((row) => Object.values(row)).map(normalizeGrant).sort();
}

function urlWithPassword(source, password) {
  const url = new URL(source.href);
  url.password = password;
  return url;
}

const rootUrl = new URL("mysql://root@127.0.0.1:3307/eventflow_qr");
rootUrl.password = adminPassword;
const admin = new PrismaClient({ datasources: { db: { url: rootUrl.href } } });
let stage = "admin_auth";
let altered = false;
let committedFiles = [];

(async () => {
  try {
    const adminIdentity = await admin.$queryRaw`SELECT CURRENT_USER() AS account`;
    if (!String(adminIdentity[0]?.account || "").startsWith("root@"))
      throw new Error("admin_auth");
    const before = grantSnapshot(
      await admin.$queryRawUnsafe(
        "SHOW GRANTS FOR 'eventflow_migrate'@'127.0.0.1'",
      ),
    );

    stage = "alter";
    await admin.$executeRawUnsafe(
      `ALTER USER 'eventflow_migrate'@'127.0.0.1' IDENTIFIED BY '${newPassword}'`,
    );
    altered = true;

    stage = "verify_grants";
    const after = grantSnapshot(
      await admin.$queryRawUnsafe(
        "SHOW GRANTS FOR 'eventflow_migrate'@'127.0.0.1'",
      ),
    );
    if (JSON.stringify(before) !== JSON.stringify(after))
      throw new Error("verify_grants");

    stage = "write_local_config";
    for (const entry of accountFiles) {
      fs.writeFileSync(entry.file, entry.nextContent, "utf8");
      committedFiles.push(entry);
    }

    stage = "verify_connection";
    for (const url of [
      urlWithPassword(primary, newPassword),
      urlWithPassword(shadow, newPassword),
    ]) {
      const connection = new PrismaClient({
        datasources: { db: { url: url.href } },
      });
      try {
        const result = await connection.$queryRaw`SELECT DATABASE() AS name`;
        if (result[0]?.name !== decodeURIComponent(url.pathname.slice(1)))
          throw new Error("verify_connection");
      } finally {
        await connection.$disconnect();
      }
    }

    console.log("rotation=rotated_and_verified");
    console.log(
      "local_env_files_updated=" +
        accountFiles.map((entry) => path.basename(entry.file)).join(","),
    );
    console.log("grants=unchanged_and_verified");
  } catch (error) {
    if (altered) {
      try {
        for (const entry of committedFiles)
          fs.writeFileSync(entry.file, entry.content, "utf8");
        await admin.$executeRawUnsafe(
          `ALTER USER 'eventflow_migrate'@'127.0.0.1' IDENTIFIED BY '${oldPassword}'`,
        );
        console.log("rotation=rolled_back");
      } catch {
        console.log("rotation=state_uncertain_admin_review_required");
      }
    } else {
      const message = String(error?.message || "").toLowerCase();
      const category = /denied|password|authentication/.test(message)
        ? "admin_authentication_failed"
        : stage;
      console.log(`rotation=not_applied_${category}`);
    }
    process.exitCode = 1;
  } finally {
    await admin.$disconnect();
  }
})();
