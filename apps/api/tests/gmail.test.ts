import { afterEach, expect, test, vi } from "vitest";
import type { EmailAccount } from "@prisma/client";
import { gmailTrialPolicy } from "../src/services/gmailTrial.js";

const email = "trial@example.test";
const other = "other@example.test";
const oidc = vi.hoisted(() => ({
  discovery: vi.fn(),
  buildAuthorizationUrl: vi.fn(),
  refreshTokenGrant: vi.fn(),
  authorizationCodeGrant: vi.fn(),
}));
vi.mock("openid-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("openid-client")>()),
  ...oidc,
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.resetModules();
});

test("El consentimiento Gmail usa solo identidad y envío, con PKCE, nonce y estado de un solo uso ligado a la sesión", async () => {
  vi.stubEnv("GMAIL_CLIENT_ID", "client.example.test");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "example");
  const { startGmail, finishGmail } =
    await import("../src/services/mailProviders.js");
  oidc.discovery.mockResolvedValue({});
  oidc.buildAuthorizationUrl.mockImplementation(
    (_, params) =>
      new URL("https://example.test/?" + new URLSearchParams(params)),
  );
  const url = new URL(await startGmail("org:session"));
  const state = url.searchParams.get("state")!;
  expect(state).toBeTruthy();
  expect(url.searchParams.get("scope")).toBe(
    "openid email https://www.googleapis.com/auth/gmail.send",
  );
  expect(url.searchParams.get("redirect_uri")).toBe(
    "http://localhost:5173/app/correos/cuentas",
  );
  expect(url.searchParams.get("access_type")).toBe("offline");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  await expect(
    finishGmail("other:session", state, "code", "https://accounts.google.com"),
  ).rejects.toThrow();
  expect(oidc.authorizationCodeGrant).not.toHaveBeenCalled();
  oidc.authorizationCodeGrant.mockResolvedValue({
    claims: () => ({ email, email_verified: true }),
    scope: url.searchParams.get("scope"),
    refresh_token: "offline",
  });
  expect(
    (
      await finishGmail(
        "org:session",
        state,
        "code",
        "https://accounts.google.com",
      )
    ).email,
  ).toBe(email);
  expect(
    oidc.authorizationCodeGrant.mock.calls[0]![1].searchParams.get("iss"),
  ).toBe("https://accounts.google.com");
  const checks = oidc.authorizationCodeGrant.mock.calls[0]![2];
  expect(checks.expectedState).toBe(state);
  expect(checks.expectedNonce).toBe(url.searchParams.get("nonce"));
  const { calculatePKCECodeChallenge } = await import("openid-client");
  expect(await calculatePKCECodeChallenge(checks.pkceCodeVerifier)).toBe(
    url.searchParams.get("code_challenge"),
  );
  await expect(
    finishGmail("org:session", state, "code", "https://accounts.google.com"),
  ).rejects.toThrow();
  expect(oidc.authorizationCodeGrant).toHaveBeenCalledTimes(1);
});

test("Gmail de prueba limita proveedor, dirección y evento, sin incluir alias ni destinatarios extra", () => {
  const policy = gmailTrialPolicy("development", "1", email);
  expect(policy.permits("GOOGLE", email, email)).toBe(true);
  expect(policy.permits("SMTP", email, email)).toBe(false);
  expect(policy.permits("GOOGLE", other, email)).toBe(false);
  expect(policy.event("Evento activo")).toBe(false);
  expect(policy.event("[PRUEBA GMAIL] Evento")).toBe(true);
  for (const to of [
    other,
    email + "," + other,
    "trial+alias@example.test",
    email + "\nBcc: " + other,
  ])
    expect(policy.permits("GOOGLE", email, to)).toBe(false);
  expect(gmailTrialPolicy("development", "1", "").ready).toBe(false);
  expect(gmailTrialPolicy("test", "1", email).ready).toBe(false);
  expect(gmailTrialPolicy("production", "1", email).ready).toBe(false);
});
test("Gmail renueva antes de cada solicitud y bloquea envíos al revocarse el permiso", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", request);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("GMAIL_CLIENT_ID", "client.example.test");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "example");
  vi.stubEnv("EVENT_GMAIL_TEST_ADDRESS", email);
  vi.stubEnv("EVENT_GMAIL_TEST_ONLY", "1");
  const { deliver, seal } = await import("../src/services/mailProviders.js");
  const account = {
    provider: "GOOGLE",
    senderEmail: email,
    localOnly: false,
    organizationId: "org",
    refreshTokenEncrypted: seal("offline", "org:" + email),
  } as EmailAccount;
  oidc.discovery.mockResolvedValue({});
  oidc.refreshTokenGrant
    .mockResolvedValueOnce({ access_token: "first" })
    .mockResolvedValueOnce({ access_token: "second" })
    .mockRejectedValueOnce({ error: "invalid_grant" });
  const send = (to = email) => deliver(account, to, Buffer.from("test"), "job");
  await expect(send(other)).rejects.toThrow("PAUSED");
  expect(oidc.refreshTokenGrant).not.toHaveBeenCalled();
  await send();
  await send();
  expect(request.mock.calls.map((c) => c[1].headers.Authorization)).toEqual([
    "Bearer first",
    "Bearer second",
  ]);
  await expect(send()).rejects.toThrow("REAUTH");
  expect(request).toHaveBeenCalledTimes(2);
  oidc.refreshTokenGrant.mockResolvedValue({ access_token: "test" });
  request.mockResolvedValueOnce(
    Response.json(
      { error: { errors: [{ reason: "userRateLimitExceeded" }] } },
      { status: 403 },
    ),
  );
  await expect(send()).rejects.toThrow("TEMP");
  request.mockResolvedValueOnce(
    Response.json(
      { error: { errors: [{ reason: "accessNotConfigured" }] } },
      { status: 403 },
    ),
  );
  await expect(send()).rejects.toThrow("CLIENT");
});

test("Gmail distingue rechazo de cliente, permisos parciales, dirección incorrecta y acceso sin renovación", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("EVENT_GMAIL_TEST_ONLY", "1");
  vi.stubEnv("EVENT_GMAIL_TEST_ADDRESS", email);
  vi.stubEnv("GMAIL_CLIENT_ID", "client.example.test");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "example");
  const { startGmail, finishGmail } =
    await import("../src/services/mailProviders.js");
  oidc.discovery.mockResolvedValue({});
  oidc.buildAuthorizationUrl.mockImplementation(
    (_, params) =>
      new URL("https://example.test/?" + new URLSearchParams(params)),
  );
  async function attempt() {
    const state = new URL(await startGmail("org:session")).searchParams.get(
      "state",
    )!;
    return finishGmail(
      "org:session",
      state,
      "code",
      "https://accounts.google.com",
    );
  }
  oidc.authorizationCodeGrant.mockRejectedValueOnce({
    error: "invalid_client",
  });
  await expect(attempt()).rejects.toMatchObject({ stage: "invalid_client" });
  const valid = {
    claims: () => ({ email, email_verified: true }),
    scope: "openid email https://www.googleapis.com/auth/gmail.send",
    refresh_token: "offline",
  };
  for (const [stage, overrides] of Object.entries({
    scope: { scope: "openid email" },
    address: { claims: () => ({ email: other, email_verified: true }) },
    identity: { claims: () => ({ email, email_verified: false }) },
    refresh: { refresh_token: undefined },
  })) {
    oidc.authorizationCodeGrant.mockResolvedValueOnce({
      ...valid,
      ...overrides,
    });
    await expect(attempt()).rejects.toMatchObject({ stage });
  }
});
