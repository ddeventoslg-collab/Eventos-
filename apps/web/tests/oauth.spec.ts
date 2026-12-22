import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import express from "express";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { createApp } from "../../api/src/app";
import type { OidcAdapter } from "../../api/src/services/oidc";

test("registro y vinculación desde Chrome con proveedores simulados", async ({
  page,
}) => {
  test.setTimeout(60000);
  const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
  test.skip(!url, "Requiere MariaDB de pruebas.");
  const dest = new URL(url!);
  if (dest.hostname !== "127.0.0.1" || dest.pathname !== "/eventflow_qr_test")
    throw new Error("Base de pruebas no autorizada.");
  const prisma = new PrismaClient({ datasources: { db: { url: url! } } });
  const email = `oauth-browser-${randomUUID()}@example.test`;
  const msEmail = `ms-browser-${randomUUID()}@example.test`;
  let base = "";
  const adapter: OidcAdapter = {
    configured: () => true,
    async authorizationUrl(provider, attempt) {
      return `${base}/mock-provider?provider=${provider}&state=${attempt.state}`;
    },
    async exchange(provider) {
      return {
        subject: `${provider}-${provider === "microsoft" ? msEmail : email}`,
        email: provider === "microsoft" ? msEmail : email,
        emailVerified: provider === "google",
        emailAuthoritative: provider === "google",
        name: "Persona ficticia",
      };
    },
  };
  const wrapper = express();
  wrapper.get("/mock-provider", (req, res) => {
    const provider =
      req.query.provider === "microsoft" ? "microsoft" : "google";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    res.redirect(
      `/api/auth/${provider}/callback?state=${encodeURIComponent(state)}&code=simulado`,
    );
  });
  wrapper.use(
    createApp({ prisma, oidcAdapter: adapter, databaseCheck: async () => {} }),
  );
  let server: Server | undefined;
  try {
    server = await new Promise<Server>((resolve) => {
      const instance = wrapper.listen(0, "localhost", () => resolve(instance));
    });
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Servidor simulado no disponible.");
    base = `http://localhost:${address.port}`;
    for (const path of [
      "oauth/providers",
      "google/start",
      "microsoft/link",
      "microsoft/unlink",
      "microsoft/start",
      "oauth/complete",
    ]) {
      await page.route(`**/api/auth/${path}`, (route) =>
        route.continue({ url: `${base}/api/auth/${path}` }),
      );
    }
    await page.goto("/registro");
    await page.getByLabel("Acepto los términos y condiciones.").check();
    await page.getByLabel("Acepto el tratamiento de datos.").check();
    await page.getByRole("button", { name: "Continuar con Google" }).click();
    await expect(page).toHaveURL(/organizaciones\/nueva/);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.isSuperAdmin).toBe(false);
    await page.goto("/app/perfil");
    await page.getByRole("button", { name: "Vincular Microsoft" }).click();
    await expect(page.getByText("Proveedor vinculado.")).toBeVisible();
    await expect(page.getByText("Microsoft · Vinculado (1)")).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Desvincular Microsoft" }).click();
    await expect(page.getByText("Proveedor desvinculado.")).toBeVisible();
    await page.getByRole("button", { name: "Menú de perfil" }).click();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.route("**/api/dev/mailbox", (route) =>
      route.continue({ url: `${base}/api/dev/mailbox` }),
    );
    await page.goto("/registro");
    await page.getByLabel("Acepto los términos y condiciones.").check();
    await page.getByLabel("Acepto el tratamiento de datos.").check();
    await page.getByRole("button", { name: "Continuar con Microsoft" }).click();
    await expect(page).toHaveURL(/confirmar-registro/);
    expect(
      await prisma.user.findUnique({ where: { email: msEmail } }),
    ).toBeNull();
    await page
      .getByRole("link", { name: "Abrir buzón local de pruebas" })
      .click();
    const mail = page
      .locator("section")
      .filter({ hasText: msEmail })
      .filter({ hasText: "Verifica tu correo" })
      .first();
    await mail.getByRole("link", { name: "Abrir enlace de prueba" }).click();
    await page.getByRole("button", { name: "Confirmar registro" }).click();
    await expect(page).toHaveURL(/organizaciones\/nueva/);
    const msUser = await prisma.user.findUniqueOrThrow({
      where: { email: msEmail },
      include: { identities: true },
    });
    expect(msUser.emailVerifiedAt).not.toBeNull();
    expect(msUser.identities[0]?.provider).toBe("MICROSOFT");
  } finally {
    if (server)
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    await prisma.$disconnect();
  }
});

test("cuenta con contraseña vincula Google explícitamente y accede sin duplicarse", async ({
  page,
}) => {
  test.setTimeout(60000);
  const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
  test.skip(!url, "Requiere MariaDB de pruebas.");
  const dest = new URL(url!);
  if (dest.hostname !== "127.0.0.1" || dest.pathname !== "/eventflow_qr_test")
    throw new Error("Base de pruebas no autorizada.");
  const prisma = new PrismaClient({ datasources: { db: { url: url! } } });
  const email = `local-google-${randomUUID()}@example.test`;
  const subject = `google-${randomUUID()}`;
  let base = "";
  const adapter: OidcAdapter = {
    configured: () => true,
    authorizationUrl: async (_provider, attempt) =>
      `${base}/mock-provider?state=${attempt.state}`,
    exchange: async () => ({
      subject,
      email,
      emailVerified: true,
      emailAuthoritative: true,
      name: "Persona ficticia",
    }),
  };
  const wrapper = express();
  wrapper.get("/mock-provider", (req, res) => {
    const state = typeof req.query.state === "string" ? req.query.state : "";
    res.redirect(
      `/api/auth/google/callback?state=${encodeURIComponent(state)}&code=simulado`,
    );
  });
  wrapper.use(
    createApp({ prisma, oidcAdapter: adapter, databaseCheck: async () => {} }),
  );
  let server: Server | undefined;
  try {
    server = await new Promise<Server>((resolve) => {
      const instance = wrapper.listen(0, "localhost", () => resolve(instance));
    });
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Servidor simulado no disponible.");
    base = `http://localhost:${address.port}`;
    for (const path of ["oauth/providers", "google/start", "google/link"]) {
      await page.route(`**/api/auth/${path}`, (route) =>
        route.continue({ url: `${base}/api/auth/${path}` }),
      );
    }
    await page.goto("/registro");
    await page.getByLabel("Nombre completo").fill("Persona ficticia");
    await page.getByLabel("Correo electrónico").fill(email);
    await page
      .getByLabel("Contraseña", { exact: true })
      .fill("Clave-ficticia-2026");
    await page.getByLabel("Confirmar contraseña").fill("Clave-ficticia-2026");
    await page.getByLabel("Acepto los términos y condiciones.").check();
    await page.getByLabel("Acepto el tratamiento de datos.").check();
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Si es posible crear la cuenta",
    );
    await page.getByRole("link", { name: "Iniciar sesión" }).click();
    await page.getByRole("button", { name: "Continuar con Google" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "No se pudo iniciar sesión",
    );
    expect(
      await prisma.authIdentity.count({
        where: { provider: "GOOGLE", providerAccountId: subject },
      }),
    ).toBe(0);
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña").fill("Clave-ficticia-2026");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page).toHaveURL(/\/app/);
    await page.goto("/app/perfil");
    await page.getByRole("button", { name: "Vincular Google" }).click();
    await expect(page.getByText("Proveedor vinculado.")).toBeVisible();
    await expect(page.getByText("Google · Vinculado (1)")).toBeVisible();
    const localUser = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(
      await prisma.authIdentity.count({
        where: { userId: localUser.id, provider: "GOOGLE" },
      }),
    ).toBe(1);
    await page.getByRole("button", { name: "Menú de perfil" }).click();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.getByRole("button", { name: "Continuar con Google" }).click();
    await expect(page).toHaveURL(/\/app/);
    const current = await page.evaluate(async () =>
      (await fetch("/api/auth/me")).json(),
    );
    expect(current.user.id).toBe(localUser.id);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  } finally {
    if (server)
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    await prisma.$disconnect();
  }
});
