// Query the testnet D1 through the Cloudflare REST API (read-only) so results print reliably.
// Usage: node scripts/tools/d1-query.mjs "select ..."
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ACCOUNT = "b7df8a1d80dc2a2b35002b1bbc5cf276";
const DB_ID = process.env.D1_ID || "9708146c-ddf8-417b-899e-6fe72fc20c55"; // taojia-testnet
const sql = process.argv.slice(2).join(" ");
if (!sql) {
  console.error("usage: node scripts/tools/d1-query.mjs \"select ...\"");
  process.exit(1);
}
const cfgPath = join(homedir(), "AppData", "Roaming", "xdg.config", ".wrangler", "config", "default.toml");
const cfg = readFileSync(cfgPath, "utf8");
const token = /oauth_token\s*=\s*"([^"]+)"/.exec(cfg)?.[1];
if (!token) {
  console.error("no oauth token in wrangler config");
  process.exit(1);
}
const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DB_ID}/query`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ sql }),
});
const json = await res.json();
if (!json.success) {
  console.error(JSON.stringify(json.errors, null, 2));
  process.exit(1);
}
for (const block of json.result ?? []) {
  console.table(block.results ?? []);
  if (block.meta) console.log("rows_read:", block.meta.rows_read, "rows_written:", block.meta.rows_written);
}