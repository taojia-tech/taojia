// Scan BELL/.env private keys + BELL Elysium deployment addresses for HYPE on chain 99801.
// Prints addresses/balances only, never keys.
import { readFileSync, existsSync } from "node:fs";
import { createPublicClient, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = "https://testnet-rpc.elysium.kinetiq.xyz";
const chain = { id: 99801, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http() });

const envText = readFileSync("D:/Project/wealthypeople/BELL/.env", "utf8");
const keys = {};
for (const line of envText.split(/\r?\n/)) {
  const m = /^([A-Z0-9_]*PRIVATE_KEY)\s*=\s*(.+)$/.exec(line);
  if (m) keys[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
}
const addrs = new Map();
for (const [name, key] of Object.entries(keys)) {
  try {
    const k = key.startsWith("0x") ? key : `0x${key}`;
    if (!/^0x[0-9a-fA-F]{64}$/.test(k)) continue;
    addrs.set(privateKeyToAccount(k).address, name);
  } catch {}
}
// Known Elysium deployment addresses from BELL evidence.
for (const p of [
  "D:/Project/wealthypeople/BELL/contracts/pq/deployments/elysium-99801.json",
  "D:/Project/wealthypeople/BELL/evidence/deploy/elysium-testnet-verification.json",
]) {
  if (!existsSync(p)) continue;
  try {
    const j = JSON.parse(readFileSync(p, "utf8"));
    const walk = (v) => {
      if (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v)) addrs.set(v, addrs.get(v) ?? "deployment-address");
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(j);
  } catch {}
}

console.log(`keys scanned: ${Object.keys(keys).length}, addresses: ${addrs.size}`);
const rows = [];
for (const [addr, name] of addrs) {
  try {
    const bal = await pub.getBalance({ address: addr });
    if (bal > 0n) rows.push({ addr, name, hype: formatEther(bal) });
  } catch {}
}
rows.sort((a, b) => Number(b.hype) - Number(a.hype));
if (rows.length === 0) console.log("no address with HYPE found");
for (const r of rows) console.log(`  ${r.addr}  ${r.hype} HYPE  (${r.name})`);