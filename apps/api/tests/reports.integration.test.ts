import { randomUUID } from "node:crypto";

import { unzipSync, strFromU8 } from "fflate";
import { PDFDocument } from "pdf-lib";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createOneTimeToken } from "../src/security/tokens.js";

test("Reportes reales, filtros, permisos, cálculos y exportaciones", async () => {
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

    const startsAt = new Date("2030-06-02T04:30:00Z");
    const create = (id: string, name: string) =>
      db.event.create({
        data: {
          organizationId: id,
          name,
          organizerId: user.id,
          publicSlug: randomUUID(),
          capacity: 4,
          status: "PUBLISHED",
          startsAt,
          endsAt: new Date("2030-06-03T14:00:00Z"),
        },
      });
    const event = await create(a.id, "Encuentro Uno"),
      other = await create(b.id, "Confidencial"),
      comparison = await create(a.id, "Encuentro Dos");
    const eventId = event.id;
    const ref = { organizationId, eventId };
    const field = randomUUID();
    const form = await db.eventForm.create({
      data: {
        ...ref,
        title: "Inscripción",
        draft: {},
        versions: {
          create: {
            revision: 1,
            number: 1,
            definition: {
              fields: [
                {
                  id: field,
                  label: "Preferencia",
                  type: "select",
                  options: ["A", "B"],
                },
              ],
            },
          },
        },
      },
      include: { versions: true },
    });
    const register = (
      name: string,
      status: "CONFIRMED" | "PENDING" | "REJECTED",
    ) =>
      db.registration.create({
        data: {
          ...ref,
          versionId: form.versions[0]!.id,
          createdAt: startsAt,
          name,
          email: randomUUID() + "@example.test",
          status,
          answers: { [field]: ["A"] },
          consentAt: new Date(),
          consentText: "Prueba",
        },
      });
    const first = await register("=2+3", "CONFIRMED");
    await register("Sin entrada", "CONFIRMED");
    await register("En espera", "PENDING");
    await register("Rechazo", "REJECTED");
    await db.attendancePlan.create({
      data: {
        ...ref,
        mode: "SESSION",
        version: 1,
        threshold: 50,
        slots: [1, 2].map((i) => ({
          label: "Bloque " + i,
          start: "2030-06-02T0" + i + ":00:00Z",
          end: "2030-06-02T0" + (i + 1) + ":00:00Z",
        })),
      },
    });
    for (const [slot, revision, entered] of [
      [0, 1, startsAt],
      [1, 1, startsAt],
      [1, 2, null],
    ] as const)
      await db.attendanceRevision.create({
        data: {
          organizationId,
          registrationId: first.id,
          slot,
          revision,
          entered,
          actorId: user.id,
          source: "MANUAL",
        },
      });
    const t = await db.certificateTemplate.create({
      data: {
        organizationId,
        title: "Prueba",
        series: randomUUID(),
        revision: 1,
        design: {},
      },
    });
    await db.certification.create({
      data: {
        ...ref,
        templateId: t.id,
        kind: "Asistencia",
        threshold: 50,
        hours: 1,
        revision: 1,
      },
    });
    for (const state of ["FAILED", "PENDING", "LOCAL", "ACCEPTED"])
      await db.mailJob.create({
        data: {
          ...ref,
          senderId: randomUUID(),
          actorId: user.id,
          kind: "TEST",
          state,
          scheduled: new Date(Date.now() + 3600000),
          fingerprint: randomUUID(),
          batch: randomUUID(),
        },
      });
    const path = "/api/organizations/" + organizationId + "/reports";
    const get = (q: object = {}) => client.get(path).set(headers).query(q);
    await client.get(path).expect(401);
    await get({ event: other.id }).expect(404);
    await get({
      event: eventId,
      compare: other.id,
      kind: "participantes",
      format: "csv",
    }).expect(404);
    await get({ from: "2030-05-30", to: "2030-05-01" }).expect(400);
    expect(
      (await get({ from: "2030-06-02" }).expect(200)).body.stats,
    ).toHaveLength(0);
    expect(
      (await get({ status: "DRAFT" }).expect(200)).body.stats,
    ).toHaveLength(0);
    expect(
      (await get({ event: eventId, compare: comparison.id }).expect(200)).body
        .stats,
    ).toHaveLength(2);
    const report = (await get({ event: eventId, to: "2030-06-01" }).expect(200))
      .body;
    expect(JSON.stringify(report)).not.toContain(first.email);
    expect(JSON.stringify(report)).not.toContain("Confidencial");
    expect(report.stats[0]).toMatchObject({
      registered: 4,
      confirmed: 2,
      active: 3,
      occupancy: 75,
      attended: 1,
      attendance: 50,
      eligible: 1,
      pending: 1,
      days: { "2030-06-01": 1 },
      policies: [{ kind: "Asistencia", qualified: 1, pending: 1 }],
      issued: 0,
      blocks: [{ count: 1 }, { count: 0 }],
      mail: { ACCEPTED: 1, PENDING: 1, FAILED: 1, LOCAL: 1 },
      answers: [{ answered: 4, total: 4, options: { A: 4 } }],
    });
    expect(report.history).toContainEqual(
      expect.objectContaining({
        date: "2030-06-01",
        values: expect.objectContaining({ registrations: 4, entries: 1 }),
      }),
    );
    const overview = (await get({ summary: "1" }).expect(200)).body;
    expect(overview.options).toEqual([]);
    expect(overview.stats[0].answers).toEqual([]);
    for (const kind of report.allowed) {
      const workbook = await get({ event: eventId, kind, format: "xlsx" })
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const sheet = strFromU8(
        unzipSync(workbook.body)["xl/worksheets/sheet1.xml"]!,
      );
      expect(sheet).toContain("Encuentro Uno");
      expect(sheet).not.toContain("<f>");
      expect(sheet).not.toContain("Confidencial");
      const output = await get({ event: eventId, kind, format: "pdf" }).expect(
        200,
      );
      expect(
        (await PDFDocument.load(output.body)).getPageCount(),
      ).toBeGreaterThan(0);
      const csv = await get({ event: eventId, kind, format: "csv" }).expect(
        200,
      );
      expect(csv.text).toContain("Encuentro Uno");
      expect(csv.text).not.toContain("Encuentro Dos");
      if (kind === "participantes") expect(csv.text).toContain("'=2+3");
    }
    expect(report.allowed).toHaveLength(6);
    expect(
      await db.auditLog.count({
        where: { organizationId, action: { startsWith: "reports.export." } },
      }),
    ).toBe(18);
    const where = {
      organizationId_userId: { organizationId, userId: user.id },
    };
    await db.organizationMember.update({
      where,
      data: {
        role: "COLLABORATOR",
        permissions: ["reports:read", "events:read"],
      },
    });
    await get({ kind: "participantes", format: "csv" }).expect(403);
    const restricted = (await get().expect(200)).body;
    expect(restricted.stats[0]).not.toHaveProperty("registered");
    expect(restricted.allowed).toHaveLength(0);
    await db.organizationMember.update({
      where,
      data: { role: "ACCREDITATION_OPERATOR", permissions: [] },
    });
    await get().expect(404);
  } finally {
    await db.$disconnect();
  }
}, 30000);
