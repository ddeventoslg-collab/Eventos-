import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { allowedOrigins } from "../config/env.js";
import { requireSession } from "../middlewares/session.js";

export function platformRouter(prisma: PrismaClient) {
  const router = Router();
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
  router.use(async (_req, res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: res.locals.auth.user.id },
        select: { isActive: true, isSuperAdmin: true },
      });
      if (!user?.isActive || !user.isSuperAdmin) {
        await prisma.auditLog.create({
          data: {
            actorId: res.locals.auth.user.id,
            action: "platform.access_denied",
            subjectType: "platform",
            subjectId: "global",
          },
        });
        res.status(403).json({ error: "Acceso no autorizado." });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  });
  router.get("/organizations", async (req, res, next) => {
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(1000000)
      .safeParse(req.query.offset ?? 0);
    if (!offset.success) {
      res.status(400).json({ error: "Paginación inválida." });
      return;
    }
    try {
      const organizations = await prisma.organization.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: offset.data,
        take: 101,
      });
      res.json({
        organizations: organizations.slice(0, 100),
        hasMore: organizations.length > 100,
      });
    } catch (error) {
      next(error);
    }
  });
  router.get("/users", async (req, res, next) => {
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(1000000)
      .safeParse(req.query.offset ?? 0);
    if (!offset.success) {
      res.status(400).json({ error: "Paginación inválida." });
      return;
    }
    try {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          email: true,
          displayName: true,
          isActive: true,
          isSuperAdmin: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: offset.data,
        take: 101,
      });
      res.json({ users: users.slice(0, 100), hasMore: users.length > 100 });
    } catch (error) {
      next(error);
    }
  });
  router.get("/audit", async (req, res, next) => {
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(1000000)
      .safeParse(req.query.offset ?? 0);
    if (!offset.success) {
      res.status(400).json({ error: "Paginación inválida." });
      return;
    }
    try {
      const items = await prisma.auditLog.findMany({
        select: {
          id: true,
          organizationId: true,
          actorId: true,
          action: true,
          subjectType: true,
          subjectId: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: offset.data,
        take: 101,
      });
      res.json({ items: items.slice(0, 100), hasMore: items.length > 100 });
    } catch (error) {
      next(error);
    }
  });
  router.get("/settings", async (_req, res, next) => {
    try {
      const settings = await prisma.platformSetting.findUnique({
        where: { id: "global" },
      });
      res.json({ registrationEnabled: settings?.registrationEnabled ?? true });
    } catch (error) {
      next(error);
    }
  });
  router.put("/settings", async (req, res, next) => {
    const parsed = z
      .object({ registrationEnabled: z.boolean() })
      .strict()
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Configuración inválida." });
      return;
    }
    try {
      await prisma.$transaction(async (tx) => {
        await tx.platformSetting.upsert({
          where: { id: "global" },
          create: { id: "global", ...parsed.data },
          update: parsed.data,
        });
        await tx.auditLog.create({
          data: {
            actorId: res.locals.auth.user.id,
            action: "platform.settings_updated",
            subjectType: "platform",
            subjectId: "global",
          },
        });
      });
      res.json(parsed.data);
    } catch (error) {
      next(error);
    }
  });
  router.patch("/organizations/:id/status", async (req, res, next) => {
    const parsed = z
      .object({ status: z.enum(["ACTIVE", "SUSPENDED"]) })
      .strict()
      .safeParse(req.body);
    const id = typeof req.params.id === "string" ? req.params.id : "";
    if (!parsed.success || !id || id.length > 191) {
      res.status(400).json({ error: "Datos inválidos." });
      return;
    }
    try {
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.organization.updateMany({
          where: {
            id,
            ...(parsed.data.status === "ACTIVE"
              ? {
                  members: {
                    some: {
                      role: "OWNER",
                      isActive: true,
                      user: { isActive: true },
                    },
                  },
                }
              : {}),
          },
          data: { status: parsed.data.status },
        });
        if (result.count)
          await tx.auditLog.create({
            data: {
              actorId: res.locals.auth.user.id,
              organizationId: id,
              action:
                parsed.data.status === "ACTIVE"
                  ? "platform.organization_reactivated"
                  : "platform.organization_suspended",
              subjectType: "organization",
              subjectId: id,
            },
          });
        return result.count;
      });
      if (!updated) {
        res.status(404).json({ error: "Organización no disponible." });
        return;
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  router.patch("/users/:id/status", async (req, res, next) => {
    const parsed = z
      .object({ isActive: z.boolean() })
      .strict()
      .safeParse(req.body);
    const id = typeof req.params.id === "string" ? req.params.id : "";
    if (!parsed.success || !id || id.length > 191) {
      res.status(400).json({ error: "Datos inválidos." });
      return;
    }
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
        const user = await tx.user.findUnique({
          where: { id },
          select: { id: true, isSuperAdmin: true },
        });
        if (!user) return "missing";
        if (user.isSuperAdmin || id === res.locals.auth.user.id)
          return "protected";
        const memberships = await tx.organizationMember.findMany({
          where: { userId: id, isActive: true },
          select: { organizationId: true },
          orderBy: { organizationId: "asc" },
        });
        for (const member of memberships)
          await tx.$queryRaw`SELECT id FROM Organization WHERE id = ${member.organizationId} FOR UPDATE`;
        if (
          !parsed.data.isActive &&
          (await tx.organizationMember.count({
            where: {
              userId: id,
              isActive: true,
              role: "OWNER",
            },
          }))
        )
          return "protected";
        await tx.user.update({ where: { id }, data: parsed.data });
        if (!parsed.data.isActive)
          await tx.session.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        await tx.auditLog.create({
          data: {
            actorId: res.locals.auth.user.id,
            action: parsed.data.isActive
              ? "platform.user_reactivated"
              : "platform.user_suspended",
            subjectType: "user",
            subjectId: id,
          },
        });
        return "ok";
      });
      if (outcome === "missing") {
        res.status(404).json({ error: "Usuario no disponible." });
        return;
      }
      if (outcome === "protected") {
        res.status(409).json({
          error: "No se puede modificar esta cuenta protegida o propietaria.",
        });
        return;
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  return router;
}
