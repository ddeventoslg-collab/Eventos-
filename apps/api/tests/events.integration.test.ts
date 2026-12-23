import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

test("eventos: aislamiento, permisos explícitos, validación, estados y auditoría", async () => {
  const url = new URL(process.env.EVENTFLOW_TEST_DATABASE_URL!);
  if (
    url.host !== "127.0.0.1:3307" ||
    url.pathname !== "/eventflow_qr_test" ||
    url.username !== "eventflow_test"
  )
    throw Error("Base no permitida");
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  try {
    const app = createApp({ prisma: db, databaseCheck: async () => {} });
    const client = request(app);
    const token = createOneTimeToken();
    const user = await db.user.create({
      data: {
        email: randomUUID() + "@example.test",
        emailVerifiedAt: new Date(),
        sessions: {
          create: {
            tokenHash: token.hash,
            expiresAt: new Date(Date.now() + 600000),
          },
        },
      },
    });
    const headers = {
      Origin: "http://localhost:5173",
      Cookie: "eventflow_session=" + token.token,
    };
    const org = async () =>
      db.organization.create({
        data: {
          name: "Prueba",
          slug: randomUUID(),
          members: { create: { userId: user.id, role: "OWNER" } },
        },
      });
    const a = await org(),
      b = await org();
    const root = "/api/organizations/" + a.id + "/events";
    const data = {
      name: "Jornada de salud",
      description: "Encuentro",
      location: "Auditorio",
      capacity: 80,
      mode: "HYBRID",
      startsAt: "2020-01-01T15:00:00.000Z",
      endsAt: "2099-01-01T17:00:00.000Z",
    };
    await client.get(root).expect(401);
    await client
      .post(root)
      .set("Cookie", headers.Cookie)
      .send(data)
      .expect(403);
    for (const bad of [
      { capacity: 0 },
      { endsAt: data.startsAt },
      { organizationId: b.id },
      { status: "PUBLISHED" },
      { mode: "otro" },
      { timezone: "otra" },
    ])
      await client
        .post(root)
        .set(headers)
        .send({ ...data, ...bad })
        .expect(400);
    const created = await client.post(root).set(headers).send(data).expect(201);
    const id = created.body.event.id as string;
    const path = root + "/" + id;
    const other = path.replace(a.id, b.id);
    await client.get(other).set(headers).expect(404);
    await client.put(other).set(headers).send(data).expect(404);
    await client
      .post(other + "/cancel")
      .set(headers)
      .send({ confirm: true })
      .expect(404);
    expect(
      (
        await client
          .get(root + "?q=salud&status=DRAFT&mode=HYBRID")
          .set(headers)
      ).body.total,
    ).toBe(1);
    expect(
      (await client.get(root.replace(a.id, b.id)).set(headers)).body.total,
    ).toBe(0);
    await client
      .put(path)
      .set(headers)
      .send({ ...data, name: "Jornada anual" })
      .expect(200);
    const change = (action: string) =>
      client
        .post(path + "/" + action)
        .set(headers)
        .send({ confirm: true });
    await change("complete").expect(409);
    await change("publish").expect(200);
    await change("complete").expect(200);
    await change("cancel").expect(409);
    await client.put(path).set(headers).send(data).expect(409);
    const draft = (await client.post(root).set(headers).send(data)).body.event;
    const cancel = root + "/" + draft.id + "/cancel";
    await client.post(cancel).set(headers).send({ confirm: false }).expect(400);
    const where = {
      organizationId_userId: { organizationId: a.id, userId: user.id },
    };
    await db.organizationMember.update({
      where,
      data: { role: "COLLABORATOR", permissions: ["events:read"] },
    });
    await client.get(path).set(headers).expect(200);
    await client.post(root).set(headers).send(data).expect(403);
    await client
      .put(root + "/" + draft.id)
      .set(headers)
      .send(data)
      .expect(403);
    await client.post(cancel).set(headers).send({ confirm: true }).expect(403);
    await db.organizationMember.update({
      where,
      data: { permissions: ["events:read", "events:archive"] },
    });
    await client.post(cancel).set(headers).send({ confirm: true }).expect(200);
    expect(
      (await client.get(root + "/" + draft.id).set(headers)).body.event.status,
    ).toBe("CANCELLED");
    await db.organizationMember.update({ where, data: { isActive: false } });
    await client.get(path).set(headers).expect(404);
    expect(
      (
        await db.auditLog.findMany({
          where: {
            organizationId: a.id,
            actorId: user.id,
            subjectType: "event",
          },
        })
      )
        .map((x) => x.action)
        .sort(),
    ).toEqual([
      "event.cancel",
      "event.complete",
      "event.create",
      "event.create",
      "event.edit",
      "event.publish",
    ]);
  } finally {
    await db.$disconnect();
  }
}, 30000);
