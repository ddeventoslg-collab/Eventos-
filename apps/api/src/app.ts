import cookieParser from "cookie-parser";
import { unsubscribe } from "./modules/communications.js";
import { portalRouter } from "./modules/registrations.js";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { allowedOrigins } from "./config/env.js";
import { verification } from "./modules/certificates.js";
import type { PrismaClient } from "@prisma/client";
import { authRouter } from "./modules/auth.js";
import { organizationRouter } from "./modules/organizations.js";
import { teamRouter, invitationRouter } from "./modules/team.js";
import { platformRouter } from "./modules/platform.js";
import { accountRecoveryRouter } from "./modules/accountRecovery.js";
import { createTransactionalMail } from "./services/transactionalMail.js";
import type { TransactionalMailer } from "./services/transactionalMail.js";
import { oauthRouter } from "./modules/oauth.js";
import { createOidcAdapter, type OidcAdapter } from "./services/oidc.js";

export type DatabaseCheck = () => Promise<void>;

export interface CreateAppOptions {
  databaseCheck: DatabaseCheck;
  prisma?: PrismaClient;
  mailer?: TransactionalMailer;
  oidcAdapter?: OidcAdapter;
}

export const createApp = ({
  databaseCheck,
  prisma,
  mailer,
  oidcAdapter,
}: CreateAppOptions) => {
  const app = express();

  app.disable("x-powered-by");
  if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.use((_request, response, next) => {
    response.locals.requestId = randomUUID();
    response.setHeader("X-Request-Id", response.locals.requestId);
    next();
  });
  app.use(helmet());
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }

        callback(new Error("Origen no autorizado por CORS."));
      },
    }),
  );
  app.use(
    "/api/organizations/:organizationId/certificates/template",
    express.json({ limit: "4mb" }),
  );
  app.use(
    "/api/organizations/:organizationId/mail",
    express.json({ limit: "4mb" }),
  );
  app.use("/api/organizations", express.json({ limit: "420kb" }));
  app.use("/api/portal", express.json({ limit: "420kb" }));
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());
  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      // El shell y la administración cargan varios recursos por pantalla;
      // la autenticación y las operaciones sensibles tienen límites adicionales.
      limit: process.env.EVENTFLOW_TEST_MODE === "1" ? 5000 : 600,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: "Demasiadas solicitudes. Inténtalo nuevamente más tarde.",
      },
    }),
  );

  app.get("/api/health", async (_request, response) => {
    try {
      await databaseCheck();
      response.status(200).json({
        status: "ok",
        services: { api: "ok", database: "ok" },
      });
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const rawCode =
        typeof error === "object" && error !== null && "code" in error
          ? (error as { code?: unknown }).code
          : undefined;
      console.error(
        JSON.stringify({
          requestId: response.locals.requestId,
          method: _request.method,
          path: _request.path,
          errorName,
          errorCode:
            typeof rawCode === "string" && /^[A-Z0-9_-]{1,64}$/i.test(rawCode)
              ? rawCode
              : null,
          category: "database_health_check_failed",
        }),
      );
      response.status(503).json({
        status: "degraded",
        services: { api: "ok", database: "unavailable" },
      });
    }
  });

  if (prisma) {
    app.use("/api/unsubscribe", unsubscribe(prisma));
    app.use("/api/verify", verification(prisma));
    app.use("/api/portal", portalRouter(prisma));
    const mail = mailer ?? createTransactionalMail(prisma);
    app.use("/api/auth", authRouter(prisma, mail));
    app.use("/api/auth", accountRecoveryRouter(prisma, mail));
    app.use(
      "/api/auth",
      oauthRouter(prisma, oidcAdapter ?? createOidcAdapter(), mail),
    );
    app.use(
      "/api/organizations/:organizationId/team",
      teamRouter(prisma, mail),
    );
    app.get("/api/dev/mailbox", (req, res) => {
      const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.ip || "",
      );
      const host = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
        req.get("host") || "",
      );
      if (!local || !host || req.get("X-EventFlow-Local-Mailbox") !== "1") {
        res.status(404).end();
        return;
      }
      if (!mail.localEnabled) {
        res.status(204).end();
        return;
      }
      res
        .set("Cache-Control", "no-store")
        .json({ messages: mail.localMessages() });
    });
  }
  if (prisma) app.use("/api/organizations", organizationRouter(prisma));
  if (prisma) app.use("/api/invitations", invitationRouter(prisma));
  if (prisma) app.use("/api/platform", platformRouter(prisma));

  if (process.env.NODE_ENV === "production") {
    const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
    app.use(express.static(webDist, { index: false }));
    app.use((request, response, next) => {
      if (
        request.method !== "GET" ||
        request.path === "/api" ||
        request.path.startsWith("/api/")
      ) {
        next();
        return;
      }
      response.sendFile(`${webDist}/index.html`, (error) => {
        if (error) next(error);
      });
    });
  }

  app.use((_request, response) => {
    response.status(404).json({ error: "Ruta no encontrada." });
  });

  app.use(
    (
      error: Error,
      request: Request,
      response: Response,
      _next: NextFunction,
    ) => {
      void _next;

      const rawCode =
        typeof error === "object" && error !== null && "code" in error
          ? (error as Error & { code?: unknown }).code
          : undefined;
      const corsRejected = error.message === "Origen no autorizado por CORS.";
      console.error(
        JSON.stringify({
          requestId: response.locals.requestId,
          method: request.method,
          path: request.path,
          errorName: error.name || "Error",
          errorCode:
            typeof rawCode === "string" && /^[A-Z0-9_-]{1,64}$/i.test(rawCode)
              ? rawCode
              : null,
          category: corsRejected ? "cors_rejected" : "internal_error",
        }),
      );

      if (corsRejected) {
        response.status(403).json({ error: error.message });
        return;
      }

      response.status(500).json({ error: "Error interno del servidor." });
    },
  );

  return app;
};
