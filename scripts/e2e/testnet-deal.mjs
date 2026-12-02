// Full on-chain settlement E2E on Robinhood Chain testnet (46630).
// Buyer = testnetDeployer, seller = testnetHouse (both funded with mock tokens by the deploy).
// Signs: EIP-712 Deal (both), EIP-2612 permit (seller), EIP-3009 receiveWithAuthorization (buyer),
// then calls settle() and checks every balance moved exactly as specified.
//
// Usage (VPN on): node scripts/e2e/testnet-deal.mjs
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadEnvFile } from "../deploy/env-loader.mjs";
import { TAOJIA_SETTLEMENT_ABI } from "../../packages/protocol/src/abi.mjs";

const RPC = process.env.TAOJIA_RPC || "https://rpc.testnet.chain.robinhood.com";
const CHAIN_ID = Number(process.env.TAOJIA_CHAIN_ID || 46630);
const chain = {
  id: CHAIN_ID,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
};

const manifest = JSON.parse(readFileSync(process.env.TAOJIA_MANIFEST || "evidence/deploy/testnet-46630-settlement.json", "utf8"));
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const env = loadEnvFile({ filePath: "contracts/.env" });

const settlement = manifest.proxy;
const usdg = manifest.usdgMock;
const stock = manifest.stockMocks.AAPL;
const treasury = env.TAOJIA_TESTNET_TREASURY;

const buyer = privateKeyToAccount(wallets.testnetDeployer.privateKey);
const seller = privateKeyToAccount(wallets.testnetHouse.privateKey);
const pub = createPublicClient({ chain, transport: http() });
const sellerWallet = createWalletClient({ chain, transport: http(), account: seller });
const buyerWallet = createWalletClient({ chain, transport: http(), account: buyer });
const senderWallet = buyerWallet; // anyone may submit settle()

const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function name() view returns (string)",
  "function nonces(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
]);
const settlementAbi = parseAbi([
  "function used(bytes32) view returns (bool)",
]);

const DEAL_TYPES = {
  Deal: [
    { name: "dealId", type: "bytes32" },
    { name: "buyer", type: "address" },
    { name: "seller", type: "address" },
    { name: "stockToken", type: "address" },
    { name: "rawAmount", type: "uint256" },
    { name: "multiplier", type: "uint256" },
    { name: "priceUsdg", type: "uint256" },
    { name: "usdgAmount", type: "uint256" },
    { name: "feeBpsEach", type: "uint16" },
    { name: "deadline", type: "uint64" },
  ],
};

function splitSig(sig) {
  const r = `0x${sig.slice(2, 66)}`;
  const s = `0x${sig.slice(66, 130)}`;
  const v = Number.parseInt(sig.slice(130, 132), 16);
  return { v, r, s };
}

const bal = (token, account) => pub.readContract({ address: token, abi: erc20, functionName: "balanceOf", args: [account] });

const now = BigInt(Math.floor(Date.now() / 1000));
const deadline = now + 600n;
const dealId = `0x${randomBytes(32).toString("hex")}`;
const rawAmount = 10n ** 18n; // 1 share
const multiplier = 10n ** 18n;
const priceUsdg = 100_000_000n; // 100 USDG per share
const usdgAmount = (rawAmount * multiplier * priceUsdg) / 10n ** 36n; // 100 USDG
const feeBpsEach = 15;
const feeEach = (usdgAmount * BigInt(feeBpsEach)) / 10_000n;

const deal = {
  dealId,
  buyer: buyer.address,
  seller: seller.address,
  stockToken: stock,
  rawAmount,
  multiplier,
  priceUsdg,
  usdgAmount,
  feeBpsEach,
  deadline,
};

const stockName = await pub.readContract({ address: stock, abi: erc20, functionName: "name" });
const usdgName = await pub.readContract({ address: usdg, abi: erc20, functionName: "name" });
const stockNonce = await pub.readContract({ address: stock, abi: erc20, functionName: "nonces", args: [seller.address] });

const dealDomain = { name: "TaojiaSettlement", version: "1", chainId: CHAIN_ID, verifyingContract: settlement };
const sigBuyer = await buyer.signTypedData({ domain: dealDomain, types: DEAL_TYPES, primaryType: "Deal", message: deal });
const sigSeller = await seller.signTypedData({ domain: dealDomain, types: DEAL_TYPES, primaryType: "Deal", message: deal });

const permitSig = await seller.signTypedData({
  domain: { name: stockName, version: "1", chainId: CHAIN_ID, verifyingContract: stock },
  types: { Permit: [
    { name: "owner", type: "address" },
    { name: "spender", type: "address" },
    { name: "value", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ] },
  primaryType: "Permit",
  message: { owner: seller.address, spender: settlement, value: rawAmount, nonce: stockNonce, deadline },
});

const authNonce = `0x${randomBytes(32).toString("hex")}`;
const authSig = await buyer.signTypedData({
  domain: { name: usdgName, version: "1", chainId: CHAIN_ID, verifyingContract: usdg },
  types: { ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ] },
  primaryType: "ReceiveWithAuthorization",
  message: { from: buyer.address, to: settlement, value: usdgAmount + feeEach, validAfter: 0n, validBefore: deadline, nonce: authNonce },
});

const permit = splitSig(permitSig);
const auth = splitSig(authSig);

const before = {
  buyerUsdg: await bal(usdg, buyer.address),
  sellerUsdg: await bal(usdg, seller.address),
  treasuryUsdg: await bal(usdg, treasury),
  buyerStock: await bal(stock, buyer.address),
  sellerStock: await bal(stock, seller.address),
  contractUsdg: await bal(usdg, settlement),
  contractStock: await bal(stock, settlement),
};
console.log("deal", dealId, "usdgAmount", usdgAmount.toString(), "feeEach", feeEach.toString());
console.log("buyer", buyer.address, "seller", seller.address);

const hash = await senderWallet.writeContract({
  address: settlement,
  abi: TAOJIA_SETTLEMENT_ABI,
  functionName: "settle",
  args: [deal, sigBuyer, sigSeller, { deadline, ...permit }, { validAfter: 0n, validBefore: deadline, nonce: authNonce, ...auth }],
});
console.log("sent", hash);
const rc = await pub.waitForTransactionReceipt({ hash });
console.log("status", rc.status, "gasUsed", rc.gasUsed?.toString());
if (rc.status !== "success") process.exit(1);

const after = {
  buyerUsdg: await bal(usdg, buyer.address),
  sellerUsdg: await bal(usdg, seller.address),
  treasuryUsdg: await bal(usdg, treasury),
  buyerStock: await bal(stock, buyer.address),
  sellerStock: await bal(stock, seller.address),
  contractUsdg: await bal(usdg, settlement),
  contractStock: await bal(stock, settlement),
};

const rows = [
  ["buyer USDG  (-(usdg+fee))", before.buyerUsdg, after.buyerUsdg, -(usdgAmount + feeEach)],
  ["seller USDG (+(usdg-fee))", before.sellerUsdg, after.sellerUsdg, usdgAmount - feeEach],
  ["treasury USDG (+2*fee)", before.treasuryUsdg, after.treasuryUsdg, 2n * feeEach],
  ["buyer stock (+raw)", before.buyerStock, after.buyerStock, rawAmount],
  ["seller stock (-raw)", before.sellerStock, after.sellerStock, -rawAmount],
  ["contract USDG (0)", before.contractUsdg, after.contractUsdg, 0n],
  ["contract stock (0)", before.contractStock, after.contractStock, 0n],
];
let ok = true;
console.log("\n| item | delta | expected | ok |");
console.log("|---|---|---|---|");
for (const [label, b, a, expected] of rows) {
  const delta = a - b;
  const good = delta === expected;
  if (!good) ok = false;
  console.log(`| ${label} | ${delta} | ${expected} | ${good ? "yes" : "NO"} |`);
}
console.log(`\nRESULT: ${ok ? "E2E SETTLE OK" : "MISMATCH"}`);
if (!ok) process.exit(1);