import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { eventOwner } from "./eventOwner";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";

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
  const { root, post } = await eventOwner(page);
  const { event } = await post(root + "/events", {
    name: "Encuentro",
    location: "Auditorio",
    mode: "IN_PERSON",
    capacity: 35,
    startsAt: "2020-06-02T15:00:00Z",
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
  await page.getByText("Visitante local").click();
  await expect(page.getByAltText("Código QR del participante")).toBeVisible();
  const code = await page.getByLabel("Identificador QR").inputValue();
  const pngDownload = page.waitForEvent("download");
  await button("Descargar PNG").click();
  const png = readFileSync(await (await pngDownload).path());
  await button("Volver a participantes").click();
  const zipDownload = page.waitForEvent("download");
  await button("Descargar ZIP de QR").click();
  const files = unzipSync(readFileSync(await (await zipDownload).path()));
  expect(Object.keys(files)).toHaveLength(1);
  expect(Buffer.from(Object.values(files)[0]!).equals(png)).toBe(true);
  const scanner = await page.context().newPage();
  await scanner.setViewportSize({ width: 375, height: 812 });
  await scanner.goto("/app/escaner");
  await scanner.getByLabel("Evento a verificar").selectOption(event.id);
  await scanner.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () {
      await play.call(this);
      if (this instanceof HTMLAudioElement)
        document.body.dataset.alertSound = new URL(this.src).pathname;
    };
  });
  await scanner.getByLabel("Alertas sonoras").check();
  await scanner
    .getByLabel("Escanear imagen")
    .setInputFiles({ name: "prueba.png", mimeType: "image/png", buffer: png });
  await expect(
    scanner.getByText("Código válido", { exact: true }),
  ).toBeVisible();
  await expect(scanner.getByText("Visitante local")).toBeVisible();
  await expect(scanner.locator("body")).toHaveAttribute(
    "data-alert-sound",
    "/qr-ok.wav",
  );
  await expect(scanner.getByText("visit@example.test")).toHaveCount(0);
  const manual = async (value: string) => {
    await scanner.getByLabel("Identificador QR").fill(value);
    await scanner.getByRole("button", { name: "Verificar código" }).click();
  };
  await manual("prueba");
  await expect(scanner.locator("body")).toHaveAttribute(
    "data-alert-sound",
    "/qr-error.wav",
  );
  await scanner.getByLabel("Alertas sonoras").uncheck();
  await expect(
    scanner.getByText("Código inválido", { exact: true }),
  ).toBeVisible();
  // Emite la imagen descargada como un flujo de vídeo real sin usar dispositivos físicos.
  await scanner.evaluate(async (encoded) => {
    const image = new Image();
    image.src = "data:image/png;base64," + encoded;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async (constraints: MediaStreamConstraints) => {
        const video = constraints.video as MediaTrackConstraints;
        if (
          !video.deviceId &&
          JSON.stringify(video.facingMode) !== '{"ideal":"environment"}'
        )
          throw Error();
        const stream = canvas.captureStream(5);
        canvas.getContext("2d")!.drawImage(image, 0, 0);
        return stream;
      },
    });
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [
        { kind: "videoinput", deviceId: "test", label: "Prueba local" },
      ],
    });
  }, png.toString("base64"));
  await scanner.getByRole("button", { name: "Iniciar cámara" }).click();
  await expect(
    scanner.getByText("Código válido", { exact: true }),
  ).toBeVisible();
  await scanner.locator(".camera-panel select").selectOption("test");
  await expect(scanner.locator(".camera-panel select")).toHaveValue("test");
  await scanner.getByRole("button", { name: "Detener cámara" }).click();
  await page.getByText("Visitante local").click();
  const panel = await page.context().newPage();
  await panel.setViewportSize({ width: 375, height: 812 });
  await panel.goto("/app/asistencias");
  await panel.getByLabel("Evento de asistencia").selectOption(event.id);
  await panel.getByLabel("Modalidad de asistencia").selectOption("PAIR");
  await panel.getByRole("button", { name: "Guardar configuración" }).click();
  await expect(panel.getByText("Configuración guardada")).toBeVisible();
  await scanner.reload();
  await scanner.getByLabel("Evento a verificar").selectOption(event.id);
  await scanner.getByLabel("Acción del escáner").selectOption("0-IN");
  await scanner.getByLabel("Identificador QR").fill(code);
  await scanner.getByRole("button", { name: "Registrar marca" }).click();
  await expect(scanner.getByText("Entrada registrada")).toBeVisible();
  await panel.reload();
  await panel.getByLabel("Evento de asistencia").selectOption(event.id);
  await panel.getByRole("button", { name: "Registrar salida" }).click();
  await expect(panel.locator("article").getByText("100%")).toBeVisible();
  await panel.getByText("Corregir registro").click();
  await panel.getByLabel("Justificación").fill("Prueba de salida");
  await panel.getByLabel("Hora de salida").fill("");
  await panel.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(panel.getByText("Corrección guardada")).toBeVisible();
  await panel.getByText("Historial del bloque").click();
  await expect(panel.getByText(/Prueba de salida/)).toBeVisible();
  expect(
    await panel.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  const report = panel.waitForEvent("download");
  await panel.getByRole("button", { name: "Exportar CSV" }).click();
  expect(readFileSync(await (await report).path(), "utf8")).toContain(
    "Visitante local",
  );
  await panel.close();
  await scanner.getByLabel("Acción del escáner").selectOption("");
  await button("Regenerar QR").click();
  await expect
    .poll(
      async () =>
        (await page.getByLabel("Identificador QR").inputValue()) !== code,
    )
    .toBe(true);
  await manual(code);
  await expect(scanner.getByText("Código revocado")).toBeVisible();
  const replacement = await page.getByLabel("Identificador QR").inputValue();
  await manual(replacement);
  await expect(
    scanner.getByText("Código válido", { exact: true }),
  ).toBeVisible();
  await button("Revocar QR").click();
  await expect(button("Generar QR")).toBeVisible();
  await manual(replacement);
  await expect(scanner.getByText("Código revocado")).toBeVisible();
  await scanner.close();
  await button("Volver a participantes").click();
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
  await page.getByLabel("Buscar participante").clear();
  await page.getByText("Visitante local").click();
  await button("Generar QR").click();
  await expect(button("Descargar PNG")).toBeVisible();
  await button("Volver a participantes").click();
  await button("Registro manual").click();
  await page.getByLabel("Nombre del participante").fill("Tercer visitante");
  await page.getByLabel("Correo de contacto").fill("third@example.test");
  await page.getByLabel("Ciudad").fill("Medellín");
  await page.getByLabel(/Confirmo que/).check();
  await button("Registrar participante").click();
  await page.getByText("Tercer visitante").click();
  await button("Confirmar").click();
  await expect(
    page.locator(".participant-row").filter({ hasText: "Tercer visitante" }),
  ).toContainText("Confirmada");
  const groupDownload = page.waitForEvent("download");
  await button("Descargar ZIP de QR").click();
  const group = Object.values(
    unzipSync(readFileSync(await (await groupDownload).path())),
  );
  expect(group).toHaveLength(2);
  expect(Buffer.from(group[0]!).equals(group[1]!)).toBe(false);
});
