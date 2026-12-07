"use client";

// Two views of a Stock Token. "Candles" is market data: TradingView's widget for a
// listed stock, or GeckoTerminal's chart of the on-chain pool. The other view is the
// reference price the desk actually uses, which updates too rarely to make candles.
import { useEffect, useRef, useState } from "react";
import { PriceChart, type ChartLevel } from "./price-chart";

/** Tickers without a public listing: their USDG pool on Robinhood Chain. */
const POOLS: Record<string, string> = {
  ANT: "0x75ae79fd767a7cc410ab4eed13f8d3498e878d6a",
};

/** Tickers with a public listing on TradingView. */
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
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js";
    script.async = true;
    // The embed script reads its settings from its own text. The symbol overview widget
    // is used because it takes a candle size per range, so candles stay large.
    script.textContent = JSON.stringify({
      symbols: [[`${symbol}|5D`]],
      dateRanges: ["1d|5", "5d|30", "1m|240", "3m|1D", "12m|1W"],
      chartType: "candlesticks",
      upColor: "#089981",
      downColor: "#f23645",
      borderUpColor: "#089981",
      borderDownColor: "#f23645",
      wickUpColor: "#089981",
      wickDownColor: "#f23645",
      showVolume: true,
      autosize: true,
      width: "100%",
      height: "100%",
      colorTheme: "light",
      locale: "en",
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

function PoolCandles({ ticker, pool, height }: { ticker: string; pool: string; height: number }) {
  return (
    <div className="tj-tv" data-source="pool" style={{ height }}>
      <div className="tj-tv-zoom">
        <iframe
          title={`${ticker}/USDG pool candles`}
          src={`https://www.geckoterminal.com/robinhood/pools/${pool}?embed=1&info=0&swaps=0&light_chart=1&chart_type=price&resolution=15m`}
          loading="lazy"
        />
      </div>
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
  const pool = POOLS[ticker];
  const hasCandles = Boolean(symbol || pool);
  const candles = view === "candles" && hasCandles;
  const link = symbol
    ? `https://www.tradingview.com/symbols/${symbol.replace(":", "-")}/`
    : `https://www.geckoterminal.com/robinhood/pools/${pool}`;

  return (
    <div className="tj-stock-chart">
      {hasCandles && (
        <div className="tj-chart-tabs" role="group" aria-label="Chart source">
          <button type="button" aria-pressed={candles} onClick={() => setView("candles")}>
            Candles
          </button>
          <button type="button" aria-pressed={!candles} onClick={() => setView("oracle")}>
            {symbol ? "Oracle reference" : "Reference price"}
          </button>
        </div>
      )}
      {candles ? (
        <>
          {symbol ? (
            <TradingViewCandles symbol={symbol} height={height + 120} />
          ) : (
            <PoolCandles ticker={ticker} pool={pool!} height={height + 120} />
          )}
          <p className="tj-chart-note">
            {symbol ? "Candles of the listed stock by " : "Candles of on-chain trades in the Uniswap pool by "}
            <a href={link} rel="noopener noreferrer nofollow" target="_blank">
              {symbol ? "TradingView" : "GeckoTerminal"}
            </a>
            . Deals are priced from the reference price, not from this chart.
          </p>
        </>
      ) : (
        <PriceChart ticker={ticker} height={height} levels={levels} />
      )}
    </div>
  );
}
