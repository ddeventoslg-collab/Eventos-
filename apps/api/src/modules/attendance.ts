import { Router } from "express";
import { z } from "zod";
import type {
  Prisma,
  PrismaClient,
  AttendancePlan,
  Event,
} from "@prisma/client";
import { authorizeMembership } from "../security/permissions.js";

type Tx = Prisma.TransactionClient;
type Context = { organizationId: string; eventId: string; actorId: string };
const instant = z.string().datetime();
const slots = z
  .array(
    z
      .object({
        label: z.string().trim().min(1).max(80),
        start: instant,
        end: instant,
      })
      .strict(),
  )
  .min(1)
  .max(100);
const version = z.number().int().nonnegative();
const config = z
  .object({
    version,
    mode: z.enum(["SINGLE", "PAIR", "DAY", "SESSION"]),
    slots,
    threshold: z.number().int().min(1).max(100),
  })
  .strict();
export const stamp = z
  .object({ version, slot: version, direction: z.enum(["IN", "OUT"]) })
  .strict();
const manual = stamp.extend({ registrationId: z.string().uuid() });
const correction = z
  .object({
    registrationId: z.string().uuid(),
    revision: version,
    slot: version,
    version,
    entered: instant.nullable(),
    exited: instant.nullable(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();
type Timing = Pick<Event, "startsAt" | "endsAt" | "status">;
function windowValid(
  event: Omit<Timing, "status">,
  start: number,
  end: number,
) {
  return (
    event.startsAt &&
    event.endsAt &&
    +event.startsAt <= start &&
    start < end &&
    end <= +event.endsAt
  );
}
function validPlan(
  event: Pick<Event, "startsAt" | "endsAt" | "timezone">,
  input: z.infer<typeof config>,
) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: event.timezone });
  const seen = new Set<string>();
  if (["SINGLE", "PAIR"].includes(input.mode) && input.slots.length !== 1)
    return false;
  return input.slots.every((s, i) => {
    const start = Date.parse(s.start),
      end = Date.parse(s.end);
    if (
      !windowValid(event, start, end) ||
      (i && Date.parse(input.slots[i - 1]!.end) > start)
    )
      return false;
    const key =
      input.mode === "DAY" ? day.format(start) : s.label.toLowerCase();
    if (seen.has(key) || (input.mode === "DAY" && day.format(end - 1) !== key))
      return false;
    seen.add(key);
    return true;
  });
}
export function fitsSchedule(
  event: Pick<Event, "startsAt" | "endsAt" | "timezone">,
  plan: AttendancePlan,
) {
  return validPlan(
    event,
    config.parse({
      mode: plan.mode,
      threshold: plan.threshold,
      version: plan.version,
      slots: plan.slots,
    }),
  );
}
async function audit(tx: Tx, c: Context, action: string, id?: string) {
  await tx.auditLog.create({
    data: {
      organizationId: c.organizationId,
      actorId: c.actorId,
      action: "attendance." + action,
      subjectType: id ? "attendanceRevision" : "event",
      subjectId: id ?? c.eventId,
    },
  });
}
function planFor(tx: Tx, { organizationId, eventId }: Context) {
  return tx.attendancePlan.findUnique({
    where: { organizationId_eventId: { organizationId, eventId } },
  });
}
export async function record(
  tx: Tx,
  c: Context,
  event: Timing,
  registrationId: string,
  input: z.infer<typeof stamp> | z.infer<typeof correction>,
  source: "QR" | "MANUAL" | "CORRECTION",
) {
  const plan = await planFor(tx, c);
  const slot = plan && slots.parse(plan.slots)[input.slot];
  if (!plan || !slot || plan.version !== input.version) return "STALE";
  const start = Date.parse(slot.start),
    end = Date.parse(slot.end),
    now = new Date();
  const ref = {
    organizationId: c.organizationId,
    registrationId,
    slot: input.slot,
  };
  const last = await tx.attendanceRevision.findFirst({
    where: ref,
    orderBy: { revision: "desc" },
  });
  const pair = plan.mode === "PAIR";
  let entered = last?.entered ?? null,
    exited = last?.exited ?? null,
    reason = null;
  if ("reason" in input) {
    if (input.revision !== (last?.revision ?? 0)) return "STALE";
    entered = input.entered ? new Date(input.entered) : null;
    exited = input.exited ? new Date(input.exited) : null;
    reason = input.reason;
    if (
      !["PUBLISHED", "COMPLETED"].includes(event.status) ||
      (!entered && !last?.entered) ||
      (entered && (+entered < start || +entered >= end || entered > now)) ||
      (exited &&
        (!pair ||
          !entered ||
          exited < entered ||
          +exited >= end ||
          exited > now))
    )
      return "BAD_TIME";
  } else {
    if (
      event.status !== "PUBLISHED" ||
      !windowValid(event, start, end) ||
      +now < start ||
      +now >= end
    )
      return "OUTSIDE";
    if (input.direction === "OUT") {
      if (!pair || !entered) return "NO_ENTRY";
      if (exited) return "DUPLICATE";
      exited = now;
    } else {
      if (entered) return "DUPLICATE";
      entered = now;
    }
  }
  const entry = await tx.attendanceRevision.create({
    data: {
      ...ref,
      actorId: c.actorId,
      entered,
      exited,
      reason,
      revision: (last?.revision ?? 0) + 1,
      source,
    },
  });
  const result = reason
    ? "CORRECTED"
    : exited
      ? "EXITED"
      : pair
        ? "ENTERED"
        : "RECORDED";
  await audit(tx, c, source + "." + result, entry.id);
  return result;
}
export function summary(
  plan: AttendancePlan | null,
  history: {
    slot: number;
    entered: Date | null;
    exited: Date | null;
    revision: number;
  }[],
) {
  const current = plan
    ? slots
        .parse(plan.slots)
        .map((_, i) => history.find((h) => h.slot === i) ?? null)
    : [];
  const count = current.filter(
    (h) => h?.entered && (plan?.mode !== "PAIR" || h.exited),
  ).length;
  const percent = current.length ? (100 * count) / current.length : 0;
  return {
    current,
    attended: current.some((h) => h?.entered),
    present:
      plan?.mode === "PAIR" && !!current[0]?.entered && !current[0].exited,
    percent: Math.floor(percent * 100) / 100,
    eligible: !!plan && percent >= plan.threshold,
  };
}
export function attendanceRouter(db: PrismaClient) {
  const router = Router({ mergeParams: true });
  router.get("/", async (_req, res) => {
    const m = res.locals.membership;
    res.json({
      events: await db.event.findMany({
        where: { organizationId: m.organizationId },
        select: {
          id: true,
          name: true,
          timezone: true,
          startsAt: true,
          endsAt: true,
          status: true,
        },
        orderBy: { startsAt: "desc" },
      }),
    });
  });
  router.get("/:eventId", async (req, res) => {
    const m = res.locals.membership,
      organizationId: string = m.organizationId,
      eventId = req.params.eventId;
    const admin =
      authorizeMembership(m, m.userId, organizationId, "events:update") &&
      authorizeMembership(m, m.userId, organizationId, "participants:read");
    const result = await db.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: { organizationId, id: eventId },
        select: { attendancePlan: true, status: true },
      });
      if (!event) return null;
      const plan = event.attendancePlan;
      const rows = await tx.registration.findMany({
        where: { organizationId, eventId, status: "CONFIRMED" },
        select: {
          id: true,
          name: true,
          attendance: {
            where: { organizationId },
            orderBy: { revision: "desc" },
            select: {
              slot: true,
              revision: true,
              entered: true,
              exited: true,
              source: true,
              createdAt: true,
              actorId: admin,
              reason: admin,
            },
          },
        },
        orderBy: { name: "asc" },
      });
      return {
        admin,
        plan,
        rows: rows.map(({ attendance, ...r }) => ({
          ...r,
          ...summary(plan, attendance),
          history: admin ? attendance : undefined,
        })),
      };
    });
    if (!result) {
      res.status(404).json({ error: "Evento no disponible." });
      return;
    }
    res.json(result);
  });
  router.post("/:eventId/:action", async (req, res) => {
    const { eventId, action } = req.params;
    const organizationId: string = res.locals.membership.organizationId,
      actorId: string = res.locals.auth.user.id;
    const c = { organizationId, eventId, actorId };
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
      const m = await tx.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: actorId } },
        include: {
          organization: { select: { status: true } },
          user: { select: { isActive: true } },
        },
      });
      if (
        !m?.user.isActive ||
        !authorizeMembership(m, actorId, organizationId, "attendance:manage") ||
        (action !== "manual" &&
          (!authorizeMembership(m, actorId, organizationId, "events:update") ||
            !authorizeMembership(
              m,
              actorId,
              organizationId,
              "participants:read",
            )))
      )
        return 403;
      const event = await tx.event.findFirst({
        where: { organizationId, id: eventId },
      });
      if (!event) return 404;
      if (action === "plan") {
        const parsed = config.safeParse(req.body);
        if (!parsed.success || !validPlan(event, parsed.data)) return 400;
        const previous = await planFor(tx, c);
        const { version, ...data } = parsed.data;
        if (
          version !== (previous?.version ?? 0) ||
          !["PUBLISHED", "DRAFT"].includes(event.status)
        )
          return "STALE";
        if (
          previous &&
          (previous.mode !== data.mode ||
            JSON.stringify(slots.parse(previous.slots)) !==
              JSON.stringify(data.slots)) &&
          (await tx.attendanceRevision.count({
            where: {
              organizationId,
              registration: { organizationId, eventId },
            },
          }))
        )
          return "LOCKED";
        const values = { ...data, version: version + 1 };
        await tx.attendancePlan.upsert({
          where: { organizationId_eventId: { organizationId, eventId } },
          create: { organizationId, eventId, ...values },
          update: values,
        });
        await audit(tx, c, "plan");
        return "SAVED";
      }
      if (action !== "manual" && action !== "correct") return 404;
      const parsed = (action === "manual" ? manual : correction).safeParse(
        req.body,
      );
      if (!parsed.success) return 400;
      const { registrationId } = parsed.data;
      if (
        !(await tx.registration.findFirst({
          where: {
            id: registrationId,
            organizationId,
            eventId,
            status: "CONFIRMED",
          },
          select: { id: true },
        }))
      )
        return 404;
      return record(
        tx,
        c,
        event,
        registrationId,
        parsed.data,
        action === "manual" ? "MANUAL" : "CORRECTION",
      );
    });
    if (typeof result === "number") {
      res.status(result).json({
        error:
          result === 400
            ? "Valida los datos y horarios del evento. Evita solapamientos y días repetidos."
            : "Operación no disponible.",
      });
      return;
    }
    const errors: Record<string, string> = {
      LOCKED: "Ya hay registros. Solo puedes cambiar el mínimo.",
      STALE: "Actualiza el panel antes de continuar.",
      BAD_TIME:
        "Revisa el horario, la entrada y la salida. No se admiten horas futuras.",
      OUTSIDE: "Fuera del horario habilitado.",
      NO_ENTRY: "Se requiere una entrada previa.",
      DUPLICATE: "Ya se registró esta marca.",
    };
    if (errors[result]) {
      res.status(409).json({ error: errors[result] });
      return;
    }
    res.json({ status: result });
  });
  return router;
}
