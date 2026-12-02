// Gemini client with key rotation (Plan section 7).
//
// Rules honoured here:
//  - key list comes from the env secret GEMINI_KEYS (comma separated), never the repo
//  - 429 / 503 rotate to the next key; a 429 also starts a short cooldown for that key
//  - all keys exhausted -> caller falls back to the code concession curve
//  - the reserve is never part of the prompt this client receives, and nothing here logs it
//
// The raw error body is returned (not logged here) so the caller can decide what to log.

export interface GeminiPrompt {
  system: string;
  user: string;
}

export interface GeminiCallInput {
  model: string;
  keys: string[];
  prompt: GeminiPrompt;
  /** Optional JSON schema for Gemini structured output. */
  schema?: Record<string, unknown>;
  fetchImpl?: typeof fetch;
  now?: number;
  timeoutMs?: number;
  cooldowns?: Map<string, number>;
}

export type GeminiCallResult =
  | { ok: true; text: string; keyIndex: number; status: number }
  | { ok: false; status: number | null; keyIndex: number | null; error: string; body?: string };

const DEFAULT_TIMEOUT_MS = 18_000;
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const defaultCooldowns = new Map<string, number>();

export function parseKeyList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
}

export function extractCandidateText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const content = (candidates[0] as { content?: { parts?: unknown } }).content;
  if (!content || !Array.isArray(content.parts)) return null;
  const texts = content.parts
    .map((part) => (part && typeof part === "object" ? (part as { text?: unknown }).text : undefined))
    .filter((text): text is string => typeof text === "string");
  return texts.length > 0 ? texts.join("") : null;
}

export async function callGemini(input: GeminiCallInput): Promise<GeminiCallResult> {
  const keys = input.keys.filter((key) => key.length > 0);
  if (keys.length === 0) return { ok: false, status: null, keyIndex: null, error: "NoKeys" };

  const doFetch = input.fetchImpl ?? fetch;
  const now = input.now ?? Date.now();
  const cooldowns = input.cooldowns ?? defaultCooldowns;
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const body = JSON.stringify({
    contents: [{ parts: [{ text: `${input.prompt.system}\n\n${input.prompt.user}` }] }],
    generationConfig: {
      responseFormat: {
        text: {
          mimeType: "application/json",
          ...(input.schema ? { schema: input.schema } : {}),
        },
      },
    },
  });

  let lastStatus: number | null = null;
  let lastError = "Unknown";
  let lastBody: string | undefined;
  let lastIndex: number | null = null;

  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]!;
    const cooldownUntil = cooldowns.get(key) ?? 0;
    if (cooldownUntil > now) {
      lastStatus = 429;
      lastError = "KeyCoolingDown";
      lastIndex = index;
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await doFetch(`${API_BASE}/${encodeURIComponent(input.model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body,
        signal: controller.signal,
      });
      lastStatus = response.status;
      lastIndex = index;

      if (response.status === 429 || response.status === 503) {
        if (response.status === 429) cooldowns.set(key, now + RATE_LIMIT_COOLDOWN_MS);
        lastBody = await safeText(response);
        lastError = response.status === 429 ? "RateLimited" : "Unavailable";
        continue;
      }
      if (!response.ok) {
        lastBody = await safeText(response);
        lastError = `Http${response.status}`;
        continue;
      }

      const payload = (await response.json()) as unknown;
      const text = extractCandidateText(payload);
      if (text === null) {
        lastError = "EmptyCandidate";
        continue;
      }
      return { ok: true, text, keyIndex: index, status: response.status };
    } catch (error) {
      lastError = error instanceof Error && error.name === "AbortError" ? "Timeout" : "NetworkError";
      lastBody = error instanceof Error ? error.message : undefined;
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, status: lastStatus, keyIndex: lastIndex, error: lastError, body: lastBody };
}

async function safeText(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    return text.slice(0, 2_000);
  } catch {
    return undefined;
  }
}

/** Test/ops helper: clear rotation cooldowns. */
export function resetCooldowns(map: Map<string, number> = defaultCooldowns): void {
  map.clear();
}
