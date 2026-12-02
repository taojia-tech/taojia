// Workaround for @opennextjs/cloudflare + Next 15.5.x:
//   Error: Dynamic require of "/.next/server/middleware-manifest.json" is not supported
//
// Taojia has NO Next.js middleware (there is no middleware.ts / proxy.ts), so the
// middleware manifest is always empty. Next's Node server still does a dynamic
// `require()` of that manifest, which workerd cannot bundle. Patching
// `getMiddlewareManifest()` to return null is safe for this app and is the
// documented workaround (opennextjs-cloudflare issues #1232 / #1258).
//
// Idempotent. Re-run after any `pnpm install` that restores next's files.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const file = require.resolve("next/dist/server/next-server.js");
const MARKER = "/* taojia:no-middleware */";

let src = readFileSync(file, "utf8");
if (src.includes(MARKER)) {
  console.log("[patch-next] already applied");
  process.exit(0);
}

const re = /const manifest = require\(this\.middlewareManifestPath\);\s*return manifest;/;
if (!re.test(src)) {
  console.warn("[patch-next] target not found (Next version changed?); skipping");
  process.exit(0);
}

src = src.replace(re, `${MARKER} return null;`);
writeFileSync(file, src);
console.log("[patch-next] patched getMiddlewareManifest() -> null (app has no middleware)");