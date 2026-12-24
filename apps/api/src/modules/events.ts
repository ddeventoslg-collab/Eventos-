import { randomUUID } from "node:crypto";
import { automatic, reschedule } from "../services/mailSchedule.js";
import { fitsSchedule } from "./attendance.js";
import type { PrismaClient, Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import {
  authorizeMembership,
  type Permission,
} from "../security/permissions.js";

const states = z.enum(["DRAFT", "PUBLISHED", "COMPLETED", "CANCELLED"]);
const mode = z.enum(["IN_PERSON", "ONLINE", "HYBRID"]);
const instant = z
  .string()
  .datetime()
  .transform((v) => new Date(v))
  .refine((d) => d.getUTCFullYear() >= 1000 && d.getUTCFullYear() <= 9999);
const fields = z
  .object({
    name: z.string().trim().min(2).max(191),
    description: z.string().trim().max(4000).default(""),
    location: z.string().trim().min(2).max(500),
    mode,
    capacity: z.number().int().positive().max(2147483647).nullable(),
    startsAt: instant,
    endsAt: instant,
    timezone: z
      .string()
      .max(64)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat("es", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      })
      .default("America/Bogota"),
  })
  .strict()
  .refine((v) => v.endsAt > v.startsAt);
const filters = z
  .object({
    q: z.string().trim().max(191).optional(),
    status: states.optional(),
    upcoming: z.literal("true").optional(),
    mode: mode.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();
const visible = {
  id: true,
  name: true,
  description: true,
  location: true,
  mode: true,
  capacity: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  status: true,
  updatedAt: true,
} as const;
const actions = {
  publish: { from: ["DRAFT"], to: "PUBLISHED", permission: "events:update" },
  complete: {
    from: ["PUBLISHED"],
    to: "COMPLETED",
    permission: "events:update",
  },
  cancel: {
    from: ["DRAFT", "PUBLISHED"],
    to: "CANCELLED",
    permission: "events:archive",
  },
} as const;
const actionSchema = z.enum(["publish", "complete", "cancel"]);
const unavailable = { error: "Evento no disponible." };

export function eventRouter(prisma: PrismaClient) {
  const router = Router({ mergeParams: true });
  router.use(async (req, res, next) => {
    const organizationId = (req.params as Record<string, string>)
      .organizationId;
    const userId: string = res.locals.auth.user.id;
    if (!organizationId || organizationId.length > 191) {
      res.status(404).json(unavailable);
      return;
    }
    const member = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { organization: { select: { status: true } } },
    });
    const can = (permission: Permission) =>
      authorizeMembership(member, userId, organizationId, permission);
    if (!can("events:read")) {
      res.status(404).json(unavailable);
      return;
    }
    res.locals.scope = {
      organizationId,
      rights: {
        create: can("events:create"),
        update: can("events:update"),
        cancel: can("events:archive"),
      },
    };
    next();
  });
  router.get("/", async (req, res) => {
    const query = filters.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: "Filtros inválidos." });
      return;
    }
    const { q, status, mode, page, upcoming } = query.data;
    const { organizationId, rights } = res.locals.scope;
    const where: Prisma.EventWhereInput = {
      organizationId,
      status: status ?? { in: states.options },
      ...(upcoming
        ? { status: "PUBLISHED" as const, startsAt: { gte: new Date() } }
        : {}),
      mode,
      ...(q
        ? { OR: [{ name: { contains: q } }, { location: { contains: q } }] }
        : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.event.findMany({
        where,
        select: visible,
        orderBy: [{ startsAt: upcoming ? "asc" : "desc" }, { id: "asc" }],
        take: upcoming ? 3 : 20,
        skip: (page - 1) * 20,
      }),
      prisma.event.count({ where }),
    ]);
    res.json({ items, total, rights });
  });
  router.get("/:id", async (req, res) => {
    const { organizationId, rights } = res.locals.scope;
    const event = await prisma.event.findFirst({
      where: {
        id: req.params.id,
        organizationId,
        status: { in: states.options },
      },
      select: visible,
    });
    if (!event) {
      res.status(404).json(unavailable);
      return;
    }
    res.json({ event, rights });
  });
  function write(
    operation: "create" | "edit" | keyof typeof actions,
  ): import("express").RequestHandler {
    return async (req, res) => {
      const action = actionSchema.safeParse(operation);
      const transition = action.success ? actions[action.data] : null;
      const input = fields.safeParse(req.body);
      if (
        transition
          ? !z
              .object({ confirm: z.literal(true) })
              .strict()
              .safeParse(req.body).success
          : !input.success
      ) {
        res.status(400).json({
          error: transition
            ? "Confirma la acción."
            : "Revisa los campos, el aforo y el orden de las fechas.",
        });
        return;
      }
      const organizationId: string = res.locals.scope.organizationId;
      const userId: string = res.locals.auth.user.id;
      const permission =
        transition?.permission ??
        (operation === "create" ? "events:create" : "events:update");
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
        const member = await tx.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
          include: {
            organization: { select: { status: true } },
            user: { select: { isActive: true } },
          },
        });
        if (
          !member?.user.isActive ||
          !authorizeMembership(member, userId, organizationId, "events:read") ||
          !authorizeMembership(member, userId, organizationId, permission)
        )
          return 403;
        const id = String(req.params.id ?? "");
        let event;
        if (operation === "create" && input.success) {
          event = await tx.event.create({
            data: {
              ...input.data,
              organizationId,
              organizerId: userId,
              publicSlug: randomUUID(),
            },
            select: visible,
          });
        } else {
          const current = await tx.event.findFirst({
            where: { id, organizationId },
            select: visible,
          });
          if (!current) return 404;
          const from: readonly string[] = transition?.from ?? [
            "DRAFT",
            "PUBLISHED",
          ];
          if (!from.includes(current.status)) return 409;
          if (
            transition?.to === "PUBLISHED" &&
            (!current.location ||
              !current.startsAt ||
              !current.endsAt ||
              current.endsAt <= new Date())
          )
            return 409;
          if (
            transition?.to === "COMPLETED" &&
            (!current.startsAt || current.startsAt > new Date())
          )
            return 409;
          if (
            input.success &&
            current.status === "PUBLISHED" &&
            input.data.endsAt <= new Date()
          )
            return 409;
          if (!transition && !input.success) return 400;
          if (
            input.success &&
            input.data.capacity !== null &&
            input.data.capacity <
              (await tx.registration.count({
                where: {
                  organizationId,
                  eventId: id,
                  status: { in: ["PENDING", "CONFIRMED"] },
                },
              }))
          )
            return 409;
          if (input.success) {
            const plan = await tx.attendancePlan.findFirst({
              where: { organizationId, eventId: id },
            });
            if (plan && !fitsSchedule(input.data, plan)) return 409;
          }
          event = await tx.event.update({
            where: { id, organizationId },
            data: input.success ? input.data : { status: transition!.to },
            select: visible,
          });
          if (operation === "cancel")
            await automatic(tx, organizationId, id, ["CANCELLED"]);
          if (
            input.success &&
            (current.location !== event.location ||
              current.timezone !== event.timezone ||
              current.startsAt?.getTime() !== event.startsAt?.getTime() ||
              current.endsAt?.getTime() !== event.endsAt?.getTime())
          )
            await automatic(tx, organizationId, id, ["CHANGED"]);
          await reschedule(tx, organizationId, id);
        }
        await tx.auditLog.create({
          data: {
            organizationId,
            actorId: userId,
            subjectType: "event",
            subjectId: event.id,
            action: "event." + operation,
          },
        });
        return event;
      });
      if (typeof result === "number") {
        res.status(result).json({
          error:
            result === 409
              ? "El estado o las fechas del evento impiden esta acción."
              : result === 403
                ? "No tienes permiso para esta acción."
                : unavailable.error,
        });
        return;
      }
      res.status(operation === "create" ? 201 : 200).json({ event: result });
    };
  }
  router.post("/", write("create"));
  router.put("/:id", write("edit"));
  for (const key of actionSchema.options)
    router.post("/:id/" + key, write(key));
  return router;
}
