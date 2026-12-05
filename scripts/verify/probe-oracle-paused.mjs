// Plan section 13 item 18: find the token's oracle-pause getter by probing candidates.
// Read-only eth_call against the mainnet AAPL stock token proxy.
import { keccak256, toBytes, createPublicClient, http, decodeAbiParameters, parseAbiParameters } from "viem";

const RPC = process.env.TAOJIA_RPC_MAINNET || "https://rpc.mainnet.chain.robinhood.com";
const AAPL = "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9";
const candidates = [
  "oraclePaused()",
  "paused()",
  "isPaused()",
  "oraclePause()",
  "isOraclePaused()",
  "oraclesPaused()",
  "oraclePausedStatus()",
  "priceOraclePaused()",
];
const client = createPublicClient({ transport: http(RPC) });

const results = [];
for (const sig of candidates) {
  const selector = keccak256(toBytes(sig)).slice(0, 10);
  try {
    const data = await client.call({ to: AAPL, data: selector });
    const hex = data.data ?? "0x";
    let decoded = null;
    if (hex && hex !== "0x" && hex.length >= 66) {
      try {
        decoded = decodeAbiParameters(parseAbiParameters("bool"), hex)[0];
      } catch {
        decoded = null;
      }
    }
    results.push({ sig, selector, ok: true, raw: hex.slice(0, 66), value: decoded });
  } catch (e) {
    results.push({ sig, selector, ok: false, error: e.shortMessage ?? e.message });
  }
}
const found = results.filter((r) => r.ok && r.value !== null);
console.log(`AAPL ${AAPL} on ${RPC}`);
for (const r of results) console.log(`  ${r.sig.padEnd(24)} ${r.selector} -> ${r.ok ? (r.value === null ? "no bool" : r.value) : "revert"}`);
console.log(found.length ? `FOUND: ${found.map((f) => f.sig).join(", ")}` : "no boolean getter found among candidates");

import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("evidence", { recursive: true });
writeFileSync("evidence/onchain/item-18-oracle-paused.json", JSON.stringify({ rpc: RPC, token: AAPL, results, found: found.map((f) => ({ sig: f.sig, selector: f.selector, value: f.value })), checkedAt: new Date().toISOString() }, null, 2));