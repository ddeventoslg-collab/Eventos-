import { createServer, type Server } from "node:http";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import * as oidc from "openid-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isGoogleAuthoritativeEmail,
  validateMicrosoftKeyScope,
} from "../src/services/oidc.js";
import { oauthFailureCategory } from "../src/services/oauthDiagnostics.js";

describe("validaciones OIDC con proveedor local simulado", () => {
  let server: Server;
  let configuration: oidc.Configuration;
  let base = "";
  const nonce = "nonce-ficticio";
  const state = "estado-ficticio";
  const verifier = "v".repeat(64);
  const used = new Set<string>();
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/jwks") {
        const jwk = key.publicKey.export({ format: "jwk" });
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            keys: [{ ...jwk, kid: "test-key", alg: "RS256", use: "sig" }],
          }),
        );
        return;
      }
      if (req.url !== "/token" || req.method !== "POST") {
        res.writeHead(404).end();
        return;
      }
      let body = "";
      req.on("data", (chunk) => {
        body += String(chunk);
      });
      req.on("end", () => {
        const params = new URLSearchParams(body);
        const code = params.get("code") || "";
        if (code === "invalid-client") {
          res
            .writeHead(401, { "content-type": "application/json" })
            .end(JSON.stringify({ error: "invalid_client" }));
          return;
        }
        if (
          used.has(code) ||
          params.get("code_verifier") !== verifier ||
          params.get("redirect_uri") !== "http://localhost/callback"
        ) {
          res
            .writeHead(400, { "content-type": "application/json" })
            .end(JSON.stringify({ error: "invalid_grant" }));
          return;
        }
        used.add(code);
        const payload = {
          sub: "subject-ficticio",
          nonce: code === "bad-nonce" ? "otro" : nonce,
        };
        const idToken = jwt.sign(
          payload,
          code === "bad-signature" ? otherKey.privateKey : key.privateKey,
          {
            algorithm: "RS256",
            keyid: "test-key",
            issuer: code === "bad-issuer" ? "https://otro.example.test" : base,
            audience:
              code === "bad-audience" ? "otro-cliente" : "cliente-ficticio",
            expiresIn: code === "expired" ? -120 : 300,
          },
        );
        res
          .writeHead(200, {
            "content-type": "application/json",
            "cache-control": "no-store",
          })
          .end(
            JSON.stringify({
              access_token: "access-ficticio",
              token_type: "Bearer",
              id_token: idToken,
            }),
          );
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Servidor de prueba no disponible.");
    base = `http://127.0.0.1:${address.port}`;
    configuration = new oidc.Configuration(
      {
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
        id_token_signing_alg_values_supported: ["RS256"],
      },
      "cliente-ficticio",
      "secreto-ficticio",
    );
    oidc.allowInsecureRequests(configuration);
    oidc.enableNonRepudiationChecks(configuration);
  });
  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  function exchange(
    code: string,
    suppliedState = state,
    suppliedNonce = nonce,
    pkce = verifier,
  ) {
    const callback = new URL("http://localhost/callback");
    callback.searchParams.set("code", code);
    callback.searchParams.set("state", suppliedState);
    return oidc.authorizationCodeGrant(configuration, callback, {
      expectedState: state,
      expectedNonce: suppliedNonce,
      pkceCodeVerifier: pkce,
      idTokenExpected: true,
    });
  }
  it("acepta el flujo válido y rechaza reutilización, estado, nonce, firma, emisor, audiencia, caducidad y PKCE inválidos", async () => {
    const valid = await exchange("valid");
    expect(valid.claims()?.sub).toBe("subject-ficticio");
    await expect(exchange("valid")).rejects.toThrow();
    await expect(exchange("state-error", "estado-ajeno")).rejects.toThrow();
    await expect(exchange("bad-nonce")).rejects.toThrow();
    await expect(exchange("bad-signature")).rejects.toThrow();
    await expect(exchange("bad-issuer")).rejects.toThrow();
    await expect(exchange("bad-audience")).rejects.toThrow();
    await expect(exchange("expired")).rejects.toThrow();
    await expect(
      exchange("bad-pkce", state, nonce, "x".repeat(64)),
    ).rejects.toThrow();
  }, 30000);
  it("rechaza emisores y claves Microsoft fuera del tenant", () => {
    const tenant = "11111111-2222-3333-4444-555555555555";
    const issuer = `https://login.microsoftonline.com/${tenant}/v2.0`;
    const keys = {
      keys: [
        {
          kid: "clave",
          issuer: "https://login.microsoftonline.com/{tenantid}/v2.0",
        },
      ],
    };
    expect(validateMicrosoftKeyScope(tenant, issuer, "clave", keys)).toBe(
      tenant,
    );
    expect(() =>
      validateMicrosoftKeyScope("inválido", issuer, "clave", keys),
    ).toThrow();
    expect(() =>
      validateMicrosoftKeyScope(
        tenant,
        "https://otro.example.test",
        "clave",
        keys,
      ),
    ).toThrow();
    expect(() =>
      validateMicrosoftKeyScope(tenant, issuer, "otra", keys),
    ).toThrow();
    expect(() =>
      validateMicrosoftKeyScope(tenant, issuer, "clave", {
        keys: [{ kid: "clave", issuer: "https://otro.example.test" }],
      }),
    ).toThrow();
    expect(() =>
      validateMicrosoftKeyScope(tenant, issuer, "clave", {
        keys: [keys.keys[0], keys.keys[0]],
      }),
    ).toThrow();
  });
  it("clasifica el rechazo del cliente sin propagar la respuesta del proveedor", async () => {
    try {
      await exchange("invalid-client");
      throw new Error("El proveedor debía rechazar el cliente.");
    } catch (error) {
      expect(oauthFailureCategory(error)).toBe("invalid_client");
    }
  });
  it("solo considera autoritativo el correo Gmail o de Workspace", () => {
    expect(isGoogleAuthoritativeEmail("persona@gmail.com", undefined)).toBe(
      true,
    );
    expect(
      isGoogleAuthoritativeEmail(
        "persona@organizacion.example",
        "organizacion.example",
      ),
    ).toBe(true);
    expect(
      isGoogleAuthoritativeEmail("persona@externo.example", undefined),
    ).toBe(false);
  });
});
