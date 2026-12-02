// Chain 4663 (Robinhood Chain) constants, token registry, and contract ABIs.
// Values copied from config/chain.json ("copy, do not retype"). Never honored by symbol: by address.
import { defineChain } from "viem";
import type { Abi } from "viem";
import {
  AGGREGATOR_V3_ABI,
  ERC8056_ABI,
  TAOJIA_SETTLEMENT_ABI,
  USDG_ABI,
} from "@taojia/protocol";

export const CHAIN_ID = 4663;

export const robinhoodChain = defineChain({
  id: CHAIN_ID,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc.mainnet.chain.robinhood.com"] },
  },
  // Explorer host is not confirmed in config/chain.json; links degrade to a plain hash if it is wrong.
  blockExplorers: {
    default: { name: "Robinhood Chain Explorer", url: "https://explorer.chain.robinhood.com" },
  },
});

export const RPC_URL = robinhoodChain.rpcUrls.default.http[0];
export const EXPLORER_BASE = robinhoodChain.blockExplorers.default.url;

/** USDG stablecoin (6 decimals, EIP-3009). config/chain.json contracts.usdg. */
export const USDG_ADDRESS = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const;

/** Global Dollar EIP-712 domain (EIP-3009 receiveWithAuthorization). */
export const USDG_DOMAIN = {
  name: "Global Dollar",
  version: "1",
  chainId: CHAIN_ID,
  verifyingContract: USDG_ADDRESS,
} as const;

export interface StockToken {
  ticker: string;
  address: `0x${string}`;
  /** Chainlink AggregatorV3 proxy, or null for API-priced tokens (ANT). */
  feed: `0x${string}` | null;
  /** Price source: "chainlink" for on-chain feeds, "robinhoodApi" for ANT. */
  priceSource: "chainlink" | "robinhoodApi";
}

/** v1 token set from config/chain.json (10 Chainlink feeds + ANT via API). */
export const STOCK_TOKENS: readonly StockToken[] = [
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

/** Two lookalike ANT tokens that must be rejected (address allowlist only). */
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

/**
 * ABIs are re-exported from @taojia/protocol and cast to viem's `Abi`.
 * The protocol ships plain `.mjs` (no `as const`), so the inferred shape is wider than `Abi`.
 */
export const SETTLEMENT_ABI = TAOJIA_SETTLEMENT_ABI as unknown as Abi;
export const STOCK_TOKEN_ABI = ERC8056_ABI as unknown as Abi;
export const USDG_ABI_CAST = USDG_ABI as unknown as Abi;
export const FEED_ABI = AGGREGATOR_V3_ABI as unknown as Abi;

/** Extra reads not in the protocol ABIs but needed by the wallet UI. */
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
