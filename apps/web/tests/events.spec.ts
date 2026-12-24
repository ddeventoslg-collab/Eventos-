import { expect, test } from "@playwright/test";
import { eventOwner } from "./eventOwner";

test("gestión de eventos en MariaDB desde móvil", async ({ page }) => {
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
  await page.getByRole("link", { name: "Editar evento" }).click();
  await expect(page.locator("[name=startsAt]")).toHaveValue("2090-06-02T10:00");
  await page.getByLabel("Nombre del evento").fill("Conferencia anual");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Publicado", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Todos los eventos" }).click();
  await page.getByLabel("Buscar eventos", { exact: true }).fill("anual");
  await page.locator("select[name=status]").selectOption("PUBLISHED");
  await page.locator(".event-filters button").click();
  await expect(page).toHaveURL(/status=PUBLISHED/);
  await page
    .locator(".event-row")
    .filter({ hasText: "Conferencia anual" })
    .click();
  await page.getByRole("button", { name: "Cancelar evento" }).click();
  await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Editar evento" })).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
