// Deploy the TESTNET worker (taojia-testnet) without touching the mainnet bundle.
// The worker imports config/chain.json at build time, so we temporarily swap it to
// config/chain.testnet.json while wrangler bundles, then restore the mainnet config.
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const active = join(ROOT, "config", "chain.json");
const testnet = join(ROOT, "config", "chain.testnet.json");
const original = readFileSync(active, "utf8");

console.log("[deploy-worker-testnet] swapping config/chain.json -> testnet profile");
copyFileSync(testnet, active);

let code = 1;
try {
  const pnpm = "pnpm";
  const child = spawn(pnpm, ["exec", "wrangler", "deploy", "--config", "wrangler.testnet.toml"], {
    cwd: join(ROOT, "apps", "worker"),
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  code = await new Promise((resolve) => child.on("close", (c) => resolve(c ?? 1)));
} finally {
  writeFileSync(active, original);
  console.log("[deploy-worker-testnet] restored config/chain.json");
}
process.exit(code);