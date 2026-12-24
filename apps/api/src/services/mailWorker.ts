import type { PrismaClient, Prisma } from "@prisma/client";
import {
  authorizeMembership,
  type Permission,
} from "../security/permissions.js";
import { compose } from "./mailContent.js";
import { deliver, external, local, ProviderError } from "./mailProviders.js";
import { triggers, type Trigger } from "../modules/mailDesign.js";

export async function rights(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
) {
  const m = await tx.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    include: {
      organization: { select: { status: true } },
      user: { select: { isActive: true, emailVerifiedAt: true, email: true } },
    },
  });
  return {
    user: m?.user,
    can: (p: Permission) =>
      !!m?.user.isActive && authorizeMembership(m, userId, organizationId, p),
  };
}
const causes: Record<string, string> = {
  TRIAL: "Bloqueado por el límite de pruebas de Gmail.",
  CLIENT: "Verifica el cliente de envío y la activación de Gmail API.",
  PAUSED: "Revisa remitente, permisos y modo de envío.",
  REAUTH: "Vuelve a vincular el remitente.",
  UNKNOWN: "Resultado incierto. Comprueba con el proveedor antes de reenviar.",
  STALE: "Estado, autorización o adjunto ya no vigente.",
  TEMP: "Proveedor temporalmente no disponible.",
  FAILED: "El proveedor rechazó la solicitud o el mensaje no es válido.",
};
export async function processOne(
  db: PrismaClient,
  organizationId: string,
  send = deliver,
  build = compose,
) {
  const now = new Date();
  await db.mailJob.updateMany({
    where: {
      organizationId,
      state: "SENDING",
      updatedAt: { lt: new Date(+now - 300000) },
    },
    data: { state: "UNKNOWN", error: causes.UNKNOWN },
  });
  const claim = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${organizationId} FOR UPDATE`;
    const job = await tx.mailJob.findFirst({
      where: { organizationId, state: "PENDING", scheduled: { lte: now } },
      orderBy: [{ scheduled: "asc" }, { createdAt: "asc" }],
      omit: { localMime: true },
    });
    if (!job) return;
    const where = { organizationId, id: job.id, state: "PENDING" };
    const account = await tx.emailAccount.findFirst({
      where: { organizationId, id: job.senderId },
    });
    const actor = await rights(tx, organizationId, job.actorId);
    const owner =
      account && (await rights(tx, organizationId, account.ownerUserId));
    if (
      !account ||
      account.status !== "CONNECTED" ||
      !owner?.can("emails:connect") ||
      !owner.can("emails:send") ||
      !actor.can("emails:send") ||
      !actor.can("communications:manage") ||
      !actor.can("participants:read") ||
      !actor.can("events:read") ||
      (!account.localOnly && (!external || !owner.user?.emailVerifiedAt)) ||
      (account.localOnly && !local) ||
      (["QR", "RESEND_QR"].includes(job.kind) && !actor.can("qr:generate")) ||
      (["CERTIFICATE", "RESEND_PDF"].includes(job.kind) &&
        !actor.can("certificates:manage"))
    ) {
      await tx.mailJob.updateMany({
        where,
        data: { state: "PAUSED", error: causes.PAUSED },
      });
      return;
    }
    if (
      triggers.includes(job.kind as Trigger) &&
      !(await tx.mailRule.count({
        where: {
          organizationId,
          eventId: job.eventId,
          kind: job.kind,
          enabled: true,
        },
      }))
    ) {
      await tx.mailJob.updateMany({ where, data: { state: "DISABLED" } });
      return;
    }
    if (account.nextSend && account.nextSend > now) {
      await tx.mailJob.updateMany({
        where,
        data: { scheduled: account.nextSend },
      });
      return;
    }
    const delay = account.localOnly
      ? 0
      : account.provider === "GOOGLE"
        ? 3000
        : 6000;
    if (delay) {
      const limit = Number(process.env.EVENT_MAIL_DAILY_LIMIT ?? 100);
      const recent = await tx.mailJob.count({
        where: {
          organizationId,
          senderId: job.senderId,
          updatedAt: { gte: new Date(+now - 86400000) },
          state: { in: ["ACCEPTED", "UNKNOWN", "SENDING"] },
        },
      });
      if (!Number.isSafeInteger(limit) || recent >= limit) {
        await tx.mailJob.updateMany({
          where,
          data: {
            scheduled: new Date(+now + 3600000),
            error: "Límite diario del remitente",
          },
        });
        return;
      }
      await tx.emailAccount.updateMany({
        where: { organizationId, id: account.id },
        data: { nextSend: new Date(+now + delay) },
      });
    }
    if (
      !(
        await tx.mailJob.updateMany({
          where,
          data: { state: "SENDING", attempts: { increment: 1 }, error: null },
        })
      ).count
    )
      return;
    return { job, account };
  });
  if (!claim) return false;
  const { job, account } = claim;
  let state = "FAILED",
    error: string | null = null,
    mime: Buffer | undefined;
  let transmitting = false;
  try {
    const { to, raw } = await build(db, { ...job, localMime: null }, account);
    if (
      !(await db.emailAccount.count({
        where: {
          organizationId,
          id: job.senderId,
          status: "CONNECTED",
          lastConnectedAt: account.lastConnectedAt,
          senderEvents: { some: { organizationId, id: job.eventId } },
        },
      }))
    )
      throw new ProviderError("PAUSED");
    if (account.localOnly) {
      mime = raw;
      state = "LOCAL";
    } else {
      transmitting = true;
      await send(account, to, raw, job.id);
      state = "ACCEPTED";
    }
  } catch (e) {
    const code =
      e instanceof ProviderError
        ? e.message
        : transmitting
          ? "UNKNOWN"
          : "FAILED";
    error = causes[code] ?? causes.FAILED!;
    state =
      code === "TEMP" && job.attempts < 3
        ? "PENDING"
        : code === "REAUTH" || code === "PAUSED"
          ? "PAUSED"
          : code === "UNKNOWN"
            ? "UNKNOWN"
            : code === "STALE" || code === "TRIAL"
              ? "CANCELLED"
              : "FAILED";
    if (code === "REAUTH")
      await db.emailAccount.updateMany({
        where: {
          organizationId,
          id: account.id,
          lastConnectedAt: account.lastConnectedAt,
          status: "CONNECTED",
        },
        data: { status: "REAUTH_REQUIRED" },
      });
  }
  await db.$transaction(async (tx) => {
    const changed = await tx.mailJob.updateMany({
      where: { organizationId, id: job.id, state: "SENDING" },
      data: {
        state,
        error,
        localMime: mime ? new Uint8Array(mime) : undefined,
        scheduled:
          state === "PENDING"
            ? new Date(Date.now() + 30000 * 4 ** job.attempts)
            : undefined,
      },
    });
    if (changed.count)
      await tx.auditLog.create({
        data: {
          organizationId,
          actorId: job.actorId,
          subjectType: "mailJob",
          subjectId: job.id,
          action: "mail." + state,
        },
      });
  });
  return true;
}
export function startWorker(db: PrismaClient) {
  let stopped = false,
    timer: NodeJS.Timeout;
  async function tick() {
    try {
      const orgs = await db.organization.findMany({
        where: {
          events: {
            some: {
              mailJobs: {
                some: {
                  OR: [
                    { state: "PENDING", scheduled: { lte: new Date() } },
                    {
                      state: "SENDING",
                      updatedAt: { lt: new Date(Date.now() - 300000) },
                    },
                  ],
                },
              },
            },
          },
        },
        select: { id: true },
      });
      for (const org of orgs) {
        if (stopped) break;
        await processOne(db, org.id);
      }
    } catch {
      console.warn(
        "[Correo] No se completó el ciclo de cola. Se volverá a consultar MariaDB.",
      );
    }
    if (!stopped) timer = setTimeout(tick, 1200);
  }
  timer = setTimeout(tick, 1500);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
