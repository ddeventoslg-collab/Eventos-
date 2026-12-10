import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { verifyPassword } from "../src/security/tokens.js";

const testUrl = process.env.EVENTFLOW_TEST_DATABASE_URL;
const parsed = testUrl ? new URL(testUrl) : null;
if (
  parsed &&
  (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = testUrl
  ? new PrismaClient({ datasources: { db: { url: testUrl } } })
  : null;
describe.skipIf(!prisma)("autenticación con MariaDB de pruebas", () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });
  it("registra, protege la contraseña, inicia y revoca una sesión", async () => {
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const email = `prueba-${randomUUID()}@example.test`;
    const registration = {
      name: "Persona ficticia",
      email,
      password: "Clave-ficticia-2026",
      confirmPassword: "Clave-ficticia-2026",
      termsAccepted: true,
      privacyAccepted: true,
    };
    const origin = "http://localhost:5173";
    const agent = request.agent(app);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await agent
          .post("/api/auth/register")
          .set("Origin", origin)
          .send({ ...registration, privacyAccepted: false })
      ).status,
    ).toBe(400);
    expect(
      (
        await agent
          .post("/api/auth/register")
          .set("Origin", origin)
          .send(registration)
      ).status,
    ).toBe(201);
    expect(
      (
        await agent
          .post("/api/auth/register")
          .set("Origin", origin)
          .send(registration)
      ).status,
    ).toBe(409);
    const user = await prisma!.user.findUniqueOrThrow({ where: { email } });
    expect(user.passwordHash).not.toBe(registration.password);
    expect(
      await verifyPassword(registration.password, user.passwordHash!),
    ).toBe(true);
    expect(
      (
        await agent
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password: "incorrecta" })
      ).status,
    ).toBe(401);
    const login = await agent
      .post("/api/auth/login")
      .set("Origin", origin)
      .send({ email, password: registration.password });
    expect(login.status).toBe(200);
    const cookie = login.headers["set-cookie"] as unknown as string[];
    expect(cookie.length).toBeGreaterThan(0);
    expect(login.body.user.passwordHash).toBeUndefined();
    expect((await agent.get("/api/auth/me")).body.user.email).toBe(email);
    expect(
      (
        await agent
          .post("/api/auth/logout")
          .set("Origin", "http://attacker.test")
      ).status,
    ).toBe(403);
    expect(
      (await agent.post("/api/auth/logout").set("Origin", origin)).status,
    ).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", cookie)).status,
    ).toBe(401);
    expect(
      await prisma!.session.count({
        where: { userId: user.id, revokedAt: { not: null } },
      }),
    ).toBe(1);
  });
});
