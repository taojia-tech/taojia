// Read-only proof that the deployed mainnet contract matches the intended configuration.
import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { createPublicClient, getAddress, http, keccak256, parseAbi, toBytes, toHex } from "viem";
import { loadEnvFile } from "./env-loader.mjs";
import { ROOT, isDeployed, loadProfile } from "./profile.mjs";

const { config } = loadProfile("mainnet");
if (!isDeployed(config)) {
  console.error("config/chain.mainnet.json has no settlement proxy yet");
  process.exit(1);
}
const env = loadEnvFile({ filePath: process.env.TAOJIA_ENV_FILE || join(ROOT, "contracts", ".env") });
const client = createPublicClient({ transport: http(env.RH_MAINNET_RPC_PRIMARY || config.chain.rpcUrl, { retryCount: 5, timeout: 30_000 }) });
const proxy = getAddress(config.contracts.settlement.proxy);
const abi = parseAbi([
  "function admin() view returns (address)", "function treasury() view returns (address)", "function usdg() view returns (address)",
  "function paused() view returns (bool)", "function allowedToken(address) view returns (bool)", "function maxDealUsdg() view returns (uint256)",
]);
const read = (functionName, args) => client.readContract({ address: proxy, abi, functionName, args });
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const checks = [];
const check = (label, ok, value) => checks.push({ label, ok: Boolean(ok), value: String(value) });

check("chainId 4663", (await client.getChainId()) === 4663, 4663);
const [admin, treasury, usdg, paused, cap] = await Promise.all([read("admin"), read("treasury"), read("usdg"), read("paused"), read("maxDealUsdg")]);
check("admin is TAOJIA_ADMIN_SAFE", env.TAOJIA_ADMIN_SAFE && same(admin, env.TAOJIA_ADMIN_SAFE), admin);
check("treasury is TAOJIA_TREASURY", env.TAOJIA_TREASURY && same(treasury, env.TAOJIA_TREASURY), treasury);
check("usdg is the official USDG", same(usdg, config.contracts.usdg.address), usdg);
check("not paused", paused === false, paused);
check("beta cap 1000 USDG", cap === 1_000_000_000n, cap);
// ERC-1967 implementation slot.
const implementationSlot = toHex(BigInt(keccak256(toBytes("eip1967.proxy.implementation"))) - 1n, { size: 32 });
const slot = await client.getStorageAt({ address: proxy, slot: implementationSlot });
check("implementation matches config", same(`0x${slot.slice(-40)}`, config.contracts.settlement.implementation), `0x${slot.slice(-40)}`);
for (const token of config.tokens) check(`allow-listed ${token.ticker}`, await read("allowedToken", [token.address]), token.address);

mkdirSync(join(ROOT, "evidence", "deploy"), { recursive: true });
writeFileSync(join(ROOT, "evidence", "deploy", "mainnet-4663-verify.json"), JSON.stringify({ checkedAt: new Date().toISOString(), proxy, checks }, null, 2));
for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.label}  ${c.value}`);
if (checks.some((c) => !c.ok)) process.exit(1);
