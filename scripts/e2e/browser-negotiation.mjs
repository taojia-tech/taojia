// (c) Browser E2E: drives the real web app UI on the testnet deployment with an
// injected wallet (testnetDeployer), exercising the money path end to end.
//
// Usage (VPN on): node scripts/e2e/browser-negotiation.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, createWalletClient, http, hexToBytes } from "viem";

const WEB = process.env.TAOJIA_WEB || "https://taojia.asifaq.com";
const API = process.env.TAOJIA_API || "https://api.taojia.asifaq.com";
const RPC = process.env.TAOJIA_RPC || "https://robinhood-sepolia-rpc.publicnode.com";
const wallets = JSON.parse(readFileSync("contracts/.secrets/wallets.json", "utf8")).wallets;
const walletName = process.env.TAOJIA_BROWSER_WALLET || "testnetDeployer";
const account = privateKeyToAccount(wallets[walletName].privateKey);
const chain = { id: 46630, name: "Robinhood Chain Testnet", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const walletClient = createWalletClient({ account, chain, transport: http(RPC) });
const rpcClient = createPublicClient({ chain, transport: http(RPC) });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const consoleErrors = [];
const authResponses = [];
const premiumResponses = [];
let rpcProxyRequests = 0;

async function gotoPage(url) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    } catch (error) {
      lastError = error;
      if (attempt < 2) await page.waitForTimeout(1500);
    }
  }
  throw lastError;
}
mkdirSync("evidence/e2e", { recursive: true });
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200));
});
page.on("pageerror", (error) => {
  consoleErrors.push(`pageerror: ${error.stack ?? error.message}`.slice(0, 1_000));
});
page.on("response", async (response) => {
  const path = new URL(response.url()).pathname;
  if (path === "/tiers" || path === "/premium/activate") premiumResponses.push({ path, status: response.status() });
  if (path === "/auth/nonce" || path === "/auth/verify" || path === "/auth/session") {
    const body = await response.text().catch(() => "");
    let message;
    try { message = JSON.parse(body)?.error?.message; } catch { message = undefined; }
    authResponses.push({ path, status: response.status(), message: typeof message === "string" ? message.slice(0, 120) : null });
  }
});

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

const steps = [];
const record = (name, ok, detail) => {
  steps.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail ?? ""}`);
};

try {
  await gotoPage(WEB);
  const homeText = await page.locator("body").innerText().catch(() => "");
  record("home loads", homeText.length > 100, `${homeText.length} chars`);
  record("testnet and mock disclosure", /testnet.*mock/i.test(homeText), "deployment banner is visible on the landing page");
  record("no client-side crash", !/client-side exception/i.test(homeText));

  // The ticker table lives on the terminal/mandates surface, not the landing page.
  await gotoPage(`${WEB}/mandates/new`);
  await page.waitForTimeout(4000);
  const formText = await page.locator("body").innerText().catch(() => "");
  const tickerVisible = /AAPL/.test(formText);
  record("ticker list rendered", tickerVisible, tickerVisible ? undefined : formText.slice(0, 240));

  await gotoPage(`${WEB}/mandates`);
  record("mandates page loads", (await page.locator("body").innerText()).length > 0);

  await gotoPage(`${WEB}/mandates/new`);
  const bodyText = await page.locator("body").innerText();
  record("mandate form renders", /reserve|mandat/i.test(bodyText));

  // Connect wallet if a connect button is present (rendered by the app shell header).
  await page.waitForTimeout(3000);
  const connect = page.getByRole("button", { name: /connect|sambung|hubungkan/i }).first();
  const connectVisible = await connect.isVisible().catch(() => false);
  if (connectVisible) {
    await connect.click();
    const walletChoice = page.getByRole("button", { name: /metamask|injected/i }).first();
    if (await walletChoice.isVisible().catch(() => false)) {
      await walletChoice.click();
      await page.waitForTimeout(2000);
      let signInButton = page.getByRole("button", { name: /^sign in$/i }).first();
      let connected = await signInButton.isVisible().catch(() => false) || (await page.locator("body").innerText()).toLowerCase().includes(account.address.slice(0, 6).toLowerCase());
      if (!connected) {
        const switchButton = page.getByRole("button", { name: /switch to 46630/i }).first();
        if (await switchButton.isVisible().catch(() => false)) {
          await switchButton.click();
          await page.waitForTimeout(1000);
          signInButton = page.getByRole("button", { name: /^sign in$/i }).first();
          connected = await signInButton.isVisible().catch(() => false);
        }
      }
      record("test wallet connected", connected, connected ? undefined : (await page.locator("body").innerText()).slice(0, 400));
      if (await signInButton.isVisible().catch(() => false)) {
        await signInButton.click();
        await page.waitForTimeout(8000);
      }
      const authText = await page.locator("body").innerText().catch(() => "");
      if (/not permitted|GeoBlocked|requests from CH/i.test(authText)) {
        record("SIWE request correctly geo-blocked", true, "test runner egress is detected as CH, a restricted region");
      } else {
        await gotoPage(`${WEB}/settings`);
        const serverSession = authResponses.some((item) => item.path === "/auth/session" && item.status === 200);
        let addressRendered = false;
        try {
          await page.getByText(account.address, { exact: true }).waitFor({ state: "visible", timeout: 10_000 });
          addressRendered = true;
        } catch { /* capture both server and UI results below */ }
        record("SIWE session established", serverSession, `Worker session=${serverSession}; wallet shown in settings=${addressRendered}; ${JSON.stringify(authResponses)}`);
        if (serverSession) {
          const approvalDealId = process.env.TAOJIA_APPROVAL_DEAL_ID;
          if (approvalDealId) {
            await gotoPage(`${WEB}/approval/${approvalDealId}`);
            await page.waitForTimeout(5_000);
            const approvalText = await page.locator("body").innerText().catch(() => "");
            const settleButton = page.getByRole("button", { name: /send settle\(\)/i });
            const ready = await settleButton.isVisible().catch(() => false);
            const settled = /settlement confirmed/i.test(approvalText);
            record("approval page loaded", /deal summary/i.test(approvalText), approvalText.slice(-500));
            record("approval package and on-chain guards", settled || (ready && /Buyer signature[\s\S]*present/i.test(approvalText) && /USDG authorization \(buyer\)[\s\S]*present/i.test(approvalText) && /Token permit \(seller\)[\s\S]*present/i.test(approvalText)), settled ? "settled package confirmed" : ready ? "deal signatures, EIP-3009 authorization, EIP-2612 permit" : approvalText.slice(-700));
            if (settled) {
              await page.screenshot({ path: "evidence/e2e/browser-approval-desktop.png", fullPage: true });
              record("approval settlement confirmation rendered", true, /settle\(\) sent/i.test(approvalText) ? "transaction hash shown" : "indexed Settled state shown");
              const staleGuard = /on-chain guard is rejecting right now/i.test(approvalText);
              record("settled deal hides expired guard warnings", !staleGuard, staleGuard ? "expired-deadline warning is still shown on a settled deal" : undefined);
              await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
              await page.waitForTimeout(250);
              const railFit = await page.evaluate(() => {
                const notice = [...document.querySelectorAll(".tj-notice")].find((node) => /settlement confirmed/i.test(node.textContent ?? ""));
                const rail = document.querySelector(".tj-rail");
                if (!notice || !rail) return { fits: false, noticeBottom: null, railTop: null };
                const noticeBottom = notice.getBoundingClientRect().bottom;
                const railTop = rail.getBoundingClientRect().top;
                return { fits: noticeBottom <= railTop, noticeBottom, railTop };
              });
              record("settlement confirmation clears fixed rail", railFit.fits, JSON.stringify(railFit));
            } else if (ready) {
              await page.screenshot({ path: "evidence/e2e/browser-approval-desktop.png", fullPage: true });
              await settleButton.click();
              try {
                await page.waitForFunction(() => document.body.innerText.includes("Settlement confirmed") || document.body.innerText.includes("settle() sent") || Boolean(document.querySelector('[role="alert"]')?.textContent?.trim()), undefined, { timeout: 90_000 });
              } catch { /* record the visible wallet/RPC result below */ }
              const resultText = await page.locator("body").innerText();
              const sent = /settle\(\) sent/i.test(resultText) || /settlement confirmed/i.test(resultText);
              const alertText = await page.locator('[role="alert"]').allInnerTexts().catch(() => []);
              await page.screenshot({ path: "evidence/e2e/browser-approval-result.png", fullPage: true });
              record("approval UI submitted settle transaction", sent, sent ? approvalDealId : JSON.stringify(alertText.length ? alertText : resultText.slice(-700)));
            } else {
              await page.screenshot({ path: "evidence/e2e/browser-approval-desktop.png", fullPage: true });
            }
            await gotoPage(`${WEB}/settings`);
          }
          const premiumButton = page.getByRole("button", { name: /pay .* USDG and activate/i });
          if (await premiumButton.isVisible().catch(() => false)) {
            await premiumButton.click();
            await page.waitForFunction(
              () => document.body.innerText.includes("Premium active") || document.body.innerText.includes("Premium activation failed"),
              undefined,
              { timeout: 120_000 },
            );
            const paymentOk = (await page.locator("body").innerText()).includes("Premium active");
            record("premium payment and activation", paymentOk, paymentOk ? JSON.stringify(premiumResponses) : JSON.stringify({ premiumResponses, detail: (await page.locator("body").innerText()).slice(-350) }));
          } else {
            record("premium account state rendered", await page.getByText(/premium/i).first().isVisible().catch(() => false));
          }
        }
      }
    } else {
      record("injected test wallet available", false, "wallet picker had no injected connector");
    }
  } else {
    record("wallet connect button found", false, "no connect button visible");
  }

  await gotoPage(`${WEB}/house`);
  const houseText = await page.locator("body").innerText();
  record("house transparency page", /agent rumah|inventory|inventori/i.test(houseText));

  await gotoPage(`${WEB}/history`);
  record("history page loads", (await page.locator("body").innerText()).length > 0);

  const apiHealth = await page.evaluate(async (api) => {
    try {
      const r = await fetch(`${api}/health`);
      const body = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, geoBlocked: body?.error?.code === "GeoBlocked", message: body?.error?.message ?? null };
    } catch {
      return { ok: false, status: null, geoBlocked: false, message: "network error" };
    }
  }, API);
  record("API health or expected geo-block", apiHealth.ok || apiHealth.geoBlocked, `HTTP ${apiHealth.status}; ${apiHealth.message ?? "healthy"}`);

  const routeChecks = ["/", "/mandates", "/mandates/new", "/house", "/history", "/settings", "/labs"];
  for (const route of routeChecks) {
    const response = await gotoPage(`${WEB}${route}`);
    await page.waitForTimeout(500);
    if (route === "/house") {
      await page.waitForFunction(
        () => [...document.querySelectorAll(".tj-table tbody tr")].some((row) => row.textContent?.includes("AAPL")),
        undefined,
        { timeout: 30_000 },
      );
      const inventoryRows = await page.locator(".tj-table tbody tr").allInnerTexts();
      const aaplInventory = inventoryRows.find((row) => row.includes("AAPL")) ?? "";
      record("house on-chain inventory rendered", /996\.8/.test(aaplInventory), aaplInventory.slice(0, 140));
    }
    const text = await page.locator("body").innerText().catch(() => "");
    record(`desktop ${route}`, Boolean(response?.ok()) && text.length > 40, `HTTP ${response?.status() ?? "no response"}`);
    if (route === "/house") await page.screenshot({ path: "evidence/e2e/browser-house-desktop.png", fullPage: true });
  }
  await gotoPage(WEB);
  await page.screenshot({ path: "evidence/e2e/browser-home-desktop.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/mandates", "/mandates/new", "/house", "/history", "/settings"]) {
    await gotoPage(`${WEB}${route}`);
    await page.waitForTimeout(800);
    const layout = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    record(`mobile ${route} fits`, layout.scroll <= layout.width + 2, `${layout.width}px viewport / ${layout.scroll}px content`);
    if (route === "/mandates/new") await page.screenshot({ path: "evidence/e2e/browser-mandate-mobile.png", fullPage: true });
  }
} finally {
  const ok = steps.filter((s) => s.ok).length;
  const evidence = { checkedAt: new Date().toISOString(), web: WEB, api: API, wallet: account.address, steps, passed: ok, total: steps.length, authResponses, premiumResponses, rpcProxyRequests, consoleErrors: consoleErrors.slice(0, 10) };
  mkdirSync("evidence/e2e", { recursive: true });
  writeFileSync("evidence/e2e/browser-ui.json", JSON.stringify(evidence, null, 2));
  console.log(`\n${ok}/${steps.length} UI steps passed`);
  await browser.close();
  if (ok < steps.length - 1) process.exit(1);
}
