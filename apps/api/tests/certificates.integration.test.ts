import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

test("Certificados, elegibilidad, aislamiento y concurrencia", async () => {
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
    const organizationId = a.id;
    const event = await db.event.create({
      data: {
        organizationId,
        organizerId: user.id,
        name: "Certificación",
        publicSlug: randomUUID(),
        status: "COMPLETED",
        startsAt: new Date("2022-02-02"),
        endsAt: new Date("2022-02-03"),
      },
    });
    const eventId = event.id;
    const form = await db.eventForm.create({
      data: {
        organizationId,
        eventId,
        title: "Registro",
        draft: {},
        versions: {
          create: { number: 1, revision: 1, definition: { fields: [] } },
        },
      },
      include: { versions: true },
    });
    const reg = await db.registration.create({
      data: {
        organizationId,
        eventId,
        versionId: form.versions[0]!.id,
        name: "Prueba Local",
        email: "private@example.test",
        answers: {},
        consentAt: new Date(),
        consentText: "Acepto",
        status: "CONFIRMED",
      },
    });
    const base = "/api/organizations/" + organizationId + "/certificates";
    const post = (op: string, body: object, url = base) =>
      client
        .post(url + "/" + op)
        .set(headers)
        .send(body);
    const other = base.replace(a.id, b.id);
    const design = {
      width: 210,
      height: 297,
      background: "",
      layers: [
        {
          type: "Texto",
          x: 1,
          y: 5,
          w: 95,
          h: 10,
          text: "{{nombre}}",
          font: "Times",
          size: 24,
          color: "#223344",
          bold: true,
          align: "center",
          src: "",
        },
      ],
    };
    const draft = { title: "Demo", design, revision: 0 };
    await client.get(base).expect(401);
    await client
      .post(base + "/template")
      .set("Cookie", headers.Cookie)
      .send(draft)
      .expect(403);
    await post("template", {
      ...draft,
      design: { ...design, background: "data:image/png;base64,YmFk" },
    }).expect(415);
    const templateId = (await post("template", draft).expect(200)).body.id;
    const template = (
      await client.get(base + "/templates/" + templateId).set(headers)
    ).body;
    await client
      .get(other + "/templates/" + templateId)
      .set(headers)
      .expect(404);
    const policy = {
      kind: "Asistencia",
      threshold: 80,
      hours: 10,
      templateId,
      eventId,
      revision: 0,
    };
    await post("policy", { ...policy, threshold: 0 }).expect(400);
    await post("policy", policy, other).expect(404);
    await post("policy", policy).expect(200);
    const issue = {
      eventId,
      kind: policy.kind,
      revision: 1,
      registrationId: reg.id,
      preview: false,
    };
    await post("issue", issue).expect(422);
    await post("issue", { ...issue, preview: true })
      .expect(200)
      .expect("Content-Type", /pdf/);
    const create = () =>
      post("issue", { ...issue, exception: "Autorización de la dirección" });
    const results = await Promise.all([create(), create()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const { id, code } = results.find((r) => r.status === 200)!.body;
    const verify = async () =>
      (await client.post("/api/verify").send({ code }).expect(200)).body;
    expect((await verify()).revoked).toBe(false);
    expect(JSON.stringify(await verify())).not.toContain(reg.name);
    await client.post("/api/verify").send({ code: "EF1-invalid" }).expect(404);
    await post("download", { id }, other).expect(404);
    await post("revoke", { id, reason: "Anulación" }, other).expect(409);
    const pdf = (await post("download", { id }).expect(200)).body;
    expect(pdf.toString("ascii", 0, 5)).toBe("%PDF-");
    await post("template", {
      ...draft,
      series: template.series,
      revision: 1,
      title: "Actualizada",
    }).expect(200);
    expect((await post("download", { id })).body.equals(pdf)).toBe(true);
    await post("revoke", { id, reason: "Anulación" }).expect(200);
    expect((await verify()).revoked).toBe(true);
    await create().expect(409);
    const reissue = await post("issue", {
      ...issue,
      previous: id,
      exception: "Reemplazo autorizado",
    }).expect(200);
    expect(reissue.body.code).not.toBe(code);
    expect((await verify()).revoked).toBe(true);
    expect(
      await db.auditLog.count({
        where: { organizationId, action: "certificate.exception" },
      }),
    ).toBe(2);
    await db.organizationMember.update({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      data: { role: "ACCREDITATION_OPERATOR" },
    });
    await client.get(base).set(headers).expect(404);
    await post("download", { id }).expect(404);
  } finally {
    await db.$disconnect();
  }
}, 30000);
