// Create the 2-of-3 admin Safe (v1.4.1) on Robinhood Chain 4663. Simulates by default.
//   TAOJIA_SAFE_OWNERS=0xa,0xb,0xc  (contracts/.env)
//   pnpm run mainnet:safe                 show the predicted address, send nothing
//   pnpm run mainnet:safe -- --broadcast  send it with the deployer key
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, encodeFunctionData, getAddress, http, parseAbi, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadEnvFile } from "./env-loader.mjs";
import { ROOT, loadProfile } from "./profile.mjs";

const FACTORY = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67";
const SINGLETON_L2 = "0x29fcB43b46531BcA003ddC8FCB67FFE91900C762";
const FALLBACK_HANDLER = "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99";
const factoryAbi = parseAbi(["function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address)"]);
const setupAbi = parseAbi(["function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)"]);

const broadcast = process.argv.includes("--broadcast");
const env = loadEnvFile({ filePath: process.env.TAOJIA_ENV_FILE || join(ROOT, "contracts", ".env") });
const { config } = loadProfile("mainnet");
const rpc = env.RH_MAINNET_RPC_PRIMARY || config.chain.rpcUrl;
const owners = (env.TAOJIA_SAFE_OWNERS || "").split(",").map((o) => o.trim()).filter(Boolean).map((o) => getAddress(o));
if (new Set(owners).size !== 3) {
  console.error("TAOJIA_SAFE_OWNERS must list exactly 3 different addresses");
  process.exit(1);
}
const saltNonce = BigInt(env.TAOJIA_SAFE_SALT || "1");
const initializer = encodeFunctionData({
  abi: setupAbi,
  functionName: "setup",
  args: [owners, 2n, zeroAddress, "0x", FALLBACK_HANDLER, zeroAddress, 0n, zeroAddress],
});
const chain = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const client = createPublicClient({ chain, transport: http(rpc, { retryCount: 5, timeout: 30_000 }) });
if ((await client.getChainId()) !== 4663) throw new Error("RPC is not chain 4663");

const key = env.RH_MAINNET_DEPLOYER_PRIVATE_KEY || env.DEPLOYER_PRIVATE_KEY;
if (broadcast && !key) throw new Error("missing deployer key in contracts/.env");
const account = key ? privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`) : owners[0];
const { request, result } = await client.simulateContract({
  address: FACTORY, abi: factoryAbi, functionName: "createProxyWithNonce", args: [SINGLETON_L2, initializer, saltNonce], account,
});
console.log("owners (threshold 2):", owners.join(", "));
console.log("Safe address:", result);
if (!broadcast) {
  console.log("[SIMULATION] nothing sent. Add --broadcast to create it.");
} else {
  const wallet = createWalletClient({ chain, account, transport: http(rpc, { timeout: 30_000 }) });
  const hash = await wallet.writeContract(request);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Safe creation reverted: ${hash}`);
  console.log("created in", hash, `\nSet TAOJIA_ADMIN_SAFE=${result} in contracts/.env`);
}
