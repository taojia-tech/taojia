"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, Radio, TriangleAlert } from "lucide-react";
import { getTokens } from "@/lib/api";
import { ageLabel, formatPrice } from "@/lib/format";
import { useAuth } from "@/components/auth";
import { Badge, Spinner } from "@/components/ui";
import { Sparkline } from "./price-chart";
import { TokenMark } from "./token-mark";

function tokenState(token: {
  tokenPaused: boolean;
  multiplierChanged: boolean;
  halted: boolean;
  priceAgeSeconds: number | null;
}) {
  if (token.tokenPaused || token.multiplierChanged || token.halted) return "Halted";
  if (token.priceAgeSeconds === null) return "No quote";
  return "Trading";
}

export function GuestMarketBoard() {
  const { isAuthed, isLoading: authLoading } = useAuth();
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["tokens"],
    queryFn: getTokens,
    refetchInterval: 60_000,
    retry: 1,
  });

  if (authLoading || isAuthed) return null;

  const tokens = data?.tokens ?? [];

  return (
    <section className="tj-market-board" aria-labelledby="tj-market-title">
      <header className="tj-market-head">
        <div>
          <p className="tj-market-eyebrow"><Radio size={13} aria-hidden /> Public market</p>
          <h2 id="tj-market-title">The market</h2>
          <p className="tj-market-copy">Browse public prices and token status. Your mandates stay private until you sign in.</p>
        </div>
      </header>

      <p className="tj-market-scroll-hint">Swipe to browse all tickers →</p>

      {isLoading ? (
        <div className="tj-market-message"><Spinner label="Loading market references…" /></div>
      ) : isError ? (
        <div className="tj-market-message" role="status">
          <span>Market references are temporarily unavailable.</span>
          <button className="tj-btn" type="button" onClick={() => void refetch()} disabled={isFetching}>Retry</button>
        </div>
      ) : tokens.length === 0 ? (
        <div className="tj-market-message" role="status">No token references are available yet.</div>
      ) : (
        <div className="tj-market-grid">
          {tokens.map((token) => {
            const state = tokenState(token);
            const isTrading = state === "Trading";
            return (
              <article className="tj-market-token" key={token.address}>
                <div className="tj-market-token-top">
                  <TokenMark ticker={token.ticker} />
                  <div className="tj-market-token-name">
                    <strong>{token.ticker}</strong>
                    <span>{token.priceSource === "mock" ? "Mock reference" : token.priceSource === "chainlink" ? "Chainlink reference" : token.priceSource === "robinhoodApi" ? "API reference" : "Reference unavailable"}</span>
                  </div>
                  <span className={`tj-market-state${isTrading ? " is-live" : ""}`}>
                    {isTrading ? <Activity size={13} aria-hidden /> : <TriangleAlert size={13} aria-hidden />}
                    {state}
                  </span>
                </div>
                <div className="tj-market-price-row">
                  <strong>{token.priceUsdg ? `${formatPrice(token.priceUsdg)} USDG` : "No price"}</strong>
                  <span>{token.priceAgeSeconds === null ? "No timestamp" : `Updated ${ageLabel(token.priceAgeSeconds)}`}</span>
                </div>
                <Sparkline ticker={token.ticker} />
                {(token.tokenPaused || token.multiplierChanged || token.halted || token.priceAgeSeconds === null) && (
                  <Badge tone="warn">Check before trading</Badge>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className="tj-market-note">Reference prices are indicative and may be stale. Stock Tokens are debt obligations, not shares or equity.</p>
    </section>
  );
}
