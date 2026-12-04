// Public, build-time configuration. No secrets ever live here.
// Names (see apps/web/.env.example): NEXT_PUBLIC_API_BASE, NEXT_PUBLIC_CHAIN_ID, NEXT_PUBLIC_REGISTRY.

/** Worker API base URL, without a trailing slash. Empty means "not configured". */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/+$/, "");

/** Robinhood Chain id; testnet builds override the 4663 mainnet default. */
export const PUBLIC_CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 4663);

/** TaojiaSettlement proxy address (EIP-712 verifyingContract), set per deployment. */
export const REGISTRY = (process.env.NEXT_PUBLIC_REGISTRY ?? "") as `0x${string}` | "";

/** Optional WalletConnect project id. When empty, only browser-injected wallets are offered. */
export const WALLETCONNECT_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

export const API_CONFIGURED = API_BASE.length > 0;

/** The statement the wallet signs for SIWE. Plain language, no promises. */
export const SIWE_STATEMENT =
  "Sign in to Taojia. This is a signature request proving wallet ownership. It is not a transaction and moves no funds.";
