"use client";

import { US_TIME_ZONE } from "@/lib/format";
import {
  Boxes, CalendarClock, Clock, Gauge, Landmark, Lock, OctagonPause, Power, PowerOff, RefreshCw,
  ShieldAlert, Spline, Target, TrendingUp,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getHouse } from "@/lib/api";
import { EmptyState, Notice, Spinner } from "@/components/ui";
import { CoinView } from "@/components/app/coin-view";
import { Poster } from "@/components/app/poster";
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

/** Large holdings are shortened ($4.1M) so tiles never overflow; the title keeps the exact figure. */
function shortUsd(value: number): string {
  if (Math.abs(value) < 10_000) return formatUsd(value);
  const compact = Math.abs(value).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
  return `${value < 0 ? "-" : ""}$${compact}`;
}

export default function HousePage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["house"],
    queryFn: getHouse,
    refetchInterval: 30_000,
  });

  const params = data?.parameters ?? DEFAULT_PARAMS;
  const running = Boolean(data?.enabled && !data?.halted);

  const inventory = data?.inventory ?? [];
  const largest = Math.max(1, ...inventory.map((r) => r.inventoryUsd));
  const limits = [
    { icon: Target, label: "Quote target", value: `± ${params.quoteSpreadPct}%`, note: "around the reference" },
    { icon: Lock, label: "Reserve (side limit)", value: `± ${params.reserveSpreadPct}%`, note: "never crossed" },
    { icon: Boxes, label: "Max inventory / ticker", value: formatUsd(params.maxInventoryUsdPerTicker), note: "per Stock Token" },
    { icon: Gauge, label: "Max deal size", value: formatUsd(params.maxDealUsd), note: "per negotiation" },
    { icon: ShieldAlert, label: "Daily stop-loss", value: formatUsd(params.dailyStopLossUsd), note: "then it halts" },
    { icon: Spline, label: "Model", value: params.usesLlm ? "LLM" : "Curve", note: params.usesLlm ? "language model" : "code concession curve, no LLM" },
  ];

  return (
    <div className="tj-page">
      <Poster
        tone="amber"
        glyph="掌柜"
        icon={Landmark}
        kicker="Platform counterparty"
        title="House desk"
        lede={
          data && !data.enabled ? (
            <>
              The house desk is switched off on this network. Mandates are matched between users only, so an order waits
              until another user posts the other side.
            </>
          ) : (
            <>
              Always there so early users have someone to haggle with. Always labelled <strong>House desk</strong>, never sees
              your secret reserve, quotes all 11 launch tokens.
            </>
          )
        }
        actions={
          <>
            <span className="tj-state" data-on={running}>
              {running ? <Power size={18} aria-hidden /> : <PowerOff size={18} aria-hidden />}
              {data ? (running ? "running" : "halted") : "unknown"}
            </span>
            <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw size={15} aria-hidden />
              {isFetching ? "Refreshing…" : "Refresh"}
            </button>
          </>
        }
      >
        <CoinView tickers={params.tickers} label="Tokens the house desk quotes" />
      </Poster>

      {isLoading && <Spinner label="Loading house data…" />}

      {!isLoading && error && (
        <Notice tone="warn" title="House data unavailable">
          <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
          <p>Parameters below are policy defaults, not live data.</p>
        </Notice>
      )}

      {data?.haltReason && (
        <Notice tone="warn" title="Halted">
          <p>{data.haltReason}</p>
        </Notice>
      )}

      <div className="tj-figures">
        <div data-sign={data ? Math.sign(data.pnlUsd) : 0}>
          <TrendingUp size={26} aria-hidden />
          <b>{data ? formatUsd(data.pnlUsd) : "-"}</b>
          <small>Total PnL</small>
        </div>
        <div data-sign={data ? Math.sign(data.pnlTodayUsd) : 0}>
          <CalendarClock size={26} aria-hidden />
          <b>{data ? formatUsd(data.pnlTodayUsd) : "-"}</b>
          <small>PnL today</small>
        </div>
        <div>
          <Boxes size={26} aria-hidden />
          <b title={data ? formatUsd(inventory.reduce((sum, r) => sum + r.inventoryUsd, 0)) : undefined}>
            {data ? shortUsd(inventory.reduce((sum, r) => sum + r.inventoryUsd, 0)) : "-"}
          </b>
          <small>Inventory value</small>
        </div>
        <div>
          <Clock size={26} aria-hidden />
          <b>{data?.updatedAt ? new Date(data.updatedAt).toLocaleTimeString("en-US", { timeZone: US_TIME_ZONE, hour: "2-digit", minute: "2-digit" }) + " ET" : "-"}</b>
          <small>{data?.updatedAt ? new Date(data.updatedAt).toLocaleDateString("en-US", { timeZone: US_TIME_ZONE }) : "Updated"}</small>
        </div>
      </div>

      <section className="tj-block">
        <h2>
          <Boxes size={22} aria-hidden /> Inventory
        </h2>
        {inventory.length > 0 ? (
          <ul className="tj-shelf">
            {inventory.map((row) => (
              <li key={row.ticker}>
                <TokenMark ticker={row.ticker} size={48} />
                <span>{row.ticker}</span>
                <b title={formatUsd(row.inventoryUsd)}>{shortUsd(row.inventoryUsd)}</b>
                <small>{row.shares} shares</small>
                {/* Bar length compares this holding with the largest one. */}
                <i aria-hidden>
                  <u style={{ width: `${Math.max(2, (row.inventoryUsd / largest) * 100)}%` }} />
                </i>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No inventory">The house desk may be disabled or holding no positions.</EmptyState>
        )}
      </section>

      <section className="tj-block">
        <h2>
          <Gauge size={22} aria-hidden /> Parameters
        </h2>
        <ul className="tj-limits">
          {limits.map((l) => (
            <li key={l.label}>
              <l.icon size={24} aria-hidden />
              <small>{l.label}</small>
              <b>{l.value}</b>
              <span>{l.note}</span>
            </li>
          ))}
        </ul>
        <p className="tj-halt">
          <OctagonPause size={18} aria-hidden />
          Auto-halt: feed older than 24h, oracle or token paused, pending multiplier, weekend.
        </p>
      </section>
    </div>
  );
}
