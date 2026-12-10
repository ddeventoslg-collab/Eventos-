import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";
const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
const parsed = url ? new URL(url) : null;
if (
  parsed &&
  (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
describe.skipIf(!prisma)("renovación concurrente", () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });
  it("acepta como máximo una renovación de la misma cookie y no revive la anterior", async () => {
    const user = await prisma!.user.create({
      data: { email: `concurrencia-${randomUUID()}@example.test` },
    });
    const token = createOneTimeToken();
    await prisma!.session.create({
      data: {
        userId: user.id,
        tokenHash: token.hash,
        expiresAt: new Date(Date.now() + 60000),
      },
    });
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const cookie = [`eventflow_session=${token.token}`];
    const renew = () =>
      request(app)
        .post("/api/auth/renew")
        .set("Origin", "http://localhost:5173")
        .set("Cookie", cookie);
    const responses = await Promise.all([renew(), renew()]);
    expect(responses.filter((r) => r.status === 204)).toHaveLength(1);
    expect(responses.map((r) => r.status).sort()).toEqual([204, 401]);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", cookie)).status,
    ).toBe(401);
  });
});
