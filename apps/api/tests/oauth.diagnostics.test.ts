import cookieParser from "cookie-parser";
import express from "express";
import { ResponseBodyError } from "openid-client";
import request from "supertest";
import { expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { oauthRouter } from "../src/modules/oauth.js";
import type { OidcAdapter } from "../src/services/oidc.js";
import type { TransactionalMailer } from "../src/services/transactionalMail.js";

it("informa de credenciales OAuth inválidas sin registrar respuestas sensibles", async () => {
  const sensitive = "dato-sensible-ficticio";
  const providerError = new ResponseBodyError("fallo", {
    cause: { error: "invalid_client", error_description: sensitive },
    response: new Response(null, { status: 401 }),
  });
  const adapter: OidcAdapter = {
    configured: () => true,
    authorizationUrl: async (_provider, attempt) =>
      `https://proveedor.example.test/?state=${attempt.state}`,
    exchange: async () => {
      throw providerError;
    },
  };
  const prisma = {
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  } as unknown as PrismaClient;
  const app = express();
  app.use(express.json(), cookieParser());
  app.use("/api/auth", oauthRouter(prisma, adapter, {} as TransactionalMailer));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const agent = request.agent(app);
    const start = await agent
      .post("/api/auth/google/start")
      .set("Origin", "http://localhost:5173")
      .send({});
    const state = new URL(start.body.url).searchParams.get("state");
    const result = await agent
      .get("/api/auth/google/callback")
      .query({ state, code: sensitive });
    expect(result.status).toBe(302);
    expect(result.headers.location).toContain("oauth=configuracion");
    expect(result.headers.location).not.toContain(sensitive);
    expect(log).toHaveBeenCalledWith("[OAuth] callback fallido", {
      provider: "google",
      stage: "exchange",
      category: "invalid_client",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain(sensitive);
    expect(JSON.stringify(log.mock.calls)).not.toContain(state);
  } finally {
    log.mockRestore();
  }
});

it("no expone rutas de autenticación de Microsoft", async () => {
  const app = express();
  const adapter: OidcAdapter = {
    configured: () => true,
    authorizationUrl: async () => "https://proveedor.example.test",
    exchange: async () => {
      throw new Error("No debe invocarse");
    },
  };
  app.use(express.json(), cookieParser());
  app.use(
    "/api/auth",
    oauthRouter({} as PrismaClient, adapter, {} as TransactionalMailer),
  );
  for (const action of ["start", "link", "unlink"]) {
    expect(
      (
        await request(app)
          .post(`/api/auth/microsoft/${action}`)
          .set("Origin", "http://localhost:5173")
      ).status,
    ).toBe(404);
  }
  expect((await request(app).get("/api/auth/microsoft/callback")).status).toBe(
    404,
  );
  expect((await request(app).get("/api/auth/oauth/providers")).body).toEqual({
    google: true,
  });
});
