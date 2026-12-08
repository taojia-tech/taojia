"use client";

import { ArrowDownRight, ArrowUpRight, FilePlus2, Info, Landmark, Lock, Send, ShieldCheck, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useChainId } from "wagmi";
import { parseUnits } from "viem";
import { MAX_DEAL_USDG, computeUsdgAmount } from "@taojia/protocol";
import { createMandate, getTokens } from "@/lib/api";
import { CHAIN_ID, STOCK_TOKENS } from "@/lib/chain";
import { useTokenState } from "@/lib/hooks";
import { formatPrice, formatShares } from "@/lib/format";
import type { CreateMandateInput, Side } from "@/lib/types";
import { useAuth, RequireAuth } from "@/components/auth";
import { Badge, Field, KeyValue, Notice, Spinner } from "@/components/ui";
import { CoinView } from "@/components/app/coin-view";
import { Poster } from "@/components/app/poster";
import { TOKEN_NAMES, TokenMark } from "@/components/app/token-mark";
import { Envelope } from "@/components/app/parley";
import { PriceChart, type ChartLevel } from "@/components/app/price-chart";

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
  // The landing's glass bands link here with ?ticker=.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("ticker");
    if (wanted && STOCK_TOKENS.some((t) => t.ticker === wanted)) setTicker(wanted);
  }, []);
  const [side, setSide] = useState<Side>("buyer");
  const [shares, setShares] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [reserve, setReserve] = useState("");
  const [expiry, setExpiry] = useState(defaultExpiry);
  const [minFillPct, setMinFillPct] = useState(50);
  const [style, setStyle] = useState("");

  const tokenState = useTokenState(ticker);
  const market = useQuery({ queryKey: ["tokens"], queryFn: getTokens, refetchInterval: 60_000 });
  const quote = market.data?.tokens.find((t) => t.ticker === ticker);
  const reference = Number(quote?.priceUsdg ?? 0) || null;
  // The live source, not the configured feed: Chainlink only backs up Robinhood's quote.
  const priceSource = quote?.priceSource;
    const isAnt = ticker === "ANT";
  const houseQuotes = quote?.houseAgent === true;
  const premium = session?.tier === "premium";
  const needsAttestation = Boolean(session && session.attestationRequired !== false && !session.attestedNonUs);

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
    const highest = [reserveMicro, targetMicro, BigInt(Math.round((reference ?? 0) * 1e6))].reduce((a, b) => (a > b ? a : b));
    if (computeUsdgAmount({ rawAmount: qtyRaw, multiplier: tokenState.multiplier!, priceUsdg: highest }) > MAX_DEAL_USDG)
      return "Too large: a mandate may be worth at most 1,000 USDG in this beta.";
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

  // Your own lines on the chart; they are drawn in this browser only.
  const levels: ChartLevel[] = [];
  if (targetMicro !== null && targetMicro > 0n) levels.push({ label: "target", value: Number(targetMicro) / 1e6, tone: "target" });
  if (reserveMicro !== null && reserveMicro > 0n) levels.push({ label: "sealed limit", value: Number(reserveMicro) / 1e6, tone: "limit" });

  const quickSizes = ["0.1", "0.2", "0.25"];
  const fillFromMarket = () => {
    if (!reference) return;
    setTargetPrice(reference.toFixed(2));
    setReserve((reference * (side === "buyer" ? 1.005 : 0.995)).toFixed(2));
  };

  return (
    <form onSubmit={submit} noValidate className="tj-builder">
      <section className="tj-builder-show" data-side={side}>
        <span className="tj-poster-glyph" aria-hidden>
          出价
        </span>
        <p className="tj-poster-kicker">
          <FilePlus2 size={15} aria-hidden /> New mandate
        </p>
        <h1>Set your price</h1>
        <CoinView tickers={[ticker]} label={`${ticker} coin`} className="tj-builder-coin" />
        <div className="tj-builder-quote">
          <TokenMark ticker={ticker} size={40} />
          <span>
            <small>{TOKEN_NAMES[ticker] ?? ticker} reference</small>
            <b>{reference ? reference.toFixed(2) : "…"}</b>
          </span>
          <button type="button" className="tj-btn" onClick={fillFromMarket} disabled={!reference}>
            <Wand2 size={15} aria-hidden /> Fill from market
          </button>
        </div>
      </section>

      <section className="tj-builder-form">
        <Field label="Ticker" htmlFor="ticker" required>
          <div className="tj-tickers">
            {STOCK_TOKENS.map((t) => (
              <button
                key={t.address}
                type="button"
                className="tj-ticker"
                title={TOKEN_NAMES[t.ticker] ?? t.ticker}
                aria-pressed={ticker === t.ticker}
                onClick={() => setTicker(t.ticker)}
              >
                <TokenMark ticker={t.ticker} size={28} />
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

        <div className="tj-builder-chart">
          <PriceChart ticker={ticker} height={220} levels={levels} />
        </div>

        <div className="tj-radio-row" role="radiogroup" aria-label="Mandate direction">
          {(["buyer", "seller"] as Side[]).map((s) => (
            <label key={s} className="tj-radio" data-on={side === s}>
              <input type="radio" name="side" className="sr-only" checked={side === s} onChange={() => setSide(s)} />
              {s === "buyer" ? <ArrowUpRight size={20} aria-hidden /> : <ArrowDownRight size={20} aria-hidden />}
              {s === "buyer" ? "Buy" : "Sell"}
            </label>
          ))}
        </div>

        <div className="tj-builder-row">
          <Field label="Size (base shares)" htmlFor="shares" required>
            <input
              id="shares"
              className="tj-input"
              inputMode="decimal"
              placeholder="0.2"
              value={shares}
              onChange={(e) => setShares(e.target.value)}
            />
            <div className="tj-quick">
              {quickSizes.map((q) => (
                <button key={q} type="button" aria-pressed={shares === q} onClick={() => setShares(q)}>
                  {q}
                </button>
              ))}
            </div>
          </Field>
          <Field
            label="Target price (USDG / share)"
            htmlFor="target"
            hint={targetMicro !== null ? `= ${formatPrice(targetMicro)} USDG` : "The price you want."}
            required
          >
            <input
              id="target"
              className="tj-input"
              inputMode="decimal"
              placeholder={reference ? reference.toFixed(2) : "351.20"}
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
            />
          </Field>
          <Field
            label="Secret reserve"
            htmlFor="reserve"
            hint={side === "buyer" ? "Highest price you'll pay." : "Lowest price you'll accept."}
            required
          >
            <input
              id="reserve"
              className="tj-input tj-input--sealed"
              inputMode="decimal"
              placeholder="sealed"
              value={reserve}
              onChange={(e) => setReserve(e.target.value)}
            />
          </Field>
        </div>

        <div className="tj-builder-row">
          <Field label="Expiry" htmlFor="expiry" required>
            <input id="expiry" type="datetime-local" className="tj-input" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
          <Field label="Minimum fill (%)" htmlFor="minfill" required>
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
          <Field label="Negotiation style" htmlFor="style" hint={premium ? "Style only, not a model." : "Premium only."}>
            <input
              id="style"
              className="tj-input"
              placeholder={premium ? "calm and firm" : "premium"}
              value={style}
              disabled={!premium}
              onChange={(e) => setStyle(e.target.value)}
            />
          </Field>
        </div>

        <ul className="tj-facts">
          <li>
            <Lock size={16} aria-hidden />
            Your secret reserve is encrypted. The LLM and the other side never see it; operators technically could.
          </li>
          {CHAIN_ID === 46630 && !isAnt && (
            <li>
              <Landmark size={16} aria-hidden />
              <span>
                Alone? The house desk fills up to 100 USDG if your reserve reaches the reference.{" "}
                <Link href="/settings">Get test funds</Link>
              </span>
            </li>
          )}
          {CHAIN_ID !== 46630 && (
            <li>
              {houseQuotes ? <Landmark size={16} aria-hidden /> : <Info size={16} aria-hidden />}
              {houseQuotes
                ? "Alone? The house desk may take up to 100 USDG while the stock market is open, if its wallet allows. Max 1,000 USDG."
                : "No house desk for this token: your order waits until another user takes the other side. Max 1,000 USDG."}
            </li>
          )}
          {CHAIN_ID === 46630 && isAnt && (
            <li>
              <Info size={16} aria-hidden />
              The house desk does not quote Anthropic; only another user can match it.
            </li>
          )}
        </ul>

        {tokenBlocked && (
          <Notice tone="bad" title="Token cannot be negotiated">
            <p>
              {tokenState.tokenPaused
                ? "tokenPaused() = true. Wait until the token is unpaused."
                : "A uiMultiplier change is pending. Wait until the new multiplier applies."}
            </p>
          </Notice>
        )}
      </section>

      <aside className="tj-builder-ticket">
        <Envelope
          ticker={ticker}
          side={side}
          reference={reference}
          target={targetMicro !== null ? Number(targetMicro) / 1e6 : null}
          reserve={reserveMicro !== null ? Number(reserveMicro) / 1e6 : null}
        />
        <div className="tj-receipt">
          <dl>
            <KeyValue label="Token">
              <span className="tj-inline-token">
                <TokenMark ticker={ticker} size={18} />
                {ticker}
              </span>
              {priceSource === "robinhoodApi" ? " · Robinhood" : priceSource === "chainlink" ? " · Chainlink" : ""}
            </KeyValue>
            <KeyValue label="uiMultiplier">
              {tokenState.isLoading ? <Spinner label="" /> : tokenState.multiplier !== null ? formatShares(tokenState.multiplier) : "-"}
            </KeyValue>
            <KeyValue label="Notional ≈">
              {notional !== null ? `${notional.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDG` : "-"}
            </KeyValue>
            <KeyValue label="Chain">
              <Badge tone={chainOk ? "good" : "bad"}>{chainId}</Badge>
            </KeyValue>
          </dl>
          {needsAttestation ? (
            <>
              <p className="tj-receipt-warn">
                <b>One step left:</b> confirm in Settings that you are not a US Person. It opens in a new tab, so this form stays
                filled; submit unlocks a few seconds after you confirm.
              </p>
              <Link href="/settings" target="_blank" className="tj-btn tj-btn--solid tj-btn--block tj-btn--lg">
                <ShieldCheck size={17} aria-hidden /> Confirm in Settings
              </Link>
            </>
          ) : (
            <>
              <p className="tj-receipt-warn">{validationError ?? "Ready. Two agents will bid; you approve the result."}</p>
              <button type="submit" className="tj-btn tj-btn--solid tj-btn--block tj-btn--lg" disabled={Boolean(validationError) || create.isPending}>
                <Send size={17} aria-hidden />
                {create.isPending ? "Submitting…" : "Submit mandate"}
              </button>
            </>
          )}
          {create.error && (
            <p className="tj-receipt-error">{create.error instanceof Error ? create.error.message : "Could not submit mandate."}</p>
          )}
        </div>
      </aside>
    </form>
  );
}

export default function NewMandatePage() {
  return (
    <RequireAuth
      reason="Sign in to create a mandate."
      fallback={
        <div className="tj-page">
          <Poster tone="sky" glyph="出价" icon={FilePlus2} kicker="New mandate" title="Set your price" lede="Pick a Stock Token, set a target and a sealed limit, and let two agents haggle.">
            <CoinView tickers={["AAPL", "NVDA", "TSLA", "GOOGL", "ANT", "SPCX"]} label="Stock Token coins" />
          </Poster>
          <RequireAuth reason="Sign in to create a mandate.">{null}</RequireAuth>
        </div>
      }
    >
      <MandateForm />
    </RequireAuth>
  );
}
