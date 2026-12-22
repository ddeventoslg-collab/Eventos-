import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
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
describe.skipIf(!prisma)("colaboradores en MariaDB de pruebas", () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });
  it("exige identidad verificada, aceptación única, aislamiento y protege al propietario", async () => {
    const app = createApp({ prisma: prisma!, databaseCheck: async () => {} });
    const origin = "http://localhost:5173";
    const password = "Clave-ficticia-2026";
    const owner = request.agent(app);
    const recipient = request.agent(app);
    const other = request.agent(app);
    const createUser = async (agent: typeof owner) => {
      const email = `equipo-${randomUUID()}@example.test`;
      await agent.post("/api/auth/register").set("Origin", origin).send({
        name: "Persona ficticia",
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
    const ownerEmail = await createUser(owner);
    const email = await createUser(recipient);
    await createUser(other);
    const org = await owner
      .post("/api/organizations")
      .set("Origin", origin)
      .send({ name: "Equipo ficticio", slug: `equipo-${randomUUID()}` });
    expect(org.status).toBe(201);
    const base = `/api/organizations/${org.body.organization.id}/team`;
    expect((await other.get(`${base}/members`)).status).toBe(404);
    const invitation = await owner
      .post(`${base}/invitations`)
      .set("Origin", origin)
      .send({
        email,
        role: "COLLABORATOR",
        permissions: ["organization:read"],
      });
    expect(invitation.status).toBe(201);
    const token = invitation.body.token as string;
    expect(
      (
        await other
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token })
      ).status,
    ).toBe(403);
    expect(
      (
        await recipient
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token })
      ).status,
    ).toBe(403);
    await prisma!.user.update({
      where: { email },
      data: { emailVerifiedAt: new Date() },
    });
    const expired = await owner
      .post(`${base}/invitations`)
      .set("Origin", origin)
      .send({ email, role: "COLLABORATOR", permissions: [] });
    await prisma!.invitation.update({
      where: { id: expired.body.invitation.id },
      data: { expiresAt: new Date(0) },
    });
    expect(
      (
        await recipient
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token: expired.body.token })
      ).status,
    ).toBe(403);
    const revoked = await owner
      .post(`${base}/invitations`)
      .set("Origin", origin)
      .send({ email, role: "COLLABORATOR", permissions: [] });
    expect(
      (
        await owner
          .post(`${base}/invitations/${revoked.body.invitation.id}/revoke`)
          .set("Origin", origin)
      ).status,
    ).toBe(204);
    expect(
      (
        await recipient
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token: revoked.body.token })
      ).status,
    ).toBe(403);
    const results = await Promise.all([
      recipient
        .post("/api/invitations/accept")
        .set("Origin", origin)
        .send({ token }),
      recipient
        .post("/api/invitations/accept")
        .set("Origin", origin)
        .send({ token }),
    ]);
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    expect(
      (
        await recipient
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token })
      ).status,
    ).toBe(403);
    expect((await recipient.get(`${base}/members`)).status).toBe(404);
    const members = await owner.get(`${base}/members`);
    expect(members.status).toBe(200);
    expect(members.body.members).toHaveLength(2);
    const ownerMember = members.body.members.find(
      (x: { user: { email: string } }) => x.user.email === ownerEmail,
    );
    expect(
      (
        await owner
          .patch(`${base}/members/${ownerMember.id}`)
          .set("Origin", origin)
          .send({ role: "ADMIN", permissions: [], isActive: false })
      ).status,
    ).toBe(403);
    const member = members.body.members.find(
      (x: { user: { email: string } }) => x.user.email === email,
    );
    expect(
      (
        await owner
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({
            role: "COLLABORATOR",
            permissions: ["organization:read"],
            isActive: false,
          })
      ).status,
    ).toBe(204);
    expect(
      (await recipient.get(`/api/organizations/${org.body.organization.id}`))
        .status,
    ).toBe(404);
    expect(
      (
        await owner
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({
            role: "COLLABORATOR",
            permissions: ["organization:read"],
            isActive: true,
          })
      ).status,
    ).toBe(204);
    expect(
      (await recipient.get(`/api/organizations/${org.body.organization.id}`))
        .status,
    ).toBe(200);
    expect(
      (
        await owner
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({
            role: "ACCREDITATION_OPERATOR",
            permissions: ["organization:read", "qr:scan"],
            isActive: true,
          })
      ).status,
    ).toBe(204);
    expect((await recipient.get(`${base}/members`)).status).toBe(404);
    expect(
      (
        await recipient
          .patch(`/api/organizations/${org.body.organization.id}`)
          .set("Origin", origin)
          .send({ name: "Cambio no autorizado" })
      ).status,
    ).toBe(404);
    expect(
      (
        await owner
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({
            role: "COLLABORATOR",
            permissions: ["organization:read"],
            isActive: true,
          })
      ).status,
    ).toBe(204);
    expect(
      (
        await recipient
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({
            role: "OWNER",
            permissions: ["members:manage"],
            isActive: true,
          })
      ).status,
    ).not.toBe(204);
    expect(
      (
        await owner
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({ role: "COLLABORATOR", permissions: [], isActive: true })
      ).status,
    ).toBe(204);
    expect(
      (await recipient.get(`/api/organizations/${org.body.organization.id}`))
        .status,
    ).toBe(404);
    expect(
      (
        await owner
          .patch(`${base}/members/${member.id}`)
          .set("Origin", origin)
          .send({
            role: "COLLABORATOR",
            permissions: ["organization:read"],
            isActive: true,
          })
      ).status,
    ).toBe(204);
    const audit = await owner.get(`${base}/audit`);
    expect(audit.status).toBe(200);
    expect(
      audit.body.items.map((item: { action: string }) => item.action),
    ).toEqual(
      expect.arrayContaining([
        "invitation.created",
        "invitation.accepted",
        "membership.suspended",
        "membership.reactivated",
        "membership.permissions_changed",
        "authorization.denied",
      ]),
    );
    expect(
      (
        await owner
          .post(`${base}/transfer`)
          .set("Origin", origin)
          .send({ memberId: member.id, password: "incorrecta", confirm: true })
      ).status,
    ).toBe(403);
    const transfer = () =>
      owner
        .post(`${base}/transfer`)
        .set("Origin", origin)
        .send({ memberId: member.id, password, confirm: true });
    const transferred = await Promise.all([transfer(), transfer()]);
    expect(transferred.filter((r) => r.status === 204)).toHaveLength(1);
    expect(
      await prisma!.organizationMember.count({
        where: {
          organizationId: org.body.organization.id,
          role: "OWNER",
          isActive: true,
        },
      }),
    ).toBe(1);
    expect(
      (
        await recipient
          .delete(`${base}/members/${ownerMember.id}`)
          .set("Origin", origin)
      ).status,
    ).toBe(204);
    expect(
      await prisma!.user.findUnique({ where: { email: ownerEmail } }),
    ).not.toBeNull();
  }, 45000);
});
