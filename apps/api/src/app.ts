import cookieParser from "cookie-parser";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";

import { allowedOrigins } from "./config/env.js";
import type { PrismaClient } from "@prisma/client";
import { authRouter } from "./modules/auth.js";
import { organizationRouter } from "./modules/organizations.js";
import { teamRouter, invitationRouter } from "./modules/team.js";
import { platformRouter } from "./modules/platform.js";

export type DatabaseCheck = () => Promise<void>;

export interface CreateAppOptions {
  databaseCheck: DatabaseCheck;
  prisma?: PrismaClient;
}

export const createApp = ({ databaseCheck, prisma }: CreateAppOptions) => {
  const app = express();

  app.disable("x-powered-by");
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
  app.use("/api/organizations", express.json({ limit: "420kb" }));
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());
  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      // El shell y la administración cargan varios recursos por pantalla;
      // la autenticación y las operaciones sensibles tienen límites adicionales.
      limit: 600,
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
    } catch {
      response.status(503).json({
        status: "degraded",
        services: { api: "ok", database: "unavailable" },
      });
    }
  });

  if (prisma) app.use("/api/auth", authRouter(prisma));
  if (prisma)
    app.use("/api/organizations/:organizationId/team", teamRouter(prisma));
  if (prisma) app.use("/api/organizations", organizationRouter(prisma));
  if (prisma) app.use("/api/invitations", invitationRouter(prisma));
  if (prisma) app.use("/api/platform", platformRouter(prisma));

  app.use((_request, response) => {
    response.status(404).json({ error: "Ruta no encontrada." });
  });

  app.use(
    (
      error: Error,
      _request: Request,
      response: Response,
      _next: NextFunction,
    ) => {
      void _next;

      if (error.message === "Origen no autorizado por CORS.") {
        response.status(403).json({ error: error.message });
        return;
      }

      response.status(500).json({ error: "Error interno del servidor." });
    },
  );

  return app;
};
