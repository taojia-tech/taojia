// Plan item 11: prove UUPS upgrades work on Robinhood Chain testnet (chain 46630).
// Deploys TaojiaSettlementV2, upgrades the live proxy, checks state is intact and the
// new function works, then rolls the proxy back to the original implementation.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = "https://rpc.testnet.chain.robinhood.com";
const CHAIN_ID = 46630;
const chain = { id: CHAIN_ID, name: "Robinhood Chain Testnet", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const manifest = JSON.parse(readFileSync("evidence/deploy/testnet-46630-settlement.json", "utf8"));
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const account = privateKeyToAccount(wallets.testnetDeployer.privateKey);
const pub = createPublicClient({ chain, transport: http() });
const wallet = createWalletClient({ chain, transport: http(), account });

const PROXY = manifest.proxy;
const ORIGINAL_IMPL = manifest.implementation;
const ERC1967_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

const proxyAbi = parseAbi([
  "function upgradeToAndCall(address newImplementation, bytes data) payable",
  "function upgradeTo(address newImplementation) payable",
  "function admin() view returns (address)",
  "function treasury() view returns (address)",
  "function usdg() view returns (address)",
  "function allowedToken(address) view returns (bool)",
  "function version() pure returns (uint256)",
  "function newField() view returns (uint256)",
  "function setNewField(uint256 v)",
]);

const slotAddress = async () => {
  const raw = await pub.getStorageAt({ address: PROXY, slot: ERC1967_SLOT });
  return `0x${raw.slice(26)}`;
};

const art = JSON.parse(readFileSync("contracts/out/TaojiaSettlementV2.sol/TaojiaSettlementV2.json", "utf8"));
const bytecode = art.bytecode?.object ?? art.bytecode;

const before = {
  impl: await slotAddress(),
  admin: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "admin" }),
  treasury: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "treasury" }),
  usdg: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "usdg" }),
  allowedAAPL: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "allowedToken", args: [manifest.stockMocks.AAPL] }),
};

console.log("deploying V2 implementation...");
const v2Hash = await wallet.deployContract({ abi: proxyAbi, bytecode, args: [] });
const v2Receipt = await pub.waitForTransactionReceipt({ hash: v2Hash });
const v2Impl = v2Receipt.contractAddress;
console.log("V2 impl:", v2Impl);

console.log("upgrading proxy...");
const upHash = await wallet.writeContract({ address: PROXY, abi: proxyAbi, functionName: "upgradeToAndCall", args: [v2Impl, "0x"] });
const upReceipt = await pub.waitForTransactionReceipt({ hash: upHash });
console.log("upgrade status:", upReceipt.status);

const after = {
  impl: await slotAddress(),
  admin: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "admin" }),
  treasury: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "treasury" }),
  usdg: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "usdg" }),
  allowedAAPL: await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "allowedToken", args: [manifest.stockMocks.AAPL] }),
};
const version = await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "version" });
const setHash = await wallet.writeContract({ address: PROXY, abi: proxyAbi, functionName: "setNewField", args: [42n] });
await pub.waitForTransactionReceipt({ hash: setHash });
const newField = await pub.readContract({ address: PROXY, abi: proxyAbi, functionName: "newField" });

// Roll back to the original implementation so the recorded deployment stays as-is.
console.log("rolling back to original implementation...");
const rbHash = await wallet.writeContract({ address: PROXY, abi: proxyAbi, functionName: "upgradeTo", args: [ORIGINAL_IMPL] });
await pub.waitForTransactionReceipt({ hash: rbHash });
const finalImpl = await slotAddress();

const checks = {
  implChangedToV2: after.impl.toLowerCase() === v2Impl.toLowerCase(),
  stateKept: after.admin === before.admin && after.treasury === before.treasury && after.usdg === before.usdg && after.allowedAAPL === before.allowedAAPL,
  versionIs2: version === 2n,
  newFieldSet: newField === 42n,
  rolledBack: finalImpl.toLowerCase() === ORIGINAL_IMPL.toLowerCase(),
};
const ok = Object.values(checks).every(Boolean);
mkdirSync("evidence", { recursive: true });
writeFileSync("evidence/onchain/item-11-uups-upgrade.json", JSON.stringify({ chainId: CHAIN_ID, proxy: PROXY, originalImpl: ORIGINAL_IMPL, v2Impl, upgradeTx: upHash, rollbackTx: rbHash, before, after, version: version.toString(), newField: newField.toString(), checks, result: ok ? "OK" : "FAIL", checkedAt: new Date().toISOString() }, null, 2));
console.log(JSON.stringify(checks, null, 2));
console.log("RESULT:", ok ? "UUPS UPGRADE OK" : "FAIL");
if (!ok) process.exit(1);