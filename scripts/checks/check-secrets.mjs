#!/usr/bin/env node
// check-secrets - refuse a commit that looks like it contains a private key or API key.
// Plan section 3. Values never enter the repo; this is the gate that enforces it.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "out", "cache", ".next", ".turbo",
  ".wrangler", "coverage", "build", ".build-isolated", "test-results", "lib", "broadcast",
]);
const SKIP_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2",
  ".ttf", ".otf", ".pdf", ".zip", ".gz", ".mp4", ".wasm", ".so", ".dll", ".exe",
]);
const SKIP_FILES = new Set(["pnpm-lock.yaml"]);
// Files/dirs whose content legitimately contains 32-byte hashes or test-only keys.
const HASH_OK = [/^evidence[\\/]/, /^config[\\/]/, /^contracts\/test\//, /^docs\//, /^scripts\/e2e\//];

const PATTERNS = [
  { name: "private key hex (0x + 64)", re: /0x[0-9a-fA-F]{64}\b/g, hashesOk: true },
  { name: "hex 64 chars (possible key)", re: /\b[0-9a-fA-F]{64}\b/g, hashesOk: true },
  { name: "google api key", re: /AIza[0-9A-Za-z_\-]{35}/g },
  { name: "google oauth client secret", re: /GOCSPX-[0-9A-Za-z_\-]+/g },
  { name: "openai-style key", re: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { name: "slack token", re: /xox[baprs]-[0-9A-Za-z-]{10,}/g },
  { name: "pem private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "cloudflare api token hint", re: /\bCLOUDFLARE_API_TOKEN\s*[:=]\s*["']?[A-Za-z0-9_\-]{20,}/g },
];

const allowPath = join(ROOT, "scripts", "checks", "check-secrets.allow");
const allow = existsSync(allowPath)
  ? readFileSync(allowPath, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
  : [];

const findings = [];

function isHashOk(rel) {
  return HASH_OK.some((re) => re.test(rel));
}

/** Local, git-ignored secret files (they are supposed to contain keys). Examples are still scanned. */
function isLocalSecretFile(name) {
  if (name.startsWith(".dev.vars")) return !name.endsWith(".example");
  if (name === ".env" || name.startsWith(".env.")) return !name.endsWith(".example");
  return false;
}

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;
    if (isLocalSecretFile(entry.name)) continue;
    if (SKIP_FILES.has(entry.name)) continue;
    if (SKIP_EXT.has(extname(entry.name).toLowerCase())) continue;
    const full = join(dir, entry.name);
    if (statSync(full).size > 2 * 1024 * 1024) continue;
    const rel = relative(ROOT, full).replaceAll("\\", "/");
    const text = readFileSync(full, "utf8");
    for (const { name, re, hashesOk } of PATTERNS) {
      if (hashesOk && isHashOk(rel)) continue;
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        const line = text.slice(0, m.index).split("\n").length;
        const lineText = text.split("\n")[line - 1] ?? "";
        if (allow.some((a) => lineText.includes(a))) continue;
        findings.push({ file: rel, line, pattern: name, match: m[0].slice(0, 18) + "..." });
      }
    }
  }
}

walk(ROOT);

if (findings.length > 0) {
  console.error(`check-secrets: FAIL (${findings.length} finding(s))`);
  for (const f of findings) console.error(`  ${f.file}:${f.line}  [${f.pattern}]  ${f.match}`);
  process.exit(1);
}
console.log("check-secrets: OK");
