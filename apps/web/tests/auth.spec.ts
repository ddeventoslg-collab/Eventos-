import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("registro e inicio y cierre de sesión reales", async ({ page }) => {
  test.skip(
    !process.env.EVENTFLOW_TEST_DATABASE_URL,
    "Requiere MariaDB de pruebas configurada.",
  );
  const email = `playwright-${randomUUID()}@example.test`;
  await page.goto("/app");
  await expect(page).toHaveURL(/iniciar-sesion/);
  await page.goto("/registro");
  await page.getByLabel("Nombre completo").fill("Persona de prueba");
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
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill("Clave-ficticia-2026");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Persona de prueba")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Persona de prueba")).toBeVisible();
  await page.goto("/app/perfil");
  await expect(
    page.getByRole("heading", { name: "Seguridad y sesiones" }),
  ).toBeVisible();
  await expect(page.getByText("Sesión actual")).toBeVisible();
  await page.getByRole("button", { name: "Renovar sesión" }).click();
  await expect(page.getByText("Sesión actual")).toBeVisible();
  await page.getByRole("button", { name: "Menú de perfil" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/iniciar-sesion/);
  await page.goto("/app");
  await expect(page).toHaveURL(/iniciar-sesion/);
});
