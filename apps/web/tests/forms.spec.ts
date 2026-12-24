import { expect, test } from "@playwright/test";
import { eventOwner } from "./eventOwner";

test("constructor y publicaciones en MariaDB desde móvil", async ({ page }) => {
  test.setTimeout(90000);
  test.skip(
    !process.env.EVENTFLOW_TEST_DATABASE_URL,
    "Requiere MariaDB de pruebas configurada.",
  );
  await eventOwner(page);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app/eventos");
  await page
    .getByRole("link", { name: "Crear evento", exact: true })
    .first()
    .click();
  await page.getByLabel("Nombre del evento").fill("Conferencia local");
  await page.getByLabel("Ubicación o enlace").fill("Sala central");
  await page.getByLabel("Capacidad máxima").fill("35");
  await page.locator("[name=startsAt]").fill("2090-06-02T10:00");
  await page.locator("[name=endsAt]").fill("2090-06-02T09:00");
  const create = page.getByRole("button", { name: "Crear borrador" });
  await create.click();
  await expect(page.getByRole("alert")).toContainText("posterior");
  await page.locator("[name=endsAt]").fill("2090-06-02T11:00");
  page.on("dialog", (d) => d.accept());
  await create.click();
  await expect(page.getByText("Borrador", { exact: true })).toBeVisible();

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("link", { name: "Formularios del evento" }).click();
  await page.getByRole("link", { name: "Crear formulario" }).click();
  await page.setViewportSize({ width: 1280, height: 850 });
  if ((await page.locator("html").getAttribute("data-theme")) !== "dark")
    await page.getByRole("button", { name: /Activar modo/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByLabel("Título del formulario").fill("Acceso al encuentro");
  await page.getByLabel("Mensaje de confirmación").fill("Recibido");
  await page.getByLabel("Imagen de encabezado").setInputFiles({
    name: "cabecera.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(page.getByAltText("Imagen de encabezado")).toBeVisible();
  await button("Añadir elemento").click();
  await page.getByLabel("Enunciado").fill("Nombre");
  await button("Duplicar").click();
  await page.getByLabel("Enunciado").last().fill("Apellidos");
  await button("Subir").last().click();
  await expect(page.getByLabel("Enunciado").first()).toHaveValue("Apellidos");
  await button("Eliminar").first().click();
  await page.getByLabel("Nuevo tipo").selectOption("multiple");
  await button("Añadir elemento").click();
  await page.getByLabel("Enunciado").last().fill("Talleres");
  await page.getByLabel("Opciones ·").fill("Arte\nCine");
  await page.getByLabel("Obligatoria").last().check();
  await button("Guardar borrador").click();
  await expect(page.getByText("Borrador guardado")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Opciones ·")).toHaveValue("Arte\nCine");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByAltText("Imagen de encabezado")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await button("Vista previa").click();
  await button("Enviar").click();
  await expect(page.getByText(/Elige al menos/)).toBeVisible();
  await page.getByLabel("Arte", { exact: true }).check();
  await button("Enviar").click();
  await expect(page.getByText("Recibido")).toBeVisible();
  await button("Volver al constructor").click();
  await button("Publicar versión").click();
  await expect(page.getByRole("button", { name: /Versión 1 ·/ })).toBeVisible();
  await page.getByLabel("Título del formulario").fill("Segundo diseño");
  await button("Guardar borrador").click();
  await button("Publicar versión").click();
  await expect(page.getByRole("button", { name: /Versión 2 ·/ })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Versión 1 ·/ }).click();
  await expect(
    page.getByRole("heading", { name: "Acceso al encuentro" }),
  ).toBeVisible();
});
