// Structured-output test for Gemini (default gemini-4-hydrogen) using the Taojia Offer schema.
// Rotates keys on 429/503, retries with backoff, validates answers with the engine.
// Usage: node scripts/test-gemini-structured.mjs [calls=10]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildPrompt, parseOffer } from "../../packages/engine/src/index.mjs";

const devVars = readFileSync("apps/worker/.dev.vars", "utf8");
const keys = (/^GEMINI_KEYS=(.*)$/m.exec(devVars)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
if (keys.length === 0) {
  console.error("no GEMINI_KEYS");
  process.exit(1);
}
const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
const calls = Number.parseInt(process.argv[2] ?? "10", 10);
const API = "https://generativelanguage.googleapis.com/v1beta";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const schema = {
  type: "OBJECT",
  properties: {
    action: { type: "STRING", enum: ["offer", "accept", "walk_away"] },
    price_usdg: { type: "STRING" },
    message: { type: "STRING" },
  },
  required: ["action", "message"],
};

const { system, user } = buildPrompt({
  side: "buyer",
  ticker: "AAPL",
  refMicro: 351_460_000n,
  refAgeSec: 100,
  turn: 1,
  remainingOffers: 8,
  history: [],
});

async function call(key, variant) {
  const generationConfig =
    variant === "responseFormat"
      ? { temperature: 0.2, maxOutputTokens: 512, responseFormat: { text: { mimeType: "application/json", schema } } }
      : { temperature: 0.2, maxOutputTokens: 512, responseMimeType: "application/json", responseSchema: schema };
  const res = await fetch(`${API}/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig,
    }),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function describe(json) {
  const cand = json?.candidates?.[0];
  return {
    finishReason: cand?.finishReason ?? null,
    blockReason: json?.promptFeedback?.blockReason ?? null,
    candidateCount: json?.candidates?.length ?? 0,
    error: json?.error?.message ?? null,
  };
}

const evidence = { checkedAt: new Date().toISOString(), model, calls, variant: null, results: [] };
let keyIndex = 0;
let variant = "responseSchema";

for (let i = 0; i < calls; i++) {
  let outcome = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await call(keys[keyIndex % keys.length], variant);
    if (r.status === 429 || r.status === 503) {
      keyIndex++;
      await sleep(1500 + attempt * 1500);
      outcome = { status: r.status, rateLimited: true, detail: describe(r.json) };
      continue;
    }
    if (r.status === 400 && variant === "responseSchema" && /responseSchema|responseMimeType|responseFormat|Unknown name/i.test(JSON.stringify(r.json))) {
      variant = "responseFormat";
      outcome = { status: 400, switched: true, detail: describe(r.json) };
      continue;
    }
    const text = r.json?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    let parsed = { ok: false, code: "Empty" };
    if (text) {
      try {
        parsed = parseOffer(JSON.parse(text));
      } catch {
        parsed = { ok: false, code: "BadJson" };
      }
    }
    outcome = { status: r.status, textPreview: text.slice(0, 160), valid: !!parsed.ok, code: parsed.code ?? (parsed.ok ? "ok" : "Schema"), detail: describe(r.json) };
    break;
  }
  evidence.variant = variant;
  evidence.results.push({ i, ...outcome });
}

const ok = evidence.results.filter((r) => r.valid).length;
evidence.validCount = ok;
evidence.failureCount = evidence.results.length - ok;
mkdirSync("evidence", { recursive: true });
writeFileSync(`evidence/gemini/gemini-structured-${model}.json`, JSON.stringify(evidence, null, 2));

console.log(`model ${model}, variant ${evidence.variant}, calls ${calls}`);
console.log(`valid structured offers: ${ok}/${calls}`);
for (const r of evidence.results) console.log("  ", JSON.stringify(r));
if (ok === 0) process.exitCode = 1;