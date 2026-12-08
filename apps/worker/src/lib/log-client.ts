// Client for event logs and recent-block reads. Free public RPCs often refuse eth_getLogs
// ("archive request"), so mainnet lists its own endpoints in LOG_RPC_URL (comma separated).
import { createPublicClient, fallback, http } from "viem";
import type { Env } from "../env";

export function logRpcUrls(env: Pick<Env, "RPC_URL" | "LOG_RPC_URL">): string[] {
  const urls = (env.LOG_RPC_URL ?? "").split(",").map((url) => url.trim()).filter(Boolean);
  return urls.length > 0 ? urls : [env.RPC_URL];
}

export function logClient(env: Env) {
  return createPublicClient({ transport: fallback(logRpcUrls(env).map((url) => http(url))) });
}
