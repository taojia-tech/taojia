"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { NegotiationPanel } from "@/components/negotiation";
import { TokenMark } from "@/components/app/token-mark";
import { Badge, DEAL_STEPS, Notice, PageHead, Spinner, Steps } from "@/components/ui";

export default function NegotiationPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["negotiation", id],
    queryFn: () => getNegotiation(id),
    enabled: Boolean(id),
    refetchInterval: 3_000,
  });

  return (
    <div>
      <PageHead
        label="Mandates"
        title="The haggle"
        lede="Watch both agents move toward each other, then approve the price if you like it."
        actions={
          <>
            {data && (
              <Badge tone="solid">
                <TokenMark ticker={data.ticker} size={20} />
                {data.ticker}
              </Badge>
            )}
            <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw size={15} aria-hidden />
            {isFetching ? "Refreshing…" : "Refresh"}
            </button>
          </>
        }
        aside={
          <span className="tj-mono" style={{ fontSize: 10, color: "var(--ink-40)" }}>
            id: {id}
          </span>
        }
      />

      <div className="tj-stack" style={{ marginTop: 26 }}>
        {isLoading && <Spinner label="Loading negotiation…" />}

        {!isLoading && error && (
          <Notice tone="bad" title="Could not load negotiation">
            <p>{error instanceof Error ? error.message : "Something went wrong."}</p>
            <button type="button" className="tj-btn" style={{ marginTop: 8 }} onClick={() => void refetch()}>
              Retry
            </button>
          </Notice>
        )}

        {data && (
          <>
            <Steps steps={DEAL_STEPS} current={data.status === "settled" ? 4 : data.status === "ready_to_settle" ? 3 : data.status === "awaiting_signatures" ? 2 : 1} />
            {(data.status === "awaiting_signatures" || data.status === "ready_to_settle" || data.status === "settled") && data.dealId && (
              <Notice tone="good" title="Negotiation reached a deal">
                <p>
                  {data.status === "settled"
                    ? "The deal is settled."
                    : data.status === "ready_to_settle"
                      ? "Both parties signed. Send settle() before the deadline."
                      : "The deal is waiting for your approval."}{" "}
                  <Link href={`/approval/${data.dealId}`} style={{ textDecoration: "underline" }}>
                    Open the approval page
                  </Link>
                  .
                </p>
              </Notice>
            )}

            {(data.status === "no_deal" || data.status === "failed" || data.status === "cancelled") && (
              <Notice tone="warn" title="Negotiation ended without a deal">
                <p>
                  No deal this session. Your mandate can be matched again in the next round.
                </p>
              </Notice>
            )}

            <NegotiationPanel negotiation={data} />
          </>
        )}
      </div>
    </div>
  );
}
