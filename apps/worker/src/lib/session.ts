// SIWE session cookie: httpOnly, HMAC-SHA256 signed, no server state required
// beyond the D1 `sessions` audit row the auth route writes.
import type { Env, Address } from "../env";
import { hmacSign, hmacVerify } from "./crypto";
import { base64UrlToBytes, bytesToBase64Url, fromUtf8, utf8 } from "./bytes";
import { serverError, unauthorized } from "./errors";

export const SESSION_COOKIE = "taojia_session";
const DEFAULT_TTL_SECONDS = 86_400;

interface SessionPayload {
  a: Address;
  e: number;
}

function sessionSecret(env: Env): string {
  if (!env.SESSION_SECRET) throw serverError("ConfigMissing", "SESSION_SECRET is not configured");
  return env.SESSION_SECRET;
}

function ttlSeconds(env: Env): number {
  const raw = Number.parseInt(env.SESSION_TTL_SECONDS ?? "", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TTL_SECONDS;
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export async function createSession(env: Env, address: Address, now = Math.floor(Date.now() / 1000)): Promise<{
  token: string;
  expiresAt: number;
}> {
  const expiresAt = now + ttlSeconds(env);
  const payload: SessionPayload = { a: address, e: expiresAt };
  const encoded = bytesToBase64Url(utf8(JSON.stringify(payload)));
  const signature = await hmacSign(encoded, sessionSecret(env));
  return { token: `${encoded}.${signature}`, expiresAt };
}

export async function verifySession(env: Env, token: string, now = Math.floor(Date.now() / 1000)): Promise<Address | null> {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const valid = await hmacVerify(encoded, signature, sessionSecret(env));
  if (!valid) return null;
  let payload: SessionPayload;
  try {
    payload = JSON.parse(fromUtf8(base64UrlToBytes(encoded))) as SessionPayload;
  } catch {
    return null;
  }
  if (typeof payload.a !== "string" || typeof payload.e !== "number") return null;
  if (payload.e <= now) return null;
  return payload.a;
}

export function sessionCookieHeader(token: string, maxAgeSeconds: number): string {
  // SameSite=None so the web app (a different origin) can send the session cookie;
  // Secure is required with None and the Worker is HTTPS-only.
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`;
}

/** Read the caller's address or null (public routes). */
export async function optionalAddress(env: Env, request: Request): Promise<Address | null> {
  const cookies = parseCookies(request.headers.get("cookie"));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  return verifySession(env, token);
}

/** Read the caller's address or throw 401. */
export async function requireAddress(env: Env, request: Request): Promise<Address> {
  const address = await optionalAddress(env, request);
  if (!address) throw unauthorized("Unauthorized", "sign in with Ethereum first");
  return address;
}
