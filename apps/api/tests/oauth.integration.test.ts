import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { OidcAdapter, OidcIdentity } from "../src/services/oidc.js";
import { createTransactionalMail } from "../src/services/transactionalMail.js";
import { env } from "../src/config/env.js";

const testUrl = process.env.EVENTFLOW_TEST_DATABASE_URL;
const dest = testUrl ? new URL(testUrl) : null;
if (
  dest &&
  (dest.hostname !== "127.0.0.1" || dest.pathname !== "/eventflow_qr_test")
)
  throw new Error("Base de pruebas no autorizada.");
const prisma = testUrl
  ? new PrismaClient({ datasources: { db: { url: testUrl } } })
  : null;
describe.skipIf(!prisma)("OAuth con proveedores simulados y MariaDB", () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });
  it("protege estado, registro, vinculación y último método de acceso", async () => {
    const responses = new Map<string, OidcIdentity>();
    const used = new Set<string>();
    const adapter: OidcAdapter = {
      configured: () => true,
      async authorizationUrl(provider, attempt) {
        return `https://proveedor.example.test/${provider}?state=${attempt.state}`;
      },
      async exchange(provider, callback, attempt) {
        if (
          callback.searchParams.get("state") !== attempt.state ||
          !attempt.nonce ||
          !attempt.verifier ||
          callback.pathname !== `/api/auth/${provider}/callback` ||
          callback.origin !==
            new URL(
              provider === "google"
                ? env.GOOGLE_REDIRECT_URI
                : env.MICROSOFT_REDIRECT_URI,
            ).origin
        )
          throw new Error("INVALID");
        const code = callback.searchParams.get("code") || "";
        if (used.has(code) || !responses.has(code))
          throw new Error("INVALID_CODE");
        used.add(code);
        return responses.get(code)!;
      },
    };
    const mail = createTransactionalMail(prisma!);
    const app = createApp({
      prisma: prisma!,
      oidcAdapter: adapter,
      mailer: mail,
      databaseCheck: async () => {},
    });
    const origin = "http://localhost:5173";
    const agent = request.agent(app);
    const attacker = request.agent(app);
    const email = `oauth-${randomUUID()}@example.test`;
    const subject = `subject-${randomUUID()}`;
    const begin = async (
      who: typeof agent,
      provider: "google" | "microsoft",
      link = false,
      consent = true,
    ) => {
      const result = await who
        .post(`/api/auth/${provider}/${link ? "link" : "start"}`)
        .set("Origin", origin)
        .send({ termsAccepted: consent, privacyAccepted: consent });
      expect(result.status).toBe(200);
      return new URL(result.body.url).searchParams.get("state")!;
    };
    const cancelledState = await begin(attacker, "google");
    expect(
      (
        await attacker
          .get("/api/auth/google/callback")
          .query({ state: cancelledState, error: "access_denied" })
      ).headers.location,
    ).toContain("oauth=cancelado");
    const finish = (
      who: typeof agent,
      provider: string,
      state: string,
      code: string,
    ) => who.get(`/api/auth/${provider}/callback`).query({ state, code });
    responses.set("first", {
      subject,
      email,
      emailVerified: true,
      emailAuthoritative: true,
      name: "Persona ficticia",
    });
    const state = await begin(agent, "google");
    expect((await finish(attacker, "google", state, "first")).status).toBe(400);
    expect((await finish(agent, "google", `${state}x`, "first")).status).toBe(
      400,
    );
    expect((await finish(agent, "google", state, "first")).status).toBe(302);
    expect((await finish(agent, "google", state, "first")).status).toBe(400);
    const user = await prisma!.user.findUniqueOrThrow({ where: { email } });
    expect(user.isSuperAdmin).toBe(false);
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(
      await prisma!.organizationMember.count({ where: { userId: user.id } }),
    ).toBe(0);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    const unverifiedEmail = `no-verificado-${randomUUID()}@example.test`;
    responses.set("unverified", {
      subject: `g-${randomUUID()}`,
      email: unverifiedEmail,
      emailVerified: false,
      emailAuthoritative: false,
      name: null,
    });
    const unverifiedState = await begin(attacker, "google");
    expect(
      (await finish(attacker, "google", unverifiedState, "unverified")).headers
        .location,
    ).toContain("oauth=error");
    expect(
      await prisma!.user.findUnique({ where: { email: unverifiedEmail } }),
    ).toBeNull();
    const noConsentEmail = `sin-consentimiento-${randomUUID()}@example.test`;
    responses.set("no-consent", {
      subject: `g-${randomUUID()}`,
      email: noConsentEmail,
      emailVerified: true,
      emailAuthoritative: true,
      name: null,
    });
    const noConsentState = await begin(attacker, "google", false, false);
    expect(
      (await finish(attacker, "google", noConsentState, "no-consent")).headers
        .location,
    ).toContain("oauth=error");
    expect(
      await prisma!.user.findUnique({ where: { email: noConsentEmail } }),
    ).toBeNull();
    const loginState = await begin(agent, "google", false, false);
    responses.set("again", {
      subject,
      email,
      emailVerified: true,
      emailAuthoritative: true,
      name: "Persona ficticia",
    });
    expect((await finish(agent, "google", loginState, "again")).status).toBe(
      302,
    );
    expect(await prisma!.user.count({ where: { email } })).toBe(1);
    responses.set("wrong", {
      subject: `ms-${randomUUID()}`,
      email,
      emailVerified: false,
      emailAuthoritative: false,
      name: null,
    });
    const wrongState = await begin(attacker, "microsoft");
    const wrong = await finish(attacker, "microsoft", wrongState, "wrong");
    expect(wrong.headers.location).toContain("confirmar-registro");
    const wrongLink = mail
      .localMessages()
      .filter((item) => item.to === email)
      .at(-1)?.link;
    expect(wrongLink).toBeTruthy();
    const wrongToken = new URL(wrongLink!).hash.slice(1);
    expect(
      (
        await attacker
          .post("/api/auth/oauth/complete")
          .set("Origin", origin)
          .send({ token: wrongToken })
      ).status,
    ).toBe(400);
    expect(
      await prisma!.authIdentity.count({
        where: { userId: user.id, provider: "MICROSOFT" },
      }),
    ).toBe(0);
    const stateLink = await begin(agent, "microsoft", true);
    responses.set("link", {
      subject: `ms-${randomUUID()}`,
      email,
      emailVerified: false,
      emailAuthoritative: false,
      name: null,
    });
    const linked = await finish(agent, "microsoft", stateLink, "link");
    expect(linked.headers.location).toContain("oauth=vinculado");
    expect(
      (await agent.get("/api/auth/oauth/identities")).body.identities,
    ).toHaveLength(2);
    expect(
      (
        await agent
          .post("/api/auth/google/unlink")
          .set("Origin", origin)
          .send({})
      ).status,
    ).toBe(204);
    expect(
      (
        await agent
          .post("/api/auth/microsoft/unlink")
          .set("Origin", origin)
          .send({})
      ).status,
    ).toBe(409);
    const session = await prisma!.session.findFirstOrThrow({
      where: { userId: user.id, revokedAt: null },
    });
    await prisma!.session.update({
      where: { id: session.id },
      data: { createdAt: new Date(Date.now() - 10 * 60_000) },
    });
    expect(
      (await agent.post("/api/auth/google/link").set("Origin", origin).send({}))
        .status,
    ).toBe(403);
    await prisma!.user.update({
      where: { id: user.id },
      data: { isActive: false },
    });
    const suspended = await begin(attacker, "microsoft", false, false);
    responses.set("suspended", {
      subject: responses.get("link")!.subject,
      email,
      emailVerified: false,
      emailAuthoritative: false,
      name: null,
    });
    expect(
      (await finish(attacker, "microsoft", suspended, "suspended")).headers
        .location,
    ).toContain("oauth=error");
    await prisma!.user.update({
      where: { id: user.id },
      data: { isActive: true },
    });
    const initial = await prisma!.platformSetting.findUnique({
      where: { id: "global" },
    });
    try {
      await prisma!.platformSetting.upsert({
        where: { id: "global" },
        create: { id: "global", registrationEnabled: false },
        update: { registrationEnabled: false },
      });
      const closedState = await begin(attacker, "google");
      const closedEmail = `cerrado-${randomUUID()}@example.test`;
      responses.set("closed", {
        subject: `closed-${randomUUID()}`,
        email: closedEmail,
        emailVerified: true,
        emailAuthoritative: true,
        name: null,
      });
      expect(
        (await finish(attacker, "google", closedState, "closed")).headers
          .location,
      ).toContain("oauth=error");
      expect(
        await prisma!.user.findUnique({ where: { email: closedEmail } }),
      ).toBeNull();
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
    const actions = await prisma!.auditLog.findMany({
      where: { actorId: user.id },
      select: { action: true },
    });
    expect(actions.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        "auth.oauth_login",
        "auth.oauth_linked",
        "auth.oauth_unlinked",
      ]),
    );
  }, 45000);
  it("vincula una cuenta tradicional sin alterar sus organizaciones y mantiene sin verificar el correo Microsoft", async () => {
    const identities = new Map<string, OidcIdentity>();
    const adapter: OidcAdapter = {
      configured: () => true,
      async authorizationUrl(provider, attempt) {
        return `https://proveedor.example.test/${provider}?state=${attempt.state}`;
      },
      async exchange(_provider, callback) {
        const identity = identities.get(
          callback.searchParams.get("code") || "",
        );
        if (!identity) throw new Error("INVALID");
        return identity;
      },
    };
    const mail = createTransactionalMail(prisma!);
    const app = createApp({
      prisma: prisma!,
      oidcAdapter: adapter,
      mailer: mail,
      databaseCheck: async () => {},
    });
    const owner = request.agent(app);
    const outsider = request.agent(app);
    const origin = "http://localhost:5173";
    const email = `local-oauth-${randomUUID()}@example.test`;
    const password = "Clave-ficticia-2026";
    await owner.post("/api/auth/register").set("Origin", origin).send({
      name: "Propietario ficticio",
      email,
      password,
      confirmPassword: password,
      termsAccepted: true,
      privacyAccepted: true,
    });
    expect(
      (
        await owner
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
    ).toBe(200);
    const user = await prisma!.user.findUniqueOrThrow({ where: { email } });
    const org = await owner
      .post("/api/organizations")
      .set("Origin", origin)
      .send({ name: "Organización ficticia", slug: `oauth-${randomUUID()}` });
    expect(org.status).toBe(201);
    const collision = {
      subject: `colision-${randomUUID()}`,
      email,
      emailVerified: true,
      emailAuthoritative: true,
      name: "Propietario",
    };
    identities.set("google-collision", collision);
    const loginStart = await outsider
      .post("/api/auth/google/start")
      .set("Origin", origin)
      .send({});
    const loginState = new URL(loginStart.body.url).searchParams.get("state");
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const rejectedLogin = await outsider
        .get("/api/auth/google/callback")
        .query({ state: loginState, code: "google-collision" });
      expect(rejectedLogin.headers.location).toContain("oauth=error");
      expect(diagnostic).toHaveBeenCalledWith("[OAuth] callback fallido", {
        provider: "google",
        stage: "persistence",
        category: "denied",
        reason: "consent_missing",
      });
    } finally {
      diagnostic.mockRestore();
    }
    const collisionStart = await outsider
      .post("/api/auth/google/start")
      .set("Origin", origin)
      .send({ termsAccepted: true, privacyAccepted: true });
    const collisionState = new URL(collisionStart.body.url).searchParams.get(
      "state",
    );
    const duplicateDiagnostic = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      expect(
        (
          await outsider
            .get("/api/auth/google/callback")
            .query({ state: collisionState, code: "google-collision" })
        ).headers.location,
      ).toContain("oauth=error");
      expect(duplicateDiagnostic).toHaveBeenCalledWith(
        "[OAuth] callback fallido",
        {
          provider: "google",
          stage: "persistence",
          category: "denied",
          reason: "email_in_use",
        },
      );
    } finally {
      duplicateDiagnostic.mockRestore();
    }
    expect(
      await prisma!.authIdentity.count({
        where: { userId: user.id, provider: "GOOGLE" },
      }),
    ).toBe(0);
    identities.set("owner-link", {
      subject: `vinculado-${randomUUID()}`,
      email,
      emailVerified: true,
      emailAuthoritative: true,
      name: "Propietario",
    });
    const start = await owner
      .post("/api/auth/google/link")
      .set("Origin", origin)
      .send({});
    const state = new URL(start.body.url).searchParams.get("state");
    expect(
      (
        await owner
          .get("/api/auth/google/callback")
          .query({ state, code: "owner-link" })
      ).headers.location,
    ).toContain("oauth=vinculado");
    expect(
      await prisma!.authIdentity.count({
        where: { userId: user.id, provider: "GOOGLE" },
      }),
    ).toBe(1);
    expect(
      (await owner.post("/api/auth/logout").set("Origin", origin).send({}))
        .status,
    ).toBe(204);
    const linkedLogin = await owner
      .post("/api/auth/google/start")
      .set("Origin", origin)
      .send({});
    const linkedState = new URL(linkedLogin.body.url).searchParams.get("state");
    expect(
      (
        await owner
          .get("/api/auth/google/callback")
          .query({ state: linkedState, code: "owner-link" })
      ).headers.location,
    ).toContain("/app");
    expect((await owner.get("/api/auth/me")).body.user.id).toBe(user.id);
    expect(await prisma!.user.count({ where: { email } })).toBe(1);
    expect(
      await prisma!.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: org.body.organization.id,
            userId: user.id,
          },
        },
      }),
    ).toMatchObject({ role: "OWNER", isActive: true });
    expect(
      (await prisma!.user.findUniqueOrThrow({ where: { id: user.id } }))
        .isSuperAdmin,
    ).toBe(false);
    expect(
      (
        await owner
          .post("/api/auth/google/unlink")
          .set("Origin", origin)
          .send({})
      ).status,
    ).toBe(204);
    const msEmail = `ms-${randomUUID()}@example.test`;
    identities.set("ms-new", {
      subject: `tenant:${randomUUID()}`,
      email: msEmail,
      emailVerified: false,
      emailAuthoritative: false,
      name: "Cuenta Microsoft ficticia",
    });
    const msStart = await outsider
      .post("/api/auth/microsoft/start")
      .set("Origin", origin)
      .send({ termsAccepted: true, privacyAccepted: true });
    const msState = new URL(msStart.body.url).searchParams.get("state");
    expect(
      (
        await outsider
          .get("/api/auth/microsoft/callback")
          .query({ state: msState, code: "ms-new" })
      ).headers.location,
    ).toContain("confirmar-registro");
    expect(
      await prisma!.user.findUnique({ where: { email: msEmail } }),
    ).toBeNull();
    const invitation = await owner
      .post(`/api/organizations/${org.body.organization.id}/team/invitations`)
      .set("Origin", origin)
      .send({
        email: msEmail,
        role: "COLLABORATOR",
        permissions: ["organization:read"],
      });
    expect(invitation.status).toBe(201);
    expect(
      (
        await outsider
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token: invitation.body.token })
      ).status,
    ).toBe(401);
    const msLink = mail
      .localMessages()
      .find(
        (item) => item.to === msEmail && item.subject.includes("Verifica"),
      )?.link;
    expect(msLink).toBeTruthy();
    const msToken = new URL(msLink!).hash.slice(1);
    expect(
      (
        await owner
          .post("/api/auth/oauth/complete")
          .set("Origin", origin)
          .send({ token: msToken })
      ).status,
    ).toBe(400);
    expect(
      (
        await outsider
          .post("/api/auth/oauth/complete")
          .set("Origin", origin)
          .send({ token: msToken })
      ).status,
    ).toBe(200);
    expect(
      (
        await outsider
          .post("/api/auth/oauth/complete")
          .set("Origin", origin)
          .send({ token: msToken })
      ).status,
    ).toBe(400);
    const msUser = await prisma!.user.findUniqueOrThrow({
      where: { email: msEmail },
    });
    expect(msUser.emailVerifiedAt).not.toBeNull();
    expect(
      (
        await outsider
          .post("/api/invitations/accept")
          .set("Origin", origin)
          .send({ token: invitation.body.token })
      ).status,
    ).toBe(204);
    const thirdParty = request.agent(app);
    const thirdEmail = `google-externo-${randomUUID()}@example.test`;
    identities.set("third-party", {
      subject: `externo-${randomUUID()}`,
      email: thirdEmail,
      emailVerified: true,
      emailAuthoritative: false,
      name: null,
    });
    const thirdStart = await thirdParty
      .post("/api/auth/google/start")
      .set("Origin", origin)
      .send({ termsAccepted: true, privacyAccepted: true });
    const thirdState = new URL(thirdStart.body.url).searchParams.get("state");
    expect(
      (
        await thirdParty
          .get("/api/auth/google/callback")
          .query({ state: thirdState, code: "third-party" })
      ).headers.location,
    ).toContain("confirmar-registro");
    expect(
      await prisma!.user.findUnique({ where: { email: thirdEmail } }),
    ).toBeNull();
    const thirdLink = mail
      .localMessages()
      .find((item) => item.to === thirdEmail)?.link;
    expect(thirdLink).toBeTruthy();
    expect(
      (
        await thirdParty
          .post("/api/auth/oauth/complete")
          .set("Origin", origin)
          .send({ token: new URL(thirdLink!).hash.slice(1) })
      ).status,
    ).toBe(200);
    const thirdUser = await prisma!.user.findUniqueOrThrow({
      where: { email: thirdEmail },
      include: { identities: true },
    });
    expect(thirdUser.emailVerifiedAt).not.toBeNull();
    expect(thirdUser.identities[0]?.provider).toBe("GOOGLE");
  }, 30000);
});
