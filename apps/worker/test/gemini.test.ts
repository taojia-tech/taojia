import { test, expect } from "vitest";
import { callGemini } from "../src/lib/gemini";

test("falls back to the next model when the first is rate limited", async () => {
  const seen: string[] = [];
  const fetchImpl = (async (url: string | URL | Request) => {
    const u = String(url);
    seen.push(u);
    if (u.includes("gemini-4-hydrogen")) {
      return new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 });
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"action":"offer","message":"hi"}' }] }, finishReason: "STOP" }],
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;

  const res = await callGemini({
    models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
    keys: ["k1"],
    prompt: { system: "s", user: "u" },
    schema: { type: "OBJECT" },
    fetchImpl,
    now: 0,
    cooldowns: new Map(),
  });

  expect(res.ok).toBe(true);
  if (res.ok) expect(res.model).toBe("gemini-3.5-flash-lite");
  expect(seen.some((u) => u.includes("gemini-4-hydrogen"))).toBe(true);
});

test("returns ok:false when every model/key is rate limited", async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({}), { status: 429 })) as unknown as typeof fetch;
  const res = await callGemini({
    models: ["a", "b"],
    keys: ["k"],
    prompt: { system: "s", user: "u" },
    fetchImpl,
    now: 0,
    cooldowns: new Map(),
  });
  expect(res.ok).toBe(false);
});

test("structured request uses responseMimeType + responseSchema", async () => {
  let body: unknown = null;
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"action":"offer","message":"x"}' }] } }] }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;

  const res = await callGemini({
    model: "m",
    keys: ["k"],
    prompt: { system: "s", user: "u" },
    schema: { type: "OBJECT" },
    fetchImpl,
    now: 0,
    cooldowns: new Map(),
  });

  expect(res.ok).toBe(true);
  const gc = (body as { generationConfig?: Record<string, unknown> }).generationConfig ?? {};
  expect(gc.responseMimeType).toBe("application/json");
  expect(gc.responseSchema).toBeDefined();
});