// Two brand-new users trading with EACH OTHER on the LIVE testnet: fresh wallets -> gas ->
// open mint -> SIWE -> two mandates -> agent vs agent -> both sign -> buyer sends settle().
//
// Usage: node scripts/e2e/pair-solo.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createPublicClient, createWalletClient, formatEther, http, parseAbi, parseEther, parseSignature } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { TAOJIA_SETTLEMENT_ABI } from "../../packages/protocol/src/abi.mjs";
import { DEAL_TYPES } from "../../packages/protocol/src/deal.mjs";

const API = process.env.TAOJIA_API || "https://api-testnet.taojia.asifaq.com";
const config = JSON.parse(readFileSync("config/chain.json", "utf8"));
const RPC = process.env.TAOJIA_RPC || config.chain.rpcUrl;
const CHAIN_ID = config.chain.chainId;
const SETTLEMENT = config.contracts.settlement.proxy;
const USDG = config.contracts.usdg.address;
const TICKER = "SPY";
const stockOf = (ticker) => config.tokens.find((t) => t.ticker === ticker).address;
const chain = { id: CHAIN_ID, name: "Robinhood Chain Testnet", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const transport = () => http(undefined, { retryCount: 6, retryDelay: 1000, timeout: 30_000 });
const pub = createPublicClient({ chain, transport: transport() });
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const funder = createWalletClient({ chain, transport: transport(), account: privateKeyToAccount(wallets.testnetDeployer.privateKey) });
const abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function name() view returns (string)",
  "function nonces(address) view returns (uint256)",
  "function mint(address to, uint256 amount)",
]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bal = (token, owner) => pub.readContract({ address: token, abi, functionName: "balanceOf", args: [owner] });

async function mined(hash) {
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`transaction reverted: ${hash}`);
  return receipt;
}

// This network drops some connections. Only connect timeouts are retried: nothing was sent.
async function fetchRetry(url, init) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (attempt >= 20 || error?.cause?.code !== "UND_ERR_CONNECT_TIMEOUT") throw error;
      await sleep(2000);
    }
  }
}

function session() {
  let cookie = "";
  return async function api(path, body) {
    const res = await fetchRetry(`${API}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(json)}`);
    const set = res.headers.getSetCookie?.() ?? [];
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    return json;
  };
}

const STOCK = stockOf(TICKER);
const QTY = 100000000000000000n; // 0.1 share

async function newUser(label, mintToken, mintAmount) {
  const account = privateKeyToAccount(generatePrivateKey());
  const wallet = createWalletClient({ chain, transport: transport(), account });
  await mined(await funder.sendTransaction({ to: account.address, value: parseEther("0.00005") }));
  await mined(await wallet.writeContract({ address: mintToken, abi, functionName: "mint", args: [account.address, mintAmount] }));
  const api = session();
  const { nonce } = await api("/auth/nonce", { address: account.address });
  const message = [
    `${new URL(API).host} wants you to sign in with your Ethereum account:`, account.address, "",
    "Sign in to Taojia testnet.", "",
    `URI: ${API}`, "Version: 1", `Chain ID: ${CHAIN_ID}`, `Nonce: ${nonce}`, `Issued At: ${new Date().toISOString()}`,
  ].join("\n");
  await api("/auth/verify", { message, signature: await account.signMessage({ message }) });
  console.log(label, account.address);
  return { account, wallet, api };
}

const seller = await newUser("seller", STOCK, 10n ** 19n);
const buyer = await newUser("buyer ", USDG, 1_000_000_000n);
const ref = Number((await seller.api("/tokens")).tokens.find((t) => t.ticker === TICKER).priceUsdg);
const mandate = (side, reserve) => ({
  ticker: TICKER, side, qty_raw: String(QTY), reserve_usdg: reserve.toFixed(2), target_price: ref.toFixed(2),
  min_fill_pct: 100, expires_at: Math.floor(Date.now() / 1000) + 900,
});
// The seller asks above what the house desk would pay, so the order waits for a real buyer.
const first = await seller.api("/mandates", mandate("seller", ref * 1.002));
if (first.matched) throw new Error("seller was matched before the buyer arrived (leftover order in the book)");
const second = await buyer.api("/mandates", mandate("buyer", ref * 1.012));
const id = second.negotiationId;
if (!id) throw new Error(`no match: ${JSON.stringify(second)}`);

let view;
for (let i = 0; i < 70; i += 1) {
  view = await buyer.api(`/negotiations/${id}`);
  if (view.negotiation.status !== "active") break;
  await sleep(5000);
}
for (const o of view.offers) console.log(`  #${o.turn} ${o.side} ${o.action} ${o.price ?? "-"} [${o.source}/${o.reason}]`);
const dealId = view.negotiation.dealId;
if (view.negotiation.status !== "awaiting_signatures" || !dealId) throw new Error(`no deal (${view.negotiation.status} ${view.negotiation.endedReason})`);
if (view.negotiation.buyer.toLowerCase() !== buyer.account.address.toLowerCase() || view.negotiation.seller.toLowerCase() !== seller.account.address.toLowerCase()) {
  throw new Error("matched with someone else");
}

const pkg = (await buyer.api(`/deals/${dealId}`)).settlePackage;
const deal = { ...pkg.message };
for (const k of ["rawAmount", "multiplier", "priceUsdg", "usdgAmount", "deadline"]) deal[k] = BigInt(deal[k]);
const fee = (deal.usdgAmount * BigInt(deal.feeBpsEach)) / 10_000n;
const sign = (user) => user.account.signTypedData({ domain: pkg.domain, types: DEAL_TYPES, primaryType: "Deal", message: deal });
const split = (hex) => { const s = parseSignature(hex); return { v: Number(s.v), r: s.r, s: s.s }; };

const authNonce = `0x${randomBytes(32).toString("hex")}`;
const auth = split(await buyer.account.signTypedData({
  domain: { name: "Global Dollar", version: "1", chainId: CHAIN_ID, verifyingContract: USDG },
  types: { ReceiveWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ] },
  primaryType: "ReceiveWithAuthorization",
  message: { from: buyer.account.address, to: SETTLEMENT, value: deal.usdgAmount + fee, validAfter: 0n, validBefore: deal.deadline, nonce: authNonce },
}));
const [name, permitNonce] = await Promise.all([
  pub.readContract({ address: STOCK, abi, functionName: "name" }),
  pub.readContract({ address: STOCK, abi, functionName: "nonces", args: [seller.account.address] }),
]);
const permit = split(await seller.account.signTypedData({
  domain: { name, version: "1", chainId: CHAIN_ID, verifyingContract: STOCK },
  types: { Permit: [
    { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
    { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
  ] },
  primaryType: "Permit",
  message: { owner: seller.account.address, spender: SETTLEMENT, value: deal.rawAmount, nonce: permitNonce, deadline: deal.deadline },
}));
await seller.api(`/negotiations/${id}/sign`, { role: "seller", deal_signature: await sign(seller), payment: { kind: "permit", value: { deadline: String(deal.deadline), ...permit } } });
await buyer.api(`/negotiations/${id}/sign`, { role: "buyer", deal_signature: await sign(buyer), payment: { kind: "eip3009", value: { validAfter: "0", validBefore: String(deal.deadline), nonce: authNonce, ...auth } } });

const ready = (await buyer.api(`/deals/${dealId}`)).settlePackage;
if (!ready.ready) throw new Error(`package not ready: ${ready.missing}`);
const before = { usdg: await bal(USDG, seller.account.address), stock: await bal(STOCK, buyer.account.address) };
const p = ready.payments.seller.value;
const a = ready.payments.buyer.value;
const hash = await buyer.wallet.writeContract({
  address: SETTLEMENT, abi: TAOJIA_SETTLEMENT_ABI, functionName: "settle",
  args: [deal, ready.signatures.buyer, ready.signatures.seller,
    { deadline: BigInt(p.deadline), v: p.v, r: p.r, s: p.s },
    { validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce, v: a.v, r: a.r, s: a.s }],
});
const receipt = await mined(hash);
const sellerGot = (await bal(USDG, seller.account.address)) - before.usdg;
const buyerGot = (await bal(STOCK, buyer.account.address)) - before.stock;
if (sellerGot !== deal.usdgAmount - fee || buyerGot !== deal.rawAmount) throw new Error(`balance mismatch ${sellerGot} ${buyerGot}`);
let indexed = false;
for (let i = 0; i < 36 && !indexed; i += 1) {
  indexed = (await buyer.api(`/deals/${dealId}`)).status === "settled";
  if (!indexed) await sleep(5000);
}
if (!indexed) throw new Error("indexer did not mark the deal settled");
mkdirSync("evidence/e2e", { recursive: true });
writeFileSync(`evidence/e2e/pair-solo-${CHAIN_ID}.json`, JSON.stringify({ checkedAt: new Date().toISOString(), negotiationId: id, dealId, txHash: hash, gasUsed: String(receipt.gasUsed), ticker: TICKER, offers: view.offers.length, indexed }, null, 2));
console.log(`PASS user to user: ${hash} gas ${receipt.gasUsed}`);
