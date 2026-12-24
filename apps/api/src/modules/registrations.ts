import { Router, type RequestHandler } from "express";
import { issue, revoke } from "./qr.js";
import { randomUUID } from "node:crypto";
import { automatic } from "../services/mailSchedule.js";
import rateLimit from "express-rate-limit";
import type { PrismaClient, Prisma, Event } from "@prisma/client";
import { allowedOrigins } from "../config/env.js";
import {
  authorizeMembership,
  type Permission,
} from "../security/permissions.js";
import { publishable } from "./formSchema.js";
import {
  submission,
  manualConsent,
  participant,
  settings,
  statusChange,
  validateAnswers,
} from "./registrationData.js";

const active: Prisma.RegistrationWhereInput = {
  status: { in: ["PENDING", "CONFIRMED"] },
};
const missing = { error: "Inscripción no disponible." };
const blocked = {
  error:
    "No se pudo registrar. Revisa la disponibilidad, la versión y los datos ingresados.",
};
const consent = (org: string) =>
  "Autorizo a " +
  org +
  " a tratar mis datos para gestionar mi inscripción y participación en este evento.";
function available(e: Event) {
  const now = new Date();
  return (
    e.status === "PUBLISHED" &&
    e.accepting &&
    (!e.opensAt || now >= e.opensAt) &&
    (!e.closesAt || now < e.closesAt) &&
    !!e.endsAt &&
    now < e.endsAt
  );
}
async function latest(db: Prisma.TransactionClient, e: Event) {
  if (!e.registrationFormId) return null;
  return db.formVersion.findFirst({
    where: {
      organizationId: e.organizationId,
      formId: e.registrationFormId,
      form: { organizationId: e.organizationId, eventId: e.id },
    },
    orderBy: { number: "desc" },
    select: { id: true, definition: true, number: true },
  });
}
function mutation(
  db: PrismaClient,
  action: "public" | "manual" | "settings" | "edit" | "status",
): RequestHandler {
  return async (req, res) => {
    const isPublic = action === "public";
    const target = isPublic
      ? await db.event.findUnique({
          where: { publicSlug: String(req.params.slug) },
          select: { id: true, organizationId: true },
        })
      : {
          id: String(req.params.eventId),
          organizationId: res.locals.membership.organizationId as string,
        };
    if (!target) {
      res.status(404).json(missing);
      return;
    }
    const { organizationId, id: eventId } = target;
    const scope = { organizationId, eventId };
    const actorId: string | null = isPublic ? null : res.locals.auth.user.id;
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
      const event = await tx.event.findFirst({
        where: {
          organizationId,
          id: eventId,
          organization: { status: "ACTIVE" },
        },
        include: { organization: { select: { name: true } } },
      });
      if (!event) return 404;
      if (actorId) {
        const member = await tx.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId, userId: actorId } },
          include: {
            organization: { select: { status: true } },
            user: { select: { isActive: true } },
          },
        });
        const can = (p: Permission) =>
          authorizeMembership(member, actorId, organizationId, p);
        if (
          !member?.user.isActive ||
          !can("events:read") ||
          !(action === "settings"
            ? can("registrations:manage")
            : can("participants:read") && can("participants:manage"))
        )
          return 403;
      }
      async function log(subjectId: string, verb: string) {
        await tx.auditLog.create({
          data: {
            organizationId,
            actorId,
            subjectId,
            subjectType: action === "settings" ? "event" : "registration",
            action: "registration." + verb,
          },
        });
      }
      if (action === "settings") {
        const config = settings.safeParse(req.body);
        if (!config.success) return 400;
        const {
          registrationFormId,
          accepting,
          opensAt,
          closesAt,
          uniqueEmail,
        } = config.data;
        if (
          accepting &&
          (event.status !== "PUBLISHED" ||
            !event.endsAt ||
            event.endsAt <= new Date() ||
            (opensAt && new Date(opensAt) >= event.endsAt))
        )
          return 409;
        if (
          registrationFormId &&
          !(await tx.eventForm.findFirst({
            where: { ...scope, id: registrationFormId, published: { gt: 0 } },
          }))
        )
          return 404;
        await tx.event.update({
          where: { organizationId, id: eventId },
          data: {
            registrationFormId,
            accepting,
            uniqueEmail,
            opensAt: opensAt ? new Date(opensAt) : null,
            closesAt: closesAt ? new Date(closesAt) : null,
          },
        });
        await log(eventId, "settings");
        return { ok: true };
      }
      const duplicate = (email: string, id?: string) =>
        event.uniqueEmail &&
        tx.registration.findFirst({
          where: {
            ...scope,
            ...active,
            email,
            ...(id ? { id: { not: id } } : {}),
          },
          select: { id: true },
        });
      if (action === "edit" || action === "status") {
        const id = String(req.params.id);
        const row = await tx.registration.findFirst({
          where: { ...scope, id },
          select: { status: true, versionId: true, email: true },
        });
        if (!row) return 404;
        if (row.status === "CANCELLED" || row.status === "REJECTED") return 409;
        if (action === "status") {
          const change = statusChange.safeParse(req.body);
          if (!change.success) return 400;
          if (
            change.data.status === row.status ||
            (change.data.status === "CONFIRMED" && event.status !== "PUBLISHED")
          )
            return 409;
          await tx.registration.update({
            where: { ...scope, id },
            data: change.data,
          });
          const ref = { organizationId, registrationId: id };
          if (change.data.status === "CONFIRMED")
            await issue(tx, ref, actorId!);
          else await revoke(tx, ref, actorId!);
          if (change.data.status === "CONFIRMED")
            await automatic(
              tx,
              organizationId,
              eventId,
              ["CONFIRMED", "QR", "REMINDER", "THANKS"],
              id,
            );
          if (change.data.status === "REJECTED")
            await automatic(tx, organizationId, eventId, ["REJECTED"], id);
          await log(id, change.data.status.toLowerCase());
        } else {
          const version = await tx.formVersion.findFirst({
            where: { organizationId, id: row.versionId, form: scope },
          });
          const person = participant.safeParse(req.body);
          if (
            !version ||
            !person.success ||
            !validateAnswers(
              publishable.parse(version.definition),
              person.data.answers,
            )
          )
            return 400;
          if (await duplicate(person.data.email, id)) return 409;
          if (row.email !== person.data.email) {
            await tx.mailJob.updateMany({
              where: {
                organizationId,
                eventId,
                registrationId: id,
                state: { in: ["PENDING", "PAUSED", "DISABLED", "FAILED"] },
              },
              data: {
                state: "CANCELLED",
                error: "Cambio de correo del participante",
              },
            });
          }
          await tx.registration.update({
            where: { ...scope, id },
            data: {
              ...person.data,
              ...(row.email !== person.data.email
                ? { promoAt: null, promoToken: null }
                : {}),
            },
          });
          await log(id, "edit");
        }
        return { ok: true };
      }
      if (!available(event)) return 409;
      const version = await latest(tx, event);
      const parsed = submission.safeParse(req.body);
      if (!parsed.success) return 400;
      if (!version || version.id !== parsed.data.versionId) return 409;
      const definition = publishable.parse(version.definition);
      const { name, email, answers } = parsed.data;
      if (!validateAnswers(definition, answers)) return 400;
      if (
        (event.capacity !== null &&
          (await tx.registration.count({ where: { ...scope, ...active } })) >=
            event.capacity) ||
        (await duplicate(email))
      )
        return 409;
      const row = await tx.registration.create({
        data: {
          ...scope,
          versionId: version.id,
          name,
          email,
          answers,
          manual: !isPublic,
          ...(isPublic && parsed.data.promo
            ? { promoAt: new Date(), promoToken: randomUUID() }
            : {}),
          consentAt: new Date(),
          consentText: isPublic
            ? consent(event.organization.name)
            : manualConsent,
        },
        select: { id: true },
      });
      await automatic(tx, organizationId, eventId, ["RECEIVED"], row.id);
      await log(row.id, action);
      return { id: row.id, confirmation: definition.confirmation };
    });
    if (typeof result === "number") {
      res
        .status(result)
        .json(
          result === 400
            ? { error: "Revisa los datos y las respuestas obligatorias." }
            : result === 409
              ? blocked
              : missing,
        );
      return;
    }
    res.status(action === "manual" || isPublic ? 201 : 200).json(result);
  };
}
export function portalRouter(db: PrismaClient) {
  const router = Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      !allowedOrigins.includes(req.get("origin") || "")
    ) {
      res.status(403).json(missing);
      return;
    }
    next();
  });
  router.get("/:slug", async (req, res) => {
    const event = await db.event.findFirst({
      where: {
        publicSlug: req.params.slug,
        status: "PUBLISHED",
        accepting: true,
        organization: { status: "ACTIVE" },
      },
      include: { organization: { select: { name: true } } },
    });
    if (!event || !available(event)) {
      res.status(404).json(missing);
      return;
    }
    const version = await latest(db, event);
    if (!version) {
      res.status(404).json(missing);
      return;
    }
    const { name, description, mode, startsAt, endsAt, timezone, capacity } =
      event;
    const full =
      capacity !== null &&
      (await db.registration.count({
        where: {
          organizationId: event.organizationId,
          eventId: event.id,
          ...active,
        },
      })) >= capacity;
    res.json({
      name,
      description,
      mode,
      startsAt,
      endsAt,
      timezone,
      organization: event.organization.name,
      consent: consent(event.organization.name),
      full,
      versionId: version.id,
      definition: version.definition,
    });
  });
  router.post(
    "/:slug",
    rateLimit({
      windowMs: 60000,
      limit: 15,
      legacyHeaders: false,
      standardHeaders: "draft-8",
      message: { error: "Demasiados intentos. Espera un minuto." },
    }),
    mutation(db, "public"),
  );
  return router;
}
export function registrationRouter(db: PrismaClient) {
  const router = Router({ mergeParams: true });
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    const m = res.locals.membership;
    const can = (p: Permission) =>
      authorizeMembership(m, m.userId, m.organizationId, p);
    const read = can("participants:read"),
      configure = can("registrations:manage");
    if (!read && !configure) {
      res.status(403).json(missing);
      return;
    }
    res.locals.rights = {
      read,
      manage: read && can("participants:manage"),
      qr: read && can("qr:generate") && can("organization:read"),
      configure,
    };
    next();
  });
  router.get("/", async (_req, res) => {
    const organizationId: string = res.locals.membership.organizationId;
    res.json({
      events: await db.event.findMany({
        where: { organizationId },
        select: {
          id: true,
          name: true,
          status: true,
          startsAt: true,
          timezone: true,
        },
        orderBy: { startsAt: "desc" },
      }),
    });
  });
  router.get("/:eventId", async (req, res) => {
    const organizationId: string = res.locals.membership.organizationId;
    const eventId = req.params.eventId;
    const where = { organizationId, eventId };
    const rights = res.locals.rights;
    const event = await db.event.findFirst({
      where: { organizationId, id: eventId },
    });
    if (!event) {
      res.status(404).json(missing);
      return;
    }
    const {
      accepting,
      opensAt,
      closesAt,
      uniqueEmail,
      registrationFormId,
      capacity,
      publicSlug,
    } = event;
    const forms = await db.eventForm.findMany({
      where: { ...where, published: { gt: 0 } },
      select: { id: true, title: true, published: true },
    });
    const version = await latest(db, event);
    const rows = rights.read
      ? await db.registration.findMany({
          where,
          select: {
            id: true,
            name: true,
            email: true,
            answers: true,
            status: true,
            createdAt: true,
            manual: true,
            versionId: true,
          },
          orderBy: { createdAt: "desc" },
        })
      : [];
    const versions = await db.formVersion.findMany({
      where: {
        organizationId,
        id: { in: [...new Set(rows.map((r) => r.versionId))] },
        form: where,
      },
      select: { id: true, definition: true, number: true },
    });
    const used = await db.registration.count({
      where: { ...where, ...active },
    });
    res.json({
      rights,
      forms,
      rows,
      versions: versions.map((v) => ({
        ...v,
        definition: {
          ...publishable.parse(v.definition),
          logo: "",
          header: "",
        },
      })),
      version,
      capacity,
      used,
      publicSlug,
      open: available(event),
      settings: {
        accepting,
        opensAt,
        closesAt,
        uniqueEmail,
        registrationFormId,
      },
    });
  });
  router.put("/:eventId/settings", mutation(db, "settings"));
  router.post("/:eventId", mutation(db, "manual"));
  router.put("/:eventId/participants/:id", mutation(db, "edit"));
  router.post("/:eventId/participants/:id/status", mutation(db, "status"));
  return router;
}
