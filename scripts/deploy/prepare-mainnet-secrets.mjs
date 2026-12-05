// Create apps/worker/.dev.vars.mainnet (git-ignored) with fresh mainnet-only secrets.
// Values are never printed. Gemini keys are copied from .dev.vars; replace them if wanted.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./profile.mjs";

const target = join(ROOT, "apps", "worker", ".dev.vars.mainnet");
if (existsSync(target)) {
  console.error("apps/worker/.dev.vars.mainnet already exists; not overwriting (a new RESERVE_ENC_KEY would orphan stored reserves)");
  process.exit(1);
}
const source = join(ROOT, "apps", "worker", ".dev.vars");
const gemini = existsSync(source) ? readFileSync(source, "utf8").split(/\r?\n/).find((l) => l.startsWith("GEMINI_KEYS=")) : undefined;
writeFileSync(target, [gemini ?? "GEMINI_KEYS=", `RESERVE_ENC_KEY=${randomBytes(32).toString("hex")}`, `SESSION_SECRET=${randomBytes(32).toString("hex")}`, ""].join("\n"), { mode: 0o600 });
console.log(`written apps/worker/.dev.vars.mainnet (GEMINI_KEYS ${gemini ? "copied" : "EMPTY: fill it"}). Back it up privately.`);
console.log("upload after the first worker deploy:\n  cd apps/worker && pnpm exec wrangler secret bulk .dev.vars.mainnet --config wrangler.mainnet.toml");
