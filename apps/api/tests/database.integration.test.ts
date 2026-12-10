import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";

const testUrl = process.env.EVENTFLOW_TEST_DATABASE_URL;
const parsed = testUrl ? new URL(testUrl) : null;
if (
  parsed &&
  (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/eventflow_qr_test")
) {
  throw new Error(
    "Las pruebas de integración solo permiten la base local eventflow_qr_test.",
  );
}
const database = testUrl
  ? new PrismaClient({ datasources: { db: { url: testUrl } } })
  : null;

describe.skipIf(!database)("MariaDB de pruebas independiente", () => {
  afterAll(async () => {
    await database?.$disconnect();
  });
  it("responde y tiene aplicadas ambas migraciones", async () => {
    const rows = await database!.$queryRaw<
      Array<{ databaseName: string }>
    >`SELECT DATABASE() AS databaseName`;
    expect(rows[0]?.databaseName).toBe("eventflow_qr_test");
    const migrations = await database!.$queryRaw<
      Array<{ migration_name: string }>
    >`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    expect(migrations.map((item) => item.migration_name)).toEqual(
      expect.arrayContaining([
        "20261208193710_init",
        "20261210150000_auth_foundations",
      ]),
    );
    expect(await database!.invitation.count()).toBeGreaterThanOrEqual(0);
  });
});
