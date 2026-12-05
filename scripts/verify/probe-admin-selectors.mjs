// Plan item 15: confirm admin functions exist in the token implementation by scanning
// its runtime bytecode for PUSH4(selector) dispatches. Read-only.
import { keccak256, toBytes, createPublicClient, http } from "viem";
import { writeFileSync, mkdirSync } from "node:fs";

const RPC = process.env.TAOJIA_RPC_MAINNET || "https://rpc.mainnet.chain.robinhood.com";
const IMPL = "0xb35490d6f9163de4f80d88dc75c3516eb64c5ae2";
const candidates = [
  "pause()",
  "unpause()",
  "adminBurn(address,uint256)",
  "mint(address,uint256)",
  "burn(address,uint256)",
  "updateMultiplier(uint256)",
  "pauseOracle()",
  "unpauseOracle()",
  "upgradeTo(address)",
  "upgradeToAndCall(address,bytes)",
  "owner()",
  "admin()",
  "implementation()",
  "tokenPaused()",
  "oraclePaused()",
  "uiMultiplier()",
  "newUIMultiplier()",
  "balanceOfUI(address)",
  "totalSupplyUI()",
];
const client = createPublicClient({ transport: http(RPC) });
const code = (await client.getCode({ address: IMPL })) ?? "0x";
const haystack = code.toLowerCase();

const results = candidates.map((sig) => {
  const selector = keccak256(toBytes(sig)).slice(2, 10);
  return { sig, selector: `0x${selector}`, present: haystack.includes(`63${selector}`) };
});
mkdirSync("evidence", { recursive: true });
writeFileSync("evidence/onchain/item-15-admin-functions.json", JSON.stringify({ rpc: RPC, implementation: IMPL, bytecodeBytes: (code.length - 2) / 2, results, checkedAt: new Date().toISOString() }, null, 2));

console.log(`impl ${IMPL} (${(code.length - 2) / 2} bytes)`);
for (const r of results) console.log(`  ${r.present ? "YES" : " no"}  ${r.sig.padEnd(30)} ${r.selector}`);
console.log("\nadmin functions present:", results.filter((r) => r.present && /pause|burn|mint|Multiplier|upgrade|owner|admin/i.test(r.sig)).map((r) => r.sig).join(", "));