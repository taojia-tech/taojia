#!/usr/bin/env node
// check-config - compare config/chain.json against the live chain. Fails if they differ.
// Plan section 3: needs RPC, so this runs from the owner's machine, not generic CI.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getCode, ethCall } from "../lib/rpc.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const mainnet = process.argv.includes("--mainnet");
const cfg = JSON.parse(readFileSync(join(ROOT, "config", mainnet ? "chain.mainnet.json" : "chain.json"), "utf8"));
const url = process.env.TAOJIA_RPC || cfg.chain.rpcUrl;
const SEL = { decimals: "0x313ce567", uiMultiplier: "0xa60bf13d", newUIMultiplier: "0xdc767007", tokenPaused: "0x86c75e74" };

const failures = [];
const checks = [];

function uint(hex) {
  if (!hex || hex === "0x") return null;
  return BigInt(hex);
}

async function code(label, address) {
  const c = await getCode(url, address);
  const has = typeof c === "string" && c.length > 2;
  checks.push({ label, address, hasCode: has, bytes: has ? (c.length - 2) / 2 : 0 });
  if (!has) failures.push(`${label} ${address}: no code on chain`);
}

async function readUint(label, to, selector, expected) {
  try {
    const hex = await ethCall(url, to, selector);
    const v = uint(hex);
    checks.push({ label, to, value: v === null ? null : v.toString() });
    if (expected !== undefined && v !== null && BigInt(expected) !== v) {
      failures.push(`${label}: config/plan says ${expected}, chain says ${v}`);
    }
  } catch (e) {
    failures.push(`${label}: call failed - ${e.message}`);
  }
}

try {
  checks.push({ label: "rpc", url });

  if (!/^0x0{40}$/i.test(cfg.contracts.settlement.proxy)) await code("settlement.proxy", cfg.contracts.settlement.proxy);
  await code("usdg", cfg.contracts.usdg.address);
  for (const [label, address] of [
    ["permit2", cfg.contracts.permit2?.address],
    ["multicall3", cfg.contracts.multicall3?.address],
    ["stockToken.beacon", cfg.stockToken.beacon],
    ["stockToken.implementation", cfg.stockToken.implementation],
  ]) {
    if (address && !/^0x0{40}$/i.test(address)) await code(label, address);
  }

  for (const t of cfg.tokens) {
    if (!t.address) continue;
    await code(`token.${t.ticker}`, t.address);
    await readUint(`token.${t.ticker}.decimals`, t.address, SEL.decimals, cfg.stockToken.decimals);
    await readUint(`token.${t.ticker}.uiMultiplier`, t.address, SEL.uiMultiplier);
    await readUint(`token.${t.ticker}.newUIMultiplier`, t.address, SEL.newUIMultiplier);
    await readUint(`token.${t.ticker}.tokenPaused`, t.address, SEL.tokenPaused);
  }
  await readUint("usdg.decimals", cfg.contracts.usdg.address, SEL.decimals, cfg.contracts.usdg.decimals);
} catch (e) {
  console.error(`check-config: RPC error on ${url} - ${e.message}`);
  process.exit(2);
}

mkdirSync(join(ROOT, "evidence", mainnet ? "mainnet" : "testnet"), { recursive: true });
writeFileSync(
  join(ROOT, "evidence", mainnet ? "mainnet" : "testnet", "check-config.json"),
  JSON.stringify({ rpc: url, checkedAt: new Date().toISOString(), checks, failures }, null, 2),
);

if (failures.length > 0) {
  console.error(`check-config: FAIL (${failures.length})`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`check-config: OK (${checks.length} checks against ${url})`);
