// Verify the Taojia testnet deployment against chain 46630 (read-only).
// Usage: node scripts/verify/verify-testnet-deploy.mjs
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi } from "viem";
import { loadEnvFile } from "../deploy/env-loader.mjs";

const manifest = JSON.parse(readFileSync("evidence/deploy/testnet-46630-settlement.json", "utf8"));
const env = loadEnvFile({ filePath: process.env.TAOJIA_ENV_FILE || "contracts/.env" });
const house = env.TAOJIA_TESTNET_HOUSE || null;
const deployer = manifest.deployer;

const chain = {
  id: manifest.chainId,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.chain.robinhood.com"] } },
};
const client = createPublicClient({ chain, transport: http() });

const settlementAbi = parseAbi([
  "function admin() view returns (address)",
  "function treasury() view returns (address)",
  "function usdg() view returns (address)",
  "function paused() view returns (bool)",
  "function allowedToken(address) view returns (bool)",
]);
const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function uiMultiplier() view returns (uint256)",
]);

const proxy = manifest.proxy;
const results = [];
async function read(description, fn) {
  try {
    results.push({ check: description, value: await fn() });
  } catch (e) {
    results.push({ check: description, value: `ERROR: ${e.shortMessage ?? e.message}` });
  }
}

await read("proxy.admin", () => client.readContract({ address: proxy, abi: settlementAbi, functionName: "admin" }));
await read("proxy.treasury", () => client.readContract({ address: proxy, abi: settlementAbi, functionName: "treasury" }));
await read("proxy.usdg", () => client.readContract({ address: proxy, abi: settlementAbi, functionName: "usdg" }));
await read("proxy.paused", () => client.readContract({ address: proxy, abi: settlementAbi, functionName: "paused" }));
await read(`mock USDG symbol/decimals`, async () => {
  const s = await client.readContract({ address: manifest.usdgMock, abi: erc20Abi, functionName: "symbol" });
  const d = await client.readContract({ address: manifest.usdgMock, abi: erc20Abi, functionName: "decimals" });
  return `${s}/${d}`;
});
await read("deployer USDG balance", () => client.readContract({ address: manifest.usdgMock, abi: erc20Abi, functionName: "balanceOf", args: [deployer] }));
if (house) await read("house USDG balance", () => client.readContract({ address: manifest.usdgMock, abi: erc20Abi, functionName: "balanceOf", args: [house] }));

let allowed = 0;
for (const [ticker, token] of Object.entries(manifest.stockMocks)) {
  const ok = await client.readContract({ address: proxy, abi: settlementAbi, functionName: "allowedToken", args: [token] }).catch(() => false);
  if (ok) allowed++;
  results.push({ check: `${ticker} allowed`, value: ok ? "yes" : "NO" });
}
const aapl = manifest.stockMocks.AAPL;
await read("AAPL mock symbol", () => client.readContract({ address: aapl, abi: erc20Abi, functionName: "symbol" }));
await read("AAPL mock uiMultiplier", () => client.readContract({ address: aapl, abi: erc20Abi, functionName: "uiMultiplier" }));
await read("deployer AAPL balance", () => client.readContract({ address: aapl, abi: erc20Abi, functionName: "balanceOf", args: [deployer] }));
if (house) await read("house AAPL balance", () => client.readContract({ address: aapl, abi: erc20Abi, functionName: "balanceOf", args: [house] }));

for (const r of results) console.log(`${r.check.padEnd(28)} ${r.value}`);
console.log(`\nallowed tokens: ${allowed}/${Object.keys(manifest.stockMocks).length}`);
if (allowed !== Object.keys(manifest.stockMocks).length) process.exitCode = 1;