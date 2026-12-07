// A brand-new tester alone on the LIVE testnet: fresh wallet -> gas -> open mint (the faucet
// path) -> SIWE -> one mandate -> house desk negotiates -> sign own side -> send settle().
//
// Usage: node scripts/e2e/house-solo.mjs
// The deployer testnet wallet only tops up a little gas for the throwaway wallet.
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
// One ticker per direction keeps the two trades from meeting leftover orders of each other.
const LEGS = [["buyer", "AAPL"], ["seller", "NVDA"]];
const stockOf = (ticker) => config.tokens.find((t) => t.ticker === ticker).address;
const chain = { id: CHAIN_ID, name: "Robinhood Chain Testnet", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const transport = () => http(undefined, { retryCount: 6, retryDelay: 1000, timeout: 30_000 });
const pub = createPublicClient({ chain, transport: transport() });
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const funder = createWalletClient({ chain, transport: transport(), account: privateKeyToAccount(wallets.testnetDeployer.privateKey) });
const user = privateKeyToAccount(generatePrivateKey());
const wallet = createWalletClient({ chain, transport: transport(), account: user });
const abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function name() view returns (string)",
  "function nonces(address) view returns (uint256)",
  "function mint(address to, uint256 amount)",
]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bal = (token) => pub.readContract({ address: token, abi, functionName: "balanceOf", args: [user.address] });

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

let cookie = "";
async function api(path, body) {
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
}

console.log("fresh tester", user.address, "| deployer gas", formatEther(await pub.getBalance({ address: funder.account.address })));
await mined(await funder.sendTransaction({ to: user.address, value: parseEther("0.00005") }));
await mined(await wallet.writeContract({ address: USDG, abi, functionName: "mint", args: [user.address, 1_000_000_000n] }));
for (const [, ticker] of LEGS) await mined(await wallet.writeContract({ address: stockOf(ticker), abi, functionName: "mint", args: [user.address, 10n ** 19n] }));

const { nonce } = await api("/auth/nonce", { address: user.address });
const message = [
  `${new URL(API).host} wants you to sign in with your Ethereum account:`, user.address, "",
  "Sign in to Taojia testnet.", "",
  `URI: ${API}`, "Version: 1", `Chain ID: ${CHAIN_ID}`, `Nonce: ${nonce}`, `Issued At: ${new Date().toISOString()}`,
].join("\n");
await api("/auth/verify", { message, signature: await user.signMessage({ message }) });

async function trade([side, ticker]) {
  const STOCK = stockOf(ticker);
  const tokens = await api("/tokens");
  const ref = Number(tokens.tokens.find((t) => t.ticker === ticker).priceUsdg);
  const reserve = (side === "buyer" ? ref * 1.005 : ref * 0.995).toFixed(2);
  const created = await api("/mandates", {
    ticker, side, qty_raw: "200000000000000000", reserve_usdg: reserve,
    target_price: ref.toFixed(2), min_fill_pct: 50, attest_non_us: true,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  });
  const id = created.negotiationId;
  if (!id) throw new Error(`${side}: house did not match: ${JSON.stringify(created)}`);
  let view;
  for (let i = 0; i < 70; i += 1) {
    view = await api(`/negotiations/${id}`);
    if (view.negotiation.status !== "active") break;
    await sleep(5000);
  }
  for (const o of view.offers) console.log(`  #${o.turn} ${o.side} ${o.action} ${o.price ?? "-"} [${o.source}/${o.reason}]`);
  const dealId = view.negotiation.dealId;
  if (view.negotiation.status !== "awaiting_signatures" || !dealId) throw new Error(`${side}: no deal (${view.negotiation.status} ${view.negotiation.endedReason})`);

  const pkg = (await api(`/deals/${dealId}`)).settlePackage;
  const deal = { ...pkg.message };
  for (const k of ["rawAmount", "multiplier", "priceUsdg", "usdgAmount", "deadline"]) deal[k] = BigInt(deal[k]);
  const fee = (deal.usdgAmount * BigInt(deal.feeBpsEach)) / 10_000n;
  const dealSig = await user.signTypedData({ domain: pkg.domain, types: DEAL_TYPES, primaryType: "Deal", message: deal });

  let payment;
  if (side === "buyer") {
    const authNonce = `0x${randomBytes(32).toString("hex")}`;
    const sig = parseSignature(await user.signTypedData({
      domain: { name: "Global Dollar", version: "1", chainId: CHAIN_ID, verifyingContract: USDG },
      types: { ReceiveWithAuthorization: [
        { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
      ] },
      primaryType: "ReceiveWithAuthorization",
      message: { from: user.address, to: SETTLEMENT, value: deal.usdgAmount + fee, validAfter: 0n, validBefore: deal.deadline, nonce: authNonce },
    }));
    payment = { kind: "eip3009", value: { validAfter: "0", validBefore: String(deal.deadline), nonce: authNonce, v: Number(sig.v), r: sig.r, s: sig.s } };
  } else {
    const [name, permitNonce] = await Promise.all([
      pub.readContract({ address: STOCK, abi, functionName: "name" }),
      pub.readContract({ address: STOCK, abi, functionName: "nonces", args: [user.address] }),
    ]);
    const sig = parseSignature(await user.signTypedData({
      domain: { name, version: "1", chainId: CHAIN_ID, verifyingContract: STOCK },
      types: { Permit: [
        { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
        { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
      ] },
      primaryType: "Permit",
      message: { owner: user.address, spender: SETTLEMENT, value: deal.rawAmount, nonce: permitNonce, deadline: deal.deadline },
    }));
    payment = { kind: "permit", value: { deadline: String(deal.deadline), v: Number(sig.v), r: sig.r, s: sig.s } };
  }
  await api(`/negotiations/${id}/sign`, { role: side, deal_signature: dealSig, payment });

  const ready = (await api(`/deals/${dealId}`)).settlePackage;
  if (!ready.ready) throw new Error(`${side}: package not ready: ${ready.missing}`);
  const buyerSig = ready.signatures.buyer ?? ready.signatures.house;
  const sellerSig = ready.signatures.seller ?? ready.signatures.house;
  const permit = ready.payments.seller.value;
  const auth = ready.payments.buyer.value;
  const before = { usdg: await bal(USDG), stock: await bal(STOCK) };
  const hash = await wallet.writeContract({
    address: SETTLEMENT, abi: TAOJIA_SETTLEMENT_ABI, functionName: "settle",
    args: [deal, buyerSig, sellerSig,
      { deadline: BigInt(permit.deadline), v: permit.v, r: permit.r, s: permit.s },
      { validAfter: BigInt(auth.validAfter), validBefore: BigInt(auth.validBefore), nonce: auth.nonce, v: auth.v, r: auth.r, s: auth.s }],
  });
  const receipt = await mined(hash);
  const usdgDelta = (await bal(USDG)) - before.usdg;
  const stockDelta = (await bal(STOCK)) - before.stock;
  const expectedUsdg = side === "buyer" ? -(deal.usdgAmount + fee) : deal.usdgAmount - fee;
  const expectedStock = side === "buyer" ? deal.rawAmount : -deal.rawAmount;
  if (usdgDelta !== expectedUsdg || stockDelta !== expectedStock) throw new Error(`${side}: balance mismatch ${usdgDelta} ${stockDelta}`);

  let indexed = false;
  for (let i = 0; i < 36 && !indexed; i += 1) {
    indexed = (await api(`/deals/${dealId}`)).status === "settled";
    if (!indexed) await sleep(5000);
  }
  if (!indexed) throw new Error(`${side}: indexer did not mark ${dealId} settled`);
  console.log(`PASS house ${side === "buyer" ? "sells to" : "buys from"} tester: ${hash} gas ${receipt.gasUsed}`);
  return { side, ticker, negotiationId: id, dealId, txHash: hash, gasUsed: String(receipt.gasUsed), price: String(deal.priceUsdg), usdgDelta: String(usdgDelta), stockDelta: String(stockDelta), indexed, offers: view.offers.length };
}

const results = [];
for (const leg of LEGS) results.push(await trade(leg));
mkdirSync("evidence/e2e", { recursive: true });
writeFileSync(`evidence/e2e/house-solo-${CHAIN_ID}.json`, JSON.stringify({ checkedAt: new Date().toISOString(), api: API, wallet: user.address, results }, null, 2));
console.log("ALL PASS");
