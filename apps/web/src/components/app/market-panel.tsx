"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { STOCK_TOKENS } from "@/lib/chain";
import { PriceChart } from "./price-chart";
import { TOKEN_NAMES, TokenMark } from "./token-mark";

/** The big market chart: pick a token, then jump straight into a mandate for it. */
export function MarketPanel() {
  const [ticker, setTicker] = useState("AAPL");
  return (
    <section className="tj-market-panel" aria-label="Price chart">
      <div className="tj-market-panel-head">
        <h2>{TOKEN_NAMES[ticker] ?? ticker}</h2>
        <Link href={`/mandates/new?ticker=${ticker}`} className="tj-btn tj-btn--solid">
          <Plus size={16} aria-hidden /> Trade {ticker}
        </Link>
      </div>
      <div className="tj-market-picks" role="group" aria-label="Ticker">
        {STOCK_TOKENS.map((token) => (
          <button key={token.address} type="button" aria-pressed={ticker === token.ticker} onClick={() => setTicker(token.ticker)}>
            <TokenMark ticker={token.ticker} size={20} />
            {token.ticker}
          </button>
        ))}
      </div>
      <PriceChart ticker={ticker} height={300} />
    </section>
  );
}
