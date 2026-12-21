import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

test("invitación controlada y suspensión en dos cuentas", async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
  test.skip(!url, "Requiere MariaDB de pruebas independiente.");
  const parsed = new URL(url!);
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.pathname !== "/eventflow_qr_test"
  )
    throw new Error("Base de pruebas no autorizada.");
  const prisma = new PrismaClient({ datasources: { db: { url: url! } } });
  const ownerEmail = `owner-${randomUUID()}@example.test`;
  const collaboratorEmail = `colaborador-${randomUUID()}@example.test`;
  const password = "Clave-ficticia-2026";
  async function registerAndLogin(target: typeof page, email: string) {
    await target.goto("/registro");
    await target.getByLabel("Nombre completo").fill("Persona de prueba");
    await target.getByLabel("Correo electrónico").fill(email);
    await target.getByLabel("Contraseña", { exact: true }).fill(password);
    await target.getByLabel("Confirmar contraseña").fill(password);
    await target.getByLabel("Acepto los términos y condiciones.").check();
    await target.getByLabel("Acepto el tratamiento de datos.").check();
    await target.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(target.getByRole("status")).toBeVisible();
    await target.getByRole("link", { name: "Iniciar sesión" }).click();
    await target.getByLabel("Correo electrónico").fill(email);
    await target.getByLabel("Contraseña").fill(password);
    await target.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(target).toHaveURL(/organizaciones\/nueva/);
  }
  const context = await browser.newContext();
  const second = await context.newPage();
  try {
    await registerAndLogin(page, ownerEmail);
    await page.getByLabel("Nombre", { exact: true }).fill("Equipo de prueba");
    await page
      .getByLabel("Identificador (slug)")
      .fill(`equipo-${randomUUID()}`);
    await page.getByRole("button", { name: "Crear organización" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await registerAndLogin(second, collaboratorEmail);
    await prisma.user.update({
      where: { email: collaboratorEmail },
      data: { emailVerifiedAt: new Date() },
    });
    await page.goto("/app/usuarios");
    await page.getByLabel("Correo electrónico").fill(collaboratorEmail);
    await page
      .locator("form")
      .getByRole("combobox")
      .selectOption("COLLABORATOR");
    await page.getByLabel("organization:read").check();
    await page.getByRole("button", { name: "Crear invitación" }).click();
    const token = await page.locator("code").textContent();
    expect(token).toBeTruthy();
    await second.goto("/app/invitaciones");
    await second.getByLabel("Código de invitación").fill(token!);
    await second.getByRole("button", { name: "Aceptar invitación" }).click();
    await expect(second).toHaveURL(/\/app$/);
    await expect(
      second.getByText("Espacio activo: Equipo de prueba."),
    ).toBeVisible();
    await page.reload();
    const row = page.getByRole("row").filter({ hasText: collaboratorEmail });
    page.once("dialog", (dialog) => dialog.accept());
    await row.getByRole("button", { name: "Suspender" }).click();
    await expect(row).toContainText("Suspendido");
    await second.reload();
    await expect(second).toHaveURL(/organizaciones\/nueva/);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
