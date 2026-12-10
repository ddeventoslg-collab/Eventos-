import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type Request } from "express";
import rateLimit from "express-rate-limit";
import { allowedOrigins, env } from "../config/env.js";
import {
  createOneTimeToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../security/tokens.js";
import { loginSchema, registrationSchema } from "../security/validation.js";

const cookieName = "eventflow_session";
const duration = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: env.NODE_ENV === "production",
  path: "/",
};
const publicUser = {
  id: true,
  displayName: true,
  email: true,
  emailVerifiedAt: true,
} as const;
const dummyHash =
  "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxJL8YrL4N8/LewYwH3WwG/W.Si";

export function authRouter(prisma: PrismaClient) {
  const router = Router();
  router.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Demasiados intentos. Inténtalo más tarde." },
    }),
  );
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
  const session = async (req: Request) => {
    const token = req.cookies?.[cookieName];
    if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null;
    return prisma.session.findFirst({
      where: {
        tokenHash: hashToken(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { isActive: true },
      },
      include: { user: { select: publicUser } },
    });
  };
  router.post("/register", async (req, res, next) => {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Revisa los datos del formulario y los consentimientos.",
      });
      return;
    }
    try {
      const data = parsed.data;
      const passwordHash = await hashPassword(data.password);
      await prisma.user.create({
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
      res.status(201).json({
        message:
          "Cuenta creada. Ya puedes iniciar sesión; la verificación de correo está pendiente.",
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        res
          .status(409)
          .json({ error: "No se pudo crear la cuenta con ese correo." });
        return;
      }
      next(error);
    }
  });
  router.post("/login", async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Revisa el correo y la contraseña." });
      return;
    }
    try {
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });
      const valid = await verifyPassword(
        parsed.data.password,
        user?.passwordHash || dummyHash,
      );
      if (!user || !user.isActive || !user.passwordHash || !valid) {
        res.status(401).json({ error: "Correo o contraseña incorrectos." });
        return;
      }
      const token = createOneTimeToken();
      await prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: token.hash,
          expiresAt: new Date(Date.now() + duration),
        },
      });
      res.cookie(cookieName, token.token, {
        ...cookieOptions,
        maxAge: duration,
      });
      res.json({
        user: {
          id: user.id,
          displayName: user.displayName,
          email: user.email,
          emailVerifiedAt: user.emailVerifiedAt,
        },
      });
    } catch (error) {
      next(error);
    }
  });
  router.get("/me", async (req, res, next) => {
    try {
      const found = await session(req);
      if (!found) {
        res.status(401).json({ error: "Debes iniciar sesión." });
        return;
      }
      res.set("Cache-Control", "no-store").json({ user: found.user });
    } catch (error) {
      next(error);
    }
  });
  router.post("/logout", async (req, res, next) => {
    try {
      const found = await session(req);
      if (found)
        await prisma.session.updateMany({
          where: { id: found.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      res.clearCookie(cookieName, cookieOptions).status(204).end();
    } catch (error) {
      next(error);
    }
  });
  return router;
}
