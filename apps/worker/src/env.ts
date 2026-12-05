// Worker runtime bindings (wrangler.toml) plus the secret names.
// Secret values are supplied by the platform at runtime; they never live in the repo.

export interface Env {
  // Bindings
  DB: D1Database;
  MANDATE_BOOK: DurableObjectNamespace;
  NEGOTIATION: DurableObjectNamespace;
  HOUSE: DurableObjectNamespace;
  SCHEDULER: DurableObjectNamespace;
  /** "true" re-enables the Scheduler DO fallback; default false (native cron is primary). */
  SCHEDULER_FALLBACK?: string;
  /** Scheduler mode: off | price | seed | indexer (see do/scheduler.ts). */
  SCHEDULER_MODE?: string;

  // Non-secret vars
  ENVIRONMENT: string;
  CHAIN_ID: string;
  CHAIN_NAME: string;
  RPC_URL: string;
  SETTLEMENT_ADDRESS: string;
  GEMINI_MODEL: string;
  GEMINI_FALLBACK_MODEL?: string;
  GEOFENCE_ALLOW_UNKNOWN?: string;
  /** Testnet-only: "true" skips the edge geo-block (no real assets). */
  GEOFENCE_DISABLED?: string;
  SESSION_TTL_SECONDS?: string;
  NONCE_TTL_SECONDS?: string;
  /** Optional extra SIWE domain accepted at /auth/verify (web app origin). */
  SIWE_DOMAIN?: string;

  // Secrets (names only here)
  GEMINI_KEYS?: string;
  RESERVE_ENC_KEY?: string;
  SESSION_SECRET?: string;
  HOUSE_PRIVATE_KEY?: string;

  /** Testnet only: "false" lets a wallet create mandates without the non-US attestation. */
  ATTESTATION_REQUIRED?: string;
  /** "false" turns the house desk off entirely, whatever secrets exist. */
  HOUSE_ENABLED?: string;
}

export type Address = `0x${string}`;
