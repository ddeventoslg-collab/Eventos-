import type { PrismaClient } from "@prisma/client";
import type { RequestHandler } from "express";
import { hashToken } from "../security/tokens.js";

export const cookieName = "eventflow_session";
export const sessionDuration = 7 * 24 * 60 * 60 * 1000;
export const sessionCookie = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
export const publicUser = {
  id: true,
  displayName: true,
  email: true,
  emailVerifiedAt: true,
  isSuperAdmin: true,
} as const;

export function requireSession(prisma: PrismaClient): RequestHandler {
  return async (req, res, next) => {
    try {
      const token: unknown = req.cookies?.[cookieName];
      if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) {
        res.status(401).json({ error: "Debes iniciar sesión." });
        return;
      }
      const tokenHash = hashToken(token);
      const found = await prisma.session.findFirst({
        where: {
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: { isActive: true },
        },
        include: { user: { select: publicUser } },
      });
      if (!found) {
        const reused = await prisma.session.findFirst({
          where: {
            previousTokenHash: tokenHash,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true, userId: true },
        });
        if (reused)
          await prisma.$transaction(async (tx) => {
            const revoked = await tx.session.updateMany({
              where: {
                id: reused.id,
                previousTokenHash: tokenHash,
                revokedAt: null,
              },
              data: { revokedAt: new Date() },
            });
            if (revoked.count)
              await tx.auditLog.create({
                data: {
                  actorId: reused.userId,
                  action: "auth.token_reuse",
                  subjectType: "session",
                  subjectId: reused.id,
                },
              });
          });
        res
          .status(401)
          .json({ error: "La sesión no es válida o ha expirado." });
        return;
      }
      await prisma.session.updateMany({
        where: {
          id: found.id,
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          lastActiveAt: { lt: new Date(Date.now() - 60_000) },
        },
        data: { lastActiveAt: new Date() },
      });
      res.locals.auth = { user: found.user, sessionId: found.id, tokenHash };
      res.set("Cache-Control", "no-store");
      next();
    } catch (error) {
      next(error);
    }
  };
}
