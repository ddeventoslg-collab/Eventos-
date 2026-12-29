import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";
import {
  sessionDuration,
  sessionRenewalGraceMs,
} from "../src/middlewares/session.js";
const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
const parsed = url ? new URL(url) : null;
if (
  parsed &&
  (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
const origin = "http://localhost:5173";
const app = prisma
  ? createApp({ prisma, databaseCheck: async () => {} })
  : null;

async function sessionFor(email = `concurrencia-${randomUUID()}@example.test`) {
  const user = await prisma!.user.create({ data: { email } });
  const token = createOneTimeToken();
  const session = await prisma!.session.create({
    data: {
      userId: user.id,
      tokenHash: token.hash,
      expiresAt: new Date(Date.now() + sessionDuration),
    },
  });
  return { user, token, session };
}

function cookie(token: string) {
  return [`eventflow_session=${token}`];
}

function renew(token: string) {
  return request(app!)
    .post("/api/auth/renew")
    .set("Origin", origin)
    .set("Cookie", cookie(token));
}

function issuedCookie(response: request.Response) {
  const header = response.headers["set-cookie"] as string[] | undefined;
  return header?.find((value) => value.startsWith("eventflow_session="));
}

describe.skipIf(!prisma)("renovación concurrente", () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });
  it("dos renovaciones simultáneas solo rotan una vez y conservan la sesión", async () => {
    const { token, session } = await sessionFor();
    const responses = await Promise.all([
      renew(token.token),
      renew(token.token),
    ]);
    expect(responses.map((response) => response.status)).toEqual([204, 204]);
    const replacement = responses.map(issuedCookie).find(Boolean);
    expect(replacement).toBeDefined();

    const stored = await prisma!.session.findUniqueOrThrow({
      where: { id: session.id },
    });
    expect(stored.previousTokenHash).toBe(token.hash);
    expect(stored.tokenHash).not.toBe(token.hash);
    expect(stored.revokedAt).toBeNull();
    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", [replacement!.split(";")[0]!])
      ).status,
    ).toBe(200);
  });

  it("reintentar una renovación respondida o una solicitud anterior no revoca la sesión", async () => {
    const { token, session } = await sessionFor();
    const first = await renew(token.token);
    expect(first.status).toBe(204);
    const replacement = issuedCookie(first);
    expect(replacement).toBeDefined();

    const retry = await renew(token.token);
    expect(retry.status).toBe(204);
    expect(retry.headers["set-cookie"]).toBeUndefined();
    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", [replacement!.split(";")[0]!])
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", cookie(token.token))
      ).status,
    ).toBe(401);
    expect(
      (await prisma!.session.findUniqueOrThrow({ where: { id: session.id } }))
        .revokedAt,
    ).toBeNull();
  });

  it("revoca la sesión cuando se reutiliza su token anterior fuera de la ventana de concurrencia", async () => {
    const { token, session } = await sessionFor();
    expect((await renew(token.token)).status).toBe(204);
    await prisma!.session.update({
      where: { id: session.id },
      data: {
        expiresAt: new Date(
          Date.now() + sessionDuration - sessionRenewalGraceMs - 1000,
        ),
      },
    });

    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", cookie(token.token))
      ).status,
    ).toBe(401);
    const revoked = await prisma!.session.findUniqueOrThrow({
      where: { id: session.id },
    });
    expect(revoked.revokedAt).not.toBeNull();
    expect(
      await prisma!.auditLog.count({
        where: { subjectId: session.id, action: "auth.token_reuse" },
      }),
    ).toBe(1);
  });

  it("rechaza sesiones expiradas sin marcarlas como comprometidas", async () => {
    const { token, session } = await sessionFor();
    await prisma!.session.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await renew(token.token)).status).toBe(401);
    const expired = await prisma!.session.findUniqueOrThrow({
      where: { id: session.id },
    });
    expect(expired.revokedAt).toBeNull();
  });

  it("limita la revocación a la sesión comprometida y preserva otras sesiones", async () => {
    const { user, token, session } = await sessionFor();
    const otherSessionToken = createOneTimeToken();
    const otherSession = await prisma!.session.create({
      data: {
        userId: user.id,
        tokenHash: otherSessionToken.hash,
        expiresAt: new Date(Date.now() + sessionDuration),
      },
    });
    const otherUser = await sessionFor();

    expect((await renew(token.token)).status).toBe(204);
    await prisma!.session.update({
      where: { id: session.id },
      data: {
        expiresAt: new Date(
          Date.now() + sessionDuration - sessionRenewalGraceMs - 1000,
        ),
      },
    });
    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", cookie(token.token))
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", cookie(otherSessionToken.token))
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app!)
          .get("/api/auth/me")
          .set("Cookie", cookie(otherUser.token.token))
      ).status,
    ).toBe(200);
    expect(
      (
        await prisma!.session.findUniqueOrThrow({
          where: { id: otherSession.id },
        })
      ).revokedAt,
    ).toBeNull();
  });
});
