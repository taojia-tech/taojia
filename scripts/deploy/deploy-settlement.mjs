#!/usr/bin/env node
/**
 * Taojia settlement deployment runner (BELL-style).
 *
 * Defaults to simulation; --broadcast is explicit. Loads contracts/.env (override with
 * TAOJIA_ENV_FILE), runs a fail-closed preflight, then wraps `forge script
 * DeployTaojiaSettlement.s.sol`. Writes evidence/deploy/<chain>-<id>-settlement.json.
 *
 *   node scripts/deploy/deploy-settlement.mjs --chain testnet
 *   node scripts/deploy/deploy-settlement.mjs --chain testnet --broadcast
 *   node scripts/deploy/deploy-settlement.mjs --chain mainnet --broadcast
 */
import { readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./env-loader.mjs";
import { buildForgeArgs, cleanupDryRunArtifacts } from "./forge-args.mjs";
import { loadProfile, option } from "./profile.mjs";
import { mainnetPreflight } from "./mainnet-preflight.mjs";

const ROOT_URL = new URL("../../", import.meta.url);
const ROOT = fileURLToPath(ROOT_URL);
const SCRIPT_MAINNET = "contracts/script/DeployTaojiaSettlement.s.sol";
const SCRIPT_TESTNET = "contracts/script/DeployTaojiaTestnet.s.sol";

const argv = process.argv.slice(2);
const chainArg = option(argv, "chain", "testnet");
const broadcast = argv.includes("--broadcast");
const skipPreflight = argv.includes("--skip-preflight");
if (chainArg !== "mainnet" && chainArg !== "testnet") {
  console.error(`ERROR: --chain must be mainnet or testnet (got "${chainArg}")`);
  process.exit(1);
}
const isMainnet = chainArg === "mainnet";

const envFile = process.env.TAOJIA_ENV_FILE || join(ROOT, "contracts", ".env");
const env = loadEnvFile({ filePath: envFile });
const profile = loadProfile(chainArg);
const cfg = profile.config;
const activeChainId = Number(cfg.chain.chainId ?? cfg.chain.mainnetChainId ?? cfg.chain.testnetChainId);
const requestedChainId = isMainnet ? Number(env.RH_MAINNET_CHAIN_ID ?? 4663) : Number(env.RH_TESTNET_CHAIN_ID ?? 46630);
const chainId = requestedChainId;

const rpcUrl = isMainnet ? env.RH_MAINNET_RPC_PRIMARY : env.RH_TESTNET_RPC_PRIMARY;
const privateKey = isMainnet
  ? env.RH_MAINNET_DEPLOYER_PRIVATE_KEY || env.DEPLOYER_PRIVATE_KEY
  : env.RH_TESTNET_DEPLOYER_PRIVATE_KEY || env.DEPLOYER_PRIVATE_KEY;
const admin = (env.TAOJIA_ADMIN_SAFE || "").trim();
const treasury = (isMainnet ? env.TAOJIA_TREASURY : env.TAOJIA_TESTNET_TREASURY || env.TAOJIA_TREASURY || "").trim();
const usdg = isMainnet ? (env.TAOJIA_USDG || cfg.contracts.usdg.address).trim() : "";
const tokens = cfg.tokens.map((t) => t.address).filter(Boolean);

function fail(messages) {
  console.error(`\nPreflight FAILED for ${chainArg} (chain ${chainId}):`);
  for (const m of messages) console.error(`  - ${m}`);
  console.error("\nFill contracts/.env (see contracts/.env.example). Use --skip-preflight only if you understand the risk.");
  process.exit(1);
}

if (isMainnet && broadcast && (skipPreflight || !argv.includes("--confirm-mainnet"))) {
  fail(["a mainnet broadcast needs --confirm-mainnet and cannot skip the preflight"]);
}

if (!skipPreflight) {
  const problems = [];
  if (requestedChainId !== activeChainId) problems.push(`requested chain ${requestedChainId} does not match ${profile.chainFile} (${activeChainId})`);
  if (!rpcUrl) problems.push(`missing ${isMainnet ? "RH_MAINNET_RPC_PRIMARY" : "RH_TESTNET_RPC_PRIMARY"}`);
  if (!privateKey) problems.push("missing DEPLOYER_PRIVATE_KEY (or RH_*_DEPLOYER_PRIVATE_KEY)");
  if (!treasury) problems.push(isMainnet ? "missing TAOJIA_TREASURY" : "missing TAOJIA_TESTNET_TREASURY");
  if (isMainnet && !usdg) problems.push("missing TAOJIA_USDG");
  if (isMainnet && !admin) problems.push("missing TAOJIA_ADMIN_SAFE (mainnet admin must be the Safe)");
  if (admin && treasury && admin.toLowerCase() === treasury.toLowerCase()) problems.push("TAOJIA_ADMIN_SAFE must differ from TAOJIA_TREASURY");
  if (problems.length) fail(problems);

  if (rpcUrl) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      const json = await res.json();
      const got = parseInt(json.result, 16);
      if (got !== chainId) fail([`RPC reports chain ${got}, expected ${chainId}`]);
    } catch (e) {
      fail([`cannot reach RPC ${rpcUrl}: ${e.message}`]);
    }
  }

  if (isMainnet) {
    const mainnetProblems = await mainnetPreflight({ rpcUrl, config: cfg, privateKey, admin, treasury, usdg });
    if (mainnetProblems.length) fail(mainnetProblems);
  }

  console.log(`Preflight OK: ${chainArg} (chain ${chainId})`);
  console.log(`  rpc        ${rpcUrl}`);
  console.log(`  admin      ${admin || "(deployer: testnet only)"}`);
  console.log(`  treasury   ${treasury}`);
  console.log(`  usdg       ${usdg || "(testnet: MockUSDG deployed by script)"}`);
  console.log(`  tokens     ${tokens.length}`);
}

const manifestRel = `evidence/deploy/${chainArg}-${chainId}-settlement.json`;
const dryRunDir = broadcast ? null : join(ROOT, "evidence", "deploy", `.dryrun-${process.pid}`);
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

const forgeArgs = buildForgeArgs({ rpcUrl, scriptPath: isMainnet ? SCRIPT_MAINNET : SCRIPT_TESTNET, broadcast, outDir, cacheDir });
if (!broadcast) console.log("\n[SIMULATION] No transaction will be sent (no --broadcast).");

const childEnv = {
  ...process.env,
  ...env,
  DEPLOYER_PRIVATE_KEY: privateKey,
  TAOJIA_TREASURY: treasury,
  TAOJIA_ALLOWED_TOKENS: tokens.join(","),
  TAOJIA_MANIFEST_PATH: manifestPath,
};
if (isMainnet && usdg) childEnv.TAOJIA_USDG = usdg;
if (admin) childEnv.TAOJIA_ADMIN_SAFE = admin;
else delete childEnv.TAOJIA_ADMIN_SAFE;

const pnpm = "pnpm";
const child = spawn(pnpm, ["exec", "forge", ...forgeArgs], {
  cwd: ROOT,
  env: childEnv,
  stdio: "inherit",
  // Node on Windows refuses to spawn .cmd shims without a shell (EINVAL).
  shell: process.platform === "win32",
});

child.on("close", async (code) => {
  if (code === 0 && existsSync(manifestPath)) {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    console.log("\nDeployment manifest:");
    console.log(JSON.stringify(manifest, null, 2));
    if (!broadcast) console.log("\n(SIMULATION manifest shown above; nothing committed.)");
  }
  if (code === 0 && broadcast && isMainnet && existsSync(manifestPath)) {
    // The one place the live addresses enter the config; Worker and web read them from here.
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const path = join(ROOT, profile.chainFile);
    const next = JSON.parse(await readFile(path, "utf8"));
    next.contracts.settlement = { proxy: manifest.proxy, implementation: manifest.implementation };
    await writeFile(path, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`\nUpdated ${profile.chainFile}. Next: node scripts/deploy/verify-mainnet.mjs`);
  }
  if (!broadcast && dryRunDir) await cleanupDryRunArtifacts({ dryRunDir }).catch(() => {});
  process.exit(code ?? 1);
});
