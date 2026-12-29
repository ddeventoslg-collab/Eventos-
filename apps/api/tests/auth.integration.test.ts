import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { verifyPassword } from "../src/security/tokens.js";
import {
  sessionDuration,
  sessionRenewalGraceMs,
} from "../src/middlewares/session.js";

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
    ).toBe(200);
    expect(
      (
        await agent
          .post("/api/auth/register")
          .set("Origin", origin)
          .send(registration)
      ).status,
    ).toBe(200);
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
  it("rota y revoca sesiones, rechaza reutilización y persiste límites", async () => {
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const origin = "http://localhost:5173";
    const email = `sesion-${randomUUID()}@example.test`;
    const password = "Clave-ficticia-2026";
    const agent = request.agent(app);
    await agent.post("/api/auth/register").set("Origin", origin).send({
      name: "Prueba sesiones",
      email,
      password,
      confirmPassword: password,
      termsAccepted: true,
      privacyAccepted: true,
    });
    for (let i = 0; i < 5; i++)
      expect(
        (
          await agent
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ email, password: "incorrecta" })
        ).status,
      ).toBe(401);
    expect(
      (
        await agent
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(429);
    const restarted = createApp({
      prisma: prisma!,
      databaseCheck: async () => {},
    });
    expect(
      (
        await request(restarted)
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(429);
    const otherEmail = `sesion-${randomUUID()}@example.test`;
    await agent.post("/api/auth/register").set("Origin", origin).send({
      name: "Segunda prueba",
      email: otherEmail,
      password,
      confirmPassword: password,
      termsAccepted: true,
      privacyAccepted: true,
    });
    const login = await agent
      .post("/api/auth/login")
      .set("Origin", origin)
      .send({ email: otherEmail, password });
    expect(login.status).toBe(200);
    const oldCookie = login.headers["set-cookie"] as unknown as string[];
    expect((await agent.get("/api/auth/sessions")).body.sessions).toHaveLength(
      1,
    );
    expect(
      (await agent.post("/api/auth/renew").set("Origin", origin)).status,
    ).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status,
    ).toBe(401);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    const rotated = await prisma!.session.findFirstOrThrow({
      where: { user: { email: otherEmail }, revokedAt: null },
      select: { id: true },
    });
    await prisma!.session.update({
      where: { id: rotated.id },
      data: {
        expiresAt: new Date(
          Date.now() + sessionDuration - sessionRenewalGraceMs - 1000,
        ),
      },
    });
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status,
    ).toBe(401);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect(
      await prisma!.auditLog.count({
        where: { subjectId: rotated.id, action: "auth.token_reuse" },
      }),
    ).toBe(1);
    expect(
      (
        await request(app)
          .get("/api/auth/me")
          .set("Cookie", ["eventflow_session=manipulado"])
      ).status,
    ).toBe(401);
    expect((await request(app).get("/api/auth/sessions")).status).toBe(401);
  }, 20000);
  it("rechaza caducadas y permite cerrar todas las sesiones propias", async () => {
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const origin = "http://localhost:5173";
    const email = `multi-${randomUUID()}@example.test`;
    const password = "Clave-ficticia-2026";
    const first = request.agent(app);
    const second = request.agent(app);
    await first.post("/api/auth/register").set("Origin", origin).send({
      name: "Sesiones ficticias",
      email,
      password,
      confirmPassword: password,
      termsAccepted: true,
      privacyAccepted: true,
    });
    expect(
      (
        await first
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(200);
    expect(
      (
        await second
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(200);
    const list = await first.get("/api/auth/sessions");
    expect(list.body.sessions).toHaveLength(2);
    const other = list.body.sessions.find(
      (item: { current: boolean }) => !item.current,
    );
    expect(
      (
        await first
          .post("/api/auth/sessions/revoke")
          .set("Origin", "http://attacker.test")
          .send({ sessionId: other.id })
      ).status,
    ).toBe(403);
    expect(
      (
        await first
          .post("/api/auth/sessions/revoke")
          .set("Origin", origin)
          .send({ sessionId: other.id })
      ).status,
    ).toBe(204);
    expect((await second.get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await second
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(200);
    const active = (await first.get("/api/auth/sessions")).body.sessions.find(
      (item: { current: boolean }) => !item.current,
    );
    expect(
      (
        await first
          .post("/api/auth/sessions/revoke")
          .set("Origin", origin)
          .send({ sessionId: "sesion-ajena-ficticia" })
      ).status,
    ).toBe(404);
    await prisma!.session.update({
      where: { id: active.id },
      data: { expiresAt: new Date(0) },
    });
    expect((await second.get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await second
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(200);
    expect(
      (
        await first
          .post("/api/auth/sessions/revoke-others")
          .set("Origin", origin)
      ).status,
    ).toBe(204);
    expect((await second.get("/api/auth/me")).status).toBe(401);
    expect(
      (await first.post("/api/auth/sessions/revoke-all").set("Origin", origin))
        .status,
    ).toBe(204);
    expect((await first.get("/api/auth/me")).status).toBe(401);
  }, 20000);
});
