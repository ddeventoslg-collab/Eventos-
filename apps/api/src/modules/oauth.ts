import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import * as oidc from "openid-client";
import { z } from "zod";
import { allowedOrigins, env } from "../config/env.js";
import {
  cookieName,
  requireSession,
  sessionCookie,
  sessionDuration,
} from "../middlewares/session.js";
import {
  createOneTimeToken,
  hashToken,
  matchesToken,
} from "../security/tokens.js";
import type {
  OidcAdapter,
  OidcAttempt,
  OidcIdentity,
  Provider,
} from "../services/oidc.js";
import type { TransactionalMailer } from "../services/transactionalMail.js";
import {
  OAuthDeniedError,
  oauthDenialReason,
  oauthFailureCategory,
} from "../services/oauthDiagnostics.js";

type Attempt = OidcAttempt & {
  browserHash: string;
  expires: number;
  provider: Provider;
  consent: boolean;
  invitation?: string;
  previousHash?: string;
  link?: { userId: string; sessionId: string; tokenHash: string };
};
const providerSchema = z.enum(["google", "microsoft"]);
const browserCookie = "eventflow_oauth";
const transientCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.NODE_ENV === "production",
  path: "/api/auth",
};
const recentMs = 5 * 60_000;
const providerValue = (provider: Provider) =>
  provider === "google" ? ("GOOGLE" as const) : ("MICROSOFT" as const);

type PendingSignup = {
  identity: OidcIdentity & { email: string };
  provider: Provider;
  browserHash: string;
  expires: number;
  invitation?: string;
  previousHash?: string;
};

export function oauthRouter(
  prisma: PrismaClient,
  adapter: OidcAdapter,
  mail: TransactionalMailer,
) {
  const router = Router();
  const attempts = new Map<string, Attempt>();
  const pendingSignups = new Map<string, PendingSignup>();
  async function auditFailure(
    provider: Provider,
    action: string,
    actorId?: string,
  ) {
    try {
      await prisma.auditLog.create({
        data: {
          actorId,
          action,
          subjectType: "identity",
          subjectId: providerValue(provider),
        },
      });
    } catch {
      /* No se registran datos sensibles. */
    }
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
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiadas solicitudes." },
  });
  router.get("/oauth/providers", (_req, res) =>
    res.set("Cache-Control", "no-store").json({
      google: adapter.configured("google"),
      microsoft: adapter.configured("microsoft"),
    }),
  );
  router.get(
    "/oauth/identities",
    requireSession(prisma),
    async (_req, res, next) => {
      try {
        const identities = await prisma.authIdentity.findMany({
          where: {
            userId: res.locals.auth.user.id,
            provider: { in: ["GOOGLE", "MICROSOFT"] },
          },
          select: {
            id: true,
            provider: true,
            emailAtProvider: true,
            createdAt: true,
          },
        });
        res.json({ identities });
      } catch (error) {
        next(error);
      }
    },
  );
  router.post("/oauth/complete", limiter, async (req, res) => {
    const parsed = z
      .object({ token: z.string().regex(/^[\w-]{43}$/) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enlace no válido o vencido." });
      return;
    }
    const key = hashToken(parsed.data.token);
    const pending = pendingSignups.get(key);
    const browser = req.cookies?.[browserCookie] as unknown;
    if (
      !pending ||
      pending.expires < Date.now() ||
      typeof browser !== "string" ||
      !matchesToken(browser, pending.browserHash)
    ) {
      res.status(400).json({
        error:
          "Enlace no válido; ábrelo en el navegador donde iniciaste el registro.",
      });
      return;
    }
    pendingSignups.delete(key);
    res.clearCookie(browserCookie, transientCookie);
    try {
      const token = createOneTimeToken();
      await prisma.$transaction(async (tx) => {
        const settings = await tx.platformSetting.findUnique({
          where: { id: "global" },
        });
        if (
          settings?.registrationEnabled === false ||
          (await tx.user.findUnique({
            where: { email: pending.identity.email },
          }))
        )
          throw new Error("DENIED");
        const user = await tx.user.create({
          data: {
            email: pending.identity.email,
            displayName: pending.identity.name,
            emailVerifiedAt: new Date(),
            consentRecords: {
              create: [
                { kind: "terms", policyVersion: "1" },
                { kind: "privacy", policyVersion: "1" },
              ],
            },
          },
        });
        await tx.authIdentity.create({
          data: {
            userId: user.id,
            provider: providerValue(pending.provider),
            providerAccountId: pending.identity.subject,
            emailAtProvider: pending.identity.email,
          },
        });
        if (pending.previousHash)
          await tx.session.updateMany({
            where: { tokenHash: pending.previousHash, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        await tx.session.create({
          data: {
            userId: user.id,
            tokenHash: token.hash,
            expiresAt: new Date(Date.now() + sessionDuration),
            userAgent: req.get("user-agent")?.slice(0, 512),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: "auth.oauth_login",
            subjectType: "identity",
            subjectId: providerValue(pending.provider),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: "auth.email_verified",
            subjectType: "user",
            subjectId: user.id,
          },
        });
      });
      res
        .cookie(cookieName, token.token, {
          ...sessionCookie,
          maxAge: sessionDuration,
        })
        .json({
          next: pending.invitation
            ? `/app/invitaciones#${pending.invitation}`
            : "/app",
        });
    } catch {
      res.status(400).json({
        error:
          "No se pudo completar el registro. Accede con un método existente si ya tienes cuenta.",
      });
    }
  });
  async function start(req: Request, res: Response, linking: boolean) {
    const parsed = providerSchema.safeParse(req.params.provider);
    if (!parsed.success || !adapter.configured(parsed.data)) {
      res.status(503).json({ error: "Proveedor no configurado." });
      return;
    }
    const provider = parsed.data;
    let link: Attempt["link"];
    if (linking) {
      const auth = res.locals.auth as {
        user: { id: string };
        sessionId: string;
        tokenHash: string;
      };
      const recent = await prisma.session.findFirst({
        where: {
          id: auth.sessionId,
          userId: auth.user.id,
          tokenHash: auth.tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          createdAt: { gte: new Date(Date.now() - recentMs) },
          user: { isActive: true },
        },
        select: { id: true },
      });
      if (!recent) {
        res.status(403).json({
          error: "Inicia sesión nuevamente para vincular un proveedor.",
        });
        return;
      }
      link = {
        userId: auth.user.id,
        sessionId: auth.sessionId,
        tokenHash: auth.tokenHash,
      };
    }
    for (const [key, item] of attempts)
      if (item.expires < Date.now()) attempts.delete(key);
    if (attempts.size >= 1000) {
      res.status(503).json({ error: "Inténtalo más tarde." });
      return;
    }
    const state = oidc.randomState();
    const browser = oidc.randomState();
    const attempt: Attempt = {
      state,
      browserHash: hashToken(browser),
      nonce: oidc.randomNonce(),
      verifier: oidc.randomPKCECodeVerifier(),
      expires: Date.now() + 10 * 60_000,
      provider,
      consent:
        req.body?.termsAccepted === true && req.body?.privacyAccepted === true,
      ...(typeof req.body?.invitation === "string" &&
      /^[\w-]{43}$/.test(req.body.invitation)
        ? { invitation: req.body.invitation }
        : {}),
      ...(link ? { link } : {}),
      ...(typeof req.cookies?.[cookieName] === "string" &&
      /^[\w-]{43}$/.test(req.cookies[cookieName])
        ? { previousHash: hashToken(req.cookies[cookieName]) }
        : {}),
    };
    const url = await adapter.authorizationUrl(provider, attempt);
    attempts.set(state, attempt);
    res
      .cookie(browserCookie, browser, {
        ...transientCookie,
        maxAge: 10 * 60_000,
      })
      .set("Cache-Control", "no-store")
      .json({ url });
  }
  router.post("/:provider/start", limiter, async (req, res, next) => {
    try {
      await start(req, res, false);
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/:provider/link",
    limiter,
    requireSession(prisma),
    async (req, res, next) => {
      try {
        await start(req, res, true);
      } catch (error) {
        next(error);
      }
    },
  );
  router.get("/:provider/callback", limiter, async (req, res) => {
    const provider = providerSchema.safeParse(req.params.provider);
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const attempt = attempts.get(state);
    const browser = req.cookies?.[browserCookie] as unknown;
    if (
      !provider.success ||
      !attempt ||
      attempt.provider !== provider.data ||
      attempt.expires < Date.now() ||
      typeof browser !== "string" ||
      !matchesToken(browser, attempt.browserHash)
    ) {
      console.error("[OAuth] callback rechazado", {
        stage: "state_or_browser",
        category: "invalid_or_expired",
      });
      res.status(400).send("Solicitud de autenticación inválida o vencida.");
      return;
    }
    attempts.delete(state);
    res.clearCookie(browserCookie, transientCookie);
    const failurePath = `${env.PUBLIC_APP_URL}${attempt.link ? "/app/perfil" : "/iniciar-sesion"}`;
    if (typeof req.query.error === "string") {
      await auditFailure(
        provider.data,
        "auth.oauth_cancelled",
        attempt.link?.userId,
      );
      res.redirect(
        `${env.PUBLIC_APP_URL}${attempt.link ? "/app/perfil" : "/iniciar-sesion"}?oauth=cancelado`,
      );
      return;
    }
    let stage: "exchange" | "confirmation" | "persistence" = "exchange";
    try {
      const callback = new URL(
        provider.data === "google"
          ? env.GOOGLE_REDIRECT_URI
          : env.MICROSOFT_REDIRECT_URI,
      );
      const rawQuery = req.originalUrl.split("?")[1] || "";
      callback.search = rawQuery;
      const identity = await adapter.exchange(provider.data, callback, attempt);
      stage = "confirmation";
      const dbProvider = providerValue(provider.data);
      if (provider.data === "google" && !identity.emailVerified)
        throw new Error("DENIED");
      if (
        !attempt.link &&
        (provider.data === "microsoft" || !identity.emailAuthoritative)
      ) {
        const existingIdentity = await prisma.authIdentity.findUnique({
          where: {
            provider_providerAccountId: {
              provider: dbProvider,
              providerAccountId: identity.subject,
            },
          },
          select: { id: true },
        });
        if (!existingIdentity) {
          if (!attempt.consent || !identity.email) throw new Error("DENIED");
          const settings = await prisma.platformSetting.findUnique({
            where: { id: "global" },
          });
          if (settings?.registrationEnabled === false)
            throw new Error("DENIED");
          for (const [key, value] of pendingSignups)
            if (value.expires < Date.now()) pendingSignups.delete(key);
          if (pendingSignups.size >= 1000) throw new Error("DENIED");
          const token = createOneTimeToken();
          const binding = oidc.randomState();
          const sent = await mail.send(
            "verification",
            identity.email,
            `${env.PUBLIC_APP_URL}/completar-registro#${token.token}`,
          );
          if (!sent) throw new Error("DENIED");
          pendingSignups.set(token.hash, {
            identity: { ...identity, email: identity.email },
            provider: provider.data,
            browserHash: hashToken(binding),
            expires: Date.now() + 10 * 60_000,
            ...(attempt.invitation ? { invitation: attempt.invitation } : {}),
            ...(attempt.previousHash
              ? { previousHash: attempt.previousHash }
              : {}),
          });
          res
            .cookie(browserCookie, binding, {
              ...transientCookie,
              maxAge: 10 * 60_000,
            })
            .redirect(`${env.PUBLIC_APP_URL}/confirmar-registro`);
          return;
        }
      }
      stage = "persistence";
      const result = await prisma.$transaction(
        async (tx) => {
          const existing = await tx.authIdentity.findUnique({
            where: {
              provider_providerAccountId: {
                provider: dbProvider,
                providerAccountId: identity.subject,
              },
            },
            include: { user: true },
          });
          if (attempt.link) {
            await tx.$queryRaw`SELECT id FROM User WHERE id = ${attempt.link.userId} FOR UPDATE`;
            await tx.$queryRaw`SELECT id FROM Session WHERE id = ${attempt.link.sessionId} FOR UPDATE`;
            const session = await tx.session.findFirst({
              where: {
                id: attempt.link.sessionId,
                userId: attempt.link.userId,
                tokenHash: attempt.link.tokenHash,
                revokedAt: null,
                expiresAt: { gt: new Date() },
                createdAt: { gte: new Date(Date.now() - recentMs) },
                user: { isActive: true },
              },
              select: { id: true },
            });
            if (!session) throw new OAuthDeniedError("link_session_invalid");
            if (existing && existing.userId !== attempt.link.userId)
              throw new OAuthDeniedError("identity_linked_elsewhere");
            if (!existing)
              await tx.authIdentity.create({
                data: {
                  userId: attempt.link.userId,
                  provider: dbProvider,
                  providerAccountId: identity.subject,
                  emailAtProvider: identity.email,
                },
              });
            await tx.auditLog.create({
              data: {
                actorId: attempt.link.userId,
                action: "auth.oauth_linked",
                subjectType: "identity",
                subjectId: dbProvider,
              },
            });
            return { linked: true as const };
          }
          let user = existing?.user;
          if (!user) {
            const settings = await tx.platformSetting.findUnique({
              where: { id: "global" },
            });
            if (settings?.registrationEnabled === false)
              throw new OAuthDeniedError("registration_disabled");
            if (!attempt.consent) throw new OAuthDeniedError("consent_missing");
            if (!identity.email) throw new OAuthDeniedError("email_missing");
            if (!identity.emailVerified)
              throw new OAuthDeniedError("email_unverified");
            if (await tx.user.findUnique({ where: { email: identity.email } }))
              throw new OAuthDeniedError("email_in_use");
            user = await tx.user.create({
              data: {
                email: identity.email,
                displayName: identity.name,
                emailVerifiedAt: identity.emailVerified ? new Date() : null,
                consentRecords: {
                  create: [
                    { kind: "terms", policyVersion: "1" },
                    { kind: "privacy", policyVersion: "1" },
                  ],
                },
              },
            });
            await tx.authIdentity.create({
              data: {
                userId: user.id,
                provider: dbProvider,
                providerAccountId: identity.subject,
                emailAtProvider: identity.email,
              },
            });
          }
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`;
          const current = await tx.user.findUnique({
            where: { id: user.id },
            select: { isActive: true },
          });
          if (!current?.isActive) throw new OAuthDeniedError("user_inactive");
          const currentIdentity = await tx.authIdentity.findUnique({
            where: {
              provider_providerAccountId: {
                provider: dbProvider,
                providerAccountId: identity.subject,
              },
            },
            select: { userId: true },
          });
          if (!currentIdentity || currentIdentity.userId !== user.id)
            throw new OAuthDeniedError("identity_changed");
          if (attempt.previousHash)
            await tx.session.updateMany({
              where: { tokenHash: attempt.previousHash, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          const token = createOneTimeToken();
          await tx.session.create({
            data: {
              userId: user.id,
              tokenHash: token.hash,
              expiresAt: new Date(Date.now() + sessionDuration),
              userAgent: req.get("user-agent")?.slice(0, 512),
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: user.id,
              action: "auth.oauth_login",
              subjectType: "identity",
              subjectId: dbProvider,
            },
          });
          return { linked: false as const, token: token.token };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      if (result.linked) {
        res.redirect(`${env.PUBLIC_APP_URL}/app/perfil?oauth=vinculado`);
        return;
      }
      res
        .cookie(cookieName, result.token, {
          ...sessionCookie,
          maxAge: sessionDuration,
        })
        .redirect(
          attempt.invitation
            ? `${env.PUBLIC_APP_URL}/app/invitaciones#${attempt.invitation}`
            : `${env.PUBLIC_APP_URL}/app`,
        );
    } catch (error) {
      const category = oauthFailureCategory(error);
      console.error("[OAuth] callback fallido", {
        provider: provider.data,
        stage,
        category,
        ...(oauthDenialReason(error)
          ? { reason: oauthDenialReason(error) }
          : {}),
      });
      await auditFailure(
        provider.data,
        attempt.link ? "auth.oauth_link_failed" : "auth.oauth_login_failed",
        attempt.link?.userId,
      );
      res.redirect(
        `${failurePath}?oauth=${category === "invalid_client" ? "configuracion" : "error"}`,
      );
    }
  });
  router.post(
    "/:provider/unlink",
    limiter,
    requireSession(prisma),
    async (req, res, next) => {
      const parsed = providerSchema.safeParse(req.params.provider);
      if (!parsed.success) {
        res.status(400).json({ error: "Proveedor inválido." });
        return;
      }
      const auth = res.locals.auth as {
        user: { id: string };
        sessionId: string;
        tokenHash: string;
      };
      try {
        const result = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM User WHERE id = ${auth.user.id} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM Session WHERE id = ${auth.sessionId} FOR UPDATE`;
          const session = await tx.session.findFirst({
            where: {
              id: auth.sessionId,
              userId: auth.user.id,
              tokenHash: auth.tokenHash,
              revokedAt: null,
              expiresAt: { gt: new Date() },
              createdAt: { gte: new Date(Date.now() - recentMs) },
              user: { isActive: true },
            },
          });
          const user = await tx.user.findUnique({
            where: { id: auth.user.id },
            include: { identities: true },
          });
          if (!session || !user) return "denied";
          const identities = user.identities.filter(
            (item) => item.provider === providerValue(parsed.data),
          );
          if (!identities.length) return "missing";
          const otherAvailable = user.identities.some(
            (item) =>
              item.provider !== providerValue(parsed.data) &&
              ((item.provider === "GOOGLE" && adapter.configured("google")) ||
                (item.provider === "MICROSOFT" &&
                  adapter.configured("microsoft"))),
          );
          if (!user.passwordHash && !otherAvailable) return "last";
          await tx.authIdentity.deleteMany({
            where: { userId: user.id, provider: providerValue(parsed.data) },
          });
          await tx.auditLog.create({
            data: {
              actorId: user.id,
              action: "auth.oauth_unlinked",
              subjectType: "identity",
              subjectId: providerValue(parsed.data),
            },
          });
          return "ok";
        });
        if (result === "denied") {
          res
            .status(403)
            .json({ error: "Inicia sesión nuevamente para desvincular." });
          return;
        }
        if (result === "missing") {
          res.status(404).json({ error: "Proveedor no vinculado." });
          return;
        }
        if (result === "last") {
          res
            .status(409)
            .json({ error: "No puedes retirar el último método de acceso." });
          return;
        }
        res.status(204).end();
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          res
            .status(409)
            .json({ error: "No se pudo actualizar el proveedor." });
          return;
        }
        next(error);
      }
    },
  );
  return router;
}
