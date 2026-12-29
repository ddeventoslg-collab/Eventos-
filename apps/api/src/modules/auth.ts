import { Prisma, type PrismaClient } from "@prisma/client";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { allowedOrigins } from "../config/env.js";
import {
  cookieName,
  requireSession,
  sessionCookie,
  sessionDuration,
  inspectPreviousSessionToken,
} from "../middlewares/session.js";
import {
  createOneTimeToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../security/tokens.js";
import { issueVerification } from "./accountRecovery.js";
import type { TransactionalMailer } from "../services/transactionalMail.js";
import { loginSchema, registrationSchema } from "../security/validation.js";

const dummyHash = "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxJL8YrL4N8/LewWwG/W.Si";
const throttleWindow = 15 * 60_000;
export function authRouter(prisma: PrismaClient, mail: TransactionalMailer) {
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
  const publicLimit = rateLimit({
    windowMs: throttleWindow,
    limit:
      process.env.NODE_ENV !== "production" &&
      process.env.EVENTFLOW_TEST_MODE === "1"
        ? 500
        : 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiados intentos. Inténtalo más tarde." },
  });
  router.post("/register", publicLimit, async (req, res, next) => {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Revisa los datos del formulario y los consentimientos.",
      });
      return;
    }
    try {
      const settings = await prisma.platformSetting.findUnique({
        where: { id: "global" },
      });
      if (settings && !settings.registrationEnabled) {
        res
          .status(403)
          .json({ error: "El registro está deshabilitado temporalmente." });
        return;
      }
      const data = parsed.data;
      const passwordHash = await hashPassword(data.password);
      const user = await prisma.user.create({
        data: {
          displayName: data.name,
          email: data.email,
          passwordHash,
          consentRecords: {
            create: [
              { kind: "terms", policyVersion: "1" },
              { kind: "privacy", policyVersion: "1" },
            ],
          },
        },
      });
      try {
        await issueVerification(prisma, mail, user.id, user.email);
      } catch {
        /* El registro no revela errores de entrega. */
      }
    } catch (error) {
      if (!(
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )) {
        next(error);
        return;
      }
    }
    res.status(200).json({
      message:
        "Si es posible crear la cuenta, recibirás instrucciones para verificar el correo.",
    });
  });
  router.post("/login", publicLimit, async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Revisa el correo y la contraseña." });
      return;
    }
    try {
      const now = new Date();
      const keyHash = hashToken(`login:${parsed.data.email}`);
      await prisma.authThrottle.updateMany({
        where: {
          keyHash,
          windowStart: { lt: new Date(now.getTime() - throttleWindow) },
          OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
        },
        data: { failures: 0, windowStart: now, lockedUntil: null },
      });
      const counter = await prisma.authThrottle.upsert({
        where: { keyHash },
        create: { keyHash, failures: 1, windowStart: now },
        update: { failures: { increment: 1 } },
      });
      if (counter.failures >= 5)
        await prisma.authThrottle.update({
          where: { keyHash },
          data: { lockedUntil: new Date(now.getTime() + throttleWindow) },
        });
      if (
        (counter.lockedUntil && counter.lockedUntil > now) ||
        counter.failures > 5
      ) {
        res
          .status(429)
          .json({ error: "Demasiados intentos. Inténtalo más tarde." });
        return;
      }
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });
      const valid = await verifyPassword(
        parsed.data.password,
        user?.passwordHash || dummyHash,
      );
      if (!user || !user.isActive || !user.passwordHash || !valid) {
        await prisma.auditLog.create({
          data: {
            actorId: user?.id,
            action: "auth.login_failed",
            subjectType: "session",
          },
        });
        res.status(401).json({ error: "Correo o contraseña incorrectos." });
        return;
      }
      await prisma.authThrottle.update({
        where: { keyHash },
        data: { failures: 0, windowStart: now, lockedUntil: null },
      });
      const token = createOneTimeToken();
      const existing: unknown = req.cookies?.[cookieName];
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`;
        const current = await tx.user.findUnique({
          where: { id: user.id },
          select: { isActive: true, passwordHash: true, email: true },
        });
        if (
          !current?.isActive ||
          current.passwordHash !== user.passwordHash ||
          current.email !== parsed.data.email
        )
          throw new Error("LOGIN_CHANGED");
        if (typeof existing === "string" && /^[\w-]{43}$/.test(existing))
          await tx.session.updateMany({
            where: { tokenHash: hashToken(existing), revokedAt: null },
            data: { revokedAt: now },
          });
        await tx.session.create({
          data: {
            userId: user.id,
            tokenHash: token.hash,
            expiresAt: new Date(now.getTime() + sessionDuration),
            userAgent: req.get("user-agent")?.slice(0, 512),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: "auth.login",
            subjectType: "session",
          },
        });
      });
      res
        .cookie(cookieName, token.token, {
          ...sessionCookie,
          maxAge: sessionDuration,
        })
        .json({
          user: {
            id: user.id,
            displayName: user.displayName,
            email: user.email,
            emailVerifiedAt: user.emailVerifiedAt,
          },
        });
    } catch (error) {
      if (error instanceof Error && error.message === "LOGIN_CHANGED") {
        res.status(401).json({ error: "Correo o contraseña incorrectos." });
        return;
      }
      next(error);
    }
  });
  router.get("/me", requireSession(prisma), (_req, res) => {
    res.json({ user: res.locals.auth.user });
  });
  router.get("/sessions", requireSession(prisma), async (_req, res, next) => {
    try {
      const auth = res.locals.auth;
      const sessions = await prisma.session.findMany({
        where: {
          userId: auth.user.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          createdAt: true,
          lastActiveAt: true,
          expiresAt: true,
          userAgent: true,
        },
        orderBy: { createdAt: "desc" },
      });
      res.json({
        sessions: sessions.map((item) => ({
          ...item,
          current: item.id === auth.sessionId,
        })),
      });
    } catch (error) {
      next(error);
    }
  });
  router.get(
    "/security-activity",
    requireSession(prisma),
    async (_req, res, next) => {
      try {
        const items = await prisma.auditLog.findMany({
          where: {
            actorId: res.locals.auth.user.id,
            action: { startsWith: "auth." },
          },
          select: { id: true, action: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 20,
        });
        res.json({ items });
      } catch (error) {
        next(error);
      }
    },
  );
  router.post("/renew", requireSession(prisma), async (_req, res, next) => {
    try {
      const auth = res.locals.auth;
      const now = new Date();
      const token = createOneTimeToken();
      const updated = await prisma.session.updateMany({
        where: {
          id: auth.sessionId,
          tokenHash: auth.tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          previousTokenHash: auth.tokenHash,
          tokenHash: token.hash,
          expiresAt: new Date(now.getTime() + sessionDuration),
          lastActiveAt: now,
        },
      });
      if (updated.count !== 1) {
        const outcome = await inspectPreviousSessionToken(
          prisma,
          auth.sessionId,
          auth.tokenHash,
          now,
        );
        if (outcome === "overlap") {
          res.set("Cache-Control", "no-store").status(204).end();
          return;
        }
        res.status(401).json({ error: "Sesión no válida." });
        return;
      }
      res
        .cookie(cookieName, token.token, {
          ...sessionCookie,
          maxAge: sessionDuration,
        })
        .status(204)
        .end();
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/sessions/revoke",
    requireSession(prisma),
    async (req, res, next) => {
      const parsed = z
        .object({ sessionId: z.string().min(1).max(191) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Sesión inválida." });
        return;
      }
      try {
        const auth = res.locals.auth;
        const changed = await prisma.session.updateMany({
          where: {
            id: parsed.data.sessionId,
            userId: auth.user.id,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
        if (!changed.count) {
          res.status(404).json({ error: "Sesión no encontrada." });
          return;
        }
        await prisma.auditLog.create({
          data: {
            actorId: auth.user.id,
            action: "auth.session_revoked",
            subjectType: "session",
            subjectId: parsed.data.sessionId,
          },
        });
        if (parsed.data.sessionId === auth.sessionId)
          res.clearCookie(cookieName, sessionCookie);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/sessions/revoke-others",
    requireSession(prisma),
    async (_req, res, next) => {
      try {
        const auth = res.locals.auth;
        await prisma.$transaction(async (tx) => {
          await tx.session.updateMany({
            where: {
              userId: auth.user.id,
              id: { not: auth.sessionId },
              revokedAt: null,
            },
            data: { revokedAt: new Date() },
          });
          await tx.auditLog.create({
            data: {
              actorId: auth.user.id,
              action: "auth.other_sessions_revoked",
              subjectType: "session",
            },
          });
        });
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/sessions/revoke-all",
    requireSession(prisma),
    async (_req, res, next) => {
      try {
        const auth = res.locals.auth;
        await prisma.$transaction(async (tx) => {
          await tx.session.updateMany({
            where: { userId: auth.user.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          await tx.auditLog.create({
            data: {
              actorId: auth.user.id,
              action: "auth.all_sessions_revoked",
              subjectType: "session",
            },
          });
        });
        res.clearCookie(cookieName, sessionCookie).status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );
  router.post("/logout", requireSession(prisma), async (_req, res, next) => {
    try {
      const auth = res.locals.auth;
      await prisma.$transaction(async (tx) => {
        await tx.session.updateMany({
          where: { id: auth.sessionId, userId: auth.user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            actorId: auth.user.id,
            action: "auth.logout",
            subjectType: "session",
          },
        });
      });
      res.clearCookie(cookieName, sessionCookie).status(204).end();
    } catch (error) {
      next(error);
    }
  });
  return router;
}
