"use client";

// Two views of a Stock Token. "Candles" is TradingView's widget for the underlying
// listed stock (dense market candles). "Oracle" is the reference price the desk
// actually uses, which updates too rarely to make candles.
import { useEffect, useRef, useState } from "react";
import { PriceChart, type ChartLevel } from "./price-chart";

/** Tickers with a public listing on TradingView. ANT has none. */
const SYMBOLS: Record<string, string> = {
  AAPL: "NASDAQ:AAPL",
  NVDA: "NASDAQ:NVDA",
  TSLA: "NASDAQ:TSLA",
  SPY: "AMEX:SPY",
  QQQ: "NASDAQ:QQQ",
  MSFT: "NASDAQ:MSFT",
  GOOGL: "NASDAQ:GOOGL",
  AMZN: "NASDAQ:AMZN",
  META: "NASDAQ:META",
  SPCX: "NASDAQ:SPCX",
};

function TradingViewCandles({ symbol, height }: { symbol: string; height: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    widget.style.height = "100%";
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.async = true;
    // The embed script reads its settings from its own text.
    script.textContent = JSON.stringify({
      autosize: true,
      symbol,
      interval: "60",
      timezone: "Etc/UTC",
      theme: "light",
      style: "1",
      locale: "en",
      allow_symbol_change: false,
      hide_side_toolbar: true,
      withdateranges: true,
      save_image: false,
      calendar: false,
      support_host: "https://www.tradingview.com",
    });
    node.replaceChildren(widget, script);
    return () => node.replaceChildren();
  }, [symbol]);

  // The embed script overwrites the container's size, so the fixed height sits outside it.
  return (
    <div className="tj-tv" style={{ height }}>
      <div ref={host} className="tradingview-widget-container" />
    </div>
  );
}

export function StockChart({
  ticker,
  height = 300,
  levels,
  initial = "candles",
}: {
  ticker: string;
  height?: number;
  levels?: ChartLevel[];
  initial?: "candles" | "oracle";
}) {
  const [view, setView] = useState(initial);
  const symbol = SYMBOLS[ticker];
  const candles = view === "candles" && Boolean(symbol);

  return (
    <div className="tj-stock-chart">
      {symbol && (
        <div className="tj-chart-tabs" role="group" aria-label="Chart source">
          <button type="button" aria-pressed={candles} onClick={() => setView("candles")}>
            Candles
          </button>
          <button type="button" aria-pressed={!candles} onClick={() => setView("oracle")}>
            Oracle reference
          </button>
        </div>
      )}
      {candles ? (
        <>
          <TradingViewCandles symbol={symbol!} height={height + 80} />
          <p className="tj-chart-note">
            Candles of the listed stock by{" "}
            <a href={`https://www.tradingview.com/symbols/${symbol!.replace(":", "-")}/`} rel="noopener noreferrer nofollow" target="_blank">
              TradingView
            </a>
            . Deals are priced from the oracle reference, not from this chart.
          </p>
        </>
      ) : (
        <PriceChart ticker={ticker} height={height} levels={levels} />
      )}
    </div>
  );
}
