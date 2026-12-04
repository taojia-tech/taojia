// Chain constants, token registry, and contract ABIs.
// Defaults are mainnet (chain 4663). A testnet build overrides them with NEXT_PUBLIC_* env
// vars at build time (see docs/RUNBOOK-TESTNET.md). Never honored by symbol: by address.
import { defineChain } from "viem";
import type { Abi } from "viem";
import {
  AGGREGATOR_V3_ABI,
  ERC8056_ABI,
  TAOJIA_SETTLEMENT_ABI,
  USDG_ABI,
} from "@taojia/protocol";

export const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 4663);
const IS_TESTNET = CHAIN_ID === 46630;

const DEFAULT_RPC = IS_TESTNET
  ? "https://robinhood-sepolia-rpc.publicnode.com"
  : "https://rpc.mainnet.chain.robinhood.com";
const DEFAULT_EXPLORER = IS_TESTNET
  ? "https://explorer.testnet.chain.robinhood.com"
  : "https://explorer.chain.robinhood.com";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? DEFAULT_RPC;

export const robinhoodChain = defineChain({
  id: CHAIN_ID,
  name: IS_TESTNET ? "Robinhood Chain Testnet" : "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: {
    default: { name: "Robinhood Chain Explorer", url: process.env.NEXT_PUBLIC_EXPLORER ?? DEFAULT_EXPLORER },
  },
});

export const EXPLORER_BASE = robinhoodChain.blockExplorers.default.url;

/** USDG stablecoin (6 decimals, EIP-3009). Mainnet default; testnet uses the mock. */
export const USDG_ADDRESS = (process.env.NEXT_PUBLIC_USDG_ADDRESS ??
  "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168") as `0x${string}`;

/** USDG EIP-712 domain (EIP-3009 receiveWithAuthorization). */
export const USDG_DOMAIN = {
  name: process.env.NEXT_PUBLIC_USDG_NAME ?? "Global Dollar",
  version: "1",
  chainId: CHAIN_ID,
  verifyingContract: USDG_ADDRESS,
} as const;

export type PriceSourceUi = "chainlink" | "robinhoodApi" | "mock";

export interface StockToken {
  ticker: string;
  address: `0x${string}`;
  /** Chainlink AggregatorV3 proxy, null when API/mock priced. */
  feed: `0x${string}` | null;
  priceSource: PriceSourceUi;
}

const DEFAULT_TOKENS: readonly StockToken[] = [
  { ticker: "AAPL", address: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9", feed: "0x6B22A786bAa607d76728168703a39Ea9C99f2cD0", priceSource: "chainlink" },
  { ticker: "NVDA", address: "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC", feed: "0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15", priceSource: "chainlink" },
  { ticker: "TSLA", address: "0x322F0929c4625eD5bAd873c95208D54E1c003b2d", feed: "0x4A1166a659A55625345e9515b32adECea5547C38", priceSource: "chainlink" },
  { ticker: "SPY", address: "0x117cc2133c37B721F49dE2A7a74833232B3B4C0C", feed: "0x319724394D3A0e3669269846abE664Cd621f9f6A", priceSource: "chainlink" },
  { ticker: "QQQ", address: "0xD5f3879160bc7c32ebb4dC785F8a4F505888de68", feed: "0x80901d846d5D7B030F26B480776EE3b29374C2ae", priceSource: "chainlink" },
  { ticker: "MSFT", address: "0xe93237C50D904957Cf27E7B1133b510C669c2e74", feed: "0x45C3C877C15E6BA2EBB19eA114Ea508d14C1Af2E", priceSource: "chainlink" },
  { ticker: "GOOGL", address: "0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3", feed: "0xF6f373a037c30F0e5010d854385cA89185AE638b", priceSource: "chainlink" },
  { ticker: "AMZN", address: "0x12f190a9F9d7D37a250758b26824B97CE941bF54", feed: "0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C", priceSource: "chainlink" },
  { ticker: "META", address: "0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35", feed: "0x7C38C00C30BEe9378381E7B6135d7283356D71b1", priceSource: "chainlink" },
  { ticker: "SPCX", address: "0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa", feed: "0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb", priceSource: "chainlink" },
  { ticker: "ANT", address: "0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373", feed: null, priceSource: "robinhoodApi" },
];

function parseTokens(json: string | undefined): readonly StockToken[] {
  if (!json) return DEFAULT_TOKENS;
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed) && parsed.every((t) => t && typeof t.ticker === "string" && typeof t.address === "string")) {
      return parsed as StockToken[];
    }
  } catch {
    // fall through to defaults
  }
  return DEFAULT_TOKENS;
}

export const STOCK_TOKENS: readonly StockToken[] = parseTokens(process.env.NEXT_PUBLIC_TOKENS_JSON);

/** Lookalike ANT tokens that must be rejected (address allowlist only). */
export const REJECTED_ANT_ADDRESSES: readonly `0x${string}`[] = [
  "0x36c2861a1f94c6f277a388338a4f8a686e0d9b30",
  "0x4eb576e9c8a24b5fb11dd8eee5e5e2554ade1cf4",
];

export function getToken(ticker: string): StockToken | undefined {
  return STOCK_TOKENS.find((t) => t.ticker.toUpperCase() === ticker.toUpperCase());
}

export function getTokenByAddress(address: string): StockToken | undefined {
  const lower = address.toLowerCase();
  return STOCK_TOKENS.find((t) => t.address.toLowerCase() === lower);
}

export const SETTLEMENT_ABI = TAOJIA_SETTLEMENT_ABI as unknown as Abi;
export const STOCK_TOKEN_ABI = ERC8056_ABI as unknown as Abi;
export const USDG_ABI_CAST = USDG_ABI as unknown as Abi;
export const FEED_ABI = AGGREGATOR_V3_ABI as unknown as Abi;

export const TOKEN_PERMIT_READS_ABI = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "nonces", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], outputs: [{ type: "uint256" }] },
] as const satisfies Abi;

export function explorerTxUrl(hash: string): string | null {
  if (!EXPLORER_BASE) return null;
  return `${EXPLORER_BASE.replace(/\/$/, "")}/tx/${hash}`;
}

export function explorerAddressUrl(address: string): string | null {
  if (!EXPLORER_BASE) return null;
  return `${EXPLORER_BASE.replace(/\/$/, "")}/address/${address}`;
}
