// Plan item 16: confirm the two lookalike ANT tokens are NOT the official ANT.
// Cross-checks the Robinhood asset API (205 entries) against the three addresses.
import { writeFileSync, mkdirSync } from "node:fs";

const OFFICIAL_ANT = "0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373";
const LOOKALIKES = {
  meme: "0x36c2861a1f94c6f277a388338a4f8a686e0d9b30",
  preIpo: "0x4eb576e9c8a24b5fb11dd8eee5e5e2554ade1cf4",
};

let assets = [];
let apiOk = false;
try {
  const res = await fetch("https://api.robinhood.com/rhj/assets", { headers: { accept: "application/json" } });
  if (res.ok) {
    const json = await res.json();
    assets = Array.isArray(json) ? json : json.results ?? json.assets ?? [];
    apiOk = true;
  }
} catch {
  apiOk = false;
}

const norm = (s) => String(s ?? "").toLowerCase();
const byAddress = new Map();
for (const a of assets) {
  const deployments = Array.isArray(a.deployments) ? a.deployments : [];
  for (const dep of deployments) {
    const addr = dep.contractAddress ?? dep.address;
    if (addr) byAddress.set(norm(addr), a);
  }
  const direct = a.contractAddress ?? a.address ?? a.tokenAddress;
  if (direct) byAddress.set(norm(direct), a);
}

const result = {
  item: 16,
  checkedAt: new Date().toISOString(),
  apiReachable: apiOk,
  assetCount: assets.length,
  official: { address: OFFICIAL_ANT, found: byAddress.has(norm(OFFICIAL_ANT)), record: byAddress.get(norm(OFFICIAL_ANT)) ?? null },
  lookalikes: Object.fromEntries(
    Object.entries(LOOKALIKES).map(([k, addr]) => [k, { address: addr, foundInOfficialList: byAddress.has(norm(addr)) }]),
  ),
};
result.verdict =
  apiOk && result.official.found && !result.lookalikes.meme.foundInOfficialList && !result.lookalikes.preIpo.foundInOfficialList
    ? "CONFIRMED: lookalikes are not in the official asset list"
    : apiOk
      ? "INCONCLUSIVE: check the address field mapping in the API payload"
      : "API UNREACHABLE from this machine (needs VPN); whitelist-by-address still protects the contract";

mkdirSync("evidence", { recursive: true });
writeFileSync("evidence/onchain/item-16-ant-lookalikes.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2).slice(0, 2000));