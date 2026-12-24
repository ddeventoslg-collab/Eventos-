import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

test("QR: aislamiento, permisos explícitos, validación, estados y auditoría", async () => {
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
    await client.get(admin.replace(a.id, b.id)).set(headers).expect(404);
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

    await client.post(admin).set(headers).send(body).expect(201);
    const row = (await info()).rows[0];
    const status = (status: string) =>
      client
        .post(admin + "/participants/" + row.id + "/status")
        .set(headers)
        .send({ status });
    const base = root.replace("/events", "/qr");
    const url = base + "/" + eventId,
      item = url + "/participants/" + row.id;
    const manage = (operation: string, previous?: string | null) =>
      client.post(item).set(headers).send({ operation, previous });
    const view = async () => (await manage("view").expect(200)).body.pass;
    const scan = async (code: string, path = url) =>
      (
        await client
          .post(path + "/verify")
          .set(headers)
          .send({ code })
          .expect(200)
      ).body;
    await client
      .post(url + "/verify")
      .set("Origin", headers.Origin)
      .expect(401);
    await client
      .post(url + "/verify")
      .set("Cookie", headers.Cookie)
      .send({ code: "bad" })
      .expect(403);
    await manage("generate", null).expect(404);
    expect(
      (await Promise.all([status("CONFIRMED"), status("CONFIRMED")]))
        .map((r) => r.status)
        .sort(),
    ).toEqual([200, 409]);
    const first = await view();
    const panel = root.replace("/events", "/attendance/") + eventId;
    const report = async () =>
      (await client.get(panel).set(headers).expect(200)).body;
    const write = (path: string, params: object) =>
      client
        .post(panel + "/" + path)
        .set(headers)
        .send(params);
    await client.get(panel).expect(401);
    await client.get(panel.replace(a.id, b.id)).set(headers).expect(404);
    const block = { label: "A", start: data.startsAt, end: data.endsAt };
    const plan = { mode: "PAIR", slots: [block], threshold: 80, version: 0 };
    await write("plan", { ...plan, mode: "DAY" }).expect(400);
    await write("plan", {
      ...plan,
      mode: "SESSION",
      slots: [block, block],
    }).expect(400);
    await write("plan", {
      ...plan,
      mode: "SINGLE",
      slots: [{ ...block, start: "2098-01-01T01:00:00Z" }],
    }).expect(200);
    const mark = { direction: "IN", version: 2, slot: 0 };
    await write("manual", {
      ...mark,
      version: 1,
      registrationId: row.id,
    }).expect(409);
    await write("plan", { ...plan, version: 1 }).expect(200);
    const check = (direction: string, code = first.code) =>
      client
        .post(url + "/verify")
        .set(headers)
        .send({ code, mark: { ...mark, direction } })
        .expect(200);
    expect((await check("OUT")).body.status).toBe("NO_ENTRY");
    expect(
      (await Promise.all([check("IN"), check("IN")]))
        .map((r) => r.body.status)
        .sort(),
    ).toEqual(["DUPLICATE", "ENTERED"]);
    expect((await report()).rows[0]).toMatchObject({
      present: true,
      eligible: false,
      percent: 0,
    });
    await write("plan", { ...plan, mode: "SINGLE", version: 2 }).expect(409);
    const leave = () =>
      write("manual", { ...mark, direction: "OUT", registrationId: row.id });
    expect(
      (await Promise.all([leave(), leave()])).map((r) => r.status).sort(),
    ).toEqual([200, 409]);
    expect((await report()).rows[0]).toMatchObject({
      present: false,
      eligible: true,
      percent: 100,
    });
    const fix = {
      slot: 0,
      registrationId: row.id,
      version: 2,
      revision: 2,
      reason: "Lectura de prueba",
      entered: null,
      exited: null,
    };
    await write("correct", { ...fix, reason: "" }).expect(400);
    await write("correct", { ...fix, entered: data.endsAt }).expect(409);
    await write("correct", fix).expect(200);
    await write("correct", fix).expect(409);
    const corrected = (await report()).rows[0];
    expect(corrected.history).toHaveLength(3);
    expect(corrected.attended).toBe(false);
    expect(corrected.history[0]).toMatchObject({
      reason: fix.reason,
      actorId: user.id,
    });
    expect(
      await db.auditLog.count({
        where: {
          organizationId: a.id,
          action: "attendance.CORRECTION.CORRECTED",
          actorId: user.id,
        },
      }),
    ).toBe(1);
    for (const mode of ["SESSION", "DAY", "SINGLE"]) {
      const other = await db.event.create({
        data: {
          organizationId: a.id,
          organizerId: user.id,
          publicSlug: randomUUID(),
          name: mode,
          status: "PUBLISHED",
          startsAt: new Date(data.startsAt),
          endsAt: new Date(data.endsAt),
        },
      });
      const vf = await db.eventForm.create({
        data: {
          organizationId: a.id,
          eventId: other.id,
          title: draft.title,
          draft,
          published: 1,
          versions: {
            create: {
              number: 1,
              revision: 1,
              definition: draft,
            },
          },
        },
        include: { versions: true },
      });
      const registration = await db.registration.create({
        data: {
          organizationId: a.id,
          eventId: other.id,
          versionId: vf.versions[0]!.id,
          name: "Asistente",
          email: "attendance@example.test",
          answers: {},
          consentAt: new Date(),
          consentText: "Prueba",
          status: "CONFIRMED",
        },
      });
      const path = panel.replace(eventId, other.id);
      const slots = ["02", "03"]
        .slice(0, mode === "SINGLE" ? 1 : 2)
        .map((day) => ({
          label: day,
          start: "2022-02-" + day + "T15:00:00Z",
          end: "2022-02-" + day + "T16:00:00Z",
        }));
      await client
        .post(path + "/plan")
        .set(headers)
        .send({ version: 0, mode, threshold: 50, slots })
        .expect(200);
      await client
        .post(path + "/correct")
        .set(headers)
        .send({
          registrationId: registration.id,
          version: 1,
          slot: 0,
          revision: 0,
          entered: slots[0]!.start,
          exited: null,
          reason: "Ingreso verificado",
        })
        .expect(200);
      expect((await client.get(path).set(headers)).body.rows[0]).toMatchObject({
        eligible: true,
        percent: mode === "SINGLE" ? 100 : 50,
      });
      await client
        .post(path + "/plan")
        .set(headers)
        .send({ version: 1, mode, threshold: 80, slots })
        .expect(200);
      expect((await client.get(path).set(headers)).body.rows[0].eligible).toBe(
        mode === "SINGLE",
      );
    }
    expect(typeof first?.code).toBe("string");
    expect(await scan(first.code)).toEqual({
      status: "VALID",
      name: body.name,
    });
    expect(await scan("bad")).toEqual({ status: "INVALID" });
    expect(await scan("EF1-" + "x".repeat(43))).toEqual({
      status: "NOT_FOUND",
    });
    const second = async (org: string) => {
      const r = await db.event.create({
        data: {
          organizationId: org,
          organizerId: user.id,
          publicSlug: randomUUID(),
          name: "Segundo",
          status: "PUBLISHED",
          endsAt: new Date(data.endsAt),
        },
      });
      return base.replace(a.id, org) + "/" + r.id;
    };
    expect(await scan(first.code, await second(a.id))).toEqual({
      status: "OTHER_EVENT",
    });
    expect(await scan(first.code, await second(b.id))).toEqual({
      status: "NOT_FOUND",
    });
    expect(
      (
        await Promise.all([
          manage("regenerate", first.id),
          manage("regenerate", first.id),
        ])
      )
        .map((r) => r.status)
        .sort(),
    ).toEqual([200, 409]);
    expect(await scan(first.code)).toEqual({ status: "REVOKED" });
    expect((await check("IN")).body.status).toBe("REVOKED");
    const renewed = await view();
    await manage("revoke", renewed.id).expect(200);
    expect(await scan(renewed.code)).toEqual({ status: "REVOKED" });
    const batch = (operation: string) =>
      client
        .post(url + "/batch")
        .set(headers)
        .send({ operation });
    expect((await batch("generate")).body.issued).toBe(0);
    await manage("generate", null).expect(200);
    const current = await view();
    expect((await batch("download")).body.passes.length).toBe(1);
    const legacy = await db.registration.create({
      data: {
        organizationId: a.id,
        eventId,
        versionId: publicData.versionId,
        name: "Anterior",
        email: "legacy@example.test",
        answers: {},
        consentAt: new Date(),
        consentText: "Prueba",
        status: "CONFIRMED",
      },
    });
    expect((await batch("generate")).body.issued).toBe(1);
    const legacyCode = (
      await client
        .post(url + "/participants/" + legacy.id)
        .set(headers)
        .send({ operation: "view" })
    ).body.pass.code;
    await client
      .post(admin + "/participants/" + legacy.id + "/status")
      .set(headers)
      .send({ status: "REJECTED" })
      .expect(200);
    expect(await scan(legacyCode)).toEqual({ status: "REJECTED" });
    const where = {
      organizationId_userId: { organizationId: a.id, userId: user.id },
    };
    await db.organizationMember.update({
      where,
      data: { role: "ACCREDITATION_OPERATOR" },
    });
    expect(await scan(current.code)).toEqual({
      status: "VALID",
      name: body.name,
    });
    await write("correct", fix).expect(403);
    await write("plan", plan).expect(403);
    expect((await report()).rows[0].history).toBeUndefined();
    await db.organizationMember.update({
      where,
      data: { permissions: ["organization:read", "qr:scan"] },
    });
    await client
      .post(url + "/verify")
      .set(headers)
      .send({ code: current.code, mark })
      .expect(403);
    await client.get(panel).set(headers).expect(404);
    await db.organizationMember.update({
      where,
      data: { permissions: Prisma.DbNull },
    });
    await manage("view").expect(403);
    await batch("download").expect(403);
    await db.organizationMember.update({ where, data: { role: "ORGANIZER" } });
    await client
      .post(url + "/verify")
      .set(headers)
      .send({ code: current.code })
      .expect(403);
    await db.organizationMember.update({ where, data: { role: "OWNER" } });
    await status("CANCELLED").expect(200);
    expect(await scan(current.code)).toEqual({ status: "CANCELLED" });
    await db.event.update({
      where: { organizationId: a.id, id: eventId },
      data: { status: "COMPLETED" },
    });
    expect(await scan(current.code)).toEqual({ status: "EVENT_CLOSED" });
    await db.event.update({
      where: { organizationId: a.id, id: eventId },
      data: { status: "CANCELLED" },
    });
    expect(await scan(current.code)).toEqual({ status: "EVENT_CANCELLED" });
    expect(
      await db.qrPass.count({
        where: { organizationId: a.id, registrationId: row.id, active: true },
      }),
    ).toBe(0);
    expect(
      await db.auditLog.count({
        where: { organizationId: a.id, action: "qr.verify.VALID" },
      }),
    ).toBe(5);
    // El límite es compartido por las rutas QR de la misma IP.
    let limited = false;
    for (let i = 0; i < 151 && !limited; i++) {
      const response = await client.get(base + "/events").set(headers);
      expect([200, 429]).toContain(response.status);
      limited = response.status === 429;
    }
    expect(limited).toBe(true);
  } finally {
    await db.$disconnect();
  }
}, 30000);
