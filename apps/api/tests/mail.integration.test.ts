import { randomUUID } from "node:crypto";
import { defaultLayout, triggers } from "../src/modules/mailDesign.js";
import { processOne } from "../src/services/mailWorker.js";
import { automatic, reschedule } from "../src/services/mailSchedule.js";
import { ProviderError, seal, unseal } from "../src/services/mailProviders.js";
import { PDFDocument } from "pdf-lib";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

test("Comunicaciones, automatizaciones, adjuntos y recuperación de cola", async () => {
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
        status: "PUBLISHED",
        startsAt: new Date("2022-02-02"),
        endsAt: new Date("2099-02-03"),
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
        status: "PENDING",
      },
    });
    const base = "/api/organizations/" + a.id + "/mail",
      other = base.replace(a.id, b.id);
    const post = (body: object, path = base) =>
      client.post(path).set(headers).send(body);
    await client.get(base).expect(401);
    for (const iss of [undefined, "https://example.test"]) {
      await post({
        action: "callback",
        iss,
        code: "demo",
        state: "demo",
      }).expect(400);
    }
    await client
      .post(base)
      .set("Cookie", headers.Cookie)
      .send({ action: "local" })
      .expect(403);
    const sender = (await post({ action: "local" }).expect(200)).body.id;
    await post({ action: "sender", eventId, id: sender }, other).expect(404);
    await post({ action: "sender", eventId, id: sender }).expect(200);
    await client
      .get(other + "/event/" + eventId)
      .set(headers)
      .expect(404);
    const encrypted = seal("valor temporal", a.id);
    expect(unseal(encrypted, a.id)).toBe("valor temporal");
    expect(() => unseal(encrypted, b.id)).toThrow();
    expect(
      (await client.get(base).set(headers)).body.accounts[0],
    ).not.toHaveProperty("smtpConfigEncrypted");
    const rule = (kind: string) =>
      post({
        action: "rule",
        kind,
        eventId,
        minutes: 30,
        enabled: true,
        templateId: null,
      }).expect(200);
    for (const k of triggers) await rule(k);
    const ref = { organizationId, eventId };
    const jobs = () => db.mailJob.findMany({ where: ref });
    const get = async (kind: string) =>
      (await jobs()).find((j) => j.kind === kind)!;
    const run = () => processOne(db, a.id);
    await client
      .post(
        base.replace("/mail", "/registrations/") +
          eventId +
          "/participants/" +
          reg.id +
          "/status",
      )
      .set(headers)
      .send({ status: "CONFIRMED" })
      .expect(200);
    await db.$transaction((tx) =>
      automatic(tx, a.id, eventId, ["CONFIRMED", "QR"], reg.id),
    );
    expect((await jobs()).length).toBe(3);
    await db.$disconnect();
    await Promise.all([run(), run(), run()]);
    const qr = await get("QR");
    expect(qr.state).toBe("LOCAL");
    expect(qr.attempts).toBe(1);
    const mime = Buffer.from(qr.localMime!).toString();
    expect(mime).toContain("To: private@example.test");
    expect(mime).toContain("entrada.png");
    expect(mime).toContain("iVBOR");
    await client
      .get(other + "/local/" + qr.id)
      .set(headers)
      .expect(404);
    const cert = base.replace("/mail", "/certificates/");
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
    const t = (
      await post(
        { title: "Certificado", revision: 0, design },
        cert + "template",
      ).expect(200)
    ).body.id;
    await post(
      {
        kind: "Participación",
        threshold: 0,
        hours: 2,
        eventId,
        revision: 0,
        templateId: t,
      },
      cert + "policy",
    ).expect(200);
    const issued = (
      await post(
        {
          eventId,
          kind: "Participación",
          revision: 1,
          registrationId: reg.id,
          preview: false,
        },
        cert + "issue",
      ).expect(200)
    ).body;
    await run();
    const pdf = Buffer.from((await get("CERTIFICATE")).localMime!).toString();
    expect(pdf).toContain("certificado.pdf");
    const original = await db.certificate.findFirstOrThrow({
      where: { organizationId, id: issued.id },
      select: { pdf: true },
    });
    expect(pdf.replace(/\s/g, "")).toContain(
      Buffer.from(original.pdf).toString("base64"),
    );
    const layout = defaultLayout("CONFIRMED");
    layout.subject = "Invitación para {{nombre}}";
    layout.body = "Bienvenido {{nombre}} a {{evento}}";
    const draft = {
      action: "template",
      revision: 0,
      title: "Aviso",
      design: layout,
    };
    await post({
      ...draft,
      design: { ...layout, attachment: "data:application/pdf;base64,YmFk" },
    }).expect(400);
    const example = await PDFDocument.create();
    example.addPage();
    layout.attachment =
      "data:application/pdf;base64," +
      Buffer.from(await example.save()).toString("base64");
    const templateId = (await post(draft).expect(200)).body.id;
    const batch = randomUUID();
    const requestBody = {
      action: "send",
      kind: "MANUAL",
      templateId,
      eventId,
      batch,
      ids: [reg.id],
      promotional: false,
      scheduled: null,
    };
    await post({ ...requestBody, promotional: true }).expect(400);
    expect(
      (await Promise.all([post(requestBody), post(requestBody)]))
        .map((r) => r.status)
        .sort(),
    ).toEqual([200, 409]);
    await processOne(db, a.id, undefined, async () => {
      throw new ProviderError("TEMP");
    });
    const retry = await get("MANUAL");
    expect(retry.state).toBe("PENDING");
    expect(+retry.scheduled).toBeGreaterThan(Date.now());
    await db.mailJob.updateMany({
      where: { organizationId, id: retry.id },
      data: { scheduled: new Date() },
    });
    await run();
    const sent = await get("MANUAL");
    expect(sent.attempts).toBe(2);
    expect(Buffer.from(sent.localMime!).toString()).toContain(
      "Bienvenido Prueba Local",
    );
    const future = {
      ...requestBody,
      batch: randomUUID(),
      scheduled: new Date(Date.now() + 3600000).toISOString(),
    };
    await post(future).expect(200);
    await post({ action: "disconnect", id: sender }).expect(200);
    const paused = (await jobs()).find((j) => j.batch === future.batch)!;
    expect(paused.state).toBe("PAUSED");
    await post({ action: "cancel", id: paused.id }).expect(200);
    await post({ action: "local" }).expect(200);
    const second = await db.registration.create({
      data: {
        organizationId,
        eventId,
        versionId: reg.versionId,
        name: "Segunda Persona",
        email: "second@example.test",
        answers: {},
        consentAt: new Date(),
        consentText: "Acepto",
        status: "CONFIRMED",
      },
    });
    const group = randomUUID();
    await post({
      ...requestBody,
      batch: group,
      ids: [reg.id, second.id],
    }).expect(200);
    await run();
    await run();
    const copies = (await jobs()).filter((j) => j.batch === group);
    expect(copies).toHaveLength(2);
    for (const row of copies) {
      const [person, otherPerson] =
        row.registrationId === reg.id ? [reg, second] : [second, reg];
      const content = Buffer.from(row.localMime!).toString();
      expect(content).toContain("To: " + person.email);
      expect(content).toContain(person.name);
      expect(content).not.toContain(otherPerson.email);
    }
    const promoToken = randomUUID();
    await db.registration.updateMany({
      where: { organizationId, id: reg.id },
      data: { promoAt: new Date(), promoToken },
    });
    const promo = { ...requestBody, batch: randomUUID(), promotional: true };
    await post(promo).expect(200);
    await client
      .post("/api/unsubscribe")
      .send({ token: promoToken })
      .expect(200);
    await run();
    expect((await jobs()).find((j) => j.batch === promo.batch)?.state).toBe(
      "CANCELLED",
    );
    const updateEvent = async (data: {
      startsAt?: Date;
      endsAt?: Date;
      status?: "CANCELLED";
    }) =>
      db.$transaction(async (tx) => {
        await tx.event.update({ where: { organizationId, id: eventId }, data });
        await reschedule(tx, organizationId, eventId);
      });
    await updateEvent({ startsAt: new Date(Date.now() + 600000) });
    await db.$transaction((tx) =>
      automatic(tx, organizationId, eventId, ["CHANGED"]),
    );
    for (let i = 0; i < 4; i++) await run();
    for (const kind of ["REMINDER", "CHANGED"]) {
      expect(
        (await jobs()).filter((j) => j.kind === kind && j.state === "LOCAL"),
      ).toHaveLength(2);
    }
    await updateEvent({
      startsAt: new Date(Date.now() - 86400000),
      endsAt: new Date(Date.now() - 3600000),
    });
    await run();
    expect(
      (await jobs()).some((j) => j.kind === "THANKS" && j.state === "LOCAL"),
    ).toBe(true);
    for (const [status, kind] of [
      ["PENDING", "RECEIVED"],
      ["REJECTED", "REJECTED"],
    ] as const) {
      await db.registration.update({
        where: { organizationId, id: second.id },
        data: { status },
      });
      await db.$transaction((tx) =>
        automatic(tx, organizationId, eventId, [kind], second.id),
      );
      await run();
      expect((await get(kind)).state).toBe("LOCAL");
    }
    await updateEvent({ status: "CANCELLED" });
    await db.$transaction((tx) =>
      automatic(tx, organizationId, eventId, ["CANCELLED"]),
    );
    await run();
    expect((await get("CANCELLED")).state).toBe("LOCAL");
    await db.organizationMember.update({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      data: { role: "ACCREDITATION_OPERATOR" },
    });
    await client.get(base).set(headers).expect(404);
  } finally {
    await db.$disconnect();
  }
}, 30000);
