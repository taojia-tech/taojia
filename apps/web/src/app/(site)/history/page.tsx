"use client";

import { ArrowRight, Coins, ExternalLink, Handshake, Landmark, RefreshCw, ScrollText, UserRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getHistory } from "@/lib/api";
import { explorerTxUrl } from "@/lib/chain";
import { formatDate, formatShares, formatUsdg, shortAddress } from "@/lib/format";
import type { HistoryDeal } from "@/lib/types";
import { EmptyState, Notice, Spinner } from "@/components/ui";
import { CoinView } from "@/components/app/coin-view";
import { Poster } from "@/components/app/poster";
import { TokenMark } from "@/components/app/token-mark";

function partyLabel(address: string, isHouse: boolean): string {
  return isHouse ? "House desk" : shortAddress(address);
}

function micro(value: string | null): number {
  if (value === null) return 0;
  try {
    return Number(BigInt(value)) / 1e6;
  } catch {
    return 0;
  }
}

function Party({ role, address, isHouse }: { role: string; address: string; isHouse: boolean }) {
  return (
    <span className="tj-party" data-house={isHouse || undefined}>
      {isHouse ? <Landmark size={18} aria-hidden /> : <UserRound size={18} aria-hidden />}
      <span>
        <small>{role}</small>
        {partyLabel(address, isHouse)}
      </span>
    </span>
  );
}

function DealCard({ deal }: { deal: HistoryDeal }) {
  const url = deal.txHash ? explorerTxUrl(deal.txHash) : null;
  return (
    <li className="tj-done">
      <div className="tj-done-asset">
        <TokenMark ticker={deal.ticker} size={52} />
        <div>
          <b>{deal.ticker}</b>
          <small>{formatShares(deal.rawAmount)} shares</small>
        </div>
      </div>
      <div className="tj-done-total">
        <TokenMark ticker="USDG" size={28} />
        <div>
          <b>{formatUsdg(deal.usdgAmount, 2)}</b>
          <small>fee {formatUsdg(deal.feeTotal, 4)}</small>
        </div>
      </div>
      <div className="tj-done-parties">
        <Party role="Buyer" address={deal.buyer} isHouse={deal.buyerIsHouse} />
        <ArrowRight size={18} aria-hidden />
        <Party role="Seller" address={deal.seller} isHouse={deal.sellerIsHouse} />
      </div>
      <div className="tj-done-end">
        <time>{formatDate(deal.settledAt)}</time>
        {url ? (
          <a className="tj-btn" href={url} target="_blank" rel="noopener noreferrer nofollow">
            <ExternalLink size={15} aria-hidden /> Explorer
          </a>
        ) : (
          <code>{shortAddress(deal.txHash, 6)}</code>
        )}
      </div>
    </li>
  );
}

export default function HistoryPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["history"],
    queryFn: getHistory,
    refetchInterval: 30_000,
  });

  const deals = data?.deals ?? [];
  const notional = deals.reduce((sum, d) => sum + micro(d.usdgAmount), 0);
  const fees = deals.reduce((sum, d) => sum + micro(d.feeTotal), 0);

  // Volume per ticker, biggest first: drives the coin carousel and the share bars.
  const volume = new Map<string, number>();
  for (const d of deals) volume.set(d.ticker, (volume.get(d.ticker) ?? 0) + micro(d.usdgAmount));
  const ranked = [...volume.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const coins = ranked.length > 0 ? ranked.map(([t]) => t) : ["USDG"];

  return (
    <div className="tj-page">
      <Poster
        tone="mint"
        glyph="记录"
        icon={ScrollText}
        kicker="Settled on-chain"
        title="Done deals"
        actions={
          <>
            <div className="tj-big">
              <TokenMark ticker="USDG" size={40} />
              <b>{isLoading ? "…" : notional.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b>
              <small>USDG settled</small>
            </div>
            <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw size={15} aria-hidden />
              {isFetching ? "Refreshing…" : "Refresh"}
            </button>
          </>
        }
      >
        <CoinView tickers={coins} label="Traded tokens" />
      </Poster>

      <div className="tj-figures">
        <div>
          <Handshake size={26} aria-hidden />
          <b>{String(deals.length).padStart(2, "0")}</b>
          <small>Deals</small>
        </div>
        <div>
          <Coins size={26} aria-hidden />
          <b>{fees.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b>
          <small>USDG fees to treasury</small>
        </div>
        <div className="tj-figures-wide">
          {ranked.length === 0 ? (
            <small>Volume per token appears after the first settlement.</small>
          ) : (
            ranked.map(([t, v]) => (
              <p key={t}>
                <TokenMark ticker={t} size={22} />
                <span>{t}</span>
                <i style={{ width: `${Math.max(4, (v / ranked[0]![1]) * 100)}%` }} />
                <em>{v.toLocaleString("en-US", { maximumFractionDigits: 0 })}</em>
              </p>
            ))
          )}
        </div>
      </div>

      {isLoading && <Spinner label="Loading history…" />}

      {!isLoading && error && (
        <Notice tone="bad" title="Could not load history">
          <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
        </Notice>
      )}

      {!isLoading && !error && deals.length === 0 && (
        <EmptyState title="No settled deals yet">
          Deals appear here once a <span className="tj-mono">settle()</span> transaction is confirmed.
        </EmptyState>
      )}

      {deals.length > 0 && (
        <ul className="tj-tape" aria-label="Settled deal history, newest first">
          {deals.map((deal) => (
            <DealCard key={deal.dealId} deal={deal} />
          ))}
        </ul>
      )}
    </div>
  );
}
