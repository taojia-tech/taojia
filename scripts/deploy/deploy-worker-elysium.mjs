// Deploy the ELYSIUM worker (taojia-elysium). Swaps config/chain.json to the Elysium
// profile while wrangler bundles, then restores the mainnet config.
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const active = join(ROOT, "config", "chain.json");
const elysium = join(ROOT, "config", "chain.elysium.json");
const original = readFileSync(active, "utf8");
console.log("[deploy-worker-elysium] swapping config/chain.json -> elysium profile");
copyFileSync(elysium, active);
let code = 1;
try {
  const child = spawn("pnpm", ["exec", "wrangler", "deploy", "--config", "wrangler.elysium.toml"], {
    cwd: join(ROOT, "apps", "worker"),
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  code = await new Promise((resolve) => child.on("close", (c) => resolve(c ?? 1)));
} finally {
  writeFileSync(active, original);
  console.log("[deploy-worker-elysium] restored config/chain.json");
}
process.exit(code);