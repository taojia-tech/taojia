"use client";

import { ArrowRight, CircleSlash, Handshake, MessagesSquare, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { NegotiationPanel, statusLabel } from "@/components/negotiation";
import { TokenMark } from "@/components/app/token-mark";
import { DEAL_STEPS, Notice, Spinner, Steps } from "@/components/ui";

export default function NegotiationPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["negotiation", id],
    queryFn: () => getNegotiation(id),
    enabled: Boolean(id),
    refetchInterval: 3_000,
  });

  const done = data && (data.status === "awaiting_signatures" || data.status === "ready_to_settle" || data.status === "settled");
  const ended = data && (data.status === "no_deal" || data.status === "failed" || data.status === "cancelled");

  return (
    <div className="tj-room">
      <header className="tj-room-head">
        <span className="tj-poster-glyph" aria-hidden>
          讲价
        </span>
        {data ? <TokenMark ticker={data.ticker} size={68} /> : <MessagesSquare size={48} aria-hidden />}
        <div>
          <p className="tj-poster-kicker">
            <MessagesSquare size={15} aria-hidden /> Negotiation{data ? ` · ${data.ticker} · ${statusLabel(data.status)}` : ""}
          </p>
          <h1>The haggle</h1>
        </div>
        {data && <Steps steps={DEAL_STEPS} current={data.status === "settled" ? 4 : data.status === "ready_to_settle" ? 3 : data.status === "awaiting_signatures" ? 2 : 1} />}
        <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching} title={`Negotiation ${id}`}>
          <RefreshCw size={15} aria-hidden />
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {isLoading && <Spinner label="Loading negotiation…" />}

      {!isLoading && error && (
        <Notice tone="bad" title="Could not load negotiation">
          <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
          <button type="button" className="tj-btn" onClick={() => void refetch()}>
            Retry
          </button>
        </Notice>
      )}

      {data && done && data.dealId && (
        <div className="tj-banner" data-tone="deal">
          <Handshake size={40} aria-hidden />
          <div>
            <h2>Negotiation reached a deal{data.lastPrice ? ` at ${formatPrice(data.lastPrice)}` : ""}</h2>
            <p>
              {data.status === "settled"
                ? "The deal is settled."
                : data.status === "ready_to_settle"
                  ? "Both parties signed. Send settle() before the deadline."
                  : "The deal is waiting for your approval."}
            </p>
          </div>
          <Link href={`/approval/${data.dealId}`} className="tj-btn tj-btn--solid tj-btn--lg">
            Open the approval page <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
      )}

      {data && ended && (
        <div className="tj-banner" data-tone="none">
          <CircleSlash size={40} aria-hidden />
          <div>
            <h2>Negotiation ended without a deal</h2>
            <p>No deal this session. Your mandate can be matched again in the next round.</p>
          </div>
          <Link href="/mandates" className="tj-btn tj-btn--lg">
            Back to mandates
          </Link>
        </div>
      )}

      {data && <NegotiationPanel negotiation={data} />}
    </div>
  );
}
