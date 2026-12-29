import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/organizations/*/reports*", (r) =>
    r.fulfill({ json: { options: [], stats: [], history: [], allowed: [] } }),
  );
  await page.route("**/api/organizations/*/mail", (r) =>
    r.fulfill({
      json: { accounts: [], templates: [], events: [], local: true, hosts: [] },
    }),
  );
  await page.route("**/api/organizations/*/certificates", (r) =>
    r.fulfill({ json: { events: [], templates: [], revoke: false } }),
  );
  await page.route("**/api/organizations/*/attendance", (route) =>
    route.fulfill({ json: { events: [] } }),
  );
  await page.route("**/api/organizations/*/qr/events", (route) =>
    route.fulfill({ json: { events: [] } }),
  );
  await page.route("**/api/organizations/*/registrations", (route) =>
    route.fulfill({ json: { events: [] } }),
  );
  await page.route("**/api/organizations/*/forms", (route) =>
    route.fulfill({ json: { forms: [], events: [] } }),
  );
  await page.route("**/api/organizations/*/events*", (route) =>
    route.fulfill({
      json: {
        items: [],
        total: 0,
        rights: { create: true, update: true, cancel: true },
      },
    }),
  );
  await page.route("**/api/organizations/archived", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ organizations: [] }),
    }),
  );
  await page.route("**/api/auth/oauth/providers", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ google: false }),
    }),
  );
  await page.route("**/api/auth/oauth/identities", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ identities: [] }),
    }),
  );
  await page.route("**/api/organizations/*/team/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ members: [], invitations: [], items: [] }),
    }),
  );
  await page.route("**/api/organizations", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        organizations: [
          {
            id: "ficticia",
            name: "Organización ficticia",
            slug: "ficticia",
            type: "OTHER",
            country: "Colombia",
            timezone: "America/Bogota",
            language: "es",
            primaryColor: "#385de4",
            role: "OWNER",
          },
        ],
      }),
    }),
  );
  await page.route("**/api/auth/sessions", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ sessions: [] }),
    }),
  );
  await page.route("**/api/auth/security-activity", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [] }),
    }),
  );
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: "ficticio",
          displayName: "Persona ficticia",
          email: "prueba@example.test",
          emailVerifiedAt: null,
        },
      }),
    }),
  );
});

const routes = [
  "/",
  "/iniciar-sesion",
  "/registro",
  "/recuperar-contrasena",
  "/app",
  "/app/dashboard",
  "/app/eventos",
  "/app/eventos/nuevo",
  "/app/formularios",
  "/app/inscripciones",
  "/app/participantes",
  "/app/acreditaciones",
  "/app/escaner",
  "/app/asistencias",
  "/app/certificados/plantillas",
  "/app/certificados/editor",
  "/app/certificados/emitidos",
  "/app/certificados/verificacion",
  "/app/correos",
  "/app/correos/plantillas",
  "/app/correos/cuentas",
  "/app/correos/historial",
  "/app/reportes",
  "/app/organizaciones",
  "/app/usuarios",
  "/app/configuracion",
  "/app/perfil",
  "/ruta-inexistente",
];

test("solo muestra Google como proveedor de autenticación", async ({
  page,
}) => {
  for (const path of ["/iniciar-sesion", "/registro", "/app/perfil"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: /Microsoft/i })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: /Google/i })).toHaveCount(1);
  }
});

test("informa de un error de configuración OAuth al acceder o vincular", async ({
  page,
}) => {
  for (const path of ["/iniciar-sesion", "/app/perfil"]) {
    await page.goto(`${path}?oauth=configuracion`);
    await expect(
      page.getByText(
        "No se pudo conectar con el proveedor: revisa la configuración de la aplicación.",
      ),
    ).toBeVisible();
    await expect(page).not.toHaveURL(/oauth=configuracion/);
  }
});

test("todas las rutas muestran un título y no producen errores de consola", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  for (const route of routes) {
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();
  }
  expect(errors).toEqual([]);
  await expect(page.getByText("ERROR 404")).toBeVisible();
});

test("la búsqueda, el tema, los menús y la navegación funcionan con teclado", async ({
  page,
}) => {
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: /Bienvenido a EventFlow/ }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(
    page.getByRole("textbox", { name: "Buscar navegación" }),
  ).toBeFocused();
  await page.keyboard.type("participantes");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/participantes$/);
  const before = await page.locator("html").getAttribute("data-theme");
  await page.getByRole("button", { name: /Activar modo/ }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    before === "light" ? "dark" : "light",
  );
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    before === "light" ? "dark" : "light",
  );
  await page.getByRole("button", { name: "Notificaciones" }).click();
  await expect(
    page.getByText(
      "El centro de notificaciones estará disponible próximamente.",
    ),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByText(
      "El centro de notificaciones estará disponible próximamente.",
    ),
  ).not.toBeVisible();
});

for (const width of [375, 768, 1440]) {
  test(`el dashboard se adapta a ${width}px sin desbordamiento horizontal`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app");
    await expect(
      page.getByRole("heading", { name: /Bienvenido a EventFlow/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (width < 800) {
      await page.getByRole("button", { name: "Abrir navegación" }).click();
      await expect(
        page
          .getByRole("complementary", { name: "Navegación principal" })
          .getByRole("link", { name: "Eventos", exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Cerrar menú" }).click();
      await expect(
        page.getByRole("complementary", { name: "Navegación principal" }),
      ).not.toBeVisible();
    }
    await page.screenshot({
      path: `test-results/dashboard-${width}.png`,
      fullPage: true,
    });
  });
}

test("la interfaz pública y el tema oscuro se visualizan en móvil", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Las buenas ideas/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/publico-375.png",
    fullPage: true,
  });
  await page.goto("/app");
  await page.getByRole("button", { name: /Activar modo/ }).click();
  if ((await page.locator("html").getAttribute("data-theme")) !== "dark")
    await page.getByRole("button", { name: /Activar modo/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: "test-results/dashboard-oscuro-375.png",
    fullPage: true,
  });
});
