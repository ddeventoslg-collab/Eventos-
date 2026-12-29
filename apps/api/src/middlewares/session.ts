import type { PrismaClient } from "@prisma/client";
import type { RequestHandler } from "express";
import { hashToken } from "../security/tokens.js";

export const cookieName = "eventflow_session";
export const sessionDuration = 7 * 24 * 60 * 60 * 1000;
export const sessionRenewalGraceMs = 30_000;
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

export type PreviousTokenOutcome = "not-reused" | "overlap" | "revoked";

export async function inspectPreviousSessionToken(
  prisma: PrismaClient,
  sessionId: string,
  tokenHash: string,
  now = new Date(),
): Promise<PreviousTokenOutcome> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Session WHERE id = ${sessionId} FOR UPDATE`;
    const session = await tx.session.findUnique({
      where: { id: sessionId },
      select: {
        userId: true,
        previousTokenHash: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
    if (
      !session ||
      session.previousTokenHash !== tokenHash ||
      session.revokedAt ||
      session.expiresAt <= now
    )
      return "not-reused";

    // Renewals always move expiry to now + sessionDuration, so this derives
    // the rotation time without adding a schema column.
    const rotatedAt = session.expiresAt.getTime() - sessionDuration;
    if (
      rotatedAt <= now.getTime() &&
      now.getTime() - rotatedAt <= sessionRenewalGraceMs
    )
      return "overlap";

    const changed = await tx.session.updateMany({
      where: {
        id: sessionId,
        previousTokenHash: tokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
    });
    if (!changed.count) return "not-reused";
    await tx.auditLog.create({
      data: {
        actorId: session.userId,
        action: "auth.token_reuse",
        subjectType: "session",
        subjectId: sessionId,
      },
    });
    return "revoked";
  });
}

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
          select: { id: true },
        });
        const outcome = reused
          ? await inspectPreviousSessionToken(prisma, reused.id, tokenHash)
          : "not-reused";
        res.set("Cache-Control", "no-store");
        if (
          outcome === "overlap" &&
          req.method === "POST" &&
          req.path === "/renew"
        ) {
          res.status(204).end();
          return;
        }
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
