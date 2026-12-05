import assert from "node:assert/strict";
import test from "node:test";
import { loadProfile, option } from "./profile.mjs";

test("option parsing accepts both spellings", () => {
  assert.equal(option(["--chain", "mainnet"], "chain", "testnet"), "mainnet");
  assert.equal(option(["--chain=mainnet"], "chain", "testnet"), "mainnet");
  assert.equal(option([], "chain", "testnet"), "testnet");
});

test("each profile points at its own chain", () => {
  assert.equal(loadProfile("testnet").config.chain.chainId, 46630);
  assert.equal(loadProfile("mainnet").config.chain.chainId, 4663);
  assert.throws(() => loadProfile("prod"));
});
