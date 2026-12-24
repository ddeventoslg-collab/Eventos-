import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { env } from "../config/env.js";
import { automatic } from "../services/mailSchedule.js";
import { authorizeMembership } from "../security/permissions.js";
import { summary } from "./attendance.js";
import { cleanImages, renderCertificate } from "./certificatePdf.js";
import { designSchema, kinds, type Design } from "./certificateDesign.js";
import { decorative, type Definition } from "./formSchema.js";
const kind = z.enum(kinds);
const uuid = z.string().uuid();
const revision = z.number().int().min(0);
const reason = z.string().trim().min(5).max(500);
const operations = {
  template: z
    .object({
      series: uuid.optional(),
      revision,
      title: z.string().trim().min(1).max(120),
      design: designSchema,
    })
    .strict(),
  policy: z
    .object({
      eventId: z.string().max(191),
      kind,
      threshold: z.number().int().min(0).max(100),
      hours: z.number().min(0).max(100000),
      templateId: uuid,
      revision,
    })
    .strict()
    .refine((p) => p.kind !== "Asistencia" || p.threshold > 0),
  revoke: z.object({ id: uuid, reason }).strict(),
  issue: z
    .object({
      eventId: z.string().max(191),
      kind,
      registrationId: uuid,
      revision,
      exception: reason.optional(),
      preview: z.boolean(),
      previous: uuid.optional(),
    })
    .strict(),
  download: z.object({ id: uuid }).strict(),
};
type Tx = Prisma.TransactionClient;
const info = {
  id: true,
  code: true,
  kind: true,
  registrationId: true,
  issuedAt: true,
  revokedAt: true,
  templateId: true,
  percent: true,
  threshold: true,
  exception: true,
  reason: true,
} as const;
const link = (code: string) => env.PUBLIC_APP_URL + "/verificar#" + code;
export function verification(db: PrismaClient) {
  const r = Router();
  r.post("/", rateLimit({ windowMs: 60000, limit: 40 }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const input = z
      .object({ code: z.string().regex(/^[0-9a-f]{48}$/) })
      .strict()
      .safeParse(req.body);
    const row = input.success
      ? await db.certificate.findUnique({
          where: { code: input.data.code },
          select: { publicInfo: true, revokedAt: true, digest: true },
        })
      : null;
    if (!row) {
      res.status(404).json({ error: "Certificado no encontrado." });
      return;
    }
    res.json({
      details: row.publicInfo,
      revoked: !!row.revokedAt,
      digest: row.digest,
    });
  });
  return r;
}
const errors: Record<number, string> = {
  400: "Comprueba los datos, el nombre dinámico y las dimensiones.",
  403: "Permiso insuficiente.",
  404: "Recurso no disponible.",
  409: "El registro cambió o ya existe. Actualiza el panel.",
  422: "No cumple el mínimo. Indica el motivo de la excepción.",
  415: "Imagen inválida o demasiado grande.",
  413: "Reduce el texto o revisa los caracteres y el espacio disponible.",
  410: "Solo se emite en eventos publicados o finalizados con inscripción confirmada.",
};
export function certificateRouter(db: PrismaClient) {
  const r = Router({ mergeParams: true });
  r.use(
    rateLimit({
      windowMs: 60000,
      limit: 120,
      message: { error: "Espera un minuto y vuelve a intentarlo." },
    }),
  );
  r.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    const m = res.locals.membership;
    if (
      !authorizeMembership(
        m,
        m.userId,
        m.organizationId,
        "participants:read",
      ) ||
      !authorizeMembership(m, m.userId, m.organizationId, "events:read")
    ) {
      res.status(403).json({ error: errors[403] });
      return;
    }
    next();
  });
  r.get("/", async (_req, res) => {
    const m = res.locals.membership,
      organizationId: string = m.organizationId;
    const templates = await db.certificateTemplate.findMany({
      where: { organizationId },
      select: { id: true, series: true, revision: true, title: true },
      orderBy: { createdAt: "desc" },
    });
    const events = await db.event.findMany({
      where: { organizationId },
      select: { id: true, name: true, startsAt: true, timezone: true },
      orderBy: { startsAt: "desc" },
    });
    res.json({
      templates,
      events,
      revoke: authorizeMembership(
        m,
        m.userId,
        organizationId,
        "certificates:revoke",
      ),
    });
  });
  r.get("/templates/:id", async (req, res) => {
    const organizationId: string = res.locals.membership.organizationId;
    const row = await db.certificateTemplate.findFirst({
      where: { organizationId, id: req.params.id },
    });
    if (!row) {
      res.status(404).json({ error: errors[404] });
      return;
    }
    res.json(row);
  });
  r.get("/event/:id", async (req, res) => {
    const organizationId: string = res.locals.membership.organizationId,
      eventId = req.params.id;
    const event = await db.event.findFirst({
      where: { organizationId, id: eventId },
      select: { attendancePlan: true, certification: true, status: true },
    });
    if (!event) {
      res.status(404).json({ error: errors[404] });
      return;
    }
    const list = await db.registration.findMany({
      where: {
        organizationId,
        eventId,
        OR: [
          { status: "CONFIRMED" },
          { certificates: { some: { organizationId } } },
        ],
      },
      select: {
        id: true,
        name: true,
        status: true,
        attendance: {
          where: { organizationId },
          orderBy: { revision: "desc" },
        },
        certificates: {
          where: { organizationId },
          select: info,
          orderBy: { issuedAt: "desc" },
        },
      },
      orderBy: { name: "asc" },
    });
    const fields = new Map<string, string>();
    const versions = await db.formVersion.findMany({
      where: { organizationId, form: { organizationId, eventId } },
      select: { definition: true },
    });
    for (const version of versions)
      for (const f of (version.definition as Definition).fields)
        if (!decorative(f.type)) fields.set(f.id, f.label);
    res.json({
      status: event.status,
      threshold: event.attendancePlan?.threshold ?? 80,
      policies: event.certification,
      fields: Array.from(fields, ([id, label]) => ({ id, label })),
      rows: list.map(({ attendance, ...row }) => ({
        ...row,
        percent: summary(event.attendancePlan, attendance).percent,
      })),
    });
  });
  r.post("/:op", async (req, res) => {
    const op = req.params.op;
    if (!Object.hasOwn(operations, op)) {
      res.sendStatus(404);
      return;
    }
    const schema = operations[op as keyof typeof operations];
    if (!schema.safeParse(req.body).success) {
      res.status(400).json({ error: errors[400] });
      return;
    }
    const organizationId: string = res.locals.membership.organizationId,
      actorId: string = res.locals.auth.user.id;
    let clean: Design | undefined;
    if (op === "template") {
      try {
        clean = await cleanImages(operations.template.parse(req.body).design);
      } catch {
        res.status(415).json({ error: errors[415] });
        return;
      }
    }
    const result = await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
        const m = await tx.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId, userId: actorId } },
          include: {
            organization: { select: { status: true, name: true } },
            user: { select: { isActive: true } },
          },
        });
        const can = (
          p:
            | "events:read"
            | "certificates:manage"
            | "certificates:revoke"
            | "participants:read",
        ) => authorizeMembership(m, actorId, organizationId, p);
        if (
          !m?.user.isActive ||
          !can("certificates:manage") ||
          !can("participants:read") ||
          !can("events:read")
        )
          return 403;
        const audit = async (
          action: string,
          subjectId: string,
          subjectType = "certificate",
        ) => {
          await tx.auditLog.create({
            data: {
              actorId,
              organizationId,
              subjectId,
              subjectType,
              action: "certificate." + action,
            },
          });
        };
        if (op === "template" && clean) {
          const {
            title,
            series = randomUUID(),
            revision,
          } = operations.template.parse(req.body);
          const last = await tx.certificateTemplate.findFirst({
            where: { organizationId, series },
            orderBy: { revision: "desc" },
            select: { revision: true },
          });
          if ((last?.revision ?? 0) !== revision) return 409;
          const row = await tx.certificateTemplate.create({
            data: {
              organizationId,
              series,
              title,
              revision: revision + 1,
              design: clean,
            },
            select: { id: true },
          });
          await audit("template", row.id, "certificateTemplate");
          return row;
        }
        if (op === "download") {
          const { id } = operations.download.parse(req.body);
          const found = await tx.certificate.findFirst({
            where: { organizationId, id },
            select: { pdf: true },
          });
          if (!found) return 404;
          await audit("download", id);
          return found;
        }
        if (op === "revoke") {
          if (!can("certificates:revoke")) return 403;
          const { id, reason } = operations.revoke.parse(req.body);
          if (
            !(
              await tx.certificate.updateMany({
                where: { organizationId, id, active: true },
                data: { revokedAt: new Date(), active: null, reason },
              })
            ).count
          )
            return 409;
          await audit("revoke", id);
          return { id };
        }
        if (op === "policy") {
          const input = operations.policy.parse(req.body);
          const ref = {
            organizationId,
            eventId: input.eventId,
            kind: input.kind,
          };
          const where = { organizationId_eventId_kind: ref };
          if (
            !(await tx.event.findFirst({
              where: { organizationId, id: input.eventId },
            })) ||
            !(await tx.certificateTemplate.findFirst({
              where: { organizationId, id: input.templateId },
              select: { id: true },
            }))
          )
            return 404;
          const last = await tx.certification.findUnique({ where });
          if ((last?.revision ?? 0) !== input.revision) return 409;
          const data = {
            ...input,
            organizationId,
            revision: input.revision + 1,
          };
          await tx.certification.upsert({ where, create: data, update: data });
          await audit("policy", input.eventId, "event");
          return { id: input.eventId };
        }
        return issue(
          tx,
          organizationId,
          m.organization.name,
          operations.issue.parse(req.body),
          audit,
        );
      },
      { timeout: 20000, maxWait: 10000 },
    );
    if (typeof result === "number") {
      res.status(result).json({ error: errors[result] });
      return;
    }
    if ("pdf" in result) {
      res.type("application/pdf").send(Buffer.from(result.pdf));
      return;
    }
    res.json(result);
  });
  return r;
}
async function issue(
  tx: Tx,
  organizationId: string,
  orgName: string,
  input: z.infer<typeof operations.issue>,
  audit: (action: string, id: string) => Promise<void>,
) {
  const { kind, eventId, registrationId, previous, preview } = input;
  const policy = await tx.certification.findUnique({
    where: { organizationId_eventId_kind: { organizationId, eventId, kind } },
    include: { template: true },
  });
  if (!policy || policy.revision !== input.revision) return 409;
  const row = await tx.registration.findFirst({
    where: { organizationId, eventId, id: registrationId },
    include: {
      event: { include: { attendancePlan: true } },
      version: { select: { definition: true } },
      attendance: { where: { organizationId }, orderBy: { revision: "desc" } },
    },
  });
  if (!row) return 404;
  const event = row.event;
  if (
    row.status !== "CONFIRMED" ||
    !["PUBLISHED", "COMPLETED"].includes(event.status)
  )
    return 410;
  const ref = { organizationId, registrationId, kind };
  const last = await tx.certificate.findFirst({
    where: ref,
    orderBy: { issuedAt: "desc" },
    select: { id: true, active: true },
  });
  if (!preview && (last?.active || last?.id !== previous)) return 409;
  const percent = summary(event.attendancePlan, row.attendance).percent;
  if (!preview && percent < policy.threshold && !input.exception) return 422;
  const issuedAt = new Date(),
    code = preview ? "VISTA PREVIA" : randomBytes(24).toString("hex");
  const date = (d: Date | null) =>
    d
      ? new Intl.DateTimeFormat("es-CO", {
          dateStyle: "long",
          timeZone: event.timezone,
        }).format(d)
      : "";
  const values: Record<string, string> = {
    nombre: row.name,
    evento: event.name,
    organizacion: orgName,
    fecha: date(event.startsAt),
    expedicion: date(issuedAt),
    horas: String(policy.hours),
    asistencia: percent + "%",
    tipo: kind,
    codigo: code,
    identificacion: "",
  };
  for (const f of (row.version.definition as Definition).fields) {
    const value =
      (row.answers as Record<string, string[]>)[f.id]?.join(", ") ?? "";
    values["campo:" + f.id] = value;
    if (f.type === "identity" && !values.identificacion)
      values.identificacion = value;
  }
  let pdf: Uint8Array;
  try {
    pdf = await renderCertificate(
      policy.template.design as Design,
      values,
      preview ? env.PUBLIC_APP_URL + "/verificar" : link(code),
    );
  } catch {
    return 413;
  }
  if (preview) {
    await audit("preview", registrationId);
    return { pdf };
  }
  const publicInfo = {
    initials: row.name
      .trim()
      .split(/\s+/)
      .map((n) => Array.from(n)[0] + ".")
      .join(" "),
    event: event.name,
    organization: orgName,
    kind,
    date: date(issuedAt),
  };
  const rowOut = await tx.certificate.create({
    data: {
      ...ref,
      issuedAt,
      code,
      publicInfo,
      templateId: policy.templateId,
      threshold: policy.threshold,
      hours: policy.hours,
      policyRevision: policy.revision,
      percent,
      exception: input.exception,
      pdf: Buffer.from(pdf),
      digest: createHash("sha256").update(pdf).digest("hex"),
    },
    select: info,
  });
  await audit(previous ? "reissue" : "issue", rowOut.id);
  if (input.exception) await audit("exception", rowOut.id);
  await automatic(
    tx,
    organizationId,
    eventId,
    ["CERTIFICATE"],
    registrationId,
    rowOut.id,
  );
  return rowOut;
}
