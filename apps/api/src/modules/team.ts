import { Prisma, type PrismaClient } from "@prisma/client";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { allowedOrigins, env } from "../config/env.js";
import { requireSession } from "../middlewares/session.js";
import {
  canAssignRole,
  hasPermission,
  memberRoles,
  permittedForRole,
  permissionSchema,
} from "../security/permissions.js";
import {
  createOneTimeToken,
  hashToken,
  verifyPassword,
} from "../security/tokens.js";
import { organizationScope } from "./organizations.js";
import type { TransactionalMailer } from "../services/transactionalMail.js";

const role = z.enum(memberRoles).refine((value) => value !== "OWNER");
const grants = z
  .array(permissionSchema)
  .max(50)
  .refine((items) => new Set(items).size === items.length);
const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(191)
    .transform((value) => value.toLowerCase()),
  role,
  permissions: grants,
});
const updateSchema = z.object({
  role,
  permissions: grants,
  isActive: z.boolean(),
});
type Actor = {
  role: (typeof memberRoles)[number];
  permissions: Prisma.JsonValue | null;
  organizationId: string;
  userId: string;
};
function canGrant(
  actor: Actor,
  target: (typeof memberRoles)[number],
  permissions: z.infer<typeof grants>,
) {
  return (
    canAssignRole(actor.role, target) &&
    permissions.every(
      (item) =>
        permittedForRole(target).includes(item) &&
        hasPermission(actor.role, item, actor.permissions),
    )
  );
}

async function lockedActor(
  tx: Prisma.TransactionClient,
  actor: Actor,
  permission: "members:invite",
) {
  await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${actor.organizationId} FOR UPDATE`;
  const current = await tx.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId: actor.organizationId,
        userId: actor.userId,
      },
    },
    include: { organization: true },
  });
  if (
    !current?.isActive ||
    current.organization.status !== "ACTIVE" ||
    !hasPermission(current.role, permission, current.permissions)
  )
    throw new Error("TEAM_DENIED");
  return current;
}

export function teamRouter(prisma: PrismaClient, mail: TransactionalMailer) {
  const router = Router({ mergeParams: true });
  async function auditDenied(
    actor: Actor,
    subjectType: string,
    subjectId?: string,
  ) {
    await prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        organizationId: actor.organizationId,
        action: "authorization.denied",
        subjectType,
        subjectId: subjectId ?? actor.organizationId,
      },
    });
  }
  router.use((req, res, next) => {
    if (
      req.method !== "GET" &&
      (!req.get("origin") || !allowedOrigins.includes(req.get("origin")!))
    ) {
      res.status(403).json({ error: "Origen no autorizado." });
      return;
    }
    next();
  });
  router.use(requireSession(prisma));
  router.delete(
    "/members/:memberId",
    organizationScope(prisma, "members:remove"),
    async (req, res, next) => {
      const actor = res.locals.membership as Actor;
      const targetId =
        typeof req.params.memberId === "string" ? req.params.memberId : "";
      try {
        const removed = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${actor.organizationId} FOR UPDATE`;
          const current = await tx.organizationMember.findUnique({
            where: {
              organizationId_userId: {
                organizationId: actor.organizationId,
                userId: actor.userId,
              },
            },
            include: { organization: true },
          });
          const target = await tx.organizationMember.findFirst({
            where: { id: targetId, organizationId: actor.organizationId },
          });
          if (
            !current?.isActive ||
            current.organization.status !== "ACTIVE" ||
            !hasPermission(
              current.role,
              "members:remove",
              current.permissions,
            ) ||
            !target ||
            target.role === "OWNER" ||
            target.userId === actor.userId ||
            !canAssignRole(current.role, target.role)
          )
            return false;
          await tx.organizationMember.delete({ where: { id: target.id } });
          await tx.auditLog.create({
            data: {
              actorId: actor.userId,
              organizationId: actor.organizationId,
              action: "membership.removed",
              subjectType: "membership",
              subjectId: target.id,
            },
          });
          return true;
        });
        if (!removed) {
          res.status(403).json({ error: "Operación no autorizada." });
          return;
        }
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  router.get(
    "/members",
    organizationScope(prisma, "members:read"),
    async (_req, res, next) => {
      try {
        const members = await prisma.organizationMember.findMany({
          where: { organizationId: res.locals.membership.organizationId },
          select: {
            id: true,
            role: true,
            permissions: true,
            isActive: true,
            createdAt: true,
            user: { select: { id: true, displayName: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
        });
        res.json({ members });
      } catch (error) {
        next(error);
      }
    },
  );
  router.get(
    "/invitations",
    organizationScope(prisma, "members:read"),
    async (_req, res, next) => {
      try {
        const invitations = await prisma.invitation.findMany({
          where: { organizationId: res.locals.membership.organizationId },
          select: {
            id: true,
            email: true,
            role: true,
            permissions: true,
            invitedById: true,
            createdAt: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
          },
          orderBy: { createdAt: "desc" },
        });
        res.json({ invitations });
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/invitations",
    organizationScope(prisma, "members:invite"),
    async (req, res, next) => {
      const localRequest =
        ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip || "") &&
        /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.get("host") || "");
      const localAllowed =
        (mail.localEnabled && localRequest) ||
        (env.NODE_ENV === "test" && env.MAIL_TRANSPORT === "local");
      if (
        !localAllowed &&
        !(
          env.NODE_ENV === "production" &&
          env.MAIL_TRANSPORT === "smtp" &&
          env.MAIL_REAL_SEND_ENABLED === "1" &&
          env.MAIL_FROM &&
          env.SMTP_HOST &&
          env.SMTP_USER &&
          env.SMTP_PASSWORD
        )
      ) {
        res.status(503).json({
          error: "La entrega de invitaciones aún no está configurada.",
        });
        return;
      }
      const parsed = inviteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Datos de invitación inválidos." });
        return;
      }
      const actor = res.locals.membership as Actor;
      if (!canGrant(actor, parsed.data.role, parsed.data.permissions)) {
        try {
          await auditDenied(actor, "invitation");
          res.status(403).json({ error: "No puedes delegar esos permisos." });
        } catch (error) {
          next(error);
        }
        return;
      }
      try {
        const token = createOneTimeToken();
        const invitation = await prisma.$transaction(async (tx) => {
          const current = await lockedActor(tx, actor, "members:invite");
          if (!canGrant(current, parsed.data.role, parsed.data.permissions))
            throw new Error("TEAM_DENIED");
          const item = await tx.invitation.create({
            data: {
              organizationId: actor.organizationId,
              email: parsed.data.email,
              role: parsed.data.role,
              permissions: parsed.data.permissions,
              invitedById: actor.userId,
              tokenHash: token.hash,
              expiresAt: new Date(Date.now() + 7 * 86400000),
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: actor.userId,
              organizationId: actor.organizationId,
              action: "invitation.created",
              subjectType: "invitation",
              subjectId: item.id,
            },
          });
          return item;
        });
        const delivered = await mail.send(
          "invitation",
          parsed.data.email,
          `${env.PUBLIC_APP_URL}/app/invitaciones#${token.token}`,
        );
        if (!delivered) {
          res.status(503).json({ error: "No se pudo entregar la invitación." });
          return;
        }
        res
          .set("Cache-Control", "no-store")
          .status(201)
          .json({
            invitation: { id: invitation.id, expiresAt: invitation.expiresAt },
            ...(localAllowed ? { token: token.token } : {}),
          });
      } catch (error) {
        if (error instanceof Error && error.message === "TEAM_DENIED") {
          res.status(403).json({ error: "Operación no autorizada." });
          return;
        }
        next(error);
      }
    },
  );
  router.post(
    "/invitations/:invitationId/revoke",
    organizationScope(prisma, "members:invite"),
    async (req, res, next) => {
      try {
        const actor = res.locals.membership as Actor;
        const count = await prisma.$transaction(async (tx) => {
          await lockedActor(tx, actor, "members:invite");
          const item = await tx.invitation.updateMany({
            where: {
              id:
                typeof req.params.invitationId === "string"
                  ? req.params.invitationId
                  : "",
              organizationId: actor.organizationId,
              acceptedAt: null,
              revokedAt: null,
            },
            data: { revokedAt: new Date() },
          });
          if (item.count)
            await tx.auditLog.create({
              data: {
                actorId: actor.userId,
                organizationId: actor.organizationId,
                action: "invitation.revoked",
                subjectType: "invitation",
                subjectId:
                  typeof req.params.invitationId === "string"
                    ? req.params.invitationId
                    : "",
              },
            });
          return item.count;
        });
        if (!count) {
          res.status(404).json({ error: "Invitación no disponible." });
          return;
        }
        res.status(204).end();
      } catch (error) {
        if (error instanceof Error && error.message === "TEAM_DENIED") {
          res.status(403).json({ error: "Operación no autorizada." });
          return;
        }
        next(error);
      }
    },
  );
  router.patch(
    "/members/:memberId",
    organizationScope(prisma, "members:update"),
    async (req, res, next) => {
      const parsed = updateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Datos de membresía inválidos." });
        return;
      }
      const actor = res.locals.membership as Actor;
      if (!canGrant(actor, parsed.data.role, parsed.data.permissions)) {
        try {
          await auditDenied(
            actor,
            "membership",
            typeof req.params.memberId === "string"
              ? req.params.memberId
              : undefined,
          );
          res
            .status(403)
            .json({ error: "No puedes asignar ese rol o permisos." });
        } catch (error) {
          next(error);
        }
        return;
      }
      try {
        const updated = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${actor.organizationId} FOR UPDATE`;
          const currentActor = await tx.organizationMember.findUnique({
            where: {
              organizationId_userId: {
                organizationId: actor.organizationId,
                userId: actor.userId,
              },
            },
            include: { organization: true },
          });
          if (
            !currentActor ||
            !currentActor.isActive ||
            currentActor.organization.status !== "ACTIVE" ||
            !hasPermission(
              currentActor.role,
              "members:update",
              currentActor.permissions,
            ) ||
            !canGrant(currentActor, parsed.data.role, parsed.data.permissions)
          )
            return false;
          const target = await tx.organizationMember.findFirst({
            where: {
              id:
                typeof req.params.memberId === "string"
                  ? req.params.memberId
                  : "",
              organizationId: actor.organizationId,
            },
          });
          if (
            !target ||
            target.role === "OWNER" ||
            target.userId === actor.userId ||
            !canAssignRole(currentActor.role, target.role)
          )
            return false;
          await tx.organizationMember.update({
            where: { id: target.id },
            data: {
              role: parsed.data.role,
              permissions: parsed.data.permissions,
              isActive: parsed.data.isActive,
            },
          });
          const actions = [
            ...(target.role !== parsed.data.role
              ? ["membership.role_changed"]
              : []),
            ...(JSON.stringify(target.permissions) !==
            JSON.stringify(parsed.data.permissions)
              ? ["membership.permissions_changed"]
              : []),
            ...(target.isActive !== parsed.data.isActive
              ? [
                  parsed.data.isActive
                    ? "membership.reactivated"
                    : "membership.suspended",
                ]
              : []),
          ];
          if (actions.length)
            await tx.auditLog.createMany({
              data: actions.map((action) => ({
                actorId: actor.userId,
                organizationId: actor.organizationId,
                action,
                subjectType: "membership",
                subjectId: target.id,
              })),
            });
          return true;
        });
        if (!updated) {
          res.status(403).json({ error: "Operación no autorizada." });
          return;
        }
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  router.get(
    "/audit",
    organizationScope(prisma, "organization:audit"),
    async (_req, res, next) => {
      try {
        const items = await prisma.auditLog.findMany({
          where: { organizationId: res.locals.membership.organizationId },
          select: {
            id: true,
            actorId: true,
            action: true,
            subjectType: true,
            subjectId: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        });
        res.json({ items });
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/transfer",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 5,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Demasiados intentos. Inténtalo más tarde." },
    }),
    organizationScope(prisma, "members:manage"),
    async (req, res, next) => {
      const parsed = z
        .object({
          memberId: z.string().min(1).max(191),
          password: z.string().min(1).max(1024),
          confirm: z.literal(true),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Confirmación inválida." });
        return;
      }
      const actor = res.locals.membership as Actor;
      if (actor.role !== "OWNER") {
        res.status(403).json({ error: "Operación no autorizada." });
        return;
      }
      try {
        const user = await prisma.user.findUnique({
          where: { id: actor.userId },
        });
        if (
          !user?.passwordHash ||
          !(await verifyPassword(parsed.data.password, user.passwordHash))
        ) {
          await auditDenied(actor, "membership", parsed.data.memberId);
          res.status(403).json({ error: "No se pudo confirmar la operación." });
          return;
        }
        const candidate = await prisma.organizationMember.findFirst({
          where: {
            id: parsed.data.memberId,
            organizationId: actor.organizationId,
          },
          select: { userId: true },
        });
        if (!candidate) {
          res
            .status(403)
            .json({ error: "No se pudo transferir la propiedad." });
          return;
        }
        const result = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${candidate.userId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${actor.organizationId} FOR UPDATE`;
          const source = await tx.organizationMember.findUnique({
            where: {
              organizationId_userId: {
                organizationId: actor.organizationId,
                userId: actor.userId,
              },
            },
            include: { organization: true },
          });
          const target = await tx.organizationMember.findFirst({
            where: {
              id: parsed.data.memberId,
              userId: candidate.userId,
              organizationId: actor.organizationId,
              isActive: true,
              user: { isActive: true },
            },
          });
          if (
            !source?.isActive ||
            source.role !== "OWNER" ||
            source.organization.status !== "ACTIVE" ||
            !target ||
            target.userId === actor.userId ||
            target.role === "OWNER"
          )
            return false;
          await tx.organizationMember.update({
            where: { id: target.id },
            data: { role: "OWNER", permissions: Prisma.DbNull },
          });
          await tx.organizationMember.update({
            where: { id: source.id },
            data: { role: "ADMIN", permissions: Prisma.DbNull },
          });
          await tx.auditLog.create({
            data: {
              actorId: actor.userId,
              organizationId: actor.organizationId,
              action: "organization.ownership_transferred",
              subjectType: "membership",
              subjectId: target.id,
            },
          });
          return true;
        });
        if (!result) {
          res
            .status(403)
            .json({ error: "No se pudo transferir la propiedad." });
          return;
        }
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

export function invitationRouter(prisma: PrismaClient) {
  const router = Router();
  router.use(requireSession(prisma));
  router.post("/accept", async (req, res, next) => {
    if (!req.get("origin") || !allowedOrigins.includes(req.get("origin")!)) {
      res.status(403).json({ error: "Origen no autorizado." });
      return;
    }
    const parsed = z
      .object({ token: z.string().regex(/^[\w-]{43}$/) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invitación no válida." });
      return;
    }
    try {
      const userId = res.locals.auth.user.id as string;
      const accepted = await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id: userId } });
        if (!user?.isActive || !user.emailVerifiedAt) return false;
        const invitation = await tx.invitation.findUnique({
          where: { tokenHash: hashToken(parsed.data.token) },
          include: { organization: true },
        });
        if (
          !invitation ||
          invitation.email !== user.email ||
          invitation.organization.status !== "ACTIVE" ||
          invitation.role === "OWNER"
        )
          return false;
        const changed = await tx.invitation.updateMany({
          where: {
            id: invitation.id,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { acceptedAt: new Date() },
        });
        if (!changed.count) return false;
        const exists = await tx.organizationMember.findUnique({
          where: {
            organizationId_userId: {
              organizationId: invitation.organizationId,
              userId,
            },
          },
        });
        if (exists) throw new Error("MEMBERSHIP_EXISTS");
        await tx.organizationMember.create({
          data: {
            organizationId: invitation.organizationId,
            userId,
            role: invitation.role,
            permissions: invitation.permissions ?? Prisma.JsonNull,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: userId,
            organizationId: invitation.organizationId,
            action: "invitation.accepted",
            subjectType: "invitation",
            subjectId: invitation.id,
          },
        });
        return true;
      });
      if (!accepted) {
        res
          .status(403)
          .json({ error: "Invitación no disponible o cuenta sin verificar." });
        return;
      }
      res.status(204).end();
    } catch (error) {
      if (error instanceof Error && error.message === "MEMBERSHIP_EXISTS") {
        res.status(409).json({ error: "La membresía ya existe." });
        return;
      }
      next(error);
    }
  });
  return router;
}
