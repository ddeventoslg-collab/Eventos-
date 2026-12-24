import sharp from "sharp";
import QRCode from "qrcode";
import { PDFDocument, StandardFonts, rgb, PDFName, PDFString } from "pdf-lib";
import { substitute, type Design } from "./certificateDesign.js";

export async function cleanImages(d: Design) {
  let budget = 24000000;
  async function clean(src: string) {
    if (!src) return "";
    const input = Buffer.from(src.split(",")[1]!, "base64");
    const format = src.split(";")[0]!.slice(11);
    if (
      !(format === "jpeg"
        ? input[0] === 255 && input[1] === 216
        : format === "png"
          ? input.readUInt32BE(0) === 0x89504e47
          : input.toString("ascii", 8, 12) === "WEBP")
    )
      throw Error();
    const img = sharp(input, { limitInputPixels: 12000000, failOn: "warning" });
    const meta = await img.metadata();
    budget -= meta.width * meta.height;
    if (meta.format !== format || budget < 0 || (meta.pages ?? 1) > 1)
      throw Error();
    const output = img.rotate().resize({
      width: 3200,
      height: 3200,
      fit: "inside",
      withoutEnlargement: true,
    });
    const bytes = await (
      meta.hasAlpha ? output.png() : output.jpeg({ quality: 93 })
    ).toBuffer();
    if (bytes.length > 2200000) throw Error();
    return (
      "data:image/" +
      (meta.hasAlpha ? "png" : "jpeg") +
      ";base64," +
      bytes.toString("base64")
    );
  }
  d.background = await clean(d.background);
  for (const l of d.layers) l.src = await clean(l.src);
  if (JSON.stringify(d).length > 3900000) throw Error();
  return d;
}
const mm = 72 / 25.4;
export async function renderCertificate(
  d: Design,
  v: Record<string, string>,
  url: string,
) {
  const doc = await PDFDocument.create();
  const W = d.width * mm,
    H = d.height * mm,
    footer = 24 * mm,
    area = H - footer;
  const page = doc.addPage([W, H]);
  async function picture(
    src: string,
    x: number,
    y: number,
    w: number,
    h: number,
    stretch = false,
  ) {
    const bytes = Buffer.from(src.split(",")[1]!, "base64");
    const img = src.startsWith("data:image/png")
      ? await doc.embedPng(bytes)
      : await doc.embedJpg(bytes);
    const { width, height } = stretch
      ? { width: w, height: h }
      : img.scaleToFit(w, h);
    page.drawImage(img, {
      x: x + (w - width) / 2,
      y: y + (h - height) / 2,
      width,
      height,
    });
  }
  if (d.background) await picture(d.background, 0, footer, W, area, true);
  const fonts = {
    Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
    Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
    Courier: [StandardFonts.Courier, StandardFonts.CourierBold],
  };
  for (const layer of d.layers) {
    const x = (layer.x * W) / 100,
      w = (layer.w * W) / 100,
      h = (layer.h * area) / 100,
      y = H - (layer.y * area) / 100 - h;
    if (layer.src) {
      await picture(layer.src, x, y, w, h);
      continue;
    }
    const face = await doc.embedFont(fonts[layer.font][Number(layer.bold)]!);
    const content = substitute(layer.text, v);
    if (content.length > 8000) throw Error("overflow");
    const lines = content.replace(/[\r\t]/g, " ").split("\n");
    const natural = Math.max(
      1,
      ...lines.map((line) => face.widthOfTextAtSize(line, 1)),
    );
    const size = Math.min(layer.size, w / natural, h / (lines.length * 1.2));
    if (size < 4 && lines.some((line) => line.trim())) throw Error("overflow");
    const col = parseInt(layer.color.slice(1), 16);
    lines.forEach((line, i) => {
      if (!line) return;
      const offset =
        (w - face.widthOfTextAtSize(line, size)) *
        (layer.align === "center" ? 0.5 : layer.align === "right" ? 1 : 0);
      page.drawText(line, {
        font: face,
        size,
        x: x + offset,
        y: y + h / 2 + ((lines.length - 1) / 2 - i) * size * 1.2 - size * 0.34,
        color: rgb(
          (col >> 16) / 255,
          ((col >> 8) & 255) / 255,
          (col & 255) / 255,
        ),
      });
    });
  }
  const qr = await doc.embedPng(
    await QRCode.toBuffer(url, {
      width: 600,
      margin: 4,
      errorCorrectionLevel: "M",
    }),
  );
  page.drawImage(qr, { x: W - footer, y: 0, width: footer, height: footer });
  const face = await doc.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.09, 0.16, 0.32);
  page.drawLine({
    start: { x: 12, y: footer },
    end: { x: W - 12, y: footer },
    color: rgb(0.82, 0.85, 0.91),
    thickness: 0.7,
  });
  const label =
    v.codigo === "VISTA PREVIA"
      ? "VISTA PREVIA · SIN VALIDEZ"
      : "EventFlow QR · " + v.tipo + " · " + v.expedicion;
  [label, v.codigo!, url].forEach((s, i) =>
    page.drawText(s, {
      font: face,
      x: 14,
      y: 45 - i * 14,
      size: Math.min(
        i === 0 ? 10 : 8,
        (W - footer - 20) / face.widthOfTextAtSize(s, 1),
      ),
      color: ink,
    }),
  );
  const link = doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [10, 6, W - 5, footer - 2],
    Border: [0, 0, 0],
    A: { S: "URI", URI: PDFString.of(url) },
  });
  page.node.set(
    PDFName.of("Annots"),
    doc.context.obj([doc.context.register(link)]),
  );
  return doc.save();
}
