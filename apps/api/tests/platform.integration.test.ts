import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
const destination = url ? new URL(url) : null;
if (
  destination &&
  (destination.hostname !== "127.0.0.1" ||
    destination.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
describe.skipIf(!prisma)("administración global en MariaDB de pruebas", () => {
  const promotedUsers: string[] = [];
  afterAll(async () => {
    if (prisma && promotedUsers.length) {
      await prisma.user.updateMany({
        where: { id: { in: promotedUsers } },
        data: { isSuperAdmin: false },
      });
    }
    await prisma?.$disconnect();
  });
  it("separa el rol global, protege propietarios y aplica configuración y auditoría", async () => {
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const origin = "http://localhost:5173";
    const password = "Clave-ficticia-2026";
    const admin = request.agent(app);
    const owner = request.agent(app);
    const member = request.agent(app);
    const register = async (agent: typeof admin) => {
      const email = `plataforma-${randomUUID()}@example.test`;
      expect(
        (
          await agent.post("/api/auth/register").set("Origin", origin).send({
            name: "Persona ficticia",
            email,
            password,
            confirmPassword: password,
            termsAccepted: true,
            privacyAccepted: true,
            isSuperAdmin: true,
          })
        ).status,
      ).toBe(200);
      const user = await prisma!.user.findUniqueOrThrow({ where: { email } });
      expect(user.isSuperAdmin).toBe(false);
      expect(
        (
          await agent
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ email, password })
        ).status,
      ).toBe(200);
      return user;
    };
    const privileged = await register(admin);
    const ownerUser = await register(owner);
    const memberUser = await register(member);
    expect((await request(app).get("/api/platform/users")).status).toBe(401);
    expect((await owner.get("/api/platform/users")).status).toBe(403);
    promotedUsers.push(privileged.id);
    await prisma!.user.update({
      where: { id: privileged.id },
      data: { isSuperAdmin: true },
    });
    const org = await owner
      .post("/api/organizations")
      .set("Origin", origin)
      .send({ name: "Organización ficticia", slug: `global-${randomUUID()}` });
    expect(org.status).toBe(201);
    const orgId = org.body.organization.id as string;
    expect((await admin.get("/api/platform/organizations")).status).toBe(200);
    const listed = await admin.get("/api/platform/users");
    expect(listed.status).toBe(200);
    expect(typeof listed.body.hasMore).toBe("boolean");
    expect((await admin.get("/api/platform/users?offset=-1")).status).toBe(400);
    expect(JSON.stringify(listed.body)).not.toContain("passwordHash");
    expect(
      (
        await admin
          .patch(`/api/platform/users/${ownerUser.id}/status`)
          .set("Origin", origin)
          .send({ isActive: false })
      ).status,
    ).toBe(409);
    expect(
      (
        await admin
          .patch(`/api/platform/users/${privileged.id}/status`)
          .set("Origin", origin)
          .send({ isActive: false })
      ).status,
    ).toBe(409);
    expect(
      (
        await admin
          .patch(`/api/platform/users/${memberUser.id}/status`)
          .send({ isActive: false })
      ).status,
    ).toBe(403);
    expect(
      (
        await admin
          .patch(`/api/platform/users/${memberUser.id}/status`)
          .set("Origin", origin)
          .send({ isActive: false, isSuperAdmin: true })
      ).status,
    ).toBe(400);
    expect(
      (
        await admin
          .patch(`/api/platform/users/${memberUser.id}/status`)
          .set("Origin", origin)
          .send({ isActive: false })
      ).status,
    ).toBe(204);
    expect((await member.get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await admin
          .patch(`/api/platform/users/${memberUser.id}/status`)
          .set("Origin", origin)
          .send({ isActive: true })
      ).status,
    ).toBe(204);
    expect(
      (
        await admin
          .patch(`/api/platform/organizations/${orgId}/status`)
          .set("Origin", origin)
          .send({ status: "SUSPENDED" })
      ).status,
    ).toBe(204);
    expect((await owner.get(`/api/organizations/${orgId}`)).status).toBe(404);
    expect(
      (
        await admin
          .patch(`/api/platform/organizations/${orgId}/status`)
          .set("Origin", origin)
          .send({ status: "ACTIVE" })
      ).status,
    ).toBe(204);
    expect((await owner.get(`/api/organizations/${orgId}`)).status).toBe(200);
    const initial = await prisma!.platformSetting.findUnique({
      where: { id: "global" },
    });
    try {
      expect(
        (
          await admin
            .put("/api/platform/settings")
            .set("Origin", origin)
            .send({ registrationEnabled: false })
        ).status,
      ).toBe(200);
      const response = await request(app)
        .post("/api/auth/register")
        .set("Origin", origin)
        .send({
          name: "Prueba",
          email: `disabled-${randomUUID()}@example.test`,
          password,
          confirmPassword: password,
          termsAccepted: true,
          privacyAccepted: true,
        });
      expect(response.status).toBe(403);
    } finally {
      await prisma!.platformSetting.upsert({
        where: { id: "global" },
        create: {
          id: "global",
          registrationEnabled: initial?.registrationEnabled ?? true,
        },
        update: { registrationEnabled: initial?.registrationEnabled ?? true },
      });
    }
    const audit = await admin.get("/api/platform/audit");
    expect(audit.status).toBe(200);
    expect(
      audit.body.items.map((item: { action: string }) => item.action),
    ).toEqual(
      expect.arrayContaining([
        "platform.user_suspended",
        "platform.user_reactivated",
        "platform.organization_suspended",
        "platform.organization_reactivated",
        "platform.settings_updated",
      ]),
    );
    const membership = await prisma!.organizationMember.create({
      data: {
        organizationId: orgId,
        userId: memberUser.id,
        role: "COLLABORATOR",
        permissions: [],
      },
    });
    const [transfer, suspend] = await Promise.all([
      owner
        .post(`/api/organizations/${orgId}/team/transfer`)
        .set("Origin", origin)
        .send({ memberId: membership.id, password, confirm: true }),
      admin
        .patch(`/api/platform/users/${memberUser.id}/status`)
        .set("Origin", origin)
        .send({ isActive: false }),
    ]);
    expect(
      [transfer.status, suspend.status].filter((status) => status === 204),
    ).toHaveLength(1);
    expect(
      await prisma!.organizationMember.count({
        where: {
          organizationId: orgId,
          role: "OWNER",
          isActive: true,
          user: { isActive: true },
        },
      }),
    ).toBe(1);
    await prisma!.user.update({
      where: { id: privileged.id },
      data: { isSuperAdmin: false },
    });
    expect((await admin.get("/api/platform/users")).status).toBe(403);
  }, 60000);
});
