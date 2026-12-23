import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
const parsed = url ? new URL(url) : null;
if (
  parsed &&
  (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
describe.skipIf(!prisma)("organizaciones en MariaDB aislada", () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });
  it("crea propietario y organizaciones aisladas, valida membresía y permisos", async () => {
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const origin = "http://localhost:5173";
    const password = "Clave-ficticia-2026";
    const first = request.agent(app);
    const second = request.agent(app);
    const login = async (agent: typeof first) => {
      const email = `org-${randomUUID()}@example.test`;
      await agent.post("/api/auth/register").set("Origin", origin).send({
        name: "Usuario ficticio",
        email,
        password,
        confirmPassword: password,
        termsAccepted: true,
        privacyAccepted: true,
      });
      expect(
        (
          await agent
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ email, password })
        ).status,
      ).toBe(200);
      return email;
    };
    const email = await login(first);
    const secondEmail = await login(second);
    expect((await request(app).get("/api/organizations")).status).toBe(401);
    const create = async (name: string) =>
      first
        .post("/api/organizations")
        .set("Origin", origin)
        .send({ name, slug: `org-${randomUUID()}` });
    const one = await create("Organización ficticia A");
    const two = await create("Organización ficticia B");
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    const id = one.body.organization.id as string;
    const owner = await prisma!.organizationMember.findFirst({
      where: { organizationId: id, user: { email } },
    });
    expect(owner?.role).toBe("OWNER");
    const list = await first.get("/api/organizations");
    expect(list.body.organizations.map((x: { id: string }) => x.id)).toEqual(
      expect.arrayContaining([id, two.body.organization.id]),
    );
    expect(
      (await second.get("/api/organizations")).body.organizations,
    ).toHaveLength(0);
    expect((await second.get(`/api/organizations/${id}`)).status).toBe(404);
    expect(
      (
        await second
          .patch(`/api/organizations/${id}`)
          .set("Origin", origin)
          .send({ name: "No autorizado" })
      ).status,
    ).toBe(404);
    expect((await first.get("/api/organizations/id-manipulado")).status).toBe(
      404,
    );
    expect(
      (
        await first
          .patch(`/api/organizations/${id}`)
          .set("Origin", origin)
          .send({ name: "Organización actualizada" })
      ).status,
    ).toBe(200);
    expect(
      (await prisma!.organization.findUniqueOrThrow({ where: { id } })).name,
    ).toBe("Organización actualizada");
    expect(
      (
        await first
          .put(`/api/organizations/${id}/logo`)
          .set("Origin", origin)
          .send({ data: "data:image/png;base64,YWJj" })
      ).status,
    ).toBe(400);
    const png = await sharp({
      create: { width: 2, height: 2, channels: 4, background: "#ff0000" },
    })
      .png()
      .toBuffer();
    expect(
      (
        await first
          .put(`/api/organizations/${id}/logo`)
          .set("Origin", origin)
          .send({ data: `data:image/png;base64,${png.toString("base64")}` })
      ).status,
    ).toBe(204);
    expect(
      (await first.get(`/api/organizations/${id}`)).body.organization.logo,
    ).toMatch(/^data:image\/png;base64,/);
    expect(
      (
        await second
          .put(`/api/organizations/${id}/logo`)
          .set("Origin", origin)
          .send({ data: `data:image/png;base64,${png.toString("base64")}` })
      ).status,
    ).toBe(404);
    const secondUser = await prisma!.user.findUniqueOrThrow({
      where: { email: secondEmail },
    });
    const admin = await prisma!.organizationMember.create({
      data: {
        organizationId: id,
        userId: secondUser.id,
        role: "ADMIN",
        permissions: ["organization:read", "organization:manage"],
      },
    });
    expect(
      (
        await second
          .patch(`/api/organizations/${id}`)
          .set("Origin", origin)
          .send({ name: "Organización actualizada" })
      ).status,
    ).toBe(200);
    await prisma!.organizationMember.update({
      where: { id: admin.id },
      data: { permissions: ["organization:read"] },
    });
    expect(
      (
        await second
          .patch(`/api/organizations/${id}`)
          .set("Origin", origin)
          .send({ name: "No autorizado" })
      ).status,
    ).toBe(404);
    expect(
      (
        await second
          .put(`/api/organizations/${id}/logo`)
          .set("Origin", origin)
          .send({ data: `data:image/png;base64,${png.toString("base64")}` })
      ).status,
    ).toBe(404);
    await prisma!.organizationMember.update({
      where: { id: admin.id },
      data: { isActive: false },
    });
    await prisma!.organizationMember.update({
      where: { id: owner!.id },
      data: { role: "ORGANIZER" },
    });
    expect(
      (
        await first
          .patch(`/api/organizations/${id}`)
          .set("Origin", origin)
          .send({ name: "No autorizado" })
      ).status,
    ).toBe(404);
    await prisma!.organizationMember.update({
      where: { id: owner!.id },
      data: { role: "OWNER" },
    });
    await prisma!.organizationMember.update({
      where: { id: owner!.id },
      data: { isActive: false },
    });
    expect((await first.get(`/api/organizations/${id}`)).status).toBe(404);
    await prisma!.organizationMember.update({
      where: { id: owner!.id },
      data: { isActive: true },
    });
    expect(
      (
        await first
          .post(`/api/organizations/${id}/archive`)
          .set("Origin", origin)
          .send({})
      ).status,
    ).toBe(204);
    expect((await first.get(`/api/organizations/${id}`)).status).toBe(404);
    expect(
      (await first.get("/api/organizations/archived")).body.organizations.map(
        (item: { id: string }) => item.id,
      ),
    ).toContain(id);
    expect(
      (
        await second
          .post(`/api/organizations/${id}/restore`)
          .set("Origin", origin)
          .send({ confirm: true })
      ).status,
    ).toBe(404);
    expect(
      (
        await first
          .post(`/api/organizations/${id}/restore`)
          .set("Origin", origin)
          .send({})
      ).status,
    ).toBe(400);
    expect(
      (
        await first
          .post(`/api/organizations/${id}/restore`)
          .set("Origin", origin)
          .send({ confirm: true })
      ).status,
    ).toBe(204);
    const restored = await prisma!.organization.findUniqueOrThrow({
      where: { id },
    });
    expect(restored.status).toBe("ACTIVE");
    expect(restored.name).toBe("Organización actualizada");
    expect(restored.logo).toMatch(/^data:image\/png;base64,/);
    expect(
      await prisma!.auditLog.count({
        where: { organizationId: id, action: "organization.restored" },
      }),
    ).toBe(1);
    expect(
      (
        await first
          .post(`/api/organizations/${id}/archive`)
          .set("Origin", origin)
          .send({})
      ).status,
    ).toBe(204);
    await prisma!.user.update({
      where: { email: secondEmail },
      data: { isSuperAdmin: true },
    });
    expect(
      (
        await second
          .patch(`/api/platform/organizations/${id}/status`)
          .set("Origin", origin)
          .send({ status: "SUSPENDED" })
      ).status,
    ).toBe(204);
    expect(
      (await first.get("/api/organizations/archived")).body.organizations.map(
        (item: { id: string }) => item.id,
      ),
    ).not.toContain(id);
    expect(
      (
        await first
          .post(`/api/organizations/${id}/restore`)
          .set("Origin", origin)
          .send({ confirm: true })
      ).status,
    ).toBe(404);
  }, 20000);
});
