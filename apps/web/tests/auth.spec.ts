import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("dos pestañas sin Web Locks toleran renovaciones simultáneas", async ({
  page,
}) => {
  test.setTimeout(60000);
  test.skip(
    !process.env.EVENTFLOW_TEST_DATABASE_URL,
    "Requiere MariaDB de pruebas configurada.",
  );
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: undefined,
    });
  });
  const email = `renovacion-sin-lock-${randomUUID()}@example.test`;
  await page.goto("/registro");
  await page.getByLabel("Nombre completo").fill("Renovación de prueba");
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
  await expect(page).toHaveURL(/\/app\/organizaciones\/nueva$/);
  await page.goto("/app/perfil");
  await expect(page.getByText("Sesión actual")).toBeVisible();

  const otherTab = await page.context().newPage();
  await otherTab.goto("/app/perfil");
  await expect(otherTab.getByText("Sesión actual")).toBeVisible();
  const [first, second] = await Promise.all([
    page.waitForResponse((response) =>
      response.url().includes("/api/auth/renew"),
    ),
    otherTab.waitForResponse((response) =>
      response.url().includes("/api/auth/renew"),
    ),
    page.getByRole("button", { name: "Renovar sesión" }).click(),
    otherTab.getByRole("button", { name: "Renovar sesión" }).click(),
  ]);
  expect(first.status()).toBe(204);
  expect(second.status()).toBe(204);
  await expect
    .poll(async () =>
      Promise.all([
        page.evaluate(async () => (await fetch("/api/auth/me")).status),
        otherTab.evaluate(async () => (await fetch("/api/auth/me")).status),
      ]),
    )
    .toEqual([200, 200]);
  await expect(page).toHaveURL(/\/app\/perfil/);
  await expect(otherTab).toHaveURL(/\/app\/perfil/);
  await otherTab.close();
});

test("registro e inicio y cierre de sesión reales", async ({ page }) => {
  test.setTimeout(90000);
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
  await expect(page).toHaveURL(/\/app\/organizaciones\/nueva$/);
  await page
    .getByLabel("Nombre", { exact: true })
    .fill("Organización ficticia Uno");
  await page.getByLabel("Identificador (slug)").fill(`uno-${randomUUID()}`);
  await page.getByRole("button", { name: "Crear organización" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { name: /Persona de prueba/ }),
  ).toBeVisible();
  await expect(
    page.getByText("Espacio activo: Organización ficticia Uno."),
  ).toBeVisible();
  await page.goto("/app/organizaciones");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Archivar organización" }).click();
  await expect(page).toHaveURL(/\/app\/organizaciones\/nueva/);
  const archived = page
    .locator("section")
    .filter({ hasText: "Organizaciones archivadas" });
  await expect(archived.getByText("Organización ficticia Uno")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await archived
    .getByRole("button", { name: "Restaurar organización" })
    .click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByText("Espacio activo: Organización ficticia Uno."),
  ).toBeVisible();
  const tab = await page.context().newPage();
  await tab.goto("/app");
  await expect(
    tab.getByText("Espacio activo: Organización ficticia Uno."),
  ).toBeVisible();
  await page.goto("/app/organizaciones/nueva");
  await page
    .getByLabel("Nombre", { exact: true })
    .fill("Organización ficticia Dos");
  await page.getByLabel("Identificador (slug)").fill(`dos-${randomUUID()}`);
  await page.getByRole("button", { name: "Crear organización" }).click();
  await expect(
    page.getByText("Espacio activo: Organización ficticia Dos."),
  ).toBeVisible();
  await page.getByRole("button", { name: /ESPACIO DE TRABAJO/ }).click();
  await page
    .getByRole("button", { name: /Organización ficticia Uno · OWNER/ })
    .click();
  await expect(
    page.getByText("Espacio activo: Organización ficticia Uno."),
  ).toBeVisible();
  await page.getByRole("button", { name: /ESPACIO DE TRABAJO/ }).click();
  await page
    .getByRole("button", { name: /Organización ficticia Dos · OWNER/ })
    .click();
  await expect(
    page.getByText("Espacio activo: Organización ficticia Dos."),
  ).toBeVisible();
  await expect(
    tab.getByText("Espacio activo: Organización ficticia Uno."),
  ).toBeVisible();
  await page.goto("/app/organizaciones");
  await page
    .getByLabel("Nombre", { exact: true })
    .fill("Organización ficticia Editada");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("status")).toContainText("Cambios guardados");
  await tab.close();
  await page.reload();
  await expect(
    page.getByText("Persona de prueba", { exact: true }),
  ).toBeVisible();
  await page.goto("/app/perfil");
  await expect(
    page.getByRole("heading", { name: "Seguridad y sesiones" }),
  ).toBeVisible();
  await expect(page.getByText("Sesión actual")).toBeVisible();
  const securityTab = await page.context().newPage();
  await securityTab.goto("/app/perfil");
  await expect(securityTab.getByText("Sesión actual")).toBeVisible();
  const [firstRenewal, secondRenewal] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/auth/renew") &&
        response.request().method() === "POST",
    ),
    securityTab.waitForResponse(
      (response) =>
        response.url().includes("/api/auth/renew") &&
        response.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Renovar sesión" }).click(),
    securityTab.getByRole("button", { name: "Renovar sesión" }).click(),
  ]);
  expect(firstRenewal.status()).toBe(204);
  expect(secondRenewal.status()).toBe(204);
  await expect
    .poll(async () =>
      page.evaluate(async () => (await fetch("/api/auth/me")).status),
    )
    .toBe(200);
  await expect(page.getByText("Sesión actual")).toBeVisible();
  await expect(securityTab.getByText("Sesión actual")).toBeVisible();
  await expect(page).toHaveURL(/\/app\/perfil/);
  await expect(securityTab).toHaveURL(/\/app\/perfil/);
  await securityTab.close();
  await page.getByRole("button", { name: "Menú de perfil" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/iniciar-sesion/);
  await page.goto("/app");
  await expect(page).toHaveURL(/iniciar-sesion/);
});
