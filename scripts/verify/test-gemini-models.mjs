// Verify Gemini access with the keys in apps/worker/.dev.vars (never prints keys).
// Writes evidence/gemini/gemini-models.json and evidence/gemini/gemini-structured.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const devVars = readFileSync("apps/worker/.dev.vars", "utf8");
const match = /^GEMINI_KEYS=(.*)$/m.exec(devVars);
const keys = (match?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
if (keys.length === 0) {
  console.error("no GEMINI_KEYS in apps/worker/.dev.vars");
  process.exit(1);
}
mkdirSync("evidence", { recursive: true });

const API = "https://generativelanguage.googleapis.com/v1beta";

async function listModels(key) {
  const res = await fetch(`${API}/models?pageSize=1000`, { headers: { "x-goog-api-key": key } });
  const json = await res.json();
  if (!res.ok) return { ok: false, status: res.status, error: json.error?.message ?? "unknown" };
  const models = (json.models ?? []).map((m) => ({
    name: m.name,
    displayName: m.displayName,
    methods: m.supportedGenerationMethods ?? [],
  }));
  return { ok: true, models };
}

const report = { checkedAt: new Date().toISOString(), keys: keys.length, results: [] };
for (let i = 0; i < keys.length; i++) {
  const r = await listModels(keys[i]);
  report.results.push({ keyIndex: i, ...r });
}

const allModels = new Map();
for (const r of report.results) if (r.ok) for (const m of r.models) allModels.set(m.name, m);
const names = [...allModels.keys()].sort();
report.models = names;
report.wantedModel = "gemini-4-hydrogen";
report.wantedFound = names.some((n) => n === "models/gemini-4-hydrogen" || n === "gemini-4-hydrogen");
writeFileSync("evidence/gemini/gemini-models.json", JSON.stringify(report, null, 2));

console.log(`keys: ${keys.length}`);
for (const r of report.results) console.log(`  key[${r.keyIndex}] -> ${r.ok ? `${r.models.length} models` : `ERROR ${r.status}: ${r.error}`}`);
console.log(`total distinct models: ${names.length}`);
console.log("wanted gemini-4-hydrogen found:", report.wantedFound);
console.log("models (first 40):");
for (const n of names.slice(0, 40)) console.log("  " + n);