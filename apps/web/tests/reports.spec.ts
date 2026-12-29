import { test, expect } from "@playwright/test";
import { eventOwner } from "./eventOwner";
import { unzipSync, strFromU8 } from "fflate";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
test("indicadores de MariaDB, comparación móvil y tres descargas filtradas", async ({
  page,
}) => {
  test.setTimeout(75000);
  page.setDefaultTimeout(12000);
  test.skip(!process.env.EVENTFLOW_TEST_DATABASE_URL);
  const { root, post } = await eventOwner(page);
  await page.addInitScript(() =>
    localStorage.setItem("eventflow-theme", "dark"),
  );
  await page.goto("/app/reportes");
  await expect(
    page.getByText("No hay eventos para esta selección."),
  ).toBeVisible();
  async function create(name: string) {
    return (
      await post(root + "/events", {
        name,
        location: "Auditorio",
        mode: "IN_PERSON",
        capacity: 10,
        startsAt: "2030-06-02T15:00:00Z",
        endsAt: "2030-06-02T16:00:00Z",
      })
    ).event;
  }
  const a = await create("Foro & Cultura"),
    b = await create("Segundo foro");
  await post(root + "/events/" + a.id + "/publish", { confirm: true });
  await page.goto("/app/dashboard");
  await expect(
    page
      .locator(".rp-metrics .card")
      .filter({ hasText: "Eventos creados" })
      .locator("strong"),
  ).toHaveText("2");
  await page.getByText("Comparar y exportar →").click();
  await expect(page.locator(".rp-grid .rp-card")).toHaveCount(2);
  await page
    .getByRole("combobox", { name: "Evento", exact: true })
    .selectOption(a.id);
  await expect(page.locator(".rp-grid .rp-card")).toHaveCount(1);
  await page.getByLabel("Comparar con").selectOption(b.id);
  await expect(page.locator(".rp-grid .rp-card")).toHaveCount(2);
  await page.getByLabel("Estado del evento").selectOption("PUBLISHED");
  await expect(page.locator(".rp-grid .rp-card")).toHaveCount(1);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBeTruthy();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const format of ["xlsx", "csv", "pdf"]) {
    await page
      .getByRole("combobox", { name: "Formato", exact: true })
      .selectOption(format);
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Descargar reporte" }).click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe("inscripciones." + format);
    const bytes = readFileSync(await file.path());
    if (format === "pdf")
      expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
    else {
      const text =
        format === "xlsx"
          ? strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]!)
          : bytes.toString();
      expect(text).toContain(
        format === "xlsx" ? "Foro &amp; Cultura" : "Foro & Cultura",
      );
      expect(text).not.toContain("Segundo foro");
      expect(text).toContain("Equipo local");
    }
  }
  await page.getByLabel("Inicio desde").fill("2031-01-01");
  await expect(
    page.getByText("No hay eventos para esta selección."),
  ).toBeVisible();
});
