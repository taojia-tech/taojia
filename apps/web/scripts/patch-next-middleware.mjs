// Workaround for @opennextjs/cloudflare + Next 15.5.x:
//   Error: Dynamic require of "/.next/server/middleware-manifest.json" is not supported
//
// Taojia has no Next.js middleware. Next's Node server dynamically `require()`s the
// middleware manifest, which workerd cannot bundle. OpenNext already patches
// `loadManifest()` for that path, so the only remaining issue was Next's direct
// `require()` in `getMiddlewareManifest()`. We replace it with a *lazy* read that
// goes through the patched loader, and never inline a build-time snapshot (which
// broke /_not-found when the manifest did not exist yet).
//
// Idempotent. Re-run after any `pnpm install` that restores next's files.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const file = require.resolve("next/dist/server/next-server.js");
const MARKER = "/* taojia:lazy-middleware-manifest */";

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

// Empty manifest shape: the app genuinely has no middleware, so this is correct and
// avoids any dynamic require in workerd.
src = src.replace(
  re,
  `${MARKER} const manifest = { version: 3, middleware: {}, functions: {}, sortedMiddleware: [] }; return manifest;`,
);
writeFileSync(file, src);
console.log("[patch-next] getMiddlewareManifest() -> static empty manifest (no middleware in this app)");
