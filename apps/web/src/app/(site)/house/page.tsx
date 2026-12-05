"use client";

import { RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getHouse } from "@/lib/api";
import { Badge, EmptyState, KeyValue, Notice, PageHead, Panel, Spinner, Stat, StatGrid } from "@/components/ui";
import { TokenMark } from "@/components/app/token-mark";

const DEFAULT_PARAMS = {
  tickers: ["AAPL", "NVDA", "TSLA", "SPY", "QQQ", "MSFT", "GOOGL", "AMZN", "META", "SPCX"],
  quoteSpreadPct: 0.25,
  reserveSpreadPct: 0.1,
  maxInventoryUsdPerTicker: 300,
  maxDealUsd: 100,
  dailyStopLossUsd: 20,
  usesLlm: false,
};

function formatUsd(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export default function HousePage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["house"],
    queryFn: getHouse,
    refetchInterval: 30_000,
  });

  const params = data?.parameters ?? DEFAULT_PARAMS;
  const running = Boolean(data?.enabled && !data?.halted);

  return (
    <div>
      <PageHead
        label="Protocol"
        title="House desk"
        lede={
          <>
            The house desk exists so early users always have a counterparty. It is always
            labelled <strong>House desk</strong>, never sees your secret reserve, and is kept
            out of user metrics. It quotes from a deterministic concession curve, not an
            LLM, and never offers ANT.
          </>
        }
        actions={
          <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
            <RefreshCw size={15} aria-hidden />
            {isFetching ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      <div className="tj-stack" style={{ marginTop: 26 }}>
        {isLoading && <Spinner label="Loading house data…" />}

        {!isLoading && error && (
          <Notice tone="warn" title="House data unavailable">
            <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
            <p>Parameters below are policy defaults, not live data.</p>
          </Notice>
        )}

        <StatGrid>
          <Stat
            label="Status"
            value={
              data ? (
                running ? (
                  <Badge tone="good">running</Badge>
                ) : (
                  <Badge tone="warn">halted</Badge>
                )
              ) : (
                "-"
              )
            }
            hint={data?.haltReason ?? undefined}
          />
          <Stat label="Total PnL" value={data ? formatUsd(data.pnlUsd) : "-"} />
          <Stat
            label="PnL today"
            value={data ? formatUsd(data.pnlTodayUsd) : "-"}
            hint={`stop-loss ${formatUsd(params.dailyStopLossUsd)}`}
          />
          <Stat
            label="Updated"
            value={
              data?.updatedAt
                ? new Date(data.updatedAt).toLocaleTimeString("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "-"
            }
            hint={data?.updatedAt ? new Date(data.updatedAt).toLocaleDateString("en-US") : undefined}
          />
        </StatGrid>

        <div className="tj-grid-2">
          <Panel
            title="Inventory"
            subtitle="On-chain holdings; quote cap $300 per ticker and $100 per deal."
            flush
          >
            {data && data.inventory.length > 0 ? (
              <div className="tj-scroll">
                <table className="tj-table" style={{ minWidth: 380 }}>
                  <caption>House inventory per ticker</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ticker</th>
                      <th scope="col">Value (USD)</th>
                      <th scope="col">Shares</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inventory.map((row) => (
                      <tr key={row.ticker}>
                        <th scope="row" style={{ fontFamily: "TjMono, monospace", fontWeight: 500 }}>
                          <span className="tj-inventory-token">
                            <TokenMark ticker={row.ticker} size={30} />
                            {row.ticker}
                          </span>
                        </th>
                        <td className="tj-mono">{formatUsd(row.inventoryUsd)}</td>
                        <td className="tj-mono" style={{ color: "var(--ink-55)" }}>
                          {row.shares}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="tj-panel-body">
                <EmptyState title="No inventory">
                  The house desk may be disabled or holding no positions.
                </EmptyState>
              </div>
            )}
          </Panel>

          <Panel title="Parameters" subtitle="Defaults; calibrate against test data.">
            <dl style={{ margin: 0 }}>
              <KeyValue label="Tickers">
                <span className="tj-ticker-list">
                  {params.tickers.map((t) => (
                    <span key={t} title={t}>
                      <TokenMark ticker={t} size={26} />
                      <span className="sr-only">{t}</span>
                    </span>
                  ))}
                </span>
              </KeyValue>
              <KeyValue label="Quote target">ref ± {params.quoteSpreadPct}%</KeyValue>
              <KeyValue label="Reserve (side limit)">ref ± {params.reserveSpreadPct}%</KeyValue>
              <KeyValue label="Max inventory / ticker">
                {formatUsd(params.maxInventoryUsdPerTicker)}
              </KeyValue>
              <KeyValue label="Max deal size">{formatUsd(params.maxDealUsd)}</KeyValue>
              <KeyValue label="Daily stop-loss">{formatUsd(params.dailyStopLossUsd)}</KeyValue>
              <KeyValue label="Model">
                {params.usesLlm ? "LLM" : "code concession curve"}
              </KeyValue>
              <KeyValue label="Auto-halt">
                feed &gt; 24h, oracle/token paused, pending multiplier, weekend
              </KeyValue>
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}
