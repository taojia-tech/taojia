#!/usr/bin/env node
// Generate all Taojia wallets and fill the git-ignored env files.
//
// SECURITY: private keys are written ONLY to git-ignored local files
// (contracts/.secrets/wallets.json, contracts/.env, apps/worker/.dev.vars).
// This script prints ADDRESSES only; it never prints a private key.
//
// Idempotent: re-running reuses existing keys (does not rotate them).
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SECRETS_DIR = join(ROOT, "contracts", ".secrets");
const WALLETS_FILE = join(SECRETS_DIR, "wallets.json");

const NAMES = ["mainnetDeployer", "testnetDeployer", "house", "treasury", "safeSigner1", "safeSigner2", "safeSigner3"];

let store;
if (existsSync(WALLETS_FILE)) {
  store = JSON.parse(readFileSync(WALLETS_FILE, "utf8"));
} else {
  store = { schemaVersion: 1, generatedAt: new Date().toISOString(), note: "Local only. Never commit. Never paste into chat.", wallets: {} };
}
store.wallets ??= {};
let created = 0;
for (const name of NAMES) {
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

upsertEnv(join(ROOT, "contracts", ".env"), join(ROOT, "contracts", ".env.example"), {
  RH_MAINNET_RPC_PRIMARY: "https://rpc.mainnet.chain.robinhood.com",
  RH_TESTNET_RPC_PRIMARY: "https://rpc.testnet.chain.robinhood.com",
  DEPLOYER_PRIVATE_KEY: w.mainnetDeployer.privateKey,
  RH_MAINNET_DEPLOYER_PRIVATE_KEY: w.mainnetDeployer.privateKey,
  RH_TESTNET_DEPLOYER_PRIVATE_KEY: w.testnetDeployer.privateKey,
  TAOJIA_TREASURY: w.treasury.address,
  TAOJIA_USDG: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
});

// Auto-generate the two non-external secrets; leave GEMINI_KEYS for the owner.
upsertEnv(join(ROOT, "apps", "worker", ".dev.vars"), join(ROOT, "apps", "worker", ".dev.vars.example"), {
  SESSION_SECRET: randomBytes(32).toString("base64url"),
  RESERVE_ENC_KEY: randomBytes(32).toString("hex"),
  HOUSE_PRIVATE_KEY: w.house.privateKey,
  // GEMINI_KEYS is intentionally NOT set here.
});

// Web build-time public vars. NEXT_PUBLIC_REGISTRY is filled after the contract deploy.
upsertEnv(join(ROOT, "apps", "web", ".env.local"), join(ROOT, "apps", "web", ".env.example"), {
  NEXT_PUBLIC_API_BASE: "https://taojia.asysyifaq25.workers.dev",
  NEXT_PUBLIC_CHAIN_ID: "4663",
});

console.log(`wallets: ${created} new / ${NAMES.length} total -> contracts/.secrets/wallets.json`);
for (const [name, wal] of Object.entries(store.wallets)) console.log(`  ${name.padEnd(16)} ${wal.address}`);
console.log("");
console.log("wrote contracts/.env and apps/worker/.dev.vars (values not shown).");
console.log("Safe 2-of-3 signers (create the Safe on chain 4663, then set ADMIN_SAFE_ADDRESS):");
console.log(`  ${w.safeSigner1.address}`);
console.log(`  ${w.safeSigner2.address}`);
console.log(`  ${w.safeSigner3.address}`);
console.log("");
console.log("STILL TO DO BY OWNER:");
console.log("  - apps/worker/.dev.vars: set GEMINI_KEYS (Google AI Studio keys).");
console.log("  - contracts/.env: set ADMIN_SAFE_ADDRESS after creating the Safe.");
console.log("  - Fund mainnetDeployer + treasury + house with ETH/USDG; fund testnetDeployer via faucet.");
console.log("  - Push worker secrets:  cd apps/worker  &&  wrangler secret bulk .dev.vars");