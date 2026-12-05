"use client";

import { RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getHistory } from "@/lib/api";
import { explorerTxUrl } from "@/lib/chain";
import { formatDate, formatShares, formatUsdg, shortAddress } from "@/lib/format";
import type { HistoryDeal } from "@/lib/types";
import { Badge, EmptyState, Notice, PageHead, Panel, Spinner, Stat, StatGrid } from "@/components/ui";
import { TokenMark } from "@/components/app/token-mark";

function partyLabel(address: string, isHouse: boolean): string {
  return isHouse ? "House desk" : shortAddress(address);
}

function HistoryRow({ deal }: { deal: HistoryDeal }) {
  const url = deal.txHash ? explorerTxUrl(deal.txHash) : null;
  return (
    <tr>
      <th scope="row">
        <div className="tj-history-asset">
          <TokenMark ticker={deal.ticker} size={32} />
          <span className="tj-druk" style={{ fontSize: 17 }}>
            {deal.ticker}
          </span>
        </div>
        <div className="tj-mono" style={{ fontSize: 9.5, color: "var(--ink-40)" }}>
          {formatDate(deal.settledAt)}
        </div>
      </th>
      <td>
        <div className="tj-kicker" style={{ fontSize: 8 }}>
          Size
        </div>
        <span className="tj-mono">{formatShares(deal.rawAmount)}</span>
      </td>
      <td>
        <div className="tj-kicker" style={{ fontSize: 8 }}>
          Total
        </div>
        <span className="tj-mono">{formatUsdg(deal.usdgAmount, 2)} USDG</span>
        <div className="tj-mono" style={{ fontSize: 9.5, color: "var(--ink-40)" }}>
          fee {formatUsdg(deal.feeTotal, 4)}
        </div>
      </td>
      <td>
        <div className="tj-mono" style={{ fontSize: 10.5 }}>
          {partyLabel(deal.buyer, deal.buyerIsHouse)} → {partyLabel(deal.seller, deal.sellerIsHouse)}
        </div>
        {(deal.buyerIsHouse || deal.sellerIsHouse) && (
          <div style={{ marginTop: 4 }}>
            <Badge tone="warn">house</Badge>
          </div>
        )}
      </td>
      <td>
        {url ? (
          <a
            className="tj-btn"
            href={url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            style={{ padding: "0.2rem 0.5rem", fontSize: 8.5 }}
          >
            Explorer ↗
          </a>
        ) : (
          <span className="tj-mono" style={{ fontSize: 10 }}>
            {shortAddress(deal.txHash, 6)}
          </span>
        )}
      </td>
    </tr>
  );
}

export default function HistoryPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["history"],
    queryFn: getHistory,
    refetchInterval: 30_000,
  });

  const deals = data?.deals ?? [];
  const notional = deals.reduce((sum, d) => {
    try {
      return sum + Number(BigInt(d.usdgAmount)) / 1e6;
    } catch {
      return sum;
    }
  }, 0);
  const fees = deals.reduce((sum, d) => {
    if (d.feeTotal === null) return sum;
    try {
      return sum + Number(BigInt(d.feeTotal)) / 1e6;
    } catch {
      return sum;
    }
  }, 0);

  return (
    <div>
      <PageHead
        label="Trade"
        title="Done deals"
        lede={
          <>
            Settled deals read from the <span className="tj-mono">Settled</span> event by the
            indexer. Every row links to its transaction on the explorer.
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
        <StatGrid>
          <Stat label="Deals" value={String(deals.length).padStart(2, "0")} />
          <Stat
            label="Notional"
            value={notional.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            hint="USDG settled"
          />
          <Stat
            label="Fees"
            value={fees.toLocaleString("en-US", { maximumFractionDigits: 2 })}
            hint="USDG to treasury"
          />
          <Stat label="Status" value={isLoading ? "…" : error ? "stale" : "live"} />
        </StatGrid>

        <Panel flush>
          <div className="tj-panel-head">
            <h2 className="tj-panel-title">Settled tape</h2>
            <span className="tj-kicker">newest first</span>
          </div>

          {isLoading && (
            <div className="tj-panel-body">
              <Spinner label="Loading history…" />
            </div>
          )}

          {!isLoading && error && (
            <div className="tj-panel-body">
              <Notice tone="bad" title="Could not load history">
                <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
              </Notice>
            </div>
          )}

          {!isLoading && !error && deals.length === 0 && (
            <div className="tj-panel-body">
              <EmptyState title="No settled deals yet">
                Deals appear here once a <span className="tj-mono">settle()</span> transaction
                is confirmed.
              </EmptyState>
            </div>
          )}

          {deals.length > 0 && (
            <div className="tj-scroll">
              <table className="tj-table" style={{ minWidth: 760 }}>
                <caption>Settled deal history</caption>
                <thead>
                  <tr>
                    <th scope="col">Ticker</th>
                    <th scope="col">Size</th>
                    <th scope="col">Total</th>
                    <th scope="col">Parties</th>
                    <th scope="col">Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.map((deal) => (
                    <HistoryRow key={deal.dealId} deal={deal} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
