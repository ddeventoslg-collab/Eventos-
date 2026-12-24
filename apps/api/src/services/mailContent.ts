import nodemailer from "nodemailer";
import type { Attachment } from "nodemailer/lib/mailer/index.js";
import QRCode from "qrcode";
import sharp from "sharp";
import { PDFDocument, PDFDict, PDFName } from "pdf-lib";
import type { Prisma, MailJob, EmailAccount } from "@prisma/client";
import { env } from "../config/env.js";
import {
  defaultLayout,
  mailDesign,
  mergeMail,
  type Layout,
} from "../modules/mailDesign.js";
import { reveal } from "../modules/qr.js";
import { ProviderError, trial } from "./mailProviders.js";
const bytes = (src: string) => Buffer.from(src.split(",")[1]!, "base64");
async function image(src: string) {
  if (!src) return "";
  const b = bytes(src);
  const type = src.split(";")[0]!.slice(11);
  if (
    !(type === "png"
      ? b.readUInt32BE(0) === 0x89504e47
      : type === "jpeg"
        ? b[0] === 255 && b[1] === 216
        : b.toString("ascii", 8, 12) === "WEBP")
  )
    throw Error();
  const img = sharp(b, { limitInputPixels: 8000000, failOn: "warning" });
  const meta = await img.metadata();
  if (meta.format !== type || (meta.pages ?? 1) > 1) throw Error();
  return (
    "data:image/png;base64," +
    (
      await img
        .rotate()
        .resize({
          width: 1800,
          height: 1800,
          fit: "inside",
          withoutEnlargement: true,
        })
        .png()
        .toBuffer()
    ).toString("base64")
  );
}
export async function sanitizeLayout(d: Layout) {
  for (const key of ["logo", "image"] as const) d[key] = await image(d[key]);
  if (d.attachment.startsWith("data:image/"))
    d.attachment = await image(d.attachment);
  else if (d.attachment) {
    const b = bytes(d.attachment);
    if (
      b.toString("ascii", 0, 5) !== "%PDF-" ||
      !b.subarray(-1024).toString("latin1").trim().endsWith("%%EOF")
    )
      throw Error();
    const pdf = await PDFDocument.load(b, { throwOnInvalidObject: true });
    if (pdf.isEncrypted || pdf.getPageCount() < 1 || pdf.getPageCount() > 50)
      throw Error();
    const banned = new Set([
      "AA",
      "OpenAction",
      "JS",
      "JavaScript",
      "Launch",
      "RichMedia",
      "EmbeddedFiles",
      "EmbeddedFile",
      "EF",
      "XFA",
      "AcroForm",
      "SubmitForm",
      "GoToR",
      "ImportData",
      "Sound",
      "Movie",
      "Filespec",
    ]);
    const walk = (item: unknown, depth = 0) => {
      if (depth > 40) throw Error();
      if (item instanceof PDFName && banned.has(item.decodeText()))
        throw Error();
      if (item instanceof PDFDict)
        for (const [k, v] of item.entries()) {
          walk(k, depth + 1);
          walk(v, depth + 1);
        }
      else if (item && typeof item === "object" && "dict" in item)
        walk(item.dict, depth + 1);
      else if (
        item &&
        typeof item === "object" &&
        "asArray" in item &&
        typeof item.asArray === "function"
      )
        for (const v of item.asArray()) walk(v, depth + 1);
    };
    for (const [, obj] of pdf.context.enumerateIndirectObjects()) walk(obj);
  }
  if (JSON.stringify(d).length > 3900000) throw Error();
  return mailDesign.parse(d);
}
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export async function compose(
  db: Prisma.TransactionClient,
  job: MailJob,
  account: EmailAccount,
) {
  const { organizationId, eventId, registrationId, kind } = job;
  const event = await db.event.findFirst({
    where: { organizationId, id: eventId },
    include: { organization: { select: { name: true, status: true } } },
  });
  if (
    !event ||
    event.organization.status !== "ACTIVE" ||
    event.senderEmailId !== account.id
  )
    throw new ProviderError("PAUSED");
  const row = registrationId
    ? await db.registration.findFirst({
        where: { organizationId, eventId, id: registrationId },
      })
    : null;
  const test = kind === "TEST";
  if (
    trial.active &&
    (!trial.event(event.name) ||
      job.promotional ||
      !trial.permits(
        account.provider,
        account.senderEmail,
        row?.email ?? (test ? account.senderEmail : ""),
      ))
  )
    throw new ProviderError("TRIAL");
  const qr = ["QR", "RESEND_QR"].includes(kind),
    cert = ["CERTIFICATE", "RESEND_PDF"].includes(kind);
  if (!test) {
    if (
      !row ||
      row.status === "CANCELLED" ||
      (kind === "RECEIVED" && row.status !== "PENDING") ||
      (job.promotional && (!row.promoAt || !row.promoToken)) ||
      (kind === "REJECTED") !== (row.status === "REJECTED") ||
      (event.status === "CANCELLED") !== (kind === "CANCELLED")
    )
      throw new ProviderError("STALE");
    if (
      (qr || cert || ["CONFIRMED", "REMINDER", "THANKS"].includes(kind)) &&
      row.status !== "CONFIRMED"
    )
      throw new ProviderError("STALE");
    if (
      qr &&
      (event.status !== "PUBLISHED" ||
        !event.endsAt ||
        event.endsAt <= new Date())
    )
      throw new ProviderError("STALE");
    if (
      kind === "REMINDER" &&
      (!event.startsAt ||
        event.startsAt <= new Date() ||
        event.status !== "PUBLISHED")
    )
      throw new ProviderError("STALE");
  }
  const template = job.templateId
    ? await db.mailTemplate.findFirst({
        where: { organizationId, id: job.templateId },
      })
    : null;
  if (job.templateId && !template) throw new ProviderError("FAILED");
  const design = template
    ? mailDesign.parse(template.design)
    : defaultLayout(
        kind === "RESEND_QR"
          ? "QR"
          : kind === "RESEND_PDF"
            ? "CERTIFICATE"
            : kind,
      );
  const date = (v: Date | null) =>
    v
      ? new Intl.DateTimeFormat("es-CO", {
          timeZone: event.timezone,
          dateStyle: "long",
          timeStyle: "short",
        }).format(v) +
        " (" +
        event.timezone +
        ")"
      : "";
  const fields = {
    nombre: row?.name ?? "Organizador",
    evento: event.name,
    organizacion: event.organization.name,
    fecha: date(event.startsAt),
    fin: date(event.endsAt),
    ubicacion: event.location ?? "",
    enlace: env.PUBLIC_APP_URL + "/inscripcion/" + event.publicSlug,
    qr: "",
    certificado: "",
    verificacion: "",
  };
  const attachments: Attachment[] = [];
  if (qr && row) {
    const pass = await db.qrPass.findFirst({
      where: { organizationId, registrationId: row.id, active: true },
    });
    if (!pass) throw new ProviderError("STALE");
    fields.qr = reveal(pass).code;
    attachments.push({
      filename: "entrada.png",
      content: await QRCode.toBuffer(fields.qr, { width: 640, margin: 4 }),
      contentType: "image/png",
    });
  }
  if (cert && row) {
    const c = await db.certificate.findFirst({
      where: {
        organizationId,
        registrationId: row.id,
        id: job.certificateId ?? "",
        active: true,
      },
    });
    if (!c) throw new ProviderError("STALE");
    fields.certificado = c.code;
    fields.verificacion = env.PUBLIC_APP_URL + "/verificar#" + c.code;
    attachments.push({
      filename: "certificado.pdf",
      content: Buffer.from(c.pdf),
      contentType: "application/pdf",
    });
  }
  if (design.attachment) {
    const png = design.attachment.startsWith("data:image");
    attachments.push({
      filename: png ? "adjunto.png" : "adjunto.pdf",
      content: bytes(design.attachment),
      contentType: png ? "image/png" : "application/pdf",
    });
  }
  function inline(key: "logo" | "image") {
    if (!design[key]) return "";
    const cid = key + "@eventflow.local";
    attachments.push({
      filename: key + ".png",
      cid,
      content: bytes(design[key]),
      contentType: "image/png",
    });
    return (
      '<img alt="" src="cid:' +
      cid +
      '" style="max-width:100%;width:' +
      (key === "logo" ? 110 : 540) +
      'px"/>'
    );
  }
  const fill = (s: string) => mergeMail(s, fields);
  const subject =
    (test ? "[Prueba] " : "") +
    fill(design.subject)
      .replace(/[\r\n]/g, " ")
      .slice(0, 240);
  const button = fill(design.button),
    url = design.url.startsWith("{{") ? fill(design.url) : design.url;
  const unsub = job.promotional
    ? env.PUBLIC_APP_URL + "/baja#" + row!.promoToken
    : "";
  const text =
    fill(design.body) +
    (button && url ? "\n" + button + " · " + url : "") +
    (unsub ? "\nCancelar promociones · " + unsub : "");
  const html =
    '<div style="font-family:Arial;padding:24px;background:' +
    design.background +
    ";text-align:" +
    (design.center ? "center" : "left") +
    '">' +
    inline("logo") +
    '<h2 style="color:' +
    design.color +
    '">' +
    escape(subject) +
    "</h2>" +
    inline("image") +
    '<p style="font-weight:' +
    (design.bold ? "bold" : "normal") +
    ';color:#172542">' +
    escape(fill(design.body)).replaceAll("\n", "<br>") +
    "</p>" +
    (button && url
      ? '<a style="display:inline-block;padding:12px;color:white;background:' +
        design.color +
        '" href="' +
        escape(url) +
        '">' +
        escape(button) +
        "</a>"
      : "") +
    (unsub
      ? '<p><a href="' + escape(unsub) + '">Cancelar promociones</a></p>'
      : "") +
    "</div>";
  const to = row?.email ?? account.senderEmail;
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
  });
  const result = await transport.sendMail({
    from: account.senderEmail,
    to,
    subject,
    text,
    html,
    attachments,
    messageId: "<" + job.id + "@eventflow.local>",
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  if (!Buffer.isBuffer(result.message)) throw new ProviderError("FAILED");
  return { to, raw: result.message };
}
