import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

test("registro, verificación, invitación y recuperación con buzón local", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  test.skip(
    !process.env.EVENTFLOW_TEST_DATABASE_URL,
    "Requiere MariaDB de pruebas.",
  );
  const url = new URL(process.env.EVENTFLOW_TEST_DATABASE_URL!);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/eventflow_qr_test")
    throw new Error("Base de pruebas no autorizada.");
  const ownerEmail = `correo-owner-${randomUUID()}@example.test`;
  const guestEmail = `correo-guest-${randomUUID()}@example.test`;
  const password = "Clave-ficticia-2026";
  const newPassword = "Otra-clave-ficticia-2026";
  const context = await browser.newContext();
  const guest = await context.newPage();
  async function register(target: Page, email: string) {
    await target.goto("/registro");
    await target.getByLabel("Nombre completo").fill("Persona de prueba");
    await target.getByLabel("Correo electrónico").fill(email);
    await target.getByLabel("Contraseña", { exact: true }).fill(password);
    await target.getByLabel("Confirmar contraseña").fill(password);
    await target.getByLabel("Acepto los términos y condiciones.").check();
    await target.getByLabel("Acepto el tratamiento de datos.").check();
    await target.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(target.getByRole("status")).toContainText(
      "Si es posible crear la cuenta",
    );
  }
  async function openMail(target: Page, email: string, subject: string) {
    await target.goto("/buzon-local");
    const message = target
      .locator("section")
      .filter({ hasText: email })
      .filter({ hasText: subject })
      .first();
    await expect(async () => {
      await target.reload();
      await expect(message).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });
    await message.getByRole("link", { name: "Abrir enlace de prueba" }).click();
  }
  async function login(target: Page, email: string, secret: string) {
    await target.goto("/iniciar-sesion");
    await target.getByLabel("Correo electrónico").fill(email);
    await target.getByLabel("Contraseña").fill(secret);
    await target.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(target).toHaveURL(/\/app/);
  }
  try {
    await register(page, ownerEmail);
    await openMail(page, ownerEmail, "Verifica tu correo");
    await page.getByRole("button", { name: "Verificar correo" }).click();
    await expect(page.getByRole("status")).toContainText("Correo verificado");
    await login(page, ownerEmail, password);
    await page.getByLabel("Nombre", { exact: true }).fill("Equipo verificado");
    await page
      .getByLabel("Identificador (slug)")
      .fill(`correo-${randomUUID()}`);
    await page.getByRole("button", { name: "Crear organización" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await register(guest, guestEmail);
    await openMail(guest, guestEmail, "Verifica tu correo");
    await guest.getByRole("button", { name: "Verificar correo" }).click();
    await expect(guest.getByRole("status")).toContainText("Correo verificado");
    await page.goto("/app/usuarios");
    await page.getByLabel("Correo electrónico").fill(guestEmail);
    await page
      .locator("form")
      .getByRole("combobox")
      .selectOption("COLLABORATOR");
    await page.getByLabel("organization:read").check();
    await page.getByRole("button", { name: "Crear invitación" }).click();
    await expect(page.getByRole("status")).toContainText("Invitación creada");
    await openMail(guest, guestEmail, "Invitación a EventFlow");
    await expect(guest).toHaveURL(/iniciar-sesion/);
    await guest.getByLabel("Correo electrónico").fill(guestEmail);
    await guest.getByLabel("Contraseña").fill(password);
    await guest.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(guest).toHaveURL(/\/app\/invitaciones/);
    await guest.getByRole("button", { name: "Aceptar invitación" }).click();
    await expect(guest).toHaveURL(/\/app$/);
    await expect(
      guest.getByText("Espacio activo: Equipo verificado."),
    ).toBeVisible();
    await guest.getByRole("button", { name: "Menú de perfil" }).click();
    await guest.getByRole("button", { name: "Cerrar sesión" }).click();
    await guest.goto("/recuperar-contrasena");
    await guest.getByLabel("Correo electrónico").fill(guestEmail);
    await guest.getByRole("button", { name: "Enviar enlace" }).click();
    await expect(guest.getByRole("status")).toBeVisible();
    await openMail(guest, guestEmail, "Recupera tu acceso");
    await guest.getByLabel("Nueva contraseña").fill(newPassword);
    await guest.getByLabel("Confirmar contraseña").fill(newPassword);
    await guest.getByRole("button", { name: "Actualizar contraseña" }).click();
    await expect(guest.getByRole("status")).toContainText(
      "Contraseña actualizada",
    );
    await login(guest, guestEmail, newPassword);
    await expect(
      guest.getByText("Espacio activo: Equipo verificado."),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
