"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cancelMandate, getMandates } from "@/lib/api";
import { RequireAuth } from "@/components/auth";
import { ArrowRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { HaggleStage } from "@/components/app/haggle-stage";
import { NegotiationLiveStatus } from "@/components/negotiation";
import { Badge, EmptyState, Notice, Spinner, Stat, StatGrid } from "@/components/ui";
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

/** One line of the blotter. Expands in place instead of opening a new page. */
function BlotterRow({
  mandate,
  index,
  open,
  onToggle,
}: {
  mandate: Mandate;
  index: number;
  open: boolean;
  onToggle: () => void;
}) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => cancelMandate(mandate.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mandates"] }),
  });

  const cancellable = mandate.status === "open" || mandate.status === "negotiating";

  return (
    <div className="tj-row-item" data-open={open || undefined}>
      <button
        type="button"
        className="tj-row-btn"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`mandate-${mandate.id}`}
      >
        <span className="tj-row-idx">{String(index + 1).padStart(2, "0")}</span>

        <span className="tj-row-main">
          <TokenMark ticker={mandate.ticker} size={38} />
          <span className="tj-row-copy">
            <span style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span className="tj-druk" style={{ fontSize: 22, lineHeight: 1 }}>
                {mandate.ticker}
              </span>
              <span className="tj-mono" style={{ fontSize: 10, opacity: 0.6 }}>
                {mandate.side === "buyer" ? "BUY" : "SELL"} {sizeLabel(mandate)}
                {mandate.targetPrice ? ` @ ${formatPrice(mandate.targetPrice)}` : ""}
              </span>
            </span>
          </span>
        </span>

        <span className="tj-row-side">
          <Badge tone={STATUS_TONE[mandate.status]}>{mandate.status}</Badge>
          <span className="tj-mono" style={{ fontSize: 11, opacity: 0.4 }}>
            {open ? "−" : "+"}
          </span>
        </span>
      </button>

      {open && (
        <div className="tj-row-detail" id={`mandate-${mandate.id}`}>
          <dl style={{ margin: 0 }}>
            <div className="tj-kv">
              <dt>Side</dt>
              <dd>{mandate.side === "buyer" ? "Buy" : "Sell"}</dd>
            </div>
            <div className="tj-kv">
              <dt>Base shares</dt>
              <dd className="tj-mono">{sizeLabel(mandate)}</dd>
            </div>
            {mandate.targetPrice && (
              <div className="tj-kv">
                <dt>Target</dt>
                <dd className="tj-mono">{formatPrice(mandate.targetPrice)} USDG</dd>
              </div>
            )}
            <div className="tj-kv">
              <dt>Min fill</dt>
              <dd className="tj-mono">{mandate.minFillPct}%</dd>
            </div>
            <div className="tj-kv">
              <dt>Expires</dt>
              <dd className="tj-mono">{formatDate(mandate.expiresAt)}</dd>
            </div>
            {mandate.counterpartyIsHouse && (
              <div className="tj-kv">
                <dt>Counterparty</dt>
                <dd>House desk</dd>
              </div>
            )}
          </dl>

          <p style={{ margin: 0, fontSize: 10.5, color: "inherit", opacity: 0.55 }}>
            Your secret reserve is encrypted at rest and is never shown here or anywhere else.
          </p>

          {mandate.negotiationId && mandate.status === "negotiating" && (
            <NegotiationLiveStatus negotiationId={mandate.negotiationId} />
          )}

          <div className="tj-row">
            {mandate.negotiationId && (
              <Link href={`/negotiations/${mandate.negotiationId}`} className="tj-btn">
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

          {cancel.error && (
            <p style={{ margin: 0, fontSize: 11, color: "var(--down)" }}>
              {cancel.error instanceof Error ? cancel.error.message : "Could not cancel."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function MandatesList() {
  const [openId, setOpenId] = useState<string | null>(null);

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
        <button type="button" className="tj-btn" style={{ marginTop: 8 }} onClick={() => void refetch()}>
          Retry
        </button>
      </Notice>
    );
  }

  const mandates = data?.mandates ?? [];
  const open = mandates.filter((m) => m.status === "open").length;
  const live = mandates.filter((m) => m.status === "negotiating").length;
  const filled = mandates.filter((m) => m.status === "filled").length;

  return (
    <div className="tj-stack">
      <StatGrid>
        <Stat label="Book" value={String(mandates.length).padStart(2, "0")} hint="all mandates" />
        <Stat label="Open" value={String(open).padStart(2, "0")} hint="awaiting match" />
        <Stat label="Live" value={String(live).padStart(2, "0")} hint="negotiating now" />
        <Stat label="Filled" value={String(filled).padStart(2, "0")} hint="settled" />
      </StatGrid>

      <section>
        <div className="tj-panel-head">
          <h2 className="tj-panel-title">Blotter</h2>
          <div className="tj-row" style={{ gap: 10 }}>
            <span className="tj-kicker">tap a line</span>
            <button type="button" className="tj-btn tj-btn--bare" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw size={15} aria-hidden />
              {isFetching ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>

        {mandates.length === 0 ? (
          <EmptyState title="No mandates on the book">
            <Link className="tj-btn tj-btn--solid" href="/mandates/new">
              <Plus size={16} aria-hidden /> Create your first mandate
            </Link>
          </EmptyState>
        ) : (
          <div className="tj-blotter">
            {mandates.map((mandate, i) => (
              <BlotterRow
                key={mandate.id}
                mandate={mandate}
                index={i}
                open={openId === mandate.id}
                onToggle={() => setOpenId(openId === mandate.id ? null : mandate.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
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
