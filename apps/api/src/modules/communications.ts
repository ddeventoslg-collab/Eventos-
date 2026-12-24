import { Router } from "express";
import rateLimit from "express-rate-limit";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { mailDesign, triggers, type Layout } from "./mailDesign.js";
import { sanitizeLayout } from "../services/mailContent.js";
import {
  external,
  trial,
  local,
  hosts,
  seal,
  smtp,
  smtpInput,
  gmailReady,
  GmailFailure,
  startGmail,
  finishGmail,
} from "../services/mailProviders.js";
import { reschedule } from "../services/mailSchedule.js";
import { rights } from "../services/mailWorker.js";
import { hashToken } from "../security/tokens.js";
import { authorizeMembership } from "../security/permissions.js";
const key = z.string().min(1).max(191);
const uuid = z.string().uuid();
const selected = z.object({ eventId: key, templateId: uuid.nullable() });
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("local") }).strict(),
  z.object({ action: z.literal("gmail") }).strict(),
  z
    .object({
      action: z.literal("callback"),
      iss: z.literal("https://accounts.google.com"),
      state: key,
      code: z.string().min(1).max(4096),
    })
    .strict(),
  z.object({ action: z.literal("smtp"), config: smtpInput }).strict(),
  z.object({ action: z.literal("disconnect"), id: key }).strict(),
  z.object({ action: z.literal("sender"), eventId: key, id: key }).strict(),
  z
    .object({
      action: z.literal("template"),
      id: uuid.optional(),
      revision: z.number().int().min(0),
      title: z.string().trim().min(1).max(100),
      design: mailDesign,
    })
    .strict(),
  selected
    .extend({
      action: z.literal("rule"),
      kind: z.enum(triggers),
      minutes: z.number().int().min(0).max(43200),
      enabled: z.boolean(),
    })
    .strict(),
  selected
    .extend({
      action: z.literal("send"),
      kind: z.enum(["MANUAL", "TEST", "RESEND_QR", "RESEND_PDF"]),
      ids: z.array(uuid).max(500),
      batch: uuid,
      scheduled: z.string().datetime().nullable(),
      promotional: z.boolean(),
      certificateId: uuid.optional(),
    })
    .strict(),
  z.object({ action: z.enum(["cancel", "retry"]), id: uuid }).strict(),
]);
const errors: Record<number, string> = {
  400: "Revisa la configuración, los destinatarios y los permisos promocionales.",
  403: "Faltan permisos o verificación de correo.",
  404: "Recurso no disponible.",
  409: "La cuenta, plantilla o envío cambió. Actualiza el panel.",
  422: "Conecta y selecciona tu cuenta para este evento.",
  429: "Límite de envíos alcanzado.",
};
export function unsubscribe(db: PrismaClient) {
  const router = Router();
  router.post("/", async (req, res) => {
    const token = uuid.safeParse(req.body?.token);
    if (token.success) {
      const found = await db.registration.findUnique({
        where: { promoToken: token.data },
        select: { organizationId: true, id: true },
      });
      if (found)
        await db.$transaction(async (tx) => {
          const changed = await tx.registration.updateMany({
            where: { ...found, promoToken: token.data },
            data: { promoAt: null, promoToken: null },
          });
          if (!changed.count) return;
          await tx.mailJob.updateMany({
            where: {
              organizationId: found.organizationId,
              registrationId: found.id,
              promotional: true,
              state: { in: ["PENDING", "PAUSED", "FAILED"] },
            },
            data: {
              state: "CANCELLED",
              error: "Baja de comunicaciones promocionales",
            },
          });
          await tx.auditLog.create({
            data: {
              organizationId: found.organizationId,
              subjectType: "registration",
              subjectId: found.id,
              action: "mail.unsubscribe",
            },
          });
        });
    }
    res.json({ ok: true });
  });
  return router;
}
export function communications(db: PrismaClient) {
  const r = Router({ mergeParams: true });
  r.use(
    rateLimit({
      windowMs: 60000,
      limit: 100,
      message: { error: "Espera un minuto." },
    }),
  );
  r.use((_req, res, next) => {
    const m = res.locals.membership;
    if (
      !authorizeMembership(m, m.userId, m.organizationId, "events:read") ||
      !authorizeMembership(m, m.userId, m.organizationId, "participants:read")
    ) {
      res.status(403).json({ error: errors[403] });
      return;
    }
    next();
  });
  r.get("/", async (_req, res) => {
    const { organizationId, userId } = res.locals.membership as {
      organizationId: string;
      userId: string;
    };
    const accounts = await db.emailAccount.findMany({
      where: { organizationId, ownerUserId: userId },
      select: {
        id: true,
        provider: true,
        senderEmail: true,
        status: true,
        localOnly: true,
      },
    });
    const templates = await db.mailTemplate.findMany({
      where: { organizationId },
      select: { id: true, title: true, revision: true },
      orderBy: { createdAt: "desc" },
    });
    const events = await db.event.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        timezone: true,
        startsAt: true,
        senderEmailId: true,
      },
      orderBy: { startsAt: "desc" },
    });
    res.json({
      accounts,
      templates,
      events,
      local,
      external,
      hosts: trial.active ? [] : hosts,
      gmailTrial: trial.active,
      gmailReady,
    });
  });
  r.get("/template/:id", async (req, res) => {
    const data = await db.mailTemplate.findFirst({
      where: {
        organizationId: res.locals.membership.organizationId,
        id: req.params.id,
      },
    });
    if (!data) {
      res.status(404).json({ error: errors[404] });
      return;
    }
    res.json(data);
  });
  r.get("/event/:id", async (req, res) => {
    const m = res.locals.membership,
      organizationId: string = m.organizationId,
      eventId = req.params.id;
    const event = await db.event.findFirst({
      where: { organizationId, id: eventId },
      select: { senderEmailId: true, mailRules: true },
    });
    if (!event) {
      res.status(404).json({ error: errors[404] });
      return;
    }
    const rows = await db.registration.findMany({
      where: { organizationId, eventId },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        promoAt: true,
        certificates: {
          where: { organizationId, active: true },
          select: { id: true, kind: true },
        },
      },
      orderBy: { name: "asc" },
    });
    const jobs = authorizeMembership(
      m,
      m.userId,
      organizationId,
      "emails:history",
    )
      ? await db.mailJob.findMany({
          where: { organizationId, eventId },
          select: {
            id: true,
            registrationId: true,
            kind: true,
            batch: true,
            state: true,
            scheduled: true,
            updatedAt: true,
            error: true,
            attempts: true,
            promotional: true,
          },
          orderBy: { createdAt: "desc" },
        })
      : [];
    if (
      !authorizeMembership(m, m.userId, organizationId, "certificates:manage")
    ) {
      for (const row of rows) row.certificates = [];
    }
    res.json({ ...event, rows, jobs });
  });
  r.get("/local/:id", async (req, res) => {
    const m = res.locals.membership;
    if (
      local &&
      authorizeMembership(m, m.userId, m.organizationId, "emails:history")
    ) {
      const job = await db.mailJob.findFirst({
        where: {
          organizationId: m.organizationId,
          id: req.params.id,
          state: "LOCAL",
        },
        select: { localMime: true, kind: true },
      });
      if (job?.localMime) {
        if (
          (["QR", "RESEND_QR"].includes(job.kind) &&
            !authorizeMembership(
              m,
              m.userId,
              m.organizationId,
              "qr:generate",
            )) ||
          (["CERTIFICATE", "RESEND_PDF"].includes(job.kind) &&
            !authorizeMembership(
              m,
              m.userId,
              m.organizationId,
              "certificates:manage",
            ))
        ) {
          res.sendStatus(404);
          return;
        }
        res
          .attachment("mensaje.eml")
          .type("message/rfc822")
          .send(Buffer.from(job.localMime));
        return;
      }
    }
    res.sendStatus(404);
  });
  r.post(
    "/",
    rateLimit({
      windowMs: 60000,
      limit: 35,
      message: { error: "Espera un minuto." },
    }),
    async (req, res) => {
      const parsed = command.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: errors[400] });
        return;
      }
      const x = parsed.data,
        m = res.locals.membership,
        organizationId: string = m.organizationId,
        actorId: string = m.userId;
      const session = organizationId + ":" + res.locals.auth.sessionId;
      let connection:
        | {
            email: string;
            provider: "SMTP" | "GOOGLE";
            localOnly: boolean;
            refreshTokenEncrypted: string | null;
            smtpConfigEncrypted: string | null;
          }
        | undefined;
      let layout: Layout | undefined;
      try {
        if (x.action === "template") layout = await sanitizeLayout(x.design);
        if (["local", "gmail", "callback", "smtp"].includes(x.action)) {
          if (
            !authorizeMembership(
              m,
              actorId,
              organizationId,
              "emails:connect",
            ) ||
            (trial.active && x.action === "smtp") ||
            (x.action !== "local" && !res.locals.auth.user.emailVerifiedAt)
          ) {
            res.status(403).json({ error: errors[403] });
            return;
          }
          if (x.action === "gmail") {
            res.json({ url: await startGmail(session) });
            return;
          }
          if (x.action === "local" && local)
            connection = {
              email: res.locals.auth.user.email.toLowerCase(),
              provider: "SMTP",
              localOnly: true,
              refreshTokenEncrypted: null,
              smtpConfigEncrypted: null,
            };
          else if (x.action === "callback") {
            const { email, refresh } = await finishGmail(
              session,
              x.state,
              x.code,
              x.iss,
            );
            connection = {
              email,
              provider: "GOOGLE",
              localOnly: false,
              refreshTokenEncrypted: seal(
                refresh,
                organizationId + ":" + email,
              ),
              smtpConfigEncrypted: null,
            };
          } else if (x.action === "smtp") {
            if (x.config.email !== res.locals.auth.user.email.toLowerCase())
              throw Error();
            const encrypted = seal(
              JSON.stringify(x.config),
              organizationId + ":" + x.config.email,
            );
            await smtp(x.config).verify();
            connection = {
              email: x.config.email,
              provider: "SMTP",
              localOnly: false,
              refreshTokenEncrypted: null,
              smtpConfigEncrypted: encrypted,
            };
          } else throw Error();
        }
      } catch (err) {
        if (x.action === "callback" || x.action === "gmail") {
          const failure =
            err instanceof GmailFailure
              ? err
              : new GmailFailure(
                  x.action === "gmail" ? "discovery" : "encryption",
                );
          console.warn("[Gmail] OAuth", { stage: failure.stage });
          res.status(400).json({ error: failure.message });
          return;
        }
        res.status(400).json({
          error:
            x.action === "template"
              ? "Archivo inválido, activo o demasiado grande."
              : "No se pudo autorizar. Comprueba la configuración, la dirección verificada y los permisos.",
        });
        return;
      }
      const result = await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
          const { can, user } = await rights(tx, organizationId, actorId);
          if (
            !can("communications:manage") ||
            !can("participants:read") ||
            !can("events:read")
          )
            return 403;
          async function audit(id: string, subjectType: string) {
            await tx.auditLog.create({
              data: {
                organizationId,
                actorId,
                subjectId: id,
                subjectType,
                action: "mail." + x.action,
              },
            });
            return { id };
          }
          if (connection) {
            if (
              !can("emails:connect") ||
              (!connection.localOnly && !user?.emailVerifiedAt)
            )
              return 403;
            const { email, ...credentials } = connection;
            if (!trial.permits(credentials.provider, email, email)) return 403;
            const where = {
              organizationId_senderEmail: {
                organizationId,
                senderEmail: email,
              },
            };
            const prior = await tx.emailAccount.findUnique({ where });
            if (
              prior &&
              (prior.ownerUserId !== actorId ||
                (prior.localOnly !== connection.localOnly &&
                  prior.status !== "DISCONNECTED"))
            )
              return 409;
            if (prior && prior.localOnly !== connection.localOnly) {
              await tx.mailJob.updateMany({
                where: {
                  organizationId,
                  senderId: prior.id,
                  state: { in: ["PAUSED", "PENDING", "DISABLED", "FAILED"] },
                },
                data: { state: "CANCELLED", error: "Cambio de modo" },
              });
              await tx.event.updateMany({
                where: { organizationId, senderEmailId: prior.id },
                data: { senderEmailId: null },
              });
            }
            const values = {
              ...credentials,
              status: "CONNECTED" as const,
              lastConnectedAt: new Date(),
              disconnectedAt: null,
              accessTokenEncrypted: null,
              scopes:
                credentials.provider === "GOOGLE"
                  ? ["openid", "email", "gmail.send"]
                  : [],
            };
            const row = await tx.emailAccount.upsert({
              where,
              create: {
                ...values,
                organizationId,
                ownerUserId: actorId,
                senderEmail: email,
              },
              update: values,
            });
            return audit(row.id, "emailAccount");
          }
          if (x.action === "disconnect") {
            if (!can("emails:disconnect-own")) return 403;
            if (
              !(
                await tx.emailAccount.updateMany({
                  where: { organizationId, ownerUserId: actorId, id: x.id },
                  data: {
                    status: "DISCONNECTED",
                    disconnectedAt: new Date(),
                    accessTokenEncrypted: null,
                    refreshTokenEncrypted: null,
                    smtpConfigEncrypted: null,
                  },
                })
              ).count
            )
              return 404;
            await tx.mailJob.updateMany({
              where: { organizationId, senderId: x.id, state: "PENDING" },
              data: { state: "PAUSED", error: "Cuenta desconectada" },
            });
            return audit(x.id, "emailAccount");
          }
          if (x.action === "template" && layout) {
            if (!can("emails:send")) return 403;
            const values = { design: layout, title: x.title };
            if (x.id) {
              if (
                await tx.mailRule.count({
                  where: {
                    organizationId,
                    templateId: x.id,
                    enabled: true,
                    actorId: { not: actorId },
                  },
                })
              )
                return 403;
              if (
                await tx.mailJob.count({
                  where: {
                    organizationId,
                    templateId: x.id,
                    state: {
                      in: [
                        "SENDING",
                        "PENDING",
                        "PAUSED",
                        "FAILED",
                        "DISABLED",
                      ],
                    },
                  },
                })
              )
                return 409;
              if (
                !(
                  await tx.mailTemplate.updateMany({
                    where: { organizationId, id: x.id, revision: x.revision },
                    data: { ...values, revision: { increment: 1 } },
                  })
                ).count
              )
                return 409;
              return audit(x.id, "mailTemplate");
            }
            const t = await tx.mailTemplate.create({
              data: { organizationId, ...values, revision: 1 },
            });
            return audit(t.id, "mailTemplate");
          }
          if (!can("emails:send")) return 403;
          if (x.action === "retry" || x.action === "cancel") {
            const job = await tx.mailJob.findFirst({
              where: { organizationId, id: x.id },
              omit: { localMime: true },
            });
            if (!job) return 404;
            if (job.actorId !== actorId && !can("emails:manage")) return 403;
            const cancel = x.action === "cancel";
            if (
              !(
                await tx.mailJob.updateMany({
                  where: {
                    organizationId,
                    id: x.id,
                    state: {
                      in: cancel
                        ? ["PENDING", "FAILED", "PAUSED", "DISABLED"]
                        : ["FAILED", "PAUSED"],
                    },
                  },
                  data: cancel
                    ? { state: "CANCELLED" }
                    : {
                        state: "PENDING",
                        scheduled:
                          job.scheduled > new Date()
                            ? job.scheduled
                            : new Date(),
                        error: null,
                      },
                })
              ).count
            )
              return 409;
            return audit(x.id, "mailJob");
          }
          if (!("eventId" in x)) return 400;
          const eventId = x.eventId,
            ref = { organizationId, eventId };
          const event = await tx.event.findFirst({
            where: { organizationId, id: eventId },
          });
          if (!event) return 404;
          if (!trial.event(event.name)) {
            return 412;
          }
          const senderId = x.action === "sender" ? x.id : event.senderEmailId;
          if (
            !senderId ||
            !(await tx.emailAccount.count({
              where: {
                organizationId,
                id: senderId,
                ownerUserId: actorId,
                status: "CONNECTED",
                localOnly: local,
              },
            }))
          )
            return 422;
          if (x.action === "sender") {
            if (!can("emails:select-sender") || !can("events:update"))
              return 403;
            if (event.senderEmailId !== senderId)
              await tx.mailRule.updateMany({
                where: ref,
                data: { enabled: false },
              });
            await tx.event.updateMany({
              where: { organizationId, id: eventId },
              data: { senderEmailId: senderId },
            });
            await tx.mailJob.updateMany({
              where: { ...ref, senderId: { not: senderId }, state: "PENDING" },
              data: { state: "PAUSED", error: "Cambio de remitente" },
            });
            await reschedule(tx, organizationId, eventId);
            return audit(eventId, "event");
          }
          if (
            x.templateId &&
            !(await tx.mailTemplate.count({
              where: { organizationId, id: x.templateId },
            }))
          )
            return 404;
          if (
            (["QR", "RESEND_QR"].includes(x.kind) && !can("qr:generate")) ||
            (["CERTIFICATE", "RESEND_PDF"].includes(x.kind) &&
              !can("certificates:manage"))
          )
            return 403;
          if (x.action === "rule") {
            if (!can("events:update")) return 403;
            const data = {
              ...ref,
              kind: x.kind,
              enabled: x.enabled,
              templateId: x.templateId,
              actorId,
              minutes: x.minutes,
            };
            await tx.mailRule.upsert({
              where: { organizationId_eventId_kind: { ...ref, kind: x.kind } },
              create: data,
              update: data,
            });
            if (!x.enabled)
              await tx.mailJob.updateMany({
                where: {
                  ...ref,
                  kind: x.kind,
                  state: { in: ["PENDING", "PAUSED"] },
                },
                data: { state: "DISABLED" },
              });
            await reschedule(tx, organizationId, eventId);
            return audit(eventId, "event");
          }
          const test = x.kind === "TEST";
          if (
            (!test && !x.ids.length) ||
            (x.kind === "MANUAL" && !x.templateId) ||
            (x.promotional && x.kind !== "MANUAL") ||
            (!test && event.status === "CANCELLED")
          )
            return 400;
          const rows = test
            ? []
            : await tx.registration.findMany({
                where: {
                  ...ref,
                  id: { in: x.ids },
                  status:
                    x.kind === "MANUAL"
                      ? { in: ["PENDING", "CONFIRMED"] }
                      : "CONFIRMED",
                  ...(x.promotional ? { promoAt: { not: null } } : {}),
                },
                select: { id: true, email: true },
              });
          if (
            trial.active &&
            (x.promotional || rows.some((row) => !trial.recipient(row.email)))
          )
            return 412;
          if (
            !test &&
            (rows.length !== x.ids.length ||
              new Set(rows.map((r) => r.email.toLowerCase())).size !==
                rows.length)
          )
            return 400;
          if (
            x.kind === "RESEND_PDF" &&
            (!x.certificateId ||
              rows.length !== 1 ||
              !(await tx.certificate.count({
                where: {
                  organizationId,
                  registrationId: rows[0]!.id,
                  id: x.certificateId,
                  active: true,
                },
              })))
          )
            return 400;
          const scheduled = x.scheduled ? new Date(x.scheduled) : new Date();
          if (+scheduled > Date.now() + 366 * 86400000) return 400;
          if (
            (await tx.mailJob.count({
              where: {
                organizationId,
                actorId,
                createdAt: { gte: new Date(Date.now() - 3600000) },
              },
            })) +
              rows.length >
            1000
          )
            return 429;
          const data = (test ? [null] : rows.map((r) => r.id)).map(
            (registrationId) => ({
              ...ref,
              actorId,
              senderId,
              kind: x.kind,
              templateId: x.templateId,
              certificateId: x.certificateId,
              registrationId,
              scheduled,
              batch: x.batch,
              promotional: x.promotional,
              fingerprint: hashToken(
                [organizationId, eventId, x.batch, registrationId].join("|"),
              ),
            }),
          );
          const count = await tx.mailJob.createMany({
            data,
            skipDuplicates: true,
          });
          if (!count.count) return 409;
          await audit(x.batch, "mailBatch");
          return { queued: count.count };
        },
        { timeout: 15000 },
      );
      if (typeof result === "number") {
        res.status(result).json({
          error:
            result === 412
              ? "Usa un evento con prefijo [PRUEBA GMAIL] y solo la dirección autorizada, sin promociones."
              : errors[result],
        });
        return;
      }
      res.json(result);
    },
  );
  return r;
}
