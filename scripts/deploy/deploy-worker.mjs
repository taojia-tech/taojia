// Deploy the single canonical Taojia Worker using the active config/chain.json.
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const child = spawn("pnpm", ["exec", "wrangler", "deploy", "--config", "wrangler.toml"], {
  cwd: join(ROOT, "apps", "worker"),
  stdio: "inherit",
  shell: process.platform === "win32",
});
child.on("close", (code) => process.exit(code ?? 1));
