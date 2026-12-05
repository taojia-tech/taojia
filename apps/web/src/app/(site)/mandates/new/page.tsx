"use client";

import { ArrowDownRight, ArrowUpRight, Send } from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useChainId } from "wagmi";
import { parseUnits } from "viem";
import { createMandate, getTokens } from "@/lib/api";
import { CHAIN_ID, STOCK_TOKENS, getToken } from "@/lib/chain";
import { useTokenState } from "@/lib/hooks";
import { formatPrice, formatShares } from "@/lib/format";
import type { CreateMandateInput, Side } from "@/lib/types";
import { useAuth, RequireAuth } from "@/components/auth";
import { Badge, Field, Notice, PageHead, Panel, Spinner } from "@/components/ui";
import { TokenMark } from "@/components/app/token-mark";
import { Envelope } from "@/components/app/parley";

const WAD = 10n ** 18n;

function defaultExpiry(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseDecimal(value: string, decimals: number): bigint | null {
  try {
    if (!value.trim()) return null;
    return parseUnits(value.trim() as `${number}`, decimals);
  } catch {
    return null;
  }
}

function MandateForm() {
  const router = useRouter();
  const chainId = useChainId();
  const { session } = useAuth();

  const [ticker, setTicker] = useState<string>("AAPL");
  const [side, setSide] = useState<Side>("buyer");
  const [shares, setShares] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [reserve, setReserve] = useState("");
  const [expiry, setExpiry] = useState(defaultExpiry);
  const [minFillPct, setMinFillPct] = useState(50);
  const [style, setStyle] = useState("");

  const tokenState = useTokenState(ticker);
  const market = useQuery({ queryKey: ["tokens"], queryFn: getTokens, refetchInterval: 60_000 });
  const reference = Number(market.data?.tokens.find((t) => t.ticker === ticker)?.priceUsdg ?? 0) || null;
  const token = getToken(ticker);
  const isAnt = ticker === "ANT";
  const premium = session?.tier === "premium";

  const qtyRaw = useMemo(() => {
    if (!tokenState.multiplier || tokenState.multiplier === 0n) return null;
    const sharesWad = parseDecimal(shares, 18);
    if (sharesWad === null || sharesWad <= 0n) return null;
    return (sharesWad * WAD) / tokenState.multiplier;
  }, [shares, tokenState.multiplier]);

  const targetMicro = parseDecimal(targetPrice, 6);
  const reserveMicro = parseDecimal(reserve, 6);

  const nowMs = Date.now();
  const expiryMs = Date.parse(expiry);
  const expiryValid = !Number.isNaN(expiryMs) && expiryMs - nowMs >= 60_000;

  const priceOrderOk = (() => {
    if (targetMicro === null || reserveMicro === null) return true;
    return side === "buyer" ? reserveMicro >= targetMicro : reserveMicro <= targetMicro;
  })();

  const chainOk = chainId === CHAIN_ID;
  const tokenReady = !tokenState.isLoading && !tokenState.isError && tokenState.multiplier !== null;
  const tokenBlocked = tokenState.tokenPaused || tokenState.multiplierPending;

  const validationError = (() => {
    if (!chainOk) return `Wrong network: connect your wallet to chain ${CHAIN_ID}.`;
    if (tokenState.isError) return "Could not read token state from chain.";
    if (!tokenReady) return tokenState.isLoading ? null : "Token multiplier not readable.";
    if (tokenBlocked) return "Token is paused or has a pending multiplier change.";
    if (qtyRaw === null) return "Size (base shares) must be a positive number.";
    if (targetMicro === null || targetMicro <= 0n)
      return "Target price must be positive (USDG per share).";
    if (reserveMicro === null || reserveMicro <= 0n)
      return "Secret reserve must be positive.";
    if (!priceOrderOk) {
      return side === "buyer"
        ? "As a buyer, your reserve must be at least the target. You won't pay above your limit."
        : "As a seller, your reserve must be at most the target. You won't sell below your limit.";
    }
    if (!expiryValid) return "Expiry must be at least 60 seconds from now.";
    if (minFillPct < 1 || minFillPct > 100) return "Minimum fill must be between 1 and 100%.";
    if (style && !premium) return "Custom negotiation style is a premium feature.";
    return null;
  })();

  const create = useMutation({
    mutationFn: (input: CreateMandateInput) => createMandate(input),
    onSuccess: () => router.push("/mandates"),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (validationError || qtyRaw === null || targetMicro === null || reserveMicro === null) return;
    create.mutate({
      ticker,
      side,
      qtyRaw: qtyRaw.toString(),
      qtyShares: shares.trim(),
      targetPrice: targetPrice.trim(),
      reserve: reserve.trim(),
      expiresAt: new Date(expiryMs).toISOString(),
      minFillPct,
      ...(style.trim() ? { style: style.trim() } : {}),
    });
  };

  const notional =
    qtyRaw !== null && targetMicro !== null
      ? (Number(qtyRaw) / 1e18) * (Number(targetMicro) / 1e6) * (Number(tokenState.multiplier ?? 0n) / 1e18)
      : null;

  return (
    <form onSubmit={submit} noValidate className="tj-split">
      <div className="tj-stack">
        <Panel title="Mandate detail" subtitle="Asset, direction, size, limits">
          <div className="tj-sheetform">
            <Field label="Ticker" htmlFor="ticker" required>
              <div className="tj-tickers">
                {STOCK_TOKENS.map((t) => (
                  <button
                    key={t.address}
                    type="button"
                    className="tj-ticker"
                    aria-pressed={ticker === t.ticker}
                    onClick={() => setTicker(t.ticker)}
                  >
                    <TokenMark ticker={t.ticker} size={32} />
                    {t.ticker}
                  </button>
                ))}
              </div>
              <select id="ticker" className="sr-only" value={ticker} onChange={(e) => setTicker(e.target.value)}>
                {STOCK_TOKENS.map((t) => (
                  <option key={t.address} value={t.ticker}>
                    {t.ticker}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Direction" required>
              <div className="tj-radio-row" role="radiogroup" aria-label="Mandate direction">
                {(["buyer", "seller"] as Side[]).map((s) => (
                  <label key={s} className="tj-radio" data-on={side === s}>
                    <input
                      type="radio"
                      name="side"
                      className="sr-only"
                      checked={side === s}
                      onChange={() => setSide(s)}
                    />
                    {s === "buyer" ? <ArrowUpRight size={20} aria-hidden /> : <ArrowDownRight size={20} aria-hidden />}
                    {s === "buyer" ? "Buy" : "Sell"}
                  </label>
                ))}
              </div>
            </Field>

            <Field
              label="Size (base shares)"
              htmlFor="shares"
              hint={
                qtyRaw !== null
                  ? `≈ ${formatShares(qtyRaw)} raw token units`
                  : "Base shares to trade."
              }
              required
            >
              <input
                id="shares"
                className="tj-input"
                inputMode="decimal"
                placeholder="e.g. 10"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
              />
            </Field>

            <Field
              label="Target price (USDG / share)"
              htmlFor="target"
              hint={
                reference ? (
                  <>
                    Market {reference.toFixed(2)}.{" "}
                    <button
                      type="button"
                      className="tj-btn tj-btn--bare"
                      style={{ minHeight: 0, padding: "0 4px", fontSize: 12, textDecoration: "underline" }}
                      onClick={() => {
                        setTargetPrice(reference.toFixed(2));
                        setReserve((reference * (side === "buyer" ? 1.005 : 0.995)).toFixed(2));
                      }}
                    >
                      Fill from market
                    </button>
                  </>
                ) : (
                  "The price you want."
                )
              }
              required
            >
              <input
                id="target"
                className="tj-input"
                inputMode="decimal"
                placeholder="e.g. 351.20"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
              />
            </Field>

            <Field
              label="Secret reserve"
              htmlFor="reserve"
              hint={
                side === "buyer"
                  ? "Highest price you'll pay. Never shared."
                  : "Lowest price you'll accept. Never shared."
              }
              required
            >
              <input
                id="reserve"
                className="tj-input"
                inputMode="decimal"
                placeholder="e.g. 350.00"
                value={reserve}
                onChange={(e) => setReserve(e.target.value)}
              />
            </Field>

            <Field label="Expiry" htmlFor="expiry" required>
              <input
                id="expiry"
                type="datetime-local"
                className="tj-input"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </Field>

            <Field label="Minimum fill (%)" htmlFor="minfill" hint="Default 50%." required>
              <input
                id="minfill"
                type="number"
                min={1}
                max={100}
                className="tj-input"
                value={minFillPct}
                onChange={(e) => setMinFillPct(Number(e.target.value))}
              />
            </Field>

            <Field
              label="Negotiation style"
              htmlFor="style"
              hint={premium ? "Style only, not a model." : "Premium accounts only."}
            >
              <input
                id="style"
                className="tj-input"
                placeholder={premium ? "e.g. calm and firm" : "premium"}
                value={style}
                disabled={!premium}
                onChange={(e) => setStyle(e.target.value)}
              />
            </Field>
          </div>
        </Panel>

        <Notice tone="warn" title="Your secret reserve is never shared">
          <p>
            The reserve is stored encrypted and read only by validator code. The LLM and
            the counterparty agent never see it, and this page will not show it again.
            Operators can technically read it, recorded as a v1 risk.
          </p>
        </Notice>

        {tokenBlocked && (
          <Notice tone="bad" title="Token cannot be negotiated">
            <p>
              {tokenState.tokenPaused
                ? "tokenPaused() = true. Wait until the token is unpaused."
                : "A uiMultiplier change is pending. Wait until the new multiplier applies."}
            </p>
          </Notice>
        )}

        {CHAIN_ID === 46630 && (
          <Notice tone="info" title="Testing alone on testnet">
            <p>
              The house desk answers if no user matches you: any ticker except ANT, fills up to 100 USDG
              (about 0.28 AAPL), and your reserve must reach the reference price (a little above it to buy,
              a little below it to sell). Need test funds?{" "}
              <Link href="/settings" style={{ textDecoration: "underline" }}>
                Use the faucet
              </Link>
              .
            </p>
          </Notice>
        )}

        {isAnt && (
          <Notice tone="info" title="About ANT">
            <p>
              ANT has no Chainlink feed; its reference price comes from the Robinhood price
              API and its data age is shown. The house desk does not quote ANT. ANT
              negotiation halts if trading is halted (isTradingHalt) or the data is stale.
            </p>
          </Notice>
        )}

        {session && !session.attestedNonUs && (
          <Notice tone="warn" title="Region attestation required">
            <p>
              You must attest you are not a US Person before your first mandate.{" "}
              <Link href="/settings" style={{ textDecoration: "underline" }}>
                Open settings
              </Link>
              .
            </p>
          </Notice>
        )}
      </div>

      <aside className="tj-aside">
        <Envelope
          ticker={ticker}
          side={side}
          reference={reference}
          target={targetMicro !== null ? Number(targetMicro) / 1e6 : null}
          reserve={reserveMicro !== null ? Number(reserveMicro) / 1e6 : null}
        />
        <Panel title="Summary">
          <dl style={{ margin: 0 }}>
            <div className="tj-kv">
              <dt>Token</dt>
              <dd>
                <span className="tj-inline-token">
                  <TokenMark ticker={ticker} size={20} />
                  {ticker}
                </span>{" "}
                {token && (
                  <span style={{ color: "var(--ink-40)" }}>
                    · {token.priceSource === "chainlink" ? "Chainlink" : "API"}
                  </span>
                )}
              </dd>
            </div>
            <div className="tj-kv">
              <dt>Direction</dt>
              <dd>{side === "buyer" ? "Buy" : "Sell"}</dd>
            </div>
            <div className="tj-kv">
              <dt>uiMultiplier</dt>
              <dd className="tj-mono">
                {tokenState.isLoading ? (
                  <Spinner label="" />
                ) : tokenState.multiplier !== null ? (
                  formatShares(tokenState.multiplier)
                ) : (
                  "-"
                )}
              </dd>
            </div>
            <div className="tj-kv">
              <dt>Notional ≈</dt>
              <dd className="tj-mono">
                {notional !== null ? `${notional.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDG` : "-"}
              </dd>
            </div>
            <div className="tj-kv">
              <dt>Chain</dt>
              <dd>
                <Badge tone={chainOk ? "good" : "bad"}>{chainId}</Badge>
              </dd>
            </div>
          </dl>

          {validationError && (
            <p style={{ margin: "0.6rem 0 0", fontSize: 11, color: "var(--warn)" }}>
              {validationError}
            </p>
          )}

          <button
            type="submit"
            className="tj-btn tj-btn--solid tj-btn--block"
            style={{ marginTop: "0.8rem" }}
            disabled={Boolean(validationError) || create.isPending}
          >
            <Send size={16} aria-hidden />
            {create.isPending ? "Submitting…" : "Submit mandate"}
          </button>
          {create.error && (
            <p style={{ margin: "0.5rem 0 0", fontSize: 11, color: "var(--down)" }}>
              {create.error instanceof Error ? create.error.message : "Could not submit mandate."}
            </p>
          )}
        </Panel>

        <p style={{ margin: 0, fontSize: 10.5, lineHeight: 1.6, color: "var(--ink-40)" }}>
          Two agents will bid in a bounded number of rounds. You still approve the result.
        </p>
      </aside>
    </form>
  );
}

export default function NewMandatePage() {
  return (
    <div>
      <PageHead
        label="Trade"
        title="Set your price"
        lede="Set the asset, direction, size, target, secret reserve, expiry, and minimum fill. Two agents then negotiate within a bounded number of rounds, and you approve the outcome before anything settles."
      />

      <div style={{ marginTop: 26 }}>
        <RequireAuth reason="Sign in to create a mandate.">
          <MandateForm />
        </RequireAuth>
      </div>
    </div>
  );
}
