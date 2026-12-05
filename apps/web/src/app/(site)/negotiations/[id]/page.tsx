"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { NegotiationPanel } from "@/components/negotiation";
import { Badge, Notice, PageHead, Panel, Spinner } from "@/components/ui";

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
        title="Negotiation"
        lede="A human-readable agent transcript, the bid timeline, and the reference price with its data age."
        actions={
          <>
            {data && <Badge tone="solid">{data.ticker}</Badge>}
            <button type="button" className="tj-btn" onClick={() => void refetch()} disabled={isFetching}>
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

            <Panel>
              <NegotiationPanel negotiation={data} />
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
