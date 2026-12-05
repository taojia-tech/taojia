#!/usr/bin/env node
// check-syntax - node --check every .mjs under scripts/, packages/, apps/.
// Light, offline lint so `pnpm check` is green with no build step.
import { readdirSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOTS = ["scripts", "packages", "apps"];
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "out", "cache", ".next", ".turbo", ".wrangler"]);

const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name));
      continue;
    }
    if (entry.isFile() && extname(entry.name).toLowerCase() === ".mjs") files.push(join(dir, entry.name));
  }
}

for (const r of ROOTS) {
  try {
    if (statSync(join(ROOT, r)).isDirectory()) walk(join(ROOT, r));
  } catch {
    /* missing dir is fine */
  }
}

let failed = 0;
for (const f of files) {
  const res = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  if (res.status !== 0) {
    failed++;
    console.error(`check-syntax: ${relative(ROOT, f)}`);
    console.error(res.stderr.trim());
  }
}

if (failed > 0) {
  console.error(`check-syntax: FAIL (${failed} file(s))`);
  process.exit(1);
}
console.log(`check-syntax: OK (${files.length} file(s))`);
