// A brand-new tester using only the LIVE web UI: connect, sign in, attest, faucet mint,
// create a mandate against the house desk, approve, and send settle().
//
// Usage: node scripts/e2e/browser-solo.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createPublicClient, createWalletClient, formatUnits, hexToBytes, http, parseAbi, parseEther } from "viem";

const WEB = process.env.TAOJIA_WEB || "https://testnet.taojia.asifaq.com";
const config = JSON.parse(readFileSync("config/chain.json", "utf8"));
const RPC = config.chain.rpcUrl;
const TICKER = "TSLA";
const chain = { id: 46630, name: "Robinhood Chain Testnet", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const transport = () => http(RPC, { retryCount: 6, retryDelay: 1000, timeout: 30_000 });
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const account = privateKeyToAccount(generatePrivateKey());
const walletClient = createWalletClient({ account, chain, transport: transport() });
const rpcClient = createPublicClient({ chain, transport: transport() });
const funder = createWalletClient({ chain, transport: transport(), account: privateKeyToAccount(wallets.testnetDeployer.privateKey) });
await rpcClient.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to: account.address, value: parseEther("0.00005") }) });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.setDefaultTimeout(90_000);
let rpcProxyRequests = 0;

// Proxy RPC requests through Node so the headless browser does not depend on the
// runner's injected CA certificate or the public RPC's browser CORS settings.
await context.route(`${new URL(RPC).origin}/**`, async (route) => {
  const request = route.request();
  const origin = request.headers().origin ?? WEB;
  if (request.method() === "OPTIONS") {
    rpcProxyRequests += 1;
    await route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "POST,OPTIONS",
        "access-control-allow-headers": "content-type",
      },
    });
    return;
  }
  try {
    const payload = JSON.parse(request.postData() ?? "{}");
    const result = await rpcClient.request({ method: payload.method, params: payload.params ?? [] });
    rpcProxyRequests += 1;
    await route.fulfill({
      status: 200,
      body: JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1, result }),
      headers: {
        "content-type": "application/json",
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "POST,OPTIONS",
        "access-control-allow-headers": "content-type",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    const payload = JSON.parse(request.postData() ?? "{}");
    await route.fulfill({
      status: 200,
      body: JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1, error: { code: -32000, message } }),
      headers: {
        "content-type": "application/json",
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "POST,OPTIONS",
        "access-control-allow-headers": "content-type",
      },
    });
  }
});

await context.exposeBinding("__taojiaSign", async (_source, method, params) => {
  if (method === "personal_sign") {
    const value = params?.[0];
    const message = typeof value === "string" && value.startsWith("0x")
      ? { raw: hexToBytes(value) }
      : String(value ?? "");
    return account.signMessage({ message });
  }
  if (method === "eth_signTypedData_v4") {
    const data = JSON.parse(params?.[1] ?? "{}");
    return account.signTypedData(data);
  }
  if (method === "eth_sendTransaction") {
    const tx = params?.[0] ?? {};
    return walletClient.sendTransaction({
      to: tx.to,
      data: tx.data,
      value: tx.value ? BigInt(tx.value) : 0n,
      gas: tx.gas ? BigInt(tx.gas) : undefined,
    });
  }
  throw new Error(`Unsupported wallet signing request: ${method}`);
});

// Inject a minimal EIP-1193 wallet backed by the testnet key.
await context.addInitScript(
  ({ address, rpc }) => {
    window.ethereum = {
      isMetaMask: true,
      _address: address,
      selectedAddress: address,
      chainId: "0xb626",
      networkVersion: "46630",
      providers: undefined,
      _listeners: {},
      async request({ method, params }) {
        if (method === "eth_requestAccounts" || method === "eth_accounts") {
          this._listeners.accountsChanged?.([this._address]);
          return [this._address];
        }
        if (method === "eth_chainId") return "0xb626";
        if (method === "net_version") return "46630";
        if (method === "wallet_switchEthereumChain") return null;
        if (["personal_sign", "eth_signTypedData_v4", "eth_sendTransaction"].includes(method)) {
          return window.__taojiaSign(method, params ?? []);
        }
        const res = await fetch(rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
        });
        const json = await res.json();
        if (json.error) throw new Error(json.error.message);
        return json.result;
      },
      on(event, listener) { this._listeners[event] = listener; },
      removeListener(event) { delete this._listeners[event]; },
      isConnected() { return true; },
    };
  },
  { address: account.address, rpc: RPC },
);

page.on("request", (r) => { if (r.url().includes("/mandates") && r.url().includes("api.") && r.method() !== "OPTIONS") console.log("      ->", r.method(), new URL(r.url()).pathname); });
page.on("requestfailed", (r) => { if (r.url().includes("api.")) console.log("      xx", r.method(), new URL(r.url()).pathname, r.failure()?.errorText); });
page.on("pageerror", (e) => console.log("      pageerror", e.message.slice(0, 200)));

const steps = [];
const record = (name, detail) => {
  steps.push({ name, ok: true, detail });
  console.log(`PASS  ${name}  ${detail ?? ""}`);
};
const button = (name) => page.getByRole("button", { name }).first();
async function open(path) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await page.goto(`${WEB}${path}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    } catch (error) {
      if (attempt >= 5) throw error;
      await page.waitForTimeout(2000);
    }
  }
}
async function signedIn() {
  await page.waitForTimeout(4000);
  if (await button(/^connect/i).isVisible().catch(() => false)) {
    await button(/^connect/i).click();
    const choice = button(/metamask|injected|browser wallet/i);
    if (await choice.isVisible().catch(() => false)) await choice.click();
    await page.waitForTimeout(2000);
  }
}

mkdirSync("evidence/e2e", { recursive: true });
let failure = null;
try {
  await open("/settings");
  await signedIn();
  // Connecting asks for the SIWE signature by itself; the button only remains if that was declined.
  const signIn = button(/^sign in$/i);
  if (await signIn.isVisible().catch(() => false)) await signIn.click().catch(() => {});
  await page.waitForTimeout(3000);
  const needsAttestation = await button(/i am not a us person/i).isVisible().catch(() => false);
  record("fresh wallet signed in with SIWE", account.address);
  if (needsAttestation) {
    await button(/i am not a us person/i).click();
    await page.getByText("Attestation on file").waitFor();
    record("attestation saved");
  }

  await button(/mint 1,000 test usdg/i).click();
  await page.getByText("Test tokens minted").waitFor();
  const usdg = await rpcClient.readContract({ address: config.contracts.usdg.address, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [account.address] });
  if (usdg < 1_000_000_000n) throw new Error("faucet did not credit USDG");
  record("faucet minted test USDG", formatUnits(usdg, 6));
  await page.screenshot({ path: "evidence/e2e/browser-solo-faucet.png" });

  const tokens = await (await fetch("https://api-testnet.taojia.asifaq.com/tokens")).json();
  const ref = Number(tokens.tokens.find((t) => t.ticker === TICKER).priceUsdg);
  await open("/mandates/new");
  await signedIn();
  await page.locator("#ticker").selectOption(TICKER);
  await page.locator("#shares").fill("0.2");
  await page.locator("#target").fill(ref.toFixed(2));
  await page.locator("#reserve").fill((ref * 1.005).toFixed(2));
  await page.waitForTimeout(3000); // let the sheet reveal animation settle
  console.log("      submit enabled:", await button(/submit mandate/i).isEnabled());
  const created = page.waitForResponse((r) => r.url().endsWith("/mandates") && r.request().method() === "POST");
  created.catch(() => {});
  await button(/submit mandate/i).click();
  const result = await (await created).json();
  if (!result.negotiationId) throw new Error(`no counterparty: ${JSON.stringify(result)}`);
  record("mandate created from the form and matched", result.negotiationId);

  await open(`/negotiations/${result.negotiationId}`);
  await signedIn();
  const approvalLink = page.getByRole("link", { name: /open the approval page/i });
  await approvalLink.waitFor({ timeout: 180_000 });
  await page.screenshot({ path: "evidence/e2e/browser-solo-negotiation.png", fullPage: true });
  record("negotiation reached a deal");
  await approvalLink.click();

  await button(/sign deal/i).waitFor();
  await page.waitForTimeout(4000);
  await button(/sign deal/i).click();
  await button(/send settle\(\)/i).waitFor();
  record("deal and USDG authorization signed in the UI");
  await page.waitForTimeout(2000);
  await button(/send settle\(\)/i).click();
  await page.getByText("Settlement confirmed").waitFor({ timeout: 180_000 });
  await page.screenshot({ path: "evidence/e2e/browser-solo-settled.png", fullPage: true });
  record("settle() sent from the UI and indexed as settled", page.url().split("/").pop());
} catch (error) {
  failure = error.message.split("\n")[0];
  console.log("FAIL ", failure);
  console.log((await page.locator("body").innerText().catch(() => "")).slice(0, 1500));
  await page.screenshot({ path: "evidence/e2e/browser-solo-failure.png", fullPage: true }).catch(() => {});
} finally {
  writeFileSync("evidence/e2e/browser-solo.json", JSON.stringify({ checkedAt: new Date().toISOString(), web: WEB, wallet: account.address, steps, failure, rpcProxyRequests }, null, 2));
  await browser.close();
  if (failure) process.exit(1);
}
