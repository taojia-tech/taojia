// Deploy Taojia mocks + settlement to Elysium testnet (99801). Default dry-run.
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./env-loader.mjs";
import { buildForgeArgs, cleanupDryRunArtifacts } from "./forge-args.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const broadcast = argv.includes("--broadcast");
const skipPreflight = argv.includes("--skip-preflight");
const env = loadEnvFile({ filePath: process.env.TAOJIA_ENV_FILE || join(ROOT, "contracts", ".env") });

const RPC = env.ELYSIUM_RPC || "https://testnet-rpc.elysium.kinetiq.xyz";
const CHAIN_ID = 99801;
const privateKey = env.ELYSIUM_DEPLOYER_PRIVATE_KEY || env.RH_TESTNET_DEPLOYER_PRIVATE_KEY || env.DEPLOYER_PRIVATE_KEY;
const treasury = (env.TAOJIA_TESTNET_TREASURY || "").trim();
const house = (env.TAOJIA_TESTNET_HOUSE || "").trim();

if (!skipPreflight) {
  const problems = [];
  if (!privateKey) problems.push("missing ELYSIUM_DEPLOYER_PRIVATE_KEY / RH_TESTNET_DEPLOYER_PRIVATE_KEY");
  if (!treasury) problems.push("missing TAOJIA_TESTNET_TREASURY");
  if (problems.length) {
    for (const p of problems) console.error("  - " + p);
    process.exit(1);
  }
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) });
  const json = await res.json();
  if (parseInt(json.result, 16) !== CHAIN_ID) {
    console.error(`RPC chain mismatch: ${parseInt(json.result, 16)} != ${CHAIN_ID}`);
    process.exit(1);
  }
  const balRes = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: ["0xc97ADA1cB279724dA61BF51419CD1F8E34145D39", "latest"] }) });
  const balJson = await balRes.json();
  const wei = BigInt(balJson.result);
  console.log(`Preflight OK: Elysium ${CHAIN_ID}, rpc ${RPC}, deployer balance ${Number(wei) / 1e18} HYPE`);
  if (wei === 0n) {
    console.error("deployer has 0 HYPE");
    process.exit(1);
  }
}

const manifestRel = "evidence/deploy/elysium-99801-settlement.json";
const dryRunDir = broadcast ? null : join(ROOT, "evidence", "deploy", `.elysium-dryrun-${process.pid}`);
let manifestPath;
let outDir;
let cacheDir;
if (broadcast) {
  manifestPath = join(ROOT, manifestRel);
} else {
  await mkdir(dryRunDir, { recursive: true });
  manifestPath = join(dryRunDir, "settlement.json");
  outDir = join(dryRunDir, "out");
  cacheDir = join(dryRunDir, "cache");
}

const forgeArgs = buildForgeArgs({ rpcUrl: RPC, scriptPath: "contracts/script/DeployTaojiaTestnet.s.sol", broadcast, outDir, cacheDir });
if (!broadcast) console.log("[SIMULATION] no transaction will be sent");

const childEnv = {
  ...process.env,
  ...env,
  DEPLOYER_PRIVATE_KEY: privateKey,
  TAOJIA_TREASURY: treasury,
  TAOJIA_TESTNET_HOUSE: house,
  TAOJIA_MANIFEST_PATH: manifestPath,
};
const child = spawn("pnpm", ["exec", "forge", ...forgeArgs], { cwd: ROOT, env: childEnv, stdio: "inherit", shell: process.platform === "win32" });

child.on("close", async (code) => {
  if (code === 0 && existsSync(manifestPath)) {
    console.log("\nDeployment manifest:\n" + (await readFile(manifestPath, "utf8")));
  }
  if (!broadcast && dryRunDir) await cleanupDryRunArtifacts({ dryRunDir }).catch(() => {});
  process.exit(code ?? 1);
});