// SIWE auth routes: POST /auth/nonce, POST /auth/verify.
import { CHAIN_ID, FREE_ACTIVE_MANDATES, PREMIUM_ACTIVE_MANDATES } from "../config";
import { database } from "../db";
import type { Address, Env } from "../env";
import { badRequest, unauthorized } from "../lib/errors";
import { attestationRequired } from "../lib/geo";
import { json, route, withHeaders } from "../lib/http";
import { newNonce, newSessionId } from "../lib/ids";
import { clearSessionCookieHeader, createSession, optionalAddress, requireAddress, sessionCookieHeader } from "../lib/session";
import { parseSiweMessage, verifySiwe } from "../lib/siwe";
import { checksumAddress, nonceRequest, readJson, verifyRequest } from "../lib/validation";

const DEFAULT_NONCE_TTL_SECONDS = 300;

function nonceTtlSeconds(env: Env): number {
  const raw = Number.parseInt(env.NONCE_TTL_SECONDS ?? "", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_NONCE_TTL_SECONDS;
}

function expectedDomains(env: Env, request: Request): string[] {
  const host = new URL(request.url).host.toLowerCase();
  const configured = (env as Env & { SIWE_DOMAIN?: string }).SIWE_DOMAIN;
  const domains = new Set<string>([host]);
  if (configured) domains.add(configured.toLowerCase());
  return [...domains];
}

/** Session payload shaped for the web app (apps/web/src/lib/types.ts Session). */
async function sessionPayload(env: Env, address: Address) {
  const db = database(env.DB);
  const user = await db.getUser(address);
  const activeMandates = await db.countActiveMandates(address, Math.floor(Date.now() / 1000));
  const subscription = await db.getActiveSubscription(address, Math.floor(Date.now() / 1000));
  const tier = subscription ? "premium" : "free";
  return {
    address,
    tier,
    tierExpiresAt: subscription ? new Date(subscription.expires_at * 1000).toISOString() : null,
    attestationRequired: attestationRequired(env),
    attestedNonUs: user?.attested_non_us === 1,
    attestedAt: user?.attested_at ? new Date(user.attested_at * 1000).toISOString() : null,
    country: null,
    blocked: false,
    activeMandates,
    activeMandateLimit: tier === "premium" ? PREMIUM_ACTIVE_MANDATES : FREE_ACTIVE_MANDATES,
  };
}

export const authRoutes = [
  route("POST", "/auth/nonce", async ({ request, env }) => {
    const body = await readJson(request, nonceRequest);
    const address = checksumAddress(body.address);
    const db = database(env.DB);
    const now = Math.floor(Date.now() / 1000);
    const nonce = newNonce();
    await db.upsertUser(address, now);
    await db.insertNonce(nonce, address, now);
    return json({
      ok: true,
      nonce,
      chainId: CHAIN_ID,
      expiresAt: now + nonceTtlSeconds(env),
    });
  }),

  route("POST", "/auth/verify", async ({ request, env }) => {
    const body = await readJson(request, verifyRequest);
    const parsed = parseSiweMessage(body.message);
    if (!parsed) throw badRequest("MalformedMessage", "message is not a valid EIP-4361 SIWE message");

    const domains = expectedDomains(env, request);
    if (!domains.includes(parsed.domain.toLowerCase())) {
      throw unauthorized("DomainMismatch", "SIWE domain is not allowed for this deployment");
    }

    const db = database(env.DB);
    const now = Math.floor(Date.now() / 1000);
    const stored = await db.getNonce(parsed.nonce);
    if (!stored) throw unauthorized("UnknownNonce", "nonce was not issued by this server");
    if (stored.used === 1) throw unauthorized("NonceUsed", "nonce has already been used");
    if (now - stored.created_at > nonceTtlSeconds(env)) throw unauthorized("NonceExpired", "nonce has expired");
    if (stored.address.toLowerCase() !== parsed.address.toLowerCase()) {
      throw unauthorized("NonceAddressMismatch", "nonce was issued to a different address");
    }

    const result = await verifySiwe({
      message: body.message,
      signature: body.signature,
      nonce: parsed.nonce,
      domain: parsed.domain,
      chainId: CHAIN_ID,
      now,
    });
    if (!result.ok) throw unauthorized(result.code, `SIWE verification failed: ${result.code}`);

    if (!(await db.consumeNonce(parsed.nonce))) throw unauthorized("NonceUsed", "nonce has already been used");
    await db.upsertUser(result.address, now);
    const { token, expiresAt } = await createSession(env, result.address, now);
    await db.insertSession(newSessionId(), result.address, now, expiresAt);

    const response = json({ ok: true, address: result.address, expiresAt, chainId: CHAIN_ID });
    return withHeaders(response, { "set-cookie": sessionCookieHeader(token, expiresAt - now) });
  }),

  route("GET", "/auth/session", async ({ request, env }) => {
    const address = await optionalAddress(env, request);
    if (!address) throw unauthorized("Unauthorized", "sign in with Ethereum first");
    return json({ ok: true, ...(await sessionPayload(env, address)) });
  }),

  route("POST", "/auth/logout", async () => {
    return withHeaders(json({ ok: true }), { "set-cookie": clearSessionCookieHeader() });
  }),

  route("POST", "/auth/attest", async ({ request, env }) => {
    const address = await requireAddress(env, request);
    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    if (!body || typeof body !== "object" || (body as { nonUsPerson?: unknown }).nonUsPerson !== true) {
      throw badRequest("AttestationRequired", "nonUsPerson must be true");
    }
    const now = Math.floor(Date.now() / 1000);
    const db = database(env.DB);
    await db.upsertUser(address, now);
    await db.setAttestation(address, now);
    return json({ ok: true, ...(await sessionPayload(env, address)) });
  }),
];
