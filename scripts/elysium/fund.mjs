// Top up the Taojia testnet deployer on Elysium from whichever BELL key holds HYPE.
// Prints addresses/hashes only, never keys.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = "https://testnet-rpc.elysium.kinetiq.xyz";
const chain = { id: 99801, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http() });
const TO = "0xc97ADA1cB279724dA61BF51419CD1F8E34145D39";
const SEND = 20000000000000000n; // 0.02 HYPE

const envText = readFileSync("D:/Project/wealthypeople/BELL/.env", "utf8");
const keys = [];
for (const line of envText.split(/\r?\n/)) {
  const m = /^([A-Z0-9_]*PRIVATE_KEY)\s*=\s*(.+)$/.exec(line);
  if (m) keys.push(m[2].trim().replace(/^['"]|['"]$/g, ""));
}

let best = null;
for (const key of keys) {
  try {
    const k = key.startsWith("0x") ? key : `0x${key}`;
    if (!/^0x[0-9a-fA-F]{64}$/.test(k)) continue;
    const acct = privateKeyToAccount(k);
    const bal = await pub.getBalance({ address: acct.address });
    if (bal > (best?.bal ?? 0n)) best = { acct, bal };
  } catch {}
}
if (!best) {
  console.log("no funded BELL key found");
  process.exit(1);
}
console.log("source:", best.acct.address, "HYPE", formatEther(best.bal), "-> target", TO);
if (best.bal < SEND + 1000000000000000n) {
  console.log("source balance too low to send 0.02 and keep a reserve");
  process.exit(1);
}
const wallet = createWalletClient({ chain, transport: http(), account: best.acct });
const hash = await wallet.sendTransaction({ to: TO, value: SEND, gas: 100000n });
const rc = await pub.waitForTransactionReceipt({ hash });
console.log("sent 0.02 HYPE", hash, "status", rc.status);
console.log("target balance HYPE", formatEther(await pub.getBalance({ address: TO })));