import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnvFile } from "./env-loader.mjs";

test("env-loader: file fills gaps, process values win", () => {
  const dir = mkdtempSync(join(tmpdir(), "taojia-env-"));
  const file = join(dir, ".env");
  writeFileSync(file, 'RH_TESTNET_RPC_PRIMARY="https://rpc.testnet.example"\nDEPLOYER_PRIVATE_KEY=0xabc\n# comment\nEMPTY=\n');
  const env = loadEnvFile({ filePath: file, base: { DEPLOYER_PRIVATE_KEY: "process-wins" } });
  assert.equal(env.RH_TESTNET_RPC_PRIMARY, "https://rpc.testnet.example");
  assert.equal(env.DEPLOYER_PRIVATE_KEY, "process-wins");
  assert.ok("EMPTY" in env === false || env.EMPTY === "");
});

test("env-loader: missing optional file returns base", () => {
  const env = loadEnvFile({ filePath: join(tmpdir(), "does-not-exist-taijia"), base: { A: "1" }, optional: true });
  assert.equal(env.A, "1");
});

test("env-loader: missing required file throws", () => {
  assert.throws(() => loadEnvFile({ filePath: join(tmpdir(), "nope-taijia"), optional: false }));
});