import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { unzipSync } from "fflate";
import { eventOwner } from "./eventOwner";
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import jsQR from "jsqr";

test("plantilla, lote PDF, QR independiente y revocación", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  test.skip(
    !process.env.EVENTFLOW_TEST_DATABASE_URL,
    "Requiere MariaDB de pruebas",
  );
  const { root, post } = await eventOwner(page);
  const { event } = await post(root + "/events", {
    name: "Foro de diseño",
    location: "Auditorio",
    mode: "IN_PERSON",
    capacity: 10,
    startsAt: "2020-06-02T15:00:00Z",
    endsAt: "2090-06-02T16:00:00Z",
  });
  await post(root + "/events/" + event.id + "/publish", { confirm: true });
  const field = randomUUID();
  const form = await post(root + "/forms", {
    eventId: event.id,
    draft: {
      title: "Inscripción",
      description: "",
      instructions: "",
      welcome: "",
      confirmation: "Listo",
      button: "Enviar",
      primary: "#3869ef",
      accent: "#3869ef",
      logo: "",
      header: "",
      fields: [
        {
          id: field,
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
  const admin = root + "/registrations/" + event.id;
  const headers = { Origin: new URL(test.info().project.use.baseURL!).origin };
  expect(
    (
      await page.request.put("/api/" + admin + "/settings", {
        headers,
        data: {
          registrationFormId: form.id,
          uniqueEmail: true,
          accepting: true,
          opensAt: null,
          closesAt: null,
        },
      })
    ).ok(),
  ).toBeTruthy();
  const { version } = await (await page.request.get("/api/" + admin)).json();
  const attendance = root + "/attendance/" + event.id;
  await post(attendance + "/plan", {
    version: 0,
    mode: "SINGLE",
    threshold: 80,
    slots: [
      {
        label: "Foro",
        start: "2020-06-02T15:00:00Z",
        end: "2090-06-02T16:00:00Z",
      },
    ],
  });
  for (const name of ["Alfa", "Beta"]) {
    const r = await post(admin, {
      name: "Participante " + name,
      email: name + "@example.test",
      answers: { [field]: ["Bogotá"] },
      versionId: version.id,
      consent: true,
    });
    await post(admin + "/participants/" + r.id + "/status", {
      status: "CONFIRMED",
    });
    await post(attendance + "/manual", {
      version: 1,
      slot: 0,
      direction: "IN",
      registrationId: r.id,
    });
  }
  await page.goto("/app/certificados/plantillas");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Carta").click();
  await button("Cambiar a vertical").click();
  await expect(page.getByLabel("Ancho (mm)")).toHaveValue("215.9");
  await button("Cambiar a horizontal").click();
  await button("A4").click();
  const layer = page.locator(".cert-layer").first();
  await layer.scrollIntoViewIfNeeded();
  const point = (await layer.boundingBox())!;
  await page.mouse.move(point.x + 12, point.y + 12);
  await page.mouse.down();
  await page.mouse.move(point.x + 20, point.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await layer.boundingBox())!.x)
    .toBeGreaterThan(point.x);
  const handle = page.locator(".cert-layer.chosen i");
  const corner = (await handle.boundingBox())!;
  await page.mouse.move(corner.x + 5, corner.y + 5);
  await page.mouse.down();
  await page.mouse.move(corner.x - 16, corner.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await layer.boundingBox())!.width)
    .toBeLessThan(point.width);
  await button("Deshacer").click();
  await button("Deshacer").click();
  await page.getByLabel("Evento para campos").selectOption(event.id);
  await button("+ Texto").click();
  await page.getByLabel("Contenido").fill("Sede · ");
  await page.getByLabel("Insertar variable").selectOption({ label: "Ciudad" });
  await page.getByLabel("Y (%)", { exact: true }).fill("87");
  await button("Deshacer").click();
  await button("Rehacer").click();
  const logo = await sharp({
    create: { width: 80, height: 80, channels: 4, background: "#3949ab" },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel("Subir Logo")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await page.getByLabel("X (%)", { exact: true }).fill("1");
  await page.getByLabel("Y (%)", { exact: true }).fill("1");
  await page.getByLabel("Ancho (%)").fill("8");
  await page.getByLabel("Alto (%)").fill("10");
  await button("Guardar plantilla").click();
  await expect(page.getByText("Plantilla guardada")).toBeVisible();
  await page.getByRole("link", { name: "Emisión y vista previa" }).click();
  await page.getByLabel("Evento de certificación").selectOption(event.id);
  await expect(page.getByLabel("Asistencia mínima")).toHaveValue("80");
  await page.getByLabel("Intensidad").fill("12");
  await button("Guardar criterios").click();
  await page.getByRole("button", { name: "Vista previa" }).first().click();
  await expect(page.getByTitle("Vista previa del certificado")).toBeVisible();
  await button("Cerrar vista previa").click();
  page.on("dialog", (d) => d.accept("Prueba revocación"));
  await button("Seleccionar visibles").click();
  await button("Emitir elegibles (2)").click();
  await expect(page.getByText(/2 de 2 emitidos/)).toBeVisible();
  await button("Seleccionar visibles").click();
  const zip = page.waitForEvent("download");
  await button("Descargar ZIP (2)").click();
  const files = unzipSync(readFileSync(await (await zip).path()));
  expect(Object.keys(files)).toHaveLength(2);
  const [filename, bytes] = Object.entries(files)[0]!;
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo((297 * 72) / 25.4);
  expect(pdf.getPage(0).getHeight()).toBeCloseTo((210 * 72) / 25.4);
  const file = test.info().outputPath("sample.pdf");
  writeFileSync(file, bytes);
  const text = pdf.context
    .enumerateIndirectObjects()
    .flatMap(([, obj]) => {
      if (!(obj instanceof PDFRawStream) || obj.dict.has(PDFName.of("Subtype")))
        return [];
      const source = Buffer.from(decodePDFRawStream(obj).decode()).toString(
        "ascii",
      );
      return Array.from(source.matchAll(/<([A-Fa-f0-9]+)> Tj/g), (m) =>
        Buffer.from(m[1]!, "hex").toString("latin1"),
      );
    })
    .join("\n");
  for (const value of [
    "Participante Alfa",
    "Bogotá",
    "12 horas",
    "100%",
    "Foro de diseño",
  ])
    expect(text).toContain(value);
  expect(text).not.toContain("{{");
  const png = execFileSync(
    "pdftoppm",
    ["-singlefile", "-png", "-r", "135", file],
    { maxBuffer: 10000000 },
  );
  writeFileSync(test.info().outputPath("sample.png"), png);
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const url = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
  expect(url).toBe(headers.Origin + "/verificar#" + filename.slice(0, -4));
  const guest = await browser.newPage();
  await guest.goto(url!);
  await expect(guest.getByText("Vigente")).toBeVisible();
  await expect(guest.getByText(/Participante Alfa/)).toHaveCount(0);
  await guest.getByLabel("Comparar PDF").setInputFiles({
    name: "alterado.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("otro"),
  });
  await expect(
    guest.getByText("El archivo no coincide con el original."),
  ).toBeVisible();
  await guest.getByLabel("Comparar PDF").setInputFiles(file);
  await expect(
    guest.getByText("El archivo coincide con el original."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Revocar" }).first().click();
  await expect(button("Reexpedir")).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("Revocado")).toBeVisible();
  await button("Reexpedir").click();
  await expect(page.getByRole("button", { name: "Descargar PDF" })).toHaveCount(
    3,
  );
  await guest.close();
});
