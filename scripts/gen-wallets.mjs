#!/usr/bin/env node
// Prepare local env for TESTNET only. Mainnet wallets/keys belong to the owner and
// are intentionally left blank here so the owner fills them.
//
// SECURITY: private keys are written ONLY to git-ignored local files
// (contracts/.secrets/wallets.json, contracts/.env, apps/worker/.dev.vars).
// This script prints ADDRESSES only; it never prints a private key.
//
// Idempotent: re-running reuses existing testnet keys (does not rotate them).
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SECRETS_DIR = join(ROOT, "contracts", ".secrets");
const WALLETS_FILE = join(SECRETS_DIR, "wallets.json");

// Testnet-only. Mainnet wallets are created and filled by the owner.
const TESTNET_NAMES = ["testnetDeployer", "testnetHouse", "testnetTreasury", "testnetSeller"];

let store;
if (existsSync(WALLETS_FILE)) {
  store = JSON.parse(readFileSync(WALLETS_FILE, "utf8"));
} else {
  store = { schemaVersion: 1, generatedAt: new Date().toISOString(), note: "Local only. Never commit. Never paste into chat.", wallets: {} };
}
store.wallets ??= {};

// Drop any mainnet wallets a previous run may have generated: those are the owner's.
for (const name of Object.keys(store.wallets)) {
  if (!TESTNET_NAMES.includes(name)) delete store.wallets[name];
}

let created = 0;
for (const name of TESTNET_NAMES) {
  if (!store.wallets[name]) {
    const privateKey = generatePrivateKey();
    store.wallets[name] = { address: privateKeyToAccount(privateKey).address, privateKey };
    created++;
  }
}
mkdirSync(SECRETS_DIR, { recursive: true });
writeFileSync(WALLETS_FILE, JSON.stringify(store, null, 2));

/** Update KEY=value lines in `file` (seeded from `exampleFile` if missing); append missing keys. */
function upsertEnv(file, exampleFile, map) {
  let lines = [];
  if (existsSync(file)) lines = readFileSync(file, "utf8").split(/\r?\n/);
  else if (existsSync(exampleFile)) lines = readFileSync(exampleFile, "utf8").split(/\r?\n/);
  const seen = new Set();
  const out = lines.map((line) => {
    const m = /^([A-Z0-9_]+)=/.exec(line);
    if (m && Object.prototype.hasOwnProperty.call(map, m[1])) {
      seen.add(m[1]);
      return `${m[1]}=${map[m[1]]}`;
    }
    return line;
  });
  for (const [k, v] of Object.entries(map)) if (!seen.has(k)) out.push(`${k}=${v}`);
  writeFileSync(file, out.join("\n"));
}

const w = store.wallets;

// Contracts: testnet keys filled; ALL mainnet fields left blank for the owner.
upsertEnv(join(ROOT, "contracts", ".env"), join(ROOT, "contracts", ".env.example"), {
  RH_MAINNET_RPC_PRIMARY: "https://rpc.mainnet.chain.robinhood.com",
  RH_TESTNET_RPC_PRIMARY: "https://rpc.testnet.chain.robinhood.com",
  ELYSIUM_RPC: "https://testnet-rpc.elysium.kinetiq.xyz",
  // mainnet (owner fills):
  DEPLOYER_PRIVATE_KEY: "",
  RH_MAINNET_DEPLOYER_PRIVATE_KEY: "",
  TAOJIA_TREASURY: "",
  TAOJIA_ADMIN_SAFE: "",
  // testnet (generated here):
  RH_TESTNET_DEPLOYER_PRIVATE_KEY: w.testnetDeployer.privateKey,
  TAOJIA_TESTNET_TREASURY: w.testnetTreasury.address,
  TAOJIA_TESTNET_HOUSE: w.testnetHouse.address,
  TAOJIA_USDG: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
});

// Worker secrets: preserve existing random secrets (never rotate on re-run); add the testnet house wallet.
const devVarsPath = join(ROOT, "apps", "worker", ".dev.vars");
function readEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}
const existingDev = readEnvFile(devVarsPath);
upsertEnv(devVarsPath, join(ROOT, "apps", "worker", ".dev.vars.example"), {
  SESSION_SECRET: existingDev.SESSION_SECRET || randomBytes(32).toString("base64url"),
  RESERVE_ENC_KEY: existingDev.RESERVE_ENC_KEY || randomBytes(32).toString("hex"),
  HOUSE_PRIVATE_KEY: w.testnetHouse.privateKey,
  // GEMINI_KEYS is intentionally NOT set here.
});

// Web build-time public vars. NEXT_PUBLIC_REGISTRY is filled after the contract deploy.
upsertEnv(join(ROOT, "apps", "web", ".env.local"), join(ROOT, "apps", "web", ".env.example"), {
  NEXT_PUBLIC_API_BASE: "https://taojia.asysyifaq25.workers.dev",
  NEXT_PUBLIC_CHAIN_ID: "4663",
});

console.log(`testnet wallets: ${created} new / ${TESTNET_NAMES.length} total -> contracts/.secrets/wallets.json`);
for (const [name, wal] of Object.entries(store.wallets)) console.log(`  ${name.padEnd(16)} ${wal.address}`);
console.log("");
console.log("wrote contracts/.env (testnet keys only), apps/worker/.dev.vars, apps/web/.env.local.");
console.log("");
console.log("SEND TESTNET FAUCET ETH TO:");
console.log(`  testnetDeployer  ${w.testnetDeployer.address}`);
console.log("");
console.log("OWNER STILL FILLS (mainnet, intentionally blank):");
console.log("  contracts/.env: DEPLOYER_PRIVATE_KEY, RH_MAINNET_DEPLOYER_PRIVATE_KEY, TAOJIA_TREASURY, TAOJIA_ADMIN_SAFE");
console.log("  apps/worker/.dev.vars: GEMINI_KEYS (and replace HOUSE_PRIVATE_KEY with a mainnet house wallet when going live)");
console.log("  After filling:  cd apps/worker  &&  wrangler secret bulk .dev.vars");