import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("portal anónimo y administración en MariaDB desde móvil", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  test.skip(
    !process.env.EVENTFLOW_TEST_DATABASE_URL,
    "Requiere MariaDB de pruebas configurada.",
  );
  const email = `playwright-${randomUUID()}@example.test`;
  // Preparar el evento por la API real sin repetir los recorridos de las fases 3–5.
  const password = randomUUID();
  const headers = { Origin: new URL(test.info().project.use.baseURL!).origin };
  async function post(path: string, data: object) {
    const result = await page.request.post("/api/" + path, { data, headers });
    expect(result.ok(), path + " HTTP " + result.status()).toBeTruthy();
    return result.json();
  }
  await post("auth/register", {
    name: "Persona de prueba",
    email,
    password,
    confirmPassword: password,
    termsAccepted: true,
    privacyAccepted: true,
  });
  await post("auth/login", { email, password });
  await post("organizations", {
    name: "Equipo local",
    slug: "org-" + randomUUID(),
  });
  const { organizations } = await (
    await page.request.get("/api/organizations")
  ).json();
  const root = "organizations/" + organizations[0].id;
  const { event } = await post(root + "/events", {
    name: "Encuentro",
    location: "Auditorio",
    mode: "IN_PERSON",
    capacity: 35,
    startsAt: "2090-06-02T15:00:00Z",
    endsAt: "2090-06-02T16:00:00Z",
  });
  await post(root + "/events/" + event.id + "/publish", { confirm: true });
  const form = await post(root + "/forms", {
    eventId: event.id,
    draft: {
      title: "Inscripción",
      description: "",
      instructions: "",
      welcome: "",
      confirmation: "Nos vemos pronto",
      button: "Enviar",
      primary: "#3859dd",
      accent: "#3859dd",
      logo: "",
      header: "",
      fields: [
        {
          id: randomUUID(),
          type: "text",
          label: "Ciudad",
          required: true,
          options: [],
        },
      ],
    },
  });
  await post(root + "/forms/" + form.id + "/publish", {
    revision: 1,
    confirm: true,
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  page.on("dialog", (d) => d.accept());
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app/inscripciones?evento=" + event.id);
  await page.getByLabel("Formulario publicado").selectOption({ index: 1 });
  await page.getByLabel("Habilitar inscripciones").check();
  await button("Guardar configuración").click();
  const link = await page.getByLabel("Enlace de inscripción").inputValue();
  const guest = await browser.newPage({
    viewport: { width: 375, height: 812 },
  });
  await guest.goto(link);
  await guest.getByLabel("Nombre del participante").fill("Visitante local");
  await guest.getByLabel("Correo de contacto").fill("visit@example.test");
  await guest.getByLabel("Ciudad").fill("Bogotá");
  await guest.getByLabel(/Autorizo a/).check();
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await guest.getByRole("button", { name: "Enviar" }).click();
  await expect(guest.getByText("Nos vemos pronto")).toBeVisible();
  await guest.close();
  await page.getByRole("link", { name: "Ver participantes" }).click();
  await page.getByText("Visitante local").click();
  await expect(page.getByText("Bogotá", { exact: true })).toBeVisible();
  await button("Editar participante").click();
  await page.getByLabel("Ciudad").fill("Cali");
  await button("Guardar cambios").click();
  await page.getByText("Visitante local").click();
  await expect(page.getByText("Cali", { exact: true })).toBeVisible();
  await button("Confirmar").click();
  await expect(page.locator(".participant-row")).toContainText("Confirmada");
  await button("Registro manual").click();
  await page.getByLabel("Nombre del participante").fill("Segundo visitante");
  await page.getByLabel("Correo de contacto").fill("second@example.test");
  await page.getByLabel("Ciudad").fill("=2+3");
  await page.getByLabel(/Confirmo que/).check();
  await button("Registrar participante").click();
  await expect(page.locator(".participant-row")).toHaveCount(2);
  await page.reload();
  await page.getByLabel("Buscar participante").fill("second");
  await expect(page.locator(".participant-row")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await button("Exportar CSV").click();
  const file = await download;
  const csv = (await import("node:fs")).readFileSync(await file.path(), "utf8");
  expect(csv).toContain("'=2+3");
  expect(csv).not.toContain("visit@example.test");
  await page.getByText("Segundo visitante").click();
  await button("Rechazar").click();
  await expect(page.locator(".participant-row")).toContainText("Rechazada");
});
