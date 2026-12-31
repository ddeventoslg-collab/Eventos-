import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { hashToken } from "../src/security/tokens.js";
import { createTransactionalMail } from "../src/services/transactionalMail.js";
import { issueVerification } from "../src/modules/accountRecovery.js";

const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
const destination = url ? new URL(url) : null;
if (
  destination &&
  (destination.hostname !== "127.0.0.1" ||
    destination.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
describe.skipIf(!prisma)(
  "verificación y recuperación en MariaDB de pruebas",
  () => {
    afterAll(async () => {
      await prisma?.$disconnect();
    });
    it("verifica, revoca tokens y sesiones, recupera y cambia el correo", async () => {
      const mail = createTransactionalMail(prisma!);
      const app = createApp({
        prisma: prisma!,
        mailer: mail,
        databaseCheck: async () => {},
      });
      const agent = request.agent(app);
      const other = request.agent(app);
      const origin = "http://localhost:5173";
      const email = `correo-${randomUUID()}@example.test`;
      const newEmail = `nuevo-${randomUUID()}@example.test`;
      const password = "Clave-ficticia-2026";
      const newPassword = "Otra-clave-ficticia-2026";
      const send = (path: string, body: object) =>
        agent.post(`/api/auth/${path}`).set("Origin", origin).send(body);
      const tokenFor = (address: string, subject: string) => {
        const item = mail
          .localMessages()
          .filter((m) => m.to === address && m.subject.includes(subject))
          .at(-1);
        expect(item?.link).toBeTruthy();
        return new URL(item!.link!).hash.slice(1);
      };
      expect(
        (
          await send("register", {
            name: "Cuenta ficticia",
            email,
            password,
            confirmPassword: password,
            termsAccepted: true,
            privacyAccepted: true,
          })
        ).status,
      ).toBe(200);
      const first = tokenFor(email, "Verifica");
      const user = await prisma!.user.findUniqueOrThrow({ where: { email } });
      const stored = await prisma!.emailVerificationToken.findUniqueOrThrow({
        where: { tokenHash: hashToken(first) },
      });
      expect(stored.tokenHash).not.toBe(first);
      expect(user.emailVerifiedAt).toBeNull();
      expect(
        (
          await agent
            .post("/api/auth/verification/request")
            .set("Origin", "http://attacker.test")
            .send({ email })
        ).status,
      ).toBe(403);
      expect((await send("verification/request", { email })).status).toBe(200);
      expect(
        (await send("verification/confirm", { token: first })).status,
      ).toBe(400);
      expect(
        (await send("verification/confirm", { token: "A".repeat(43) })).status,
      ).toBe(400);
      const expired = tokenFor(email, "Verifica");
      await prisma!.emailVerificationToken.update({
        where: { tokenHash: hashToken(expired) },
        data: { expiresAt: new Date(0) },
      });
      expect(
        (await send("verification/confirm", { token: expired })).status,
      ).toBe(400);
      expect((await send("verification/request", { email })).status).toBe(200);
      const valid = tokenFor(email, "Verifica");
      const verified = await Promise.all([
        send("verification/confirm", { token: valid }),
        send("verification/confirm", { token: valid }),
      ]);
      expect(
        verified.filter((response) => response.status === 200),
      ).toHaveLength(1);
      expect(
        (await prisma!.user.findUniqueOrThrow({ where: { id: user.id } }))
          .emailVerifiedAt,
      ).not.toBeNull();
      expect(
        (await send("verification/confirm", { token: valid })).status,
      ).toBe(400);
      expect((await send("login", { email, password })).status).toBe(200);
      expect(
        (
          await other
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ email, password })
        ).status,
      ).toBe(200);
      const unknown = `ausente-${randomUUID()}@example.test`;
      const knownResponse = await send("password/request", { email });
      const unknownResponse = await send("password/request", {
        email: unknown,
      });
      expect(knownResponse.status).toBe(200);
      expect(unknownResponse.body).toEqual(knownResponse.body);
      const supersededReset = tokenFor(email, "Recupera");
      expect((await send("password/request", { email })).status).toBe(200);
      expect(
        (
          await send("password/reset", {
            token: supersededReset,
            password: newPassword,
            confirmPassword: newPassword,
          })
        ).status,
      ).toBe(400);
      const expiredReset = tokenFor(email, "Recupera");
      await prisma!.passwordResetToken.update({
        where: { tokenHash: hashToken(expiredReset) },
        data: { expiresAt: new Date(0) },
      });
      expect(
        (
          await send("password/reset", {
            token: expiredReset,
            password: newPassword,
            confirmPassword: newPassword,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await send("password/reset", {
            token: "B".repeat(43),
            password: newPassword,
            confirmPassword: newPassword,
          })
        ).status,
      ).toBe(400);
      expect((await send("password/request", { email })).status).toBe(200);
      const resetToken = tokenFor(email, "Recupera");
      expect(
        (
          await send("password/reset", {
            token: resetToken,
            password: newPassword,
            confirmPassword: "distinta",
          })
        ).status,
      ).toBe(400);
      const reset = await Promise.all([
        send("password/reset", {
          token: resetToken,
          password: newPassword,
          confirmPassword: newPassword,
        }),
        send("password/reset", {
          token: resetToken,
          password: newPassword,
          confirmPassword: newPassword,
        }),
      ]);
      expect(reset.filter((response) => response.status === 200)).toHaveLength(
        1,
      );
      expect((await agent.get("/api/auth/me")).status).toBe(401);
      expect((await other.get("/api/auth/me")).status).toBe(401);
      expect((await send("login", { email, password })).status).toBe(401);
      expect(
        (await send("login", { email, password: newPassword })).status,
      ).toBe(200);
      expect(
        (
          await send("password/reset", {
            token: resetToken,
            password: newPassword,
            confirmPassword: newPassword,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await send("email/change", {
            email: newEmail,
            password: "incorrecta",
          })
        ).status,
      ).toBe(403);
      expect(
        (await send("email/change", { email: newEmail, password: newPassword }))
          .status,
      ).toBe(200);
      expect(
        (await prisma!.user.findUniqueOrThrow({ where: { id: user.id } }))
          .email,
      ).toBe(email);
      const changeToken = tokenFor(newEmail, "Verifica");
      expect(
        (await send("verification/confirm", { token: changeToken })).status,
      ).toBe(200);
      expect((await agent.get("/api/auth/me")).status).toBe(401);
      expect(
        (await send("login", { email: newEmail, password: newPassword }))
          .status,
      ).toBe(200);
      const activities = await prisma!.auditLog.findMany({
        where: { actorId: user.id },
        select: { action: true },
      });
      expect(activities.map((item) => item.action)).toEqual(
        expect.arrayContaining([
          "auth.email_verified",
          "auth.password_reset",
          "auth.email_changed",
        ]),
      );
      const logs = await prisma!.transactionalMail.findMany({
        where: { recipientHash: hashToken(`mail-recipient:${email}`) },
      });
      expect(logs.length).toBeGreaterThan(0);
      expect(JSON.stringify(logs)).not.toContain(resetToken);
      expect(
        mail
          .localMessages()
          .some(
            (item) => item.to === email && item.subject.includes("contraseña"),
          ),
      ).toBe(true);
      expect(
        (
          await agent
            .get("/api/dev/mailbox")
            .set("X-EventFlow-Local-Mailbox", "1")
        ).status,
      ).toBe(204);
      expect((await agent.get("/api/dev/mailbox")).status).toBe(404);
      expect(
        (
          await agent
            .get("/api/dev/mailbox")
            .set("Host", "externo.example.test")
            .set("X-EventFlow-Local-Mailbox", "1")
        ).status,
      ).toBe(404);
      for (let i = 0; i < 4; i++)
        expect(
          (await send("password/request", { email: unknown })).status,
        ).toBe(200);
      expect((await send("password/request", { email: unknown })).status).toBe(
        429,
      );
      const restarted = createApp({
        prisma: prisma!,
        mailer: mail,
        databaseCheck: async () => {},
      });
      expect(
        (
          await request(restarted)
            .post("/api/auth/password/request")
            .set("Origin", origin)
            .send({ email: unknown })
        ).status,
      ).toBe(429);
    }, 60000);
    it("limita los mensajes por destinatario de forma persistente", async () => {
      const mail = createTransactionalMail(prisma!);
      const address = `limite-${randomUUID()}@example.test`;
      for (let i = 0; i < 10; i++)
        expect(await mail.send("password_changed", address)).toBe(true);
      const restarted = createTransactionalMail(prisma!);
      expect(await restarted.send("password_changed", address)).toBe(false);
      const records = await prisma!.transactionalMail.findMany({
        where: { recipientHash: hashToken(`mail-recipient:${address}`) },
      });
      expect(records.some((item) => item.status === "RATE_LIMITED")).toBe(true);
    }, 30000);
    it("permite recuperar una verificación fallida con reenvío genérico y rotación del token", async () => {
      const user = await prisma!.user.create({
        data: {
          email: `reenvio-${randomUUID()}@example.test`,
          passwordHash: "hash-local",
        },
      });
      const outcomes = [false, true];
      const mail = {
        send: async () => outcomes.shift() ?? false,
        localEnabled: false,
        localMessages: () => [],
      };
      const app = createApp({
        prisma: prisma!,
        mailer: mail,
        databaseCheck: async () => {},
      });
      const response = () =>
        request(app)
          .post("/api/auth/verification/request")
          .set("Origin", "http://localhost:5173")
          .send({ email: user.email });
      await expect(issueVerification(prisma!, mail, user.id, user.email)).resolves.toBeUndefined();
      const first = await prisma!.emailVerificationToken.findFirstOrThrow({
        where: { userId: user.id },
      });
      const firstResponse = await response();
      expect(firstResponse.status).toBe(200);
      expect(firstResponse.body.message).toBeTruthy();
      const tokens = await prisma!.emailVerificationToken.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
      });
      expect(tokens).toHaveLength(2);
      expect(tokens[1]?.usedAt).not.toBeNull();
      expect(tokens[0]?.usedAt).toBeNull();
      expect(first.tokenHash).not.toBe(tokens[0]?.tokenHash);
    }, 30000);
  },
);
