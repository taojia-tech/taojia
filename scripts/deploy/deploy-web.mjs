// Build/deploy the single canonical Taojia web Worker. Active chain config is
// generated from config/chain.json; values in ignored .env.local are not required.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const web = join(ROOT, "apps", "web");
const tokenConfig = JSON.parse(readFileSync(join(ROOT, "config", "chain.json"), "utf8"));
const tokens = tokenConfig.tokens.map(({ ticker, address, feed, priceSource }) => ({ ticker, address, feed, priceSource }));
const values = {
  NEXT_PUBLIC_API_BASE: process.env.TAOJIA_API_URL || "https://taojia.asysyifaq25.workers.dev",
  NEXT_PUBLIC_CHAIN_ID: String(tokenConfig.chain.chainId),
  NEXT_PUBLIC_RPC_URL: tokenConfig.chain.rpcUrl,
  NEXT_PUBLIC_USDG_ADDRESS: tokenConfig.contracts.usdg.address,
  NEXT_PUBLIC_REGISTRY: tokenConfig.contracts.settlement?.proxy || "",
  NEXT_PUBLIC_TOKENS_JSON: JSON.stringify(tokens),
};
function upsert(text, vars) {
  const seen = new Set();
  const lines = text.split(/\r?\n/).map((line) => {
    const m = /^([A-Z0-9_]+)=/.exec(line);
    if (m && Object.hasOwn(vars, m[1])) { seen.add(m[1]); return `${m[1]}=${vars[m[1]]}`; }
    return line;
  });
  for (const [key, value] of Object.entries(vars)) if (!seen.has(key)) lines.push(`${key}=${value}`);
  return lines.join("\n");
}
const env = { ...process.env, ...values };
const steps = [
  ["exec", "opennextjs-cloudflare", "build"],
  ["exec", "wrangler", "deploy", "--config", "wrangler.jsonc"],
];
for (const args of steps) {
  const code = await new Promise((resolve) => {
    const child = spawn("pnpm", args, { cwd: web, stdio: "inherit", shell: process.platform === "win32", env });
    child.on("close", (result) => resolve(result ?? 1));
  });
  if (code !== 0) process.exit(code);
}
