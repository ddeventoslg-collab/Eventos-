import { createHmac, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { authorizeMembership } from "../security/permissions.js";
import { hashToken } from "../security/tokens.js";
import { stamp, record } from "./attendance.js";
import { env } from "../config/env.js";

type Tx = Prisma.TransactionClient;
type Ref = { organizationId: string; registrationId: string };
function identifier(pass: Ref & { id: string }) {
  const key = env.QR_SIGNING_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key))
    throw Error("Falta configuración QR");
  return (
    "EF1-" +
    createHmac("sha256", Buffer.from(key, "hex"))
      .update(
        JSON.stringify([pass.organizationId, pass.registrationId, pass.id]),
      )
      .digest("base64url")
  );
}
export function reveal(pass: Ref & { id: string; digest: string }) {
  const code = identifier(pass);
  if (hashToken(code) !== pass.digest) throw Error("Revisa la clave QR");
  return { id: pass.id, registrationId: pass.registrationId, code };
}
export async function issue(tx: Tx, ref: Ref, actorId: string) {
  const pass = { ...ref, id: randomUUID() };
  const digest = hashToken(identifier(pass));
  await tx.qrPass.create({ data: { ...pass, digest } });
  await audit(tx, ref.organizationId, actorId, "issued", ref.registrationId);
  return { ...pass, digest };
}
export async function revoke(tx: Tx, ref: Ref, actorId: string) {
  const { count } = await tx.qrPass.updateMany({
    where: { ...ref, active: true },
    data: { active: null, revokedAt: new Date() },
  });
  if (count)
    await audit(tx, ref.organizationId, actorId, "revoked", ref.registrationId);
}
async function audit(
  tx: Tx,
  organizationId: string,
  actorId: string,
  verb: string,
  subjectId: string,
  subjectType = "registration",
) {
  await tx.auditLog.create({
    data: {
      organizationId,
      actorId,
      action: "qr." + verb,
      subjectId,
      subjectType,
    },
  });
}
const valid = z
  .object({
    code: z.string().regex(/^EF1-[A-Za-z0-9_-]{43}$/),
    mark: stamp.optional(),
  })
  .strict();
const action = z
  .object({
    operation: z.enum(["view", "download", "generate", "revoke", "regenerate"]),
    previous: z.string().uuid().nullable().optional(),
  })
  .strict();
const batch = z
  .object({ operation: z.enum(["generate", "download"]) })
  .strict();
const missing = { error: "Recurso no disponible." };
export function qrRouter(db: PrismaClient) {
  const router = Router({ mergeParams: true });
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 150,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Demasiadas solicitudes. Espera un minuto." },
    }),
  );
  router.get("/events", async (_req, res) => {
    const m = res.locals.membership;
    if (!authorizeMembership(m, m.userId, m.organizationId, "qr:scan")) {
      res.status(403).json(missing);
      return;
    }
    res.json({
      events: await db.event.findMany({
        where: {
          organizationId: m.organizationId,
          status: { in: ["PUBLISHED", "CANCELLED", "COMPLETED"] },
        },
        select: {
          id: true,
          name: true,
          startsAt: true,
          timezone: true,
          status: true,
          attendancePlan: authorizeMembership(
            m,
            m.userId,
            m.organizationId,
            "attendance:manage",
          )
            ? { select: { version: true, mode: true, slots: true } }
            : false,
        },
        orderBy: { startsAt: "desc" },
      }),
    });
  });
  function handle(mode: "scan" | "batch" | "item"): RequestHandler {
    return async (req, res) => {
      const organizationId: string = res.locals.membership.organizationId;
      const userId: string = res.locals.auth.user.id;
      const eventId = String(req.params.eventId);
      const result = await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
          const m = await tx.organizationMember.findUnique({
            where: { organizationId_userId: { organizationId, userId } },
            include: {
              organization: { select: { status: true } },
              user: { select: { isActive: true } },
            },
          });
          const can = (
            p: "qr:scan" | "qr:generate" | "participants:read" | "events:read",
          ) => authorizeMembership(m, userId, organizationId, p);
          if (
            !m?.user.isActive ||
            !(mode === "scan"
              ? can("qr:scan")
              : can("qr:generate") &&
                can("participants:read") &&
                can("events:read"))
          )
            return 403;
          const event = await tx.event.findFirst({
            where: { organizationId, id: eventId },
            select: { status: true, startsAt: true, endsAt: true },
          });
          if (!event) return 404;
          const closed =
            event.status !== "PUBLISHED" ||
            !event.endsAt ||
            event.endsAt <= new Date();
          if (mode === "scan") {
            const input = valid.safeParse(req.body);
            if (
              input.success &&
              input.data.mark &&
              !authorizeMembership(
                m,
                userId,
                organizationId,
                "attendance:manage",
              )
            )
              return 403;
            const pass = input.success
              ? await tx.qrPass.findFirst({
                  where: { organizationId, digest: hashToken(input.data.code) },
                  select: {
                    active: true,
                    registration: {
                      select: {
                        id: true,
                        eventId: true,
                        status: true,
                        name: true,
                      },
                    },
                  },
                })
              : null;
            const row = pass?.registration;
            const status = closed
              ? event.status === "CANCELLED"
                ? "EVENT_CANCELLED"
                : "EVENT_CLOSED"
              : !input.success
                ? "INVALID"
                : !row
                  ? "NOT_FOUND"
                  : row.eventId !== eventId
                    ? "OTHER_EVENT"
                    : row.status === "CANCELLED"
                      ? "CANCELLED"
                      : row.status === "REJECTED"
                        ? "REJECTED"
                        : !pass?.active
                          ? "REVOKED"
                          : row.status !== "CONFIRMED"
                            ? "INVALID"
                            : "VALID";
            await audit(
              tx,
              organizationId,
              userId,
              "verify." + status,
              eventId,
              "event",
            );
            if (status === "VALID" && row && input.success && input.data.mark) {
              const outcome = await record(
                tx,
                { organizationId, eventId, actorId: userId },
                event,
                row.id,
                input.data.mark,
                "QR",
              );
              return { status: outcome, name: row.name };
            }
            return status === "VALID"
              ? { status, name: row!.name }
              : { status };
          }
          if (closed) return 409;
          const where = {
            organizationId,
            eventId,
            status: "CONFIRMED" as const,
          };
          if (mode === "batch") {
            const input = batch.safeParse(req.body);
            if (!input.success) return 400;
            if (input.data.operation === "generate") {
              const rows = await tx.registration.findMany({
                where: { ...where, passes: { none: { organizationId } } },
                select: { id: true },
                take: 101,
              });
              for (const row of rows.slice(0, 100))
                await issue(
                  tx,
                  { organizationId, registrationId: row.id },
                  userId,
                );
              return {
                issued: Math.min(100, rows.length),
                more: rows.length > 100,
              };
            }
            const passes = await tx.qrPass.findMany({
              where: { organizationId, active: true, registration: where },
              select: {
                id: true,
                organizationId: true,
                registrationId: true,
                digest: true,
              },
            });
            await audit(tx, organizationId, userId, "export", eventId, "event");
            return { passes: passes.map(reveal) };
          }
          const input = action.safeParse(req.body);
          if (!input.success) return 400;
          const registrationId = String(req.params.id);
          const row = await tx.registration.findFirst({
            where: { ...where, id: registrationId },
            select: { id: true },
          });
          if (!row) return 404;
          const ref = { organizationId, registrationId };
          const current = await tx.qrPass.findFirst({
            where: { ...ref, active: true },
          });
          const { operation, previous } = input.data;
          if (operation === "view" || operation === "download") {
            if (
              operation === "download" &&
              (!current || previous !== current.id)
            )
              return 409;
            await audit(tx, organizationId, userId, operation, registrationId);
            return { pass: current ? reveal(current) : null };
          }
          if (
            previous !== (current?.id ?? null) ||
            (operation === "revoke" && !current) ||
            (operation === "generate" && current)
          )
            return 409;
          if (current) await revoke(tx, ref, userId);
          if (operation === "revoke") return { pass: null };
          if (operation === "regenerate")
            await audit(
              tx,
              organizationId,
              userId,
              "regenerated",
              registrationId,
            );
          return { pass: reveal(await issue(tx, ref, userId)) };
        },
        { timeout: 20000 },
      );
      if (typeof result === "number") {
        res.status(result).json(
          result === 409
            ? {
                error:
                  "El evento está cerrado o el código cambió. Actualiza la ficha.",
              }
            : missing,
        );
        return;
      }
      res.json(result);
    };
  }
  router.post("/:eventId/verify", handle("scan"));
  router.post("/:eventId/batch", handle("batch"));
  router.post("/:eventId/participants/:id", handle("item"));
  return router;
}
