import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";

describe("GET /api/health", () => {
  it("informa que la API y la base de datos están disponibles", async () => {
    const databaseCheck = vi.fn().mockResolvedValue(undefined);
    const response = await request(createApp({ databaseCheck })).get(
      "/api/health",
    );

    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(response.body).toEqual({
      status: "ok",
      services: { api: "ok", database: "ok" },
    });
  });

  it("no afirma disponibilidad de base de datos cuando la comprobación falla", async () => {
    const databaseCheck = vi
      .fn()
      .mockRejectedValue(new Error("connection refused"));
    const response = await request(createApp({ databaseCheck })).get(
      "/api/health",
    );

    expect(response.status).toBe(503);
    expect(response.body.services.database).toBe("unavailable");
  });
});
