import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

import {
  types,
  decorative,
  choices,
  type Kind,
} from "../src/modules/formSchema.js";
test("formularios: aislamiento, permisos explícitos, validación, estados y auditoría", async () => {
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

    const eventId = (
      await client.post(root).set(headers).send(data).expect(201)
    ).body.event.id;
    const forms = root.replace("/events", "/forms"),
      other = forms.replace(a.id, b.id);
    const fields = (Object.keys(types) as Kind[]).map((type) => ({
      type,
      id: randomUUID(),
      required: !decorative(type),
      label: types[type],
      options: choices(type) ? ["Uno", "Dos"] : [],
    }));
    const draft = {
      fields,
      title: "Encuesta",
      welcome: "",
      description: "",
      instructions: "",
      confirmation: "Gracias",
      button: "Enviar",
      logo: "",
      header: "",
      primary: "#445566",
      accent: "#ff5511",
    };
    await client.get(forms).expect(401);
    await client
      .post(forms)
      .set("Cookie", headers.Cookie)
      .send({ eventId, draft })
      .expect(403);
    await client.post(other).set(headers).send({ eventId, draft }).expect(404);
    for (const invalid of [
      { fields: [fields[0], fields[0]] },
      { fields: [{ ...fields[0], type: "radio", options: ["a", "A"] }] },
      { logo: "data:image/png;base64,YWJj" },
      { header: "https://example.test" },
      { title: " " },
      { primary: "red" },
    ])
      await client
        .post(forms)
        .set(headers)
        .send({ eventId, draft: { ...draft, ...invalid } })
        .expect(400);
    const id = (
      await client.post(forms).set(headers).send({ eventId, draft }).expect(201)
    ).body.id;
    const path = forms + "/" + id,
      foreign = other + "/" + id;
    expect((await client.get(other).set(headers)).body.forms).toHaveLength(0);
    await client.get(foreign).set(headers).expect(404);
    await client
      .put(foreign)
      .set(headers)
      .send({ revision: 1, draft })
      .expect(404);
    const publish = (url: string, revision: number) =>
      client
        .post(url + "/publish")
        .set(headers)
        .send({ revision, confirm: true });
    await publish(foreign, 1).expect(404);
    expect(
      (await Promise.all([publish(path, 1), publish(path, 1)]))
        .map((r) => r.status)
        .sort(),
    ).toEqual([200, 409]);
    await client
      .get(foreign + "/versions/1")
      .set(headers)
      .expect(404);
    const changed = { ...draft, title: "Actualizado", fields: fields.slice(1) };
    await client
      .put(path)
      .set(headers)
      .send({ revision: 1, draft: changed })
      .expect(200);
    await client
      .put(path)
      .set(headers)
      .send({ revision: 1, draft })
      .expect(409);
    await publish(path, 2).expect(200);
    expect(
      (await client.get(path + "/versions/1").set(headers)).body.definition,
    ).toEqual(draft);
    expect(
      (await client.get(path + "/versions/2").set(headers)).body.definition,
    ).toEqual(changed);
    expect(
      await db.auditLog.count({
        where: { organizationId: a.id, subjectId: id, subjectType: "form" },
      }),
    ).toBe(4);
    await db.organizationMember.update({
      where: {
        organizationId_userId: { organizationId: a.id, userId: user.id },
      },
      data: { role: "COLLABORATOR", permissions: ["events:read"] },
    });
    await client.get(path).set(headers).expect(404);
    await publish(path, 2).expect(404);
  } finally {
    await db.$disconnect();
  }
}, 30000);
