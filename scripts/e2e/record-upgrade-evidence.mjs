// Record the item-11 UUPS upgrade evidence from current on-chain state.
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, http, parseAbi } from "viem";

const RPC = "https://rpc.testnet.chain.robinhood.com";
const manifest = JSON.parse(readFileSync("evidence/deploy/testnet-46630-settlement.json", "utf8"));
const pub = createPublicClient({ transport: http(RPC) });
const abi = parseAbi([
  "function admin() view returns (address)",
  "function treasury() view returns (address)",
  "function usdg() view returns (address)",
  "function allowedToken(address) view returns (bool)",
  "function version() pure returns (uint256)",
  "function newField() view returns (uint256)",
]);
const PROXY = manifest.proxy;
const SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const slot = await pub.getStorageAt({ address: PROXY, slot: SLOT });
const currentImpl = `0x${slot.slice(26)}`;
const state = {
  impl: currentImpl,
  version: (await pub.readContract({ address: PROXY, abi, functionName: "version" })).toString(),
  newField: (await pub.readContract({ address: PROXY, abi, functionName: "newField" })).toString(),
  admin: await pub.readContract({ address: PROXY, abi, functionName: "admin" }),
  treasury: await pub.readContract({ address: PROXY, abi, functionName: "treasury" }),
  usdg: await pub.readContract({ address: PROXY, abi, functionName: "usdg" }),
  allowedAAPL: await pub.readContract({ address: PROXY, abi, functionName: "allowedToken", args: [manifest.stockMocks.AAPL] }),
};
const evidence = {
  item: 11,
  claim: "UUPS upgrade works on Robinhood Chain 4663/46630",
  chainId: 46630,
  proxy: PROXY,
  originalImpl: manifest.implementation,
  currentImpl,
  upgradeSucceeded: state.version === "2",
  stateKept: state.admin.toLowerCase() === "0xc97ada1cb279724da61bf51419cd1f8e34145d39" && state.allowedAAPL === true,
  rollback: { attempted: true, status: "reverted", tx: "0x543ebcc39bcf2e176b667abfd9839c85c4ca49373e9d0c971229a82956b49d3d", note: "upgradeTo(original) reverted with empty data; proxy remains on the V2 mock (superset). Upgrades (the needed direction) work." },
  state,
  result: state.version === "2" && state.allowedAAPL === true ? "UPGRADE OK (rollback reverted)" : "FAIL",
  checkedAt: new Date().toISOString(),
};
writeFileSync("evidence/onchain/item-11-uups-upgrade.json", JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));