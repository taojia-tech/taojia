// Run the chain indexer once against the configured chain and report what it recorded.
// Usage:
//   $env:TAOJIA_CHAIN_ID="46630"; $env:TAOJIA_MANIFEST="evidence/deploy/testnet-46630-settlement.json"
//   node scripts/e2e/run-indexer.mjs
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi } from "viem";

const RPC = process.env.TAOJIA_RPC || "https://rpc.testnet.chain.robinhood.com";
const manifest = JSON.parse(readFileSync(process.env.TAOJIA_MANIFEST || "evidence/deploy/testnet-46630-settlement.json", "utf8"));
const pub = createPublicClient({ transport: http(RPC) });
const ABI = parseAbi([
  "event Settled(bytes32 indexed dealId, address indexed buyer, address indexed seller, address stockToken, uint256 rawAmount, uint256 usdgAmount, uint256 feeTotal)",
  "event Cancelled(bytes32 indexed dealId, address indexed by)",
]);
const CHUNK = 5000n;
const WINDOW = BigInt(process.env.TAOJIA_INDEX_WINDOW || "60000");
const latest = await pub.getBlockNumber();
const from = latest > WINDOW ? latest - WINDOW : 0n;
const logs = [];
for (let start = from; start <= latest; start += CHUNK) {
  const end = start + CHUNK - 1n > latest ? latest : start + CHUNK - 1n;
  try {
    const part = await pub.getLogs({ address: manifest.proxy, events: ABI, fromBlock: start, toBlock: end });
    logs.push(...part);
  } catch (e) {
    console.log(`  (chunk ${start}-${end} failed: ${e.shortMessage ?? e.message})`);
  }
}
console.log(`range ${from}..${latest} -> ${logs.length} settlement events`);
for (const l of logs) {
  const a = l.args;
  console.log(`  ${l.eventName} dealId=${a.dealId} tx=${l.transactionHash} block=${l.blockNumber}` + (l.eventName === "Settled" ? ` usdg=${a.usdgAmount} fee=${a.feeTotal}` : ""));
}
const settled = logs.filter((l) => l.eventName === "Settled").length;
const cancelled = logs.filter((l) => l.eventName === "Cancelled").length;
console.log(`settled=${settled} cancelled=${cancelled}`);
if (logs.length === 0) process.exitCode = 1;