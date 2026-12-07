// Full testnet flow through the LIVE worker: SIWE (2 wallets) -> 2 mandates -> agent
// negotiation (DO) -> EIP-712 signatures -> on-chain settle() -> balance checks.
//
// Usage (VPN on): node scripts/e2e/testnet-negotiation.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { TAOJIA_SETTLEMENT_ABI } from "../../packages/protocol/src/abi.mjs";
import { DEAL_TYPES } from "../../packages/protocol/src/deal.mjs";
import { loadEnvFile } from "../deploy/env-loader.mjs";

const API = process.env.TAOJIA_API || "https://api-testnet.taojia.asifaq.com";
const API_HOST = new URL(API).host;
const RPC = process.env.TAOJIA_RPC || "https://rpc.testnet.chain.robinhood.com";
const CHAIN_ID = Number(process.env.TAOJIA_CHAIN_ID || 46630);
const chain = { id: CHAIN_ID, name: "Robinhood Chain Testnet", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http() });

const manifest = JSON.parse(readFileSync(process.env.TAOJIA_MANIFEST || "evidence/deploy/testnet-46630-settlement.json", "utf8"));
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const env = loadEnvFile({ filePath: "contracts/.env" });
const settlement = manifest.proxy;
const usdg = manifest.usdgMock;
const stock = manifest.stockMocks.AAPL;
const treasury = env.TAOJIA_TESTNET_TREASURY;

const buyer = privateKeyToAccount(wallets.testnetDeployer.privateKey);
// --house: exercise the house agent (seller = HOUSE_PRIVATE_KEY's address).
const houseMode = process.argv.includes("--house");
const seller = privateKeyToAccount((houseMode ? wallets.testnetHouse : wallets.testnetSeller).privateKey);
const QTY_RAW = houseMode ? "200000000000000000" : "1000000000000000000"; // 0.2 vs 1 share
const BUYER_RESERVE = houseMode ? "360" : "355";
const SELLER_RESERVE = houseMode ? "351" : "350";

const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function name() view returns (string)",
  "function nonces(address) view returns (uint256)",
]);
const mintAbi = parseAbi(["function mint(address to, uint256 amount)"]);

async function api(path, { method = "GET", body, cookie } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: res.status, json, text, res };
}

async function siweLogin(account) {
  const nonceRes = await api("/auth/nonce", { method: "POST", body: { address: account.address } });
  if (!nonceRes.json?.nonce) throw new Error(`nonce failed: ${nonceRes.status} ${nonceRes.text.slice(0, 200)}`);
  const now = new Date();
  const message = [
    `${API_HOST} wants you to sign in with your Ethereum account:`,
    account.address,
    "",
    "Masuk ke Taojia. Tanda tangan ini hanya membuktikan kepemilikan wallet.",
    "",
    `URI: ${API}`,
    "Version: 1",
    `Chain ID: ${CHAIN_ID}`,
    `Nonce: ${nonceRes.json.nonce}`,
    `Issued At: ${now.toISOString()}`,
  ].join("\n");
  const signature = await account.signMessage({ message });
  const verifyRes = await api("/auth/verify", { method: "POST", body: { message, signature } });
  if (verifyRes.status !== 200) throw new Error(`verify failed: ${verifyRes.status} ${verifyRes.text.slice(0, 300)}`);
  const setCookie = verifyRes.res.headers.getSetCookie?.() ?? [verifyRes.res.headers.get("set-cookie") ?? ""];
  const raw = setCookie.map((c) => c.split(";")[0]).filter(Boolean).join("; ");
  if (!raw) throw new Error("no session cookie returned");
  return raw;
}

function splitSig(sig) {
  return { r: `0x${sig.slice(2, 66)}`, s: `0x${sig.slice(66, 130)}`, v: Number.parseInt(sig.slice(130, 132), 16) };
}
const bal = (token, account) => pub.readContract({ address: token, abi: erc20, functionName: "balanceOf", args: [account] });

// 1. login both parties
console.log("SIWE login buyer + seller...");
const buyerCookie = await siweLogin(buyer);
const sellerCookie = await siweLogin(seller);
console.log("  logged in");

// Clean up any leftover open/negotiating mandates so the free-tier cap does not block us.
async function cleanup(cookie) {
  const r = await api("/mandates", { cookie });
  for (const m of r.json?.mandates ?? []) {
    if (m.status === "open" || m.status === "negotiating") {
      await api(`/mandates/${m.id}`, { method: "DELETE", cookie });
    }
  }
}
await cleanup(buyerCookie);
await cleanup(sellerCookie);

// Fund the seller with the mock stock if needed (deployer can mint the test token).
const sellerStockBal = await pub.readContract({ address: stock, abi: erc20, functionName: "balanceOf", args: [seller.address] });
if (sellerStockBal < 10n ** 18n) {
  const funder = createWalletClient({ chain, transport: http(), account: buyer });
  const mintHash = await funder.writeContract({ address: stock, abi: mintAbi, functionName: "mint", args: [seller.address, 1000n * 10n ** 18n] });
  await pub.waitForTransactionReceipt({ hash: mintHash });
  console.log("  funded seller with 1000 tAAPL:", mintHash);
}

// 2. mandates (seller first, then buyer triggers matching)
const create = (cookie, side, reserve, target) =>
  api("/mandates", { method: "POST", cookie, body: {
    ticker: "AAPL", side, qty_raw: QTY_RAW, reserve_usdg: reserve, target_price: target,
    min_fill_pct: 50, attest_non_us: true,
  } });
const sellerM = await create(sellerCookie, "seller", SELLER_RESERVE, "352");
if (sellerM.status !== 200) throw new Error(`seller mandate: ${sellerM.status} ${sellerM.text.slice(0, 300)}`);
const buyerM = await create(buyerCookie, "buyer", BUYER_RESERVE, "353");
if (buyerM.status !== 200) throw new Error(`buyer mandate: ${buyerM.status} ${buyerM.text.slice(0, 300)}`);
const negotiationId = buyerM.json?.negotiationId;
console.log("mandates:", sellerM.json?.mandate?.id, buyerM.json?.mandate?.id, "matched:", buyerM.json?.matched, "negotiation:", negotiationId);
if (!negotiationId) throw new Error("no negotiation created (matching failed)");

// 3. wait for the agent negotiation
console.log("waiting for agent negotiation...");
let negotiation = null;
const start = Date.now();
while (Date.now() - start < 6 * 60_000) {
  const r = await api(`/negotiations/${negotiationId}`, { cookie: buyerCookie });
  if (r.status !== 200) throw new Error(`negotiation poll: ${r.status} ${r.text.slice(0, 300)}`);
  negotiation = r.json.negotiation;
  const offers = r.json.offers ?? [];
  console.log(`  status=${negotiation.status} turn=${negotiation.turn} offers=${offers.length}`);
  if (["awaiting_signatures", "awaiting_settlement", "failed", "cancelled"].includes(negotiation.status)) break;
  await new Promise((res) => setTimeout(res, 5000));
}
if (!negotiation || !["awaiting_signatures", "awaiting_settlement"].includes(negotiation.status)) {
  throw new Error(`negotiation did not reach a deal: ${negotiation?.status} (${negotiation?.endedReason})`);
}
const transcript = (await api(`/negotiations/${negotiationId}`, { cookie: buyerCookie })).json;
console.log(`deal reached: ${negotiation.dealId}`);

// 4. fetch deal struct
const dealRes = await api(`/deals/${negotiation.dealId}`, { cookie: buyerCookie });
if (dealRes.status !== 200) throw new Error(`deal: ${dealRes.status} ${dealRes.text.slice(0, 300)}`);
const s = dealRes.json.deal;
const deal = {
  dealId: s.dealId,
  buyer: s.buyer,
  seller: s.seller,
  stockToken: s.stockToken,
  rawAmount: BigInt(s.rawAmount),
  multiplier: BigInt(s.multiplier),
  priceUsdg: BigInt(s.priceUsdg),
  usdgAmount: BigInt(s.usdgAmount),
  feeBpsEach: s.feeBpsEach,
  deadline: BigInt(s.deadline),
};
const domain = { name: "TaojiaSettlement", version: "1", chainId: CHAIN_ID, verifyingContract: settlement };

// 5. Sign the Deal and the token payment authorizations for both parties.
const buyerSig = await buyer.signTypedData({ domain, types: DEAL_TYPES, primaryType: "Deal", message: deal });
const sellerSig = await seller.signTypedData({ domain, types: DEAL_TYPES, primaryType: "Deal", message: deal });
const feeEach = (deal.usdgAmount * BigInt(deal.feeBpsEach)) / 10_000n;
const stockName = await pub.readContract({ address: stock, abi: erc20, functionName: "name" });
const usdgName = await pub.readContract({ address: usdg, abi: erc20, functionName: "name" });
const stockNonce = await pub.readContract({ address: stock, abi: erc20, functionName: "nonces", args: [seller.address] });

const permitSig = await seller.signTypedData({
  domain: { name: stockName, version: "1", chainId: CHAIN_ID, verifyingContract: stock },
  types: { Permit: [
    { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
    { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
  ] },
  primaryType: "Permit",
  message: { owner: seller.address, spender: settlement, value: deal.rawAmount, nonce: stockNonce, deadline: deal.deadline },
});
const authNonce = `0x${randomBytes(32).toString("hex")}`;
const authSig = await buyer.signTypedData({
  domain: { name: usdgName, version: "1", chainId: CHAIN_ID, verifyingContract: usdg },
  types: { ReceiveWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ] },
  primaryType: "ReceiveWithAuthorization",
  message: { from: buyer.address, to: settlement, value: deal.usdgAmount + feeEach, validAfter: 0n, validBefore: deal.deadline, nonce: authNonce },
});
const { v: permitV, r: permitR, s: permitS } = splitSig(permitSig);
const { v: authV, r: authR, s: authS } = splitSig(authSig);
const signB = await api(`/negotiations/${negotiationId}/sign`, {
  method: "POST",
  cookie: buyerCookie,
  body: {
    role: "buyer",
    deal_signature: buyerSig,
    payment: { kind: "eip3009", value: { validAfter: "0", validBefore: deal.deadline.toString(), nonce: authNonce, v: authV, r: authR, s: authS } },
  },
});
const signS = await api(`/negotiations/${negotiationId}/sign`, {
  method: "POST",
  cookie: sellerCookie,
  body: {
    role: "seller",
    deal_signature: sellerSig,
    payment: { kind: "permit", value: { deadline: deal.deadline.toString(), v: permitV, r: permitR, s: permitS } },
  },
});
console.log("sign buyer:", signB.status, "sign seller:", signS.status);
if (signB.status !== 200 || signS.status !== 200) throw new Error("deal/payment signature submission failed");

if (process.argv.includes("--prepare-ui")) {
  mkdirSync("evidence/e2e", { recursive: true });
  const path = `evidence/e2e/approval-ui-${deal.dealId}.json`;
  writeFileSync(path, JSON.stringify({
    checkedAt: new Date().toISOString(),
    negotiationId,
    dealId: deal.dealId,
    buyer: buyer.address,
    seller: seller.address,
    status: "ready-for-ui-settlement",
  }, null, 2));
  console.log(`READY FOR UI SETTLEMENT: ${deal.dealId}`);
  process.exit(0);
}

// 6. settle on-chain (buyer sends; platform pays no gas)

const before = {
  buyerUsdg: await bal(usdg, buyer.address), sellerUsdg: await bal(usdg, seller.address), treasuryUsdg: await bal(usdg, treasury),
  buyerStock: await bal(stock, buyer.address), sellerStock: await bal(stock, seller.address),
};
const wallet = createWalletClient({ chain, transport: http(), account: buyer });
const hash = await wallet.writeContract({
  address: settlement, abi: TAOJIA_SETTLEMENT_ABI, functionName: "settle",
  args: [deal, buyerSig, sellerSig, { deadline: deal.deadline, v: permitV, r: permitR, s: permitS },
    { validAfter: 0n, validBefore: deal.deadline, nonce: authNonce, v: authV, r: authR, s: authS }],
});
console.log("settle sent:", hash);
const rc = await pub.waitForTransactionReceipt({ hash });
console.log("settle status:", rc.status, "gasUsed:", rc.gasUsed?.toString());
if (rc.status !== "success") throw new Error("settle reverted");

const after = {
  buyerUsdg: await bal(usdg, buyer.address), sellerUsdg: await bal(usdg, seller.address), treasuryUsdg: await bal(usdg, treasury),
  buyerStock: await bal(stock, buyer.address), sellerStock: await bal(stock, seller.address),
};
const rows = [
  ["buyer USDG", before.buyerUsdg, after.buyerUsdg, -(deal.usdgAmount + feeEach)],
  ["seller USDG", before.sellerUsdg, after.sellerUsdg, deal.usdgAmount - feeEach],
  ["treasury USDG", before.treasuryUsdg, after.treasuryUsdg, 2n * feeEach],
  ["buyer stock", before.buyerStock, after.buyerStock, deal.rawAmount],
  ["seller stock", before.sellerStock, after.sellerStock, -deal.rawAmount],
];
let ok = true;
console.log("\n| item | delta | expected | ok |");
console.log("|---|---|---|---|");
for (const [label, b, a, expected] of rows) {
  const delta = a - b;
  if (delta !== expected) ok = false;
  console.log(`| ${label} | ${delta} | ${expected} | ${delta === expected ? "yes" : "NO"} |`);
}
mkdirSync("evidence/e2e", { recursive: true });
writeFileSync(`evidence/e2e/negotiation-${houseMode ? "house" : "human"}-${CHAIN_ID}.json`, JSON.stringify({
  checkedAt: new Date().toISOString(), negotiationId, dealId: deal.dealId, txHash: hash, gasUsed: rc.gasUsed?.toString(),
  status: negotiation.status, offers: transcript.offers, deal: Object.fromEntries(Object.entries(deal).map(([k, v]) => [k, v.toString()])),
  result: ok ? "OK" : "MISMATCH",
}, null, 2));
console.log(`\nRESULT: ${ok ? "NEGOTIATION + SETTLE OK" : "MISMATCH"}`);
if (!ok) process.exit(1);
