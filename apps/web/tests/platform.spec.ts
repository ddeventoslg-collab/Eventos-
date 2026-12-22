import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

test("superadministración independiente de membresías", async ({ page }) => {
  test.setTimeout(60000);
  const url = process.env.EVENTFLOW_TEST_DATABASE_URL;
  test.skip(!url, "Requiere MariaDB de pruebas independiente.");
  const destination = new URL(url!);
  if (
    destination.hostname !== "127.0.0.1" ||
    destination.pathname !== "/eventflow_qr_test"
  )
    throw new Error("Base de pruebas no autorizada.");
  const prisma = new PrismaClient({ datasources: { db: { url: url! } } });
  const email = `superadmin-${randomUUID()}@example.test`;
  const password = "Clave-ficticia-2026";
  try {
    await page.goto("/registro");
    await page
      .getByLabel("Nombre completo")
      .fill("Superadministrador ficticio");
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
    await page.getByLabel("Confirmar contraseña").fill(password);
    await page.getByLabel("Acepto los términos y condiciones.").check();
    await page.getByLabel("Acepto el tratamiento de datos.").check();
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.getByRole("status")).toBeVisible();
    await prisma.user.update({
      where: { email },
      data: { isSuperAdmin: true },
    });
    await page.getByRole("link", { name: "Iniciar sesión" }).click();
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña").fill(password);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page).toHaveURL(/organizaciones\/nueva/);
    await page.getByRole("link", { name: "Administración global" }).click();
    await expect(
      page.getByRole("heading", { name: "Administración global" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Auditoría global" }),
    ).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await prisma.user.update({
      where: { email },
      data: { isSuperAdmin: false },
    });
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("No tienes acceso");
  } finally {
    await prisma.user.updateMany({
      where: { email },
      data: { isSuperAdmin: false },
    });
    await prisma.$disconnect();
  }
});
