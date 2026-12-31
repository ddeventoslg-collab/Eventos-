import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

test("inscripciones: aislamiento, permisos explícitos, validación, estados y auditoría", async () => {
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
      capacity: 1,
      mode: "HYBRID",
      startsAt: "2020-01-01T15:00:00.000Z",
      endsAt: "2099-01-01T17:00:00.000Z",
    };

    const eventId = (
      await client.post(root).set(headers).send(data).expect(201)
    ).body.event.id;
    const event = root + "/" + eventId;
    const forms = root.replace("/events", "/forms");
    const field = randomUUID();
    const draft = {
      title: "Datos",
      description: "",
      welcome: "",
      instructions: "",
      button: "Enviar",
      confirmation: "Hecho",
      logo: "",
      header: "",
      primary: "#444444",
      accent: "#555555",
      fields: [
        {
          type: "radio",
          label: "Turno",
          id: field,
          options: ["A", "B"],
          required: true,
        },
      ],
    };
    const id = (
      await client.post(forms).set(headers).send({ eventId, draft }).expect(201)
    ).body.id;
    const publish = (revision: number) =>
      client
        .post(forms + "/" + id + "/publish")
        .set(headers)
        .send({ revision, confirm: true })
        .expect(200);
    await publish(1);
    const admin = root.replace("/events", "/registrations/") + eventId;
    const foreignAdmin = admin.replace(a.id, b.id);
    const info = async () =>
      (await client.get(admin).set(headers).expect(200)).body;
    const portal = "/api/portal/" + (await info()).publicSlug;
    const config = {
      registrationFormId: id,
      uniqueEmail: true,
      accepting: true,
      opensAt: null,
      closesAt: null,
    };
    const configure = (patch: object) =>
      client
        .put(admin + "/settings")
        .set(headers)
        .send({ ...config, ...patch });
    await client.get(admin).expect(401);
    await client.get(foreignAdmin).set(headers).expect(404);
    await configure({}).expect(409);
    await client
      .post(event + "/publish")
      .set(headers)
      .send({ confirm: true })
      .expect(200);
    await configure({ opensAt: "2098-01-01T00:00:00Z" }).expect(200);
    await client.get(portal).expect(404);
    await configure({}).expect(200);
    const publicData = (await client.get(portal).expect(200)).body;
    expect(publicData.location).toBeUndefined();
    const body = {
      name: "Persona",
      email: "one@example.test",
      answers: { [field]: ["A"] },
      versionId: publicData.versionId,
      consent: true,
    };
    const send = (patch: object) =>
      client
        .post(portal)
        .set("Origin", headers.Origin)
        .send({ ...body, ...patch });
    await client.post(portal).send(body).expect(403);
    for (const patch of [
      { answers: {} },
      { answers: { [field]: ["C"] } },
      { consent: false },
      { organizationId: b.id },
      { email: "bad" },
    ])
      await send(patch).expect(400);
    expect(
      (await Promise.all([send({}), send({ email: "other@example.test" })]))
        .map((r) => r.status)
        .sort(),
    ).toEqual([201, 409]);
    const row = (await info()).rows[0];
    expect(JSON.stringify((await client.get(portal)).body)).not.toContain(
      row.email,
    );
    await client
      .put(event)
      .set(headers)
      .send({ ...data, capacity: 2 })
      .expect(200);
    await send({ email: row.email.toUpperCase() }).expect(409);
    await configure({ uniqueEmail: false }).expect(200);
    await send({ email: row.email }).expect(201);
    await client.put(event).set(headers).send(data).expect(409);
    await client
      .put(forms + "/" + id)
      .set(headers)
      .send({ revision: 1, draft: { ...draft, title: "Nuevo" } })
      .expect(200);
    await publish(2);
    await send({}).expect(409);
    expect((await info()).versions[0].definition.title).toBe("Datos");
    const path = admin + "/participants/" + row.id;
    await client.get(foreignAdmin).set(headers).expect(404);
    await client
      .put(path.replace(a.id, b.id))
      .set(headers)
      .send({ name: "Intrusión", email: "foreign@example.test", answers: {} })
      .expect(404);
    await client
      .post(path.replace(a.id, b.id) + "/status")
      .set(headers)
      .send({ status: "CANCELLED" })
      .expect(404);
    await client
      .put(path)
      .set(headers)
      .send({
        name: "Cambio",
        email: "new@example.test",
        answers: body.answers,
      })
      .expect(200);
    await client
      .post(path + "/status")
      .set(headers)
      .send({ status: "CONFIRMED" })
      .expect(200);
    await client
      .post(path + "/status")
      .set(headers)
      .send({ status: "CANCELLED" })
      .expect(200);
    expect((await info()).used).toBe(1);
    const newBody = { ...body, versionId: (await info()).version.id };
    await configure({ accepting: false }).expect(200);
    await send(newBody).expect(409);
    await configure({ closesAt: "2020-01-01T00:00:00Z" }).expect(200);
    await send(newBody).expect(409);
    await configure({ uniqueEmail: false }).expect(200);
    await client.post(admin).set(headers).send(newBody).expect(201);
    await client
      .put(event)
      .set(headers)
      .send({ ...data, capacity: 3 })
      .expect(200);
    await client
      .post(event + "/cancel")
      .set(headers)
      .send({ confirm: true })
      .expect(200);
    await send(newBody).expect(409);
    await client.post(admin).set(headers).send(newBody).expect(409);
    await client.get(portal).expect(404);
    const where = {
      organizationId_userId: { organizationId: a.id, userId: user.id },
    };
    await db.organizationMember.update({
      where,
      data: {
        role: "COLLABORATOR",
        permissions: ["events:read", "registrations:manage"],
      },
    });
    expect((await info()).rows).toEqual([]);
    await client.post(admin).set(headers).send(newBody).expect(403);
    await db.organizationMember.update({
      where,
      data: { permissions: ["events:read", "participants:read"] },
    });
    expect((await info()).rows.length).toBe(3);
    await configure({}).expect(403);
    await client.put(path).set(headers).send({}).expect(403);
    expect(
      await db.auditLog.count({
        where: {
          organizationId: a.id,
          subjectId: row.id,
          action: "registration.edit",
        },
      }),
    ).toBe(1);
    await db.organizationMember.update({
      where: {
        organizationId_userId: { organizationId: a.id, userId: user.id },
      },
      data: { role: "COLLABORATOR", permissions: ["events:read"] },
    });
    await client.get(admin).set(headers).expect(403);
    await configure({}).expect(403);
    for (let i = 0; i < 3; i++) await send({});
    await send({}).expect(429);
  } finally {
    await db.$disconnect();
  }
}, 30000);
