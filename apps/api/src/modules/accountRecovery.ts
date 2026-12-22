import { Prisma, type PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { allowedOrigins, env } from "../config/env.js";
import { requireSession } from "../middlewares/session.js";
import {
  createOneTimeToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../security/tokens.js";
import { email, password } from "../security/validation.js";
import type { TransactionalMailer } from "../services/transactionalMail.js";

const tokenSchema = z.string().regex(/^[\w-]{43}$/);
const message =
  "Si la cuenta cumple los requisitos, recibirás un mensaje con las instrucciones.";

async function limit(
  prisma: PrismaClient,
  kind: string,
  key: string,
  maximum: number,
) {
  const now = new Date();
  const keyHash = hashToken(`mail-limit:${kind}:${key}`);
  await prisma.authThrottle.updateMany({
    where: {
      keyHash,
      windowStart: { lt: new Date(now.getTime() - 60 * 60_000) },
    },
    data: { failures: 0, windowStart: now, lockedUntil: null },
  });
  const counter = await prisma.authThrottle.upsert({
    where: { keyHash },
    create: { keyHash, failures: 1, windowStart: now },
    update: { failures: { increment: 1 } },
  });
  return counter.failures <= maximum;
}
function link(path: string, token: string) {
  return `${env.PUBLIC_APP_URL}${path}#${token}`;
}
async function delivery(
  mail: TransactionalMailer,
  kind: "verification" | "password_reset",
  to: string,
  url: string,
) {
  const pending = mail.send(kind, to, url).catch(() => false);
  if (env.MAIL_TRANSPORT === "smtp") void pending;
  else await pending;
}
async function minimumResponseTime(started: number) {
  const delay = 300 - (Date.now() - started);
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
}

export async function issueVerification(
  prisma: PrismaClient,
  mail: TransactionalMailer,
  userId: string,
  targetEmail: string,
  authorization?: {
    passwordHash: string;
    sessionId: string;
    tokenHash: string;
  },
) {
  const token = createOneTimeToken();
  const created = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) return false;
    if (!authorization && targetEmail !== user.email) return false;
    if (authorization) {
      const session = await tx.session.findFirst({
        where: {
          id: authorization.sessionId,
          userId,
          tokenHash: authorization.tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!session || user.passwordHash !== authorization.passwordHash)
        return false;
    }
    if (targetEmail === user.email && user.emailVerifiedAt) return false;
    if (
      targetEmail !== user.email &&
      (await tx.user.findUnique({ where: { email: targetEmail } }))
    )
      return false;
    await tx.emailVerificationToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.emailVerificationToken.create({
      data: {
        userId,
        targetEmail,
        tokenHash: token.hash,
        expiresAt: new Date(
          Date.now() + env.VERIFICATION_TOKEN_MINUTES * 60_000,
        ),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "auth.verification_requested",
        subjectType: "user",
        subjectId: userId,
      },
    });
    return true;
  });
  if (created)
    try {
      await delivery(
        mail,
        "verification",
        targetEmail,
        link("/verificar-correo", token.token),
      );
    } catch {
      /* No se exponen errores de entrega. */
    }
}

export function accountRecoveryRouter(
  prisma: PrismaClient,
  mail: TransactionalMailer,
) {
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
  router.post("/verification/request", async (req, res, next) => {
    const started = Date.now();
    const parsed = z.object({ email }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Correo inválido." });
      return;
    }
    try {
      const permitted =
        (await limit(prisma, "verify-email", parsed.data.email, 5)) &&
        (await limit(prisma, "verify-ip", req.ip || "unknown", 100));
      if (!permitted) {
        res
          .status(429)
          .json({ error: "Demasiadas solicitudes. Inténtalo más tarde." });
        return;
      }
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });
      if (user?.isActive && !user.emailVerifiedAt) {
        try {
          await issueVerification(prisma, mail, user.id, user.email);
        } catch {
          /* Respuesta uniforme. */
        }
      }
      await minimumResponseTime(started);
      res.json({ message });
    } catch (error) {
      next(error);
    }
  });
  router.post("/verification/confirm", async (req, res, next) => {
    const parsed = z.object({ token: tokenSchema }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enlace no válido o vencido." });
      return;
    }
    try {
      if (!(await limit(prisma, "verify-confirm", req.ip || "unknown", 100))) {
        res.status(429).json({ error: "Demasiadas solicitudes." });
        return;
      }
      const entry = await prisma.emailVerificationToken.findUnique({
        where: { tokenHash: hashToken(parsed.data.token) },
      });
      if (!entry?.targetEmail) {
        res.status(400).json({ error: "Enlace no válido o vencido." });
        return;
      }
      const targetEmail = entry.targetEmail;
      const verified = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${entry.userId} FOR UPDATE`;
        const user = await tx.user.findUnique({ where: { id: entry.userId } });
        if (!user?.isActive) return false;
        const consumed = await tx.emailVerificationToken.updateMany({
          where: { id: entry.id, usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        });
        if (!consumed.count) return false;
        const changed = user.email !== targetEmail;
        await tx.user.update({
          where: { id: user.id },
          data: { email: targetEmail, emailVerifiedAt: new Date() },
        });
        if (changed) {
          await tx.session.updateMany({
            where: { userId: user.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          await tx.passwordResetToken.updateMany({
            where: { userId: user.id, usedAt: null },
            data: { usedAt: new Date() },
          });
        }
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: changed ? "auth.email_changed" : "auth.email_verified",
            subjectType: "user",
            subjectId: user.id,
          },
        });
        return { oldEmail: changed ? user.email : null };
      });
      if (!verified) {
        res.status(400).json({ error: "Enlace no válido o vencido." });
        return;
      }
      if (verified.oldEmail) {
        try {
          await mail.send("email_changed", verified.oldEmail);
        } catch {
          /* No se registran datos sensibles. */
        }
      }
      res.json({
        message:
          "Correo verificado. Si cambiaste tu dirección, inicia sesión nuevamente.",
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        res.status(400).json({ error: "Enlace no válido o vencido." });
        return;
      }
      next(error);
    }
  });
  router.post("/password/request", async (req, res, next) => {
    const started = Date.now();
    const parsed = z.object({ email }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Correo inválido." });
      return;
    }
    try {
      const permitted =
        (await limit(prisma, "reset-email", parsed.data.email, 5)) &&
        (await limit(prisma, "reset-ip", req.ip || "unknown", 100));
      if (!permitted) {
        res
          .status(429)
          .json({ error: "Demasiadas solicitudes. Inténtalo más tarde." });
        return;
      }
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });
      if (user?.isActive && user.passwordHash) {
        try {
          const token = createOneTimeToken();
          const created = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`;
            const current = await tx.user.findUnique({
              where: { id: user.id },
              select: { email: true, isActive: true, passwordHash: true },
            });
            if (
              !current?.isActive ||
              !current.passwordHash ||
              current.email !== parsed.data.email
            )
              return false;
            await tx.passwordResetToken.updateMany({
              where: { userId: user.id, usedAt: null },
              data: { usedAt: new Date() },
            });
            await tx.passwordResetToken.create({
              data: {
                userId: user.id,
                tokenHash: token.hash,
                expiresAt: new Date(
                  Date.now() + env.RESET_TOKEN_MINUTES * 60_000,
                ),
              },
            });
            await tx.auditLog.create({
              data: {
                actorId: user.id,
                action: "auth.password_reset_requested",
                subjectType: "user",
                subjectId: user.id,
              },
            });
            return true;
          });
          if (created)
            try {
              await delivery(
                mail,
                "password_reset",
                parsed.data.email,
                link("/restablecer-contrasena", token.token),
              );
            } catch {
              /* No se exponen errores de entrega. */
            }
        } catch {
          /* La respuesta pública no revela el estado de la cuenta. */
        }
      }
      await minimumResponseTime(started);
      res.json({ message });
    } catch (error) {
      next(error);
    }
  });
  router.post("/password/reset", async (req, res, next) => {
    const parsed = z
      .object({ token: tokenSchema, password, confirmPassword: z.string() })
      .refine((data) => data.password === data.confirmPassword)
      .safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: "Revisa el enlace y la nueva contraseña." });
      return;
    }
    try {
      if (!(await limit(prisma, "reset-confirm", req.ip || "unknown", 100))) {
        res.status(429).json({ error: "Demasiadas solicitudes." });
        return;
      }
      const passwordHash = await hashPassword(parsed.data.password);
      const entry = await prisma.passwordResetToken.findUnique({
        where: { tokenHash: hashToken(parsed.data.token) },
      });
      if (!entry) {
        res.status(400).json({ error: "Enlace no válido o vencido." });
        return;
      }
      const reset = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${entry.userId} FOR UPDATE`;
        const user = await tx.user.findUnique({ where: { id: entry.userId } });
        if (!user?.isActive) return null;
        const consumed = await tx.passwordResetToken.updateMany({
          where: { id: entry.id, usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        });
        if (!consumed.count) return null;
        await tx.user.update({
          where: { id: user.id },
          data: { passwordHash },
        });
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.emailVerificationToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.session.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: "auth.password_reset",
            subjectType: "user",
            subjectId: user.id,
          },
        });
        return user.email;
      });
      if (!reset) {
        res.status(400).json({ error: "Enlace no válido o vencido." });
        return;
      }
      try {
        await mail.send("password_changed", reset);
      } catch {
        /* La contraseña ya cambió; no se registra el error sensible. */
      }
      res.json({
        message: "Contraseña actualizada. Inicia sesión nuevamente.",
      });
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/email/change",
    requireSession(prisma),
    async (req, res, next) => {
      const parsed = z
        .object({ email, password: z.string().min(1).max(1024) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Revisa los datos." });
        return;
      }
      try {
        const user = await prisma.user.findUnique({
          where: { id: res.locals.auth.user.id },
        });
        if (
          !(await limit(prisma, "change-email", res.locals.auth.user.id, 5))
        ) {
          res.status(429).json({ error: "Demasiadas solicitudes." });
          return;
        }
        if (
          !user?.passwordHash ||
          !(await verifyPassword(parsed.data.password, user.passwordHash))
        ) {
          res.status(403).json({ error: "No se pudo confirmar la operación." });
          return;
        }
        await issueVerification(prisma, mail, user.id, parsed.data.email, {
          passwordHash: user.passwordHash,
          sessionId: res.locals.auth.sessionId,
          tokenHash: res.locals.auth.tokenHash,
        });
        res.json({ message });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
