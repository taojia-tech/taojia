// Worker API client. The base URL comes from NEXT_PUBLIC_API_BASE.
// All calls send cookies (SIWE session is an httpOnly cookie) and expect JSON.
import { API_BASE, API_CONFIGURED } from "./config";
import type {
  CreateMandateInput,
  DealPackage,
  Hex,
  HistoryDeal,
  HouseState,
  Mandate,
  Negotiation,
  NonceResponse,
  PriceHistory,
  PriceRange,
  Session,
  SignDealBody,
  SignResult,
  TokensResponse,
  TierInfo,
} from "./types";
import {
  normalizeDeal,
  normalizeMandate,
  normalizeNegotiation,
  serializeCreateMandate,
  serializeSignBody,
} from "./api-contract";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function requireApiBase(): string {
  if (!API_CONFIGURED) {
    throw new ApiError(
      "API is not configured. Set NEXT_PUBLIC_API_BASE to the worker URL.",
      0,
      "NoApiBase",
    );
  }
  return API_BASE;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = requireApiBase();
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        accept: "application/json",
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch (cause) {
    throw new ApiError(
      cause instanceof Error ? cause.message : "Could not reach the API.",
      0,
      "NetworkError",
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const errorValue = body && typeof body === "object" && "error" in body ? body.error : null;
    const detail = typeof errorValue === "string"
      ? errorValue
      : errorValue && typeof errorValue === "object" && "message" in errorValue && typeof errorValue.message === "string"
        ? errorValue.message
        : `Request failed (${response.status}).`;
    const code = errorValue && typeof errorValue === "object" && "code" in errorValue && typeof errorValue.code === "string"
      ? errorValue.code
      : body && typeof body === "object" && "code" in body && typeof body.code === "string"
        ? body.code
        : undefined;
    throw new ApiError(detail, response.status, code);
  }

  return (body ?? (undefined as unknown)) as T;
}

/* ------------------------------ tokens ------------------------------ */
export function getTokens(): Promise<TokensResponse> {
  return request<TokensResponse>("/tokens");
}

export function getPriceHistory(ticker: string, range: PriceRange): Promise<PriceHistory> {
  return request<PriceHistory>(`/tokens/${encodeURIComponent(ticker)}/history?range=${range}`);
}

/* ------------------------------ mandates ---------------------------- */
export async function getMandates(): Promise<{ mandates: Mandate[] }> {
  const response = await request<{ mandates: unknown[] }>("/mandates");
  return { mandates: response.mandates.map(normalizeMandate) };
}

export async function createMandate(input: CreateMandateInput): Promise<{ id: string; negotiationId: string | null; matched: boolean }> {
  const response = await request<{ mandate: unknown; matched: boolean; negotiationId: string | null }>("/mandates", {
    method: "POST",
    body: JSON.stringify(serializeCreateMandate(input)),
  });
  const mandate = normalizeMandate(response.mandate);
  return { id: mandate.id, negotiationId: response.negotiationId, matched: response.matched };
}

export function cancelMandate(id: string): Promise<void> {
  return request<void>(`/mandates/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ---------------------------- negotiations -------------------------- */
export async function getNegotiation(id: string): Promise<Negotiation> {
  return normalizeNegotiation(await request<unknown>(`/negotiations/${encodeURIComponent(id)}`));
}

export function signNegotiation(id: string, body: SignDealBody): Promise<SignResult> {
  return request<SignResult>(`/negotiations/${encodeURIComponent(id)}/sign`, {
    method: "POST",
    body: JSON.stringify(serializeSignBody(body)),
  });
}

/* ------------------------------- deals ------------------------------ */
export async function getDeal(dealId: string): Promise<DealPackage> {
  return normalizeDeal(await request<unknown>(`/deals/${encodeURIComponent(dealId)}`));
}

/* ------------------------------ history ----------------------------- */
export function getHistory(): Promise<{ deals: HistoryDeal[] }> {
  return request<{ deals: HistoryDeal[] }>("/history");
}

/* ------------------------------- house ------------------------------ */
export function getHouse(): Promise<HouseState> {
  return request<HouseState>("/house");
}

export function getTierInfo(): Promise<TierInfo> {
  return request<TierInfo>("/tiers");
}

export function activatePremium(txHash: Hex): Promise<{ tier: "premium"; expiresAt: number; alreadyActivated: boolean }> {
  return request<{ tier: "premium"; expiresAt: number; alreadyActivated: boolean }>("/premium/activate", {
    method: "POST",
    body: JSON.stringify({ tx_hash: txHash }),
  });
}

/* -------------------------------- auth ------------------------------ */
export function getNonce(address: string): Promise<NonceResponse> {
  return request<NonceResponse>("/auth/nonce", {
    method: "POST",
    body: JSON.stringify({ address }),
  });
}

export function verifySiwe(message: string, signature: Hex): Promise<Session> {
  return request<Session>("/auth/verify", {
    method: "POST",
    body: JSON.stringify({ message, signature }),
  });
}

/** Returns null when there is no session (401). Other failures throw. */
export async function getSession(): Promise<Session | null> {
  try {
    return await request<Session>("/auth/session");
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  }
}

export function logout(): Promise<void> {
  return request<void>("/auth/logout", { method: "POST" });
}

/** Non-US-person attestation, stored with a timestamp by the Worker. */
export function attestNonUsPerson(): Promise<Session> {
  return request<Session>("/auth/attest", {
    method: "POST",
    body: JSON.stringify({ nonUsPerson: true }),
  });
}
