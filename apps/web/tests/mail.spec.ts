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

test("ensayo de los cinco mensajes Gmail con transporte exclusivamente local", async ({
  page,
}) => {
  test.setTimeout(110000);
  test.skip(!process.env.EVENTFLOW_TEST_DATABASE_URL);
  const { root, post } = await eventOwner(page);
  await post(root + "/mail", { action: "local" });
  const kinds = new Set<string>();
  await page.route("**/mail", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const data = await response.json();
    expect(data.local).toBe(true);
    await route.fulfill({
      response,
      json: {
        ...data,
        gmailTrial: true,
        external: true,
        gmailReady: true,
        accounts: data.accounts.map((a: object) => ({
          ...a,
          provider: "GOOGLE",
          localOnly: false,
        })),
      },
    });
  });
  await page.route("**/mail/event/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const job of data.jobs) {
      expect(job.state).not.toBe("ACCEPTED");
      if (job.state === "LOCAL") {
        kinds.add(job.kind);
        job.state = "ACCEPTED";
      }
    }
    await route.fulfill({ response, json: data });
  });
  page.on("dialog", (d) => d.accept());
  await page.goto("/app/correos/cuentas");
  await page
    .getByRole("button", { name: "Probar cinco mensajes en mi Gmail" })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /Gmail aceptó|Prueba detenida/ }),
  ).toContainText("Gmail aceptó cinco mensajes", { timeout: 90000 });
  expect([...kinds].sort()).toEqual([
    "CERTIFICATE",
    "CONFIRMED",
    "QR",
    "RECEIVED",
    "TEST",
  ]);
});

test("contraste del error de Gmail en modo oscuro", async ({ page }) => {
  test.skip(!process.env.EVENTFLOW_TEST_DATABASE_URL);
  await eventOwner(page);
  await page.addInitScript(() =>
    localStorage.setItem("eventflow-theme", "dark"),
  );
  await page.goto("/app/correos/cuentas?state=demo&error=access_denied");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const notice = page.locator(".mail-note");
  await expect(notice).toContainText("Google no concedió");
  await expect(notice).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(notice).toHaveCSS("background-color", "rgb(37, 52, 97)");
  expect(new URL(page.url()).search).toBe("");
});

test("retorno Gmail preserva el emisor y bloquea parámetros manipulados", async ({
  page,
}) => {
  test.skip(!process.env.EVENTFLOW_TEST_DATABASE_URL);
  await eventOwner(page);
  let callbacks = 0;
  await page.route("**/mail", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    expect(route.request().postDataJSON()).toEqual({
      action: "callback",
      iss: "https://accounts.google.com",
      state: "demo",
      code: "demo",
    });
    callbacks++;
    await route.fulfill({ json: { id: "demo" } });
  });
  const path = "/app/correos/cuentas?state=demo&code=demo";
  for (const suffix of [
    "",
    "&iss=https://example.test",
    "&iss=https://accounts.google.com&iss=https://example.test",
  ]) {
    await page.goto(path + suffix);
    await expect(page.locator(".mail-note")).toContainText("emisor válido");
    expect(callbacks).toBe(0);
  }
  await page.goto(path + "&iss=https%3A%2F%2Faccounts.google.com");
  await expect(page.locator(".mail-note")).toContainText(
    "Cuenta Gmail conectada",
  );
  expect(callbacks).toBe(1);
  expect(new URL(page.url()).search).toBe("");
});
