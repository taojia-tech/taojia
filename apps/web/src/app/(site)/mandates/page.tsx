"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cancelMandate, getMandates } from "@/lib/api";
import { RequireAuth } from "@/components/auth";
import {
  Archive, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Hourglass, Landmark, LayoutGrid,
  Lock, MessagesSquare, Percent, Plus, RefreshCw, Timer, Trash2,
} from "lucide-react";
import { HaggleStage } from "@/components/app/haggle-stage";
import { NegotiationLiveStatus } from "@/components/negotiation";
import { Badge, EmptyState, Notice, Spinner } from "@/components/ui";
import { formatDate, formatPrice } from "@/lib/format";
import type { Mandate, MandateStatus } from "@/lib/types";
import { GuestMarketBoard } from "@/components/app/guest-market-board";
import { TokenMark } from "@/components/app/token-mark";

const STATUS_TONE: Record<MandateStatus, "neutral" | "good" | "warn" | "bad" | "solid"> = {
  open: "solid",
  negotiating: "neutral",
  filled: "good",
  cancelled: "warn",
  expired: "warn",
};

const WAD = 10n ** 18n;

function sizeLabel(mandate: Mandate): string {
  try {
    if (mandate.multiplier) {
      const shares = (BigInt(mandate.qtyRaw) * BigInt(mandate.multiplier)) / WAD;
      const whole = shares / WAD;
      const frac = (shares % WAD).toString().padStart(18, "0").replace(/0+$/, "");
      return `${whole}${frac ? "." + frac.slice(0, 4) : ""}`;
    }
    return `${BigInt(mandate.qtyRaw)} raw`;
  } catch {
    return mandate.qtyRaw;
  }
}

const STAGES = [
  { label: "Open", icon: Hourglass },
  { label: "Haggling", icon: MessagesSquare },
  { label: "Filled", icon: BadgeCheck },
] as const;

const FILTERS = [
  { key: "all", label: "All", icon: LayoutGrid, match: () => true },
  { key: "open", label: "Open", icon: Hourglass, match: (s: MandateStatus) => s === "open" },
  { key: "live", label: "Haggling", icon: MessagesSquare, match: (s: MandateStatus) => s === "negotiating" },
  { key: "filled", label: "Filled", icon: BadgeCheck, match: (s: MandateStatus) => s === "filled" },
  { key: "closed", label: "Closed", icon: Archive, match: (s: MandateStatus) => s === "cancelled" || s === "expired" },
] as const;

/** One order, drawn as a trade ticket: side colour, token, terms, progress, actions. */
function Ticket({ mandate }: { mandate: Mandate }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => cancelMandate(mandate.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandates"] }),
  });
  const cancellable = mandate.status === "open" || mandate.status === "negotiating";
  const reached = mandate.status === "filled" ? 2 : mandate.status === "negotiating" ? 1 : 0;
  const closed = mandate.status === "cancelled" || mandate.status === "expired";
  const buy = mandate.side === "buyer";

  return (
    <article className="tj-ticket" data-side={mandate.side} data-closed={closed || undefined}>
      <div className="tj-ticket-side">
        {buy ? <ArrowUpRight size={20} aria-hidden /> : <ArrowDownRight size={20} aria-hidden />}
        <span>{buy ? "Buy" : "Sell"}</span>
      </div>
      <div className="tj-ticket-body">
        <header>
          <TokenMark ticker={mandate.ticker} size={52} />
          <div>
            <h3>{mandate.ticker}</h3>
            <p>
              {sizeLabel(mandate)} shares{mandate.targetPrice ? ` at ${formatPrice(mandate.targetPrice)} USDG` : ""}
            </p>
          </div>
          <Badge tone={STATUS_TONE[mandate.status]}>{mandate.status}</Badge>
        </header>

        <ol className="tj-track">
          {STAGES.map((stage, i) => (
            <li key={stage.label} data-on={!closed && i <= reached}>
              <stage.icon size={15} aria-hidden />
              {stage.label}
            </li>
          ))}
        </ol>

        <ul className="tj-ticket-meta">
          <li title="Minimum fill">
            <Percent size={14} aria-hidden /> min {mandate.minFillPct}%
          </li>
          <li title="Expires">
            <Timer size={14} aria-hidden /> {formatDate(mandate.expiresAt)}
          </li>
          <li title="Reserve is never shown">
            <Lock size={14} aria-hidden /> limit sealed
          </li>
          {mandate.counterpartyIsHouse && (
            <li>
              <Landmark size={14} aria-hidden /> House desk
            </li>
          )}
        </ul>

        {mandate.negotiationId && mandate.status === "negotiating" && (
          <NegotiationLiveStatus negotiationId={mandate.negotiationId} />
        )}

        {(mandate.negotiationId || cancellable) && (
          <div className="tj-row">
            {mandate.negotiationId && (
              <Link href={`/negotiations/${mandate.negotiationId}`} className="tj-btn tj-btn--solid">
                Open transcript <ArrowRight size={15} aria-hidden />
              </Link>
            )}
            {cancellable && (
              <button
                type="button"
                className="tj-btn tj-btn--danger"
                disabled={cancel.isPending}
                onClick={() => {
                  if (typeof window !== "undefined" && !window.confirm("Cancel this mandate?")) return;
                  cancel.mutate();
                }}
              >
                <Trash2 size={15} aria-hidden />
                {cancel.isPending ? "Cancelling…" : "Cancel mandate"}
              </button>
            )}
          </div>
        )}
        {cancel.error && <p className="tj-receipt-error">{cancel.error instanceof Error ? cancel.error.message : "Could not cancel."}</p>}
      </div>
    </article>
  );
}

function MandatesList() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["mandates"],
    queryFn: getMandates,
    refetchInterval: 10_000,
  });

  if (isLoading) return <Spinner label="Loading mandates…" />;
  if (error) {
    return (
      <Notice tone="bad" title="Could not load mandates">
        <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
        <button type="button" className="tj-btn" onClick={() => void refetch()}>
          <RefreshCw size={15} aria-hidden /> Retry
        </button>
      </Notice>
    );
  }

  const mandates = data?.mandates ?? [];
  const active = FILTERS.find((f) => f.key === filter)!;
  const shown = mandates.filter((m) => active.match(m.status));

  return (
    <section className="tj-board" aria-label="Your mandates">
      <div className="tj-board-head">
        <h2>Your book</h2>
        <div className="tj-tabs" role="group" aria-label="Filter mandates">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              <f.icon size={15} aria-hidden />
              {f.label}
              <b>{mandates.filter((m) => f.match(m.status)).length}</b>
            </button>
          ))}
        </div>
        <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw size={15} aria-hidden />
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {shown.length === 0 ? (
        <EmptyState title={mandates.length === 0 ? "No mandates on the book" : `Nothing ${active.label.toLowerCase()}`}>
          <Link className="tj-btn tj-btn--solid" href="/mandates/new">
            <Plus size={16} aria-hidden /> New mandate
          </Link>
        </EmptyState>
      ) : (
        <div className="tj-tickets">
          {shown.map((mandate) => (
            <Ticket key={mandate.id} mandate={mandate} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function MandatesPage() {
  return (
    <div>
      <HaggleStage>
        <h1 className="tj-page-title">Mandates</h1>
        <div>
          <p className="tj-page-lede">
            Set a target and a sealed limit. Two agents haggle, you sign only the price you like. Your
            secret reserve is never shown.
          </p>
          <Link href="/mandates/new" className="tj-btn tj-btn--solid tj-btn--lg">
            <Plus size={18} aria-hidden /> New mandate
          </Link>
        </div>
      </HaggleStage>

      <div style={{ marginTop: 26 }}>
        <GuestMarketBoard />
        <RequireAuth reason="Sign in to see your mandates." fallback={null}>
          <MandatesList />
        </RequireAuth>
      </div>
    </div>
  );
}
