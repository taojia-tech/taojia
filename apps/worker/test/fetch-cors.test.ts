import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import worker from "../src/index";

const env = {
  ENVIRONMENT: "testnet",
  SIWE_DOMAIN: "taojia.io",
} as Env;

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

describe("Worker edge CORS and open regional access", () => {
  it("answers browser preflight for the configured web origin", async () => {
    const response = await worker.fetch!(new Request("https://api.taojia.io/auth/nonce", {
      method: "OPTIONS",
      headers: {
        origin: "https://taojia.io",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    }), env, ctx);
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://taojia.io");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("serves requests from any country without geo-blocking", async () => {
    for (const country of ["US", "CH", "GB", "CA", "ID", "XX"]) {
      const response = await worker.fetch!(new Request("https://api.taojia.io/health", {
        headers: { origin: "https://taojia.io", "cf-ipcountry": country },
      }), env, ctx);
      expect(response.status).toBe(200);
      expect(response.headers.get("access-control-allow-origin")).toBe("https://taojia.io");
      expect(await response.json()).toMatchObject({ ok: true });
    }
  });
});

describe("Worker cross-site write guard", () => {
  it("refuses a state change sent from a foreign origin", async () => {
    const response = await worker.fetch!(new Request("https://api.taojia.io/auth/logout", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "text/plain" },
    }), env, ctx);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "OriginNotAllowed" } });
  });
});
