#!/usr/bin/env node
// verify-onchain - Plan section 12 step 2: prove Plan section 13 items 1-5 against live RPC.
// Writes evidence/onchain/item-0N-*.json. Read-only: never signs, never sends a transaction.
// Any result that contradicts the plan is reported here and must be raised with the owner.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256, toBytes, encodeAbiParameters, decodeAbiParameters, parseAbiParameters } from "viem";
import { rpc, safeRpc, getCode, toHex } from "../lib/rpc.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EVIDENCE = join(ROOT, "evidence", "onchain");
const cfg = JSON.parse(readFileSync(join(ROOT, "config", "chain.json"), "utf8"));
const MAINNET = process.env.TAOJIA_RPC_MAINNET || cfg.chain.rpc.mainnet;
const TESTNET = process.env.TAOJIA_RPC_TESTNET || cfg.chain.rpc.testnet;
mkdirSync(EVIDENCE, { recursive: true });

const SEL = {
  eip712Domain: "0x84b0196e",
  domainSeparator: "0x3644e515",
  name: "0x06fdde03",
  version: "0x54fd4d50",
  decimals: "0x313ce567",
  uiMultiplier: keccak256(toBytes("uiMultiplier()")).slice(0, 10),
  newUIMultiplier: keccak256(toBytes("newUIMultiplier()")).slice(0, 10),
  tokenPaused: keccak256(toBytes("tokenPaused()")).slice(0, 10),
  totalSupply: "0x18160ddd",
  balanceOfUI: keccak256(toBytes("balanceOfUI(address)")).slice(0, 10),
  totalSupplyUI: keccak256(toBytes("totalSupplyUI()")).slice(0, 10),
  implementation: "0x5c60da1b",
  transferWithAuthTypehash: keccak256(toBytes("TRANSFER_WITH_AUTHORIZATION_TYPEHASH()")).slice(0, 10),
  receiveWithAuthTypehash: keccak256(toBytes("RECEIVE_WITH_AUTHORIZATION_TYPEHASH()")).slice(0, 10),
};
const TRANSFER_TOPIC = keccak256(toBytes("Transfer(address,address,uint256)"));

const out = { generatedAt: new Date().toISOString(), mainnetRpc: MAINNET, testnetRpc: TESTNET };

function writeEvidence(name, data) {
  writeFileSync(join(EVIDENCE, name), JSON.stringify(data, null, 2));
}

async function readHex(url, to, selector) {
  return rpc(url, "eth_call", [{ to, data: selector }, "latest"]);
}
async function readUint(url, to, selector) {
  const hex = await readHex(url, to, selector);
  return hex === "0x" ? null : BigInt(hex);
}
async function readString(url, to, selector) {
  const hex = await readHex(url, to, selector);
  return decodeAbiParameters(parseAbiParameters("string"), hex)[0];
}
async function hasCode(url, address) {
  const c = await getCode(url, address);
  return { address, hasCode: typeof c === "string" && c.length > 2, bytes: c && c.length > 2 ? (c.length - 2) / 2 : 0 };
}

// ---------------------------------------------------------------- item 1: Cancun
const PROBE_ADDR = "0x0000000000000000000000000000000000000001";
const PROBES = {
  control_stop: "0x00",
  control_invalid_opcode_0x0c: "0x0c00",
  push0_eip3855: "0x5f00",
  mcopy_eip5656: "0x6000600060005e00",
  tstore_eip1153: "0x600060005d00",
  tload_eip1153: "0x60005c00",
  blobhash_eip4844: "0x60004900",
  basefee_eip3198: "0x4800",
};

async function probeOpcode(url, code) {
  try {
    await rpc(url, "eth_call", [{ to: PROBE_ADDR, data: "0x" }, "latest", { [PROBE_ADDR]: { code } }]);
    return { supported: true };
  } catch (e) {
    return { supported: false, error: e.message };
  }
}

async function probeChain(vmLabel, url) {
  const result = { rpc: url, chainIdHex: null, stateOverrideMethod: null, probes: {}, blockHeader: null };
  const cid = await safeRpc(url, "eth_chainId");
  result.chainIdHex = cid.ok ? cid.result : null;
  const block = await safeRpc(url, "eth_getBlockByNumber", ["latest", false]);
  if (block.ok && block.result) {
    const b = block.result;
    result.blockHeader = {
      number: b.number,
      timestamp: b.timestamp,
      baseFeePerGas: b.baseFeePerGas ?? null,
      blobGasUsed: b.blobGasUsed ?? null,
      excessBlobGas: b.excessBlobGas ?? null,
      parentBeaconBlockRoot: b.parentBeaconBlockRoot ?? null,
      withdrawals: b.withdrawals ?? null,
    };
  }
  for (const [name, code] of Object.entries(PROBES)) {
    result.probes[name] = await probeOpcode(url, code);
  }
  // Method sanity: control_stop must succeed, control_invalid must fail for the probe to mean anything.
  const control = result.probes.control_stop?.supported === true && result.probes.control_invalid_opcode_0x0c?.supported === false;
  result.stateOverrideMethod = control ? "usable" : "UNUSABLE (control probes did not behave)";
  result.chain = vmLabel;
  return result;
}

// ---------------------------------------------------------------- item 3: EIP-712
const EIP712_DOMAIN_TYPEHASH = keccak256(toBytes("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"));
const PERMIT_TYPEHASH = keccak256(toBytes("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"));
const TWA_TYPEHASH = keccak256(toBytes("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"));
const RWA_TYPEHASH = keccak256(toBytes("ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"));

function computeDomainSeparator({ name, version, chainId, verifyingContract }) {
  const encoded = encodeAbiParameters(parseAbiParameters("bytes32,bytes32,bytes32,uint256,address"), [
    EIP712_DOMAIN_TYPEHASH,
    keccak256(toBytes(name)),
    keccak256(toBytes(version)),
    BigInt(chainId),
    verifyingContract,
  ]);
  return keccak256(encoded);
}

async function readDomain(label, url, address, expectedChainId) {
  const res = { label, address, eip712Domain: null, name: null, version: null, domainSeparator: null, computedSeparator: null, separatorMatches: null, errors: [] };
  try {
    const hex = await readHex(url, address, SEL.eip712Domain);
    if (hex && hex !== "0x") {
      const [fields, name, version, chainId, verifyingContract, salt] = decodeAbiParameters(
        parseAbiParameters("bytes1,string,string,uint256,address,bytes32,uint256[]"),
        hex,
      );
      res.eip712Domain = { fields, name, version, chainId: chainId.toString(), verifyingContract, salt };
      res.name = name;
      res.version = version;
    }
  } catch (e) {
    res.errors.push(`eip712Domain(): ${e.message}`);
  }
  if (res.name === null) {
    try { res.name = await readString(url, address, SEL.name); } catch (e) { res.errors.push(`name(): ${e.message}`); }
  }
  if (res.version === null) {
    try { res.version = await readString(url, address, SEL.version); } catch (e) { res.errors.push(`version(): ${e.message}`); }
  }
  try {
    res.domainSeparator = await readHex(url, address, SEL.domainSeparator);
  } catch (e) {
    res.errors.push(`DOMAIN_SEPARATOR(): ${e.message}`);
  }
  if (res.name !== null && res.version !== null) {
    const chainId = res.eip712Domain ? res.eip712Domain.chainId : String(expectedChainId);
    res.computedSeparator = computeDomainSeparator({ name: res.name, version: res.version, chainId, verifyingContract: address });
    res.separatorMatches = res.domainSeparator ? res.domainSeparator.toLowerCase() === res.computedSeparator.toLowerCase() : null;
  }
  // Some 3009 tokens do not expose version(); infer it by matching the onchain DOMAIN_SEPARATOR.
  if (res.version === null && res.name !== null && res.domainSeparator) {
    const chainId = res.eip712Domain ? res.eip712Domain.chainId : String(expectedChainId);
    for (const v of ["1", "2", "3", "1.0", "2.0", "0", "v1", "", res.name]) {
      const sep = computeDomainSeparator({ name: res.name, version: v, chainId, verifyingContract: address });
      if (sep.toLowerCase() === res.domainSeparator.toLowerCase()) {
        res.versionInferred = v;
        res.version = v;
        res.separatorMatches = true;
        break;
      }
    }
  }
  return res;
}

async function probeTypehash(label, url, address, selector, expected) {
  try {
    const hex = await readHex(url, address, selector);
    if (!hex || hex === "0x") return { label, selector, present: false };
    const value = "0x" + hex.slice(-64);
    return { label, selector, present: true, value, expected, matches: value.toLowerCase() === expected.toLowerCase() };
  } catch (e) {
    return { label, selector, present: false, error: e.message };
  }
}

// ---------------------------------------------------------------- main
async function main() {
  const aapl = cfg.tokens.find((t) => t.ticker === "AAPL").address;
  const usdg = cfg.contracts.usdg.address;

  // --- item 1
  const item1 = {
    item: 1,
    claim: "Chain 4663 and testnet 46630 run Cancun opcodes",
    method: "eth_call with a state override that injects probe bytecode (no deploy, no key, no gas); plus block-header Cancun fields.",
    mainnet: await probeChain("mainnet-4663", MAINNET),
    testnet: await probeChain("testnet-46630", TESTNET),
  };
  writeEvidence("item-01-cancun-opcodes.json", item1);

  // --- item 2
  const scaleTokens = ["AAPL", "SPY", "NVDA"];
  const multipliers = {};
  for (const ticker of scaleTokens) {
    const t = cfg.tokens.find((x) => x.ticker === ticker);
    const entry = { address: t.address, decimals: null, uiMultiplier: null, uiMultiplierUi: null, newUIMultiplier: null, totalSupply: null, tokenPaused: null, errors: [] };
    try { entry.decimals = (await readUint(MAINNET, t.address, SEL.decimals))?.toString(); } catch (e) { entry.errors.push(`decimals: ${e.message}`); }
    try {
      const m = await readUint(MAINNET, t.address, SEL.uiMultiplier);
      entry.uiMultiplier = m?.toString();
      entry.uiMultiplierUi = m === null ? null : Number(m) / 1e18;
    } catch (e) { entry.errors.push(`uiMultiplier: ${e.message}`); }
    try { entry.newUIMultiplier = (await readUint(MAINNET, t.address, SEL.newUIMultiplier))?.toString(); } catch (e) { entry.errors.push(`newUIMultiplier: ${e.message}`); }
    try { entry.totalSupply = (await readUint(MAINNET, t.address, SEL.totalSupply))?.toString(); } catch (e) { entry.errors.push(`totalSupply: ${e.message}`); }
    try {
      const hex = await readHex(MAINNET, t.address, SEL.tokenPaused);
      if (hex && hex !== "0x") entry.tokenPaused = decodeAbiParameters(parseAbiParameters("bool"), hex)[0];
    } catch (e) { entry.errors.push(`tokenPaused: ${e.message}`); }
    multipliers[ticker] = entry;
  }
  // balanceOf vs balanceOfUI on one holder of AAPL, if a log-capable RPC allows finding one.
  const holderCheck = { note: "balanceOf vs balanceOfUI on one AAPL holder (Plan item 2 method)", holder: null, balanceOf: null, balanceOfUI: null, ratio: null, errors: [] };
  try {
    const latestHex = await rpc(MAINNET, "eth_blockNumber");
    const latest = BigInt(latestHex);
    const from = latest - 2000n > 0n ? latest - 2000n : 0n;
    const logs = await rpc(MAINNET, "eth_getLogs", [{ address: aapl, topics: [TRANSFER_TOPIC], fromBlock: toHex(from), toBlock: "latest" }]);
    if (Array.isArray(logs) && logs.length > 0) {
      const to = "0x" + logs[logs.length - 1].topics[2].slice(26);
      holderCheck.holder = to;
      const balData = "0x70a08231" + to.slice(2).padStart(64, "0");
      try { holderCheck.balanceOf = (BigInt(await rpc(MAINNET, "eth_call", [{ to: aapl, data: balData }, "latest"]))).toString(); } catch (e) { holderCheck.errors.push(`balanceOf: ${e.message}`); }
      try { holderCheck.balanceOfUI = (BigInt(await readHex(MAINNET, aapl, SEL.balanceOfUI + to.slice(2).padStart(64, "0")))).toString(); } catch (e) { holderCheck.errors.push(`balanceOfUI: ${e.message}`); }
      if (holderCheck.balanceOf && holderCheck.balanceOfUI && multipliers.AAPL.uiMultiplier) {
        const b = BigInt(holderCheck.balanceOf);
        const bUI = BigInt(holderCheck.balanceOfUI);
        const mult = BigInt(multipliers.AAPL.uiMultiplier);
        holderCheck.ratio = Number(bUI) / Number(b);
        holderCheck.uiMultiplier = multipliers.AAPL.uiMultiplierUi;
        holderCheck.expectedUI = ((b * mult) / 10n ** 18n).toString();
        holderCheck.formulaMatches = (b * mult) / 10n ** 18n === bUI;
      }
    } else {
      holderCheck.errors.push("getLogs returned no Transfer logs in range (log-capable RPC may be limited)");
    }
  } catch (e) {
    holderCheck.errors.push(`getLogs: ${e.message}`);
  }
  const item2 = {
    item: 2,
    claim: "uiMultiplier scale is 1e18 (1e18 = 1 share per token)",
    method: "read decimals(), uiMultiplier(), probe balanceOfUI(), compare balanceOf vs balanceOfUI on a real holder",
    impliedScale: Object.values(multipliers).some((e) => e.uiMultiplierUi !== null && e.uiMultiplierUi > 0.5 && e.uiMultiplierUi < 100)
      ? "consistent with 1e18 (values near 1.0 raw = a share multiplier)"
      : "INCONCLUSIVE",
    tokens: multipliers,
    holderCheck,
    selectors: { uiMultiplier: SEL.uiMultiplier, newUIMultiplier: SEL.newUIMultiplier, tokenPaused: SEL.tokenPaused, balanceOfUI: SEL.balanceOfUI, totalSupplyUI: SEL.totalSupplyUI },
  };
  writeEvidence("item-02-uimultiplier-scale.json", item2);

  // --- item 3
  const item3 = {
    item: 3,
    claim: "EIP-712 permit domain for the stock token and EIP-3009 domain for USDG (name, version, 3009 typehash)",
    method: "eip712Domain()/DOMAIN_SEPARATOR() on the AAPL proxy and USDG; recompute the domain separator and compare; probe 3009 typehash getters",
    computedTypehashes: {
      EIP712Domain: EIP712_DOMAIN_TYPEHASH,
      Permit: PERMIT_TYPEHASH,
      TransferWithAuthorization: TWA_TYPEHASH,
      ReceiveWithAuthorization: RWA_TYPEHASH,
    },
    stockTokenAAPL: await readDomain("stockToken AAPL", MAINNET, aapl, 4663),
    usdg: await readDomain("USDG", MAINNET, usdg, 4663),
    usdgTypehashGetters: [
      await probeTypehash("USDG TRANSFER_WITH_AUTHORIZATION_TYPEHASH", MAINNET, usdg, SEL.transferWithAuthTypehash, TWA_TYPEHASH),
      await probeTypehash("USDG RECEIVE_WITH_AUTHORIZATION_TYPEHASH", MAINNET, usdg, SEL.receiveWithAuthTypehash, RWA_TYPEHASH),
    ],
  };
  writeEvidence("item-03-eip712-domains.json", item3);

  // --- item 4
  const safeAndFriends = {
    permit2: cfg.contracts.permit2.address,
    multicall3: cfg.contracts.multicall3.address,
    weth: cfg.contracts.weth.address,
    safeSingleton_v1_4_1: "0x41675C099F32341bf84BFc5382aF534df5C7461a",
    safeSingleton_v1_3_0: "0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552",
    safeL2Singleton_v1_3_0: "0x3E5c63644E683549055b9Be8653de26E0B4CD36E",
    safeProxyFactory_v1_3_0: "0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2",
    safeProxyFactory_v1_4_1: "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67",
    safeSingletonFactory_deterministic: "0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7",
    arachnid_create2_deployer: "0x4e59b44847b379578588920cA78FbF26c0B4956C",
    stockToken_beacon: cfg.stockToken.beacon,
    stockToken_implementation: cfg.stockToken.implementation,
  };
  const item4 = { item: 4, claim: "Safe and CREATE2 deployer (and Permit2/Multicall3/WETH) exist on chain 4663", results: [] };
  for (const [label, address] of Object.entries(safeAndFriends)) {
    try {
      item4.results.push({ label, ...(await hasCode(MAINNET, address)) });
    } catch (e) {
      item4.results.push({ label, address, error: e.message });
    }
  }
  try {
    const impl = "0x" + (await readHex(MAINNET, cfg.stockToken.beacon, SEL.implementation)).slice(-40);
    item4.beaconImplementation = { address: impl, matchesConfig: impl.toLowerCase() === cfg.stockToken.implementation.toLowerCase() };
  } catch (e) {
    item4.beaconImplementation = { error: e.message };
  }
  writeEvidence("item-04-safe-create2.json", item4);

  // --- item 5
  const item5 = { item: 5, claim: "Testnet RPC 46630 is reachable and has gas", method: "eth_chainId, eth_gasPrice, eth_blockNumber on both chains" };
  for (const [label, url] of [["mainnet-4663", MAINNET], ["testnet-46630", TESTNET]]) {
    const cid = await safeRpc(url, "eth_chainId");
    const gas = await safeRpc(url, "eth_gasPrice");
    const blk = await safeRpc(url, "eth_blockNumber");
    item5[label] = {
      chainIdHex: cid.ok ? cid.result : null,
      chainIdDec: cid.ok ? BigInt(cid.result).toString() : null,
      gasPriceWei: gas.ok ? BigInt(gas.result).toString() : null,
      gasPriceGwei: gas.ok ? Number(BigInt(gas.result)) / 1e9 : null,
      blockNumber: blk.ok ? BigInt(blk.result).toString() : null,
      errors: [cid, gas, blk].filter((r) => !r.ok).map((r) => r.error),
    };
  }
  writeEvidence("item-05-testnet-rpc.json", item5);

  out.items = { item1, item2, item3, item4, item5 };
  writeEvidence("step2-summary.json", out);

  // console summary
  const line = (s) => console.log(s);
  line("== item 1: Cancun opcodes ==");
  for (const k of ["mainnet", "testnet"]) {
    const c = item1[k];
    line(`  ${c.chain}: chainId ${c.chainIdHex}, override method ${c.stateOverrideMethod}`);
    line(`    ${JSON.stringify(Object.fromEntries(Object.entries(c.probes).map(([n, r]) => [n, r.supported ? "OK" : "FAIL"])))}`);
    line(`    block blob fields: blobGasUsed=${c.blockHeader?.blobGasUsed}, excessBlobGas=${c.blockHeader?.excessBlobGas}, parentBeaconBlockRoot=${c.blockHeader?.parentBeaconBlockRoot}`);
  }
  line("== item 2: uiMultiplier scale ==");
  for (const [t, e] of Object.entries(item2.tokens)) line(`  ${t}: decimals=${e.decimals} uiMultiplier=${e.uiMultiplier} (${e.uiMultiplierUi}) paused=${e.tokenPaused}`);
  line(`  holder check: ${JSON.stringify(item2.holderCheck)}`);
  line("== item 3: EIP-712 ==");
  line(`  AAPL: name=${item3.stockTokenAAPL.name} version=${item3.stockTokenAAPL.version} sepMatch=${item3.stockTokenAAPL.separatorMatches}`);
  line(`  USDG: name=${item3.usdg.name} version=${item3.usdg.version} sepMatch=${item3.usdg.separatorMatches}`);
  line(`  USDG typehash getters: ${JSON.stringify(item3.usdgTypehashGetters)}`);
  line("== item 4: Safe/CREATE2 ==");
  for (const r of item4.results) line(`  ${r.label}: ${r.hasCode ? "CODE (" + r.bytes + " bytes)" : "NO CODE"}`);
  line(`  beacon implementation: ${JSON.stringify(item4.beaconImplementation)}`);
  line("== item 5: testnet RPC ==");
  for (const k of ["mainnet-4663", "testnet-46630"]) line(`  ${k}: ${JSON.stringify(item5[k])}`);
  line(`\nEvidence written to evidence/onchain/item-0*.json and evidence/onchain/step2-summary.json`);
}

main().catch((e) => {
  console.error("verify-onchain: FATAL", e);
  process.exit(1);
});
