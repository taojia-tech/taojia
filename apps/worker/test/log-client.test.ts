import { describe, expect, it } from "vitest";
import { logRpcUrls } from "../src/lib/log-client";

describe("logRpcUrls", () => {
  it("prefers the log endpoints and falls back to the main RPC", () => {
    expect(logRpcUrls({ RPC_URL: "https://main", LOG_RPC_URL: "https://a, https://b" })).toEqual(["https://a", "https://b"]);
    expect(logRpcUrls({ RPC_URL: "https://main" })).toEqual(["https://main"]);
  });
});
