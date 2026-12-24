import { test, expect } from "@playwright/test";
import { eventOwner } from "./eventOwner";
import { readFileSync } from "node:fs";
test("buzón de comunicaciones por evento y envío sin pestaña", async ({
  page,
}) => {
  test.setTimeout(90000);
  test.skip(!process.env.EVENTFLOW_TEST_DATABASE_URL);
  const { root, post } = await eventOwner(page);
  const { event } = await post(root + "/events", {
    name: "Encuentro local",
    location: "Auditorio",
    mode: "IN_PERSON",
    capacity: 20,
    startsAt: "2020-06-02T15:00:00Z",
    endsAt: "2090-06-02T16:00:00Z",
  });
  await post(root + "/events/" + event.id + "/publish", { confirm: true });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const eventPicker = () =>
    page.getByLabel("Evento de comunicación").selectOption(event.id);
  await page.goto("/app/correos/cuentas");
  await eventPicker();
  await click("Conectar buzón local");
  await page.getByLabel("Remitente del evento").selectOption({ index: 1 });
  await click("Guardar remitente");
  await expect(
    page.getByRole("button", { name: "Enviar prueba a mi cuenta" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Plantillas de correo", exact: true })
    .first()
    .click();
  await eventPicker();
  await page.getByLabel("Título interno").fill("Plantilla inicial");
  await page.getByLabel("Asunto").fill("Saludos {{nombre}}");
  await page
    .getByLabel("Contenido del correo")
    .fill("Evento {{evento}} para {{nombre}}");
  await click("Guardar plantilla");
  await expect(
    page.getByRole("button", { name: "Probar versión guardada" }),
  ).toBeVisible();
  await click("Probar versión guardada");
  await expect(page.getByText("En cola · 1")).toBeVisible();
  await page.goto("about:blank");
  await page.goto("/app/correos/historial");
  await eventPicker();
  const link = page.getByRole("link", { name: "Descargar mensaje .eml" });
  await expect(link).toBeVisible({ timeout: 20000 });
  const download = page.waitForEvent("download");
  await link.click();
  const raw = readFileSync(await (await download).path(), "utf8");
  expect(raw).toContain("Saludos Organizador");
  expect(raw).toContain("Evento Encuentro local para Organizador");
  expect(raw).not.toContain("Bcc:");
  await page.goto("/app/correos");
  await eventPicker();
  await page.getByRole("checkbox", { name: "Tu código QR" }).check();
  await click("Guardar Tu código QR");
  await expect(page.getByText("Cambios guardados")).toBeVisible();
  await page.reload();
  await eventPicker();
  await expect(
    page.getByRole("checkbox", { name: "Tu código QR" }),
  ).toBeChecked();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll("body *"))
          .filter(
            (e) =>
              e.getBoundingClientRect().right > innerWidth + 1 &&
              document.documentElement.scrollWidth > innerWidth,
          )
          .slice(0, 5)
          .map((e) => e.tagName + "." + e.className),
      ),
    )
    .toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
