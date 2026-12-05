import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import worker from "../src/index";

const env = {
  ENVIRONMENT: "testnet",
  SIWE_DOMAIN: "taojia.asifaq.com",
  GEOFENCE_DISABLED: "false",
  GEOFENCE_ALLOW_UNKNOWN: "true",
} as Env;

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

describe("Worker edge CORS and region guard", () => {
  it("answers browser preflight for the configured web origin", async () => {
    const response = await worker.fetch!(new Request("https://api.taojia.asifaq.com/auth/nonce", {
      method: "OPTIONS",
      headers: {
        origin: "https://taojia.asifaq.com",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    }), env, ctx);
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://taojia.asifaq.com");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("returns a readable CORS error while still blocking a restricted region", async () => {
    const response = await worker.fetch!(new Request("https://api.taojia.asifaq.com/health", {
      headers: { origin: "https://taojia.asifaq.com", "cf-ipcountry": "CH" },
    }), env, ctx);
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://taojia.asifaq.com");
    expect(await response.json()).toMatchObject({ error: { code: "GeoBlocked" } });
  });
});

describe("Worker cross-site write guard", () => {
  it("refuses a state change sent from a foreign origin", async () => {
    const response = await worker.fetch!(new Request("https://api.taojia.asifaq.com/auth/logout", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "text/plain" },
    }), env, ctx);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "OriginNotAllowed" } });
  });
});
