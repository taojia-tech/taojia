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
  Session,
  SignDealBody,
  TokensResponse,
} from "./types";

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
      "API belum dikonfigurasi. Set NEXT_PUBLIC_API_BASE ke URL Worker.",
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
      cause instanceof Error ? cause.message : "Tidak bisa menghubungi API.",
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
    const detail =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : `Permintaan gagal (${response.status}).`;
    const code =
      body && typeof body === "object" && "code" in body && typeof body.code === "string"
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

/* ------------------------------ mandates ---------------------------- */
export function getMandates(): Promise<{ mandates: Mandate[] }> {
  return request<{ mandates: Mandate[] }>("/mandates");
}

export function createMandate(input: CreateMandateInput): Promise<{ id: string }> {
  return request<{ id: string }>("/mandates", { method: "POST", body: JSON.stringify(input) });
}

export function cancelMandate(id: string): Promise<void> {
  return request<void>(`/mandates/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ---------------------------- negotiations -------------------------- */
export function getNegotiation(id: string): Promise<Negotiation> {
  return request<Negotiation>(`/negotiations/${encodeURIComponent(id)}`);
}

export function signNegotiation(id: string, body: SignDealBody): Promise<DealPackage> {
  return request<DealPackage>(`/negotiations/${encodeURIComponent(id)}/sign`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/* ------------------------------- deals ------------------------------ */
export function getDeal(dealId: string): Promise<DealPackage> {
  return request<DealPackage>(`/deals/${encodeURIComponent(dealId)}`);
}

/* ------------------------------ history ----------------------------- */
export function getHistory(): Promise<{ deals: HistoryDeal[] }> {
  return request<{ deals: HistoryDeal[] }>("/history");
}

/* ------------------------------- house ------------------------------ */
export function getHouse(): Promise<HouseState> {
  return request<HouseState>("/house");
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
