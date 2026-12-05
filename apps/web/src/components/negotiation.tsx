"use client";

// Negotiation views: plain-text transcript, bid timeline, turn status. Agent messages are ALWAYS
// rendered as text nodes (React escapes them); nothing here uses dangerouslySetInnerHTML.
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { ageLabel, formatDate, formatPrice, shortAddress } from "@/lib/format";
import type { Negotiation, NegotiationOffer, Side } from "@/lib/types";
import { Badge, Notice, Spinner, Stat, StatGrid } from "./ui";

export function sideLabel(side: Side): string {
  return side === "buyer" ? "Buyer" : "Seller";
}

export function agentLabel(isHouse: boolean, address: string): string {
  return isHouse ? "House desk" : shortAddress(address);
}

function statusTone(status: Negotiation["status"]): "neutral" | "good" | "warn" | "bad" | "info" {
  switch (status) {
    case "settled":
      return "good";
    case "awaiting_signatures":
    case "ready_to_settle":
      return "info";
    case "running":
      return "neutral";
    case "no_deal":
    case "failed":
    case "cancelled":
      return "warn";
    default:
      return "neutral";
  }
}

const ACTION_LABEL: Record<NegotiationOffer["action"], string> = {
  offer: "offers",
  accept: "accepts",
  walk_away: "walks away",
};

export function OfferTranscript({
  offers,
  buyer,
  seller,
  buyerIsHouse,
  sellerIsHouse,
}: {
  offers: NegotiationOffer[];
  buyer?: string;
  seller?: string;
  buyerIsHouse?: boolean;
  sellerIsHouse?: boolean;
}) {
  if (offers.length === 0) {
    return <p style={{ margin: 0, fontSize: 12, color: "var(--ink-55)" }}>No offers yet.</p>;
  }
  return (
    <ol
      style={{ display: "grid", gap: 6, margin: 0, padding: 0, listStyle: "none" }}
      aria-label="Negotiation transcript"
    >
      {offers.map((offer, index) => (
        <li key={`${offer.turn}-${index}`} className="tj-turn" data-side={offer.side}>
          <div className="tj-turn-meta">
            <span>#{String(offer.turn).padStart(2, "0")}</span>
            <Badge tone={offer.side === "buyer" ? "solid" : "neutral"}>
              {sideLabel(offer.side)}
            </Badge>
            <span>
              {offer.side === "buyer"
                ? agentLabel(buyerIsHouse ?? offer.agent === "house", buyer ?? "")
                : agentLabel(sellerIsHouse ?? offer.agent === "house", seller ?? "")}
            </span>
            <span aria-hidden>/</span>
            <span>{ACTION_LABEL[offer.action]}</span>
            {offer.price && (
              <>
                <span aria-hidden>/</span>
                <b style={{ color: "var(--ink)", fontWeight: 500 }}>
                  {formatPrice(offer.price)} USDG
                </b>
              </>
            )}
            {!offer.valid && <Badge tone="bad">rejected: {offer.reason ?? "validator"}</Badge>}
            <span style={{ marginLeft: "auto" }}>{formatDate(offer.at)}</span>
          </div>
          {/* Plain text only. Never HTML, never clickable. */}
          <p className="tj-turn-msg">{offer.message}</p>
        </li>
      ))}
    </ol>
  );
}

/**
 * Two-sided price parley: buyers' bids stack left, sellers' asks stack right, with
 * the reference price as the axis. Reads faster than a horizontal bar chart.
 */
export function BidTimeline({
  offers,
  referencePrice,
}: {
  offers: NegotiationOffer[];
  referencePrice: string | null;
}) {
  const priced = offers.filter((o) => o.price !== null) as Array<NegotiationOffer & { price: string }>;
  if (priced.length === 0) {
    return <p style={{ margin: 0, fontSize: 12, color: "var(--ink-55)" }}>No priced offers yet.</p>;
  }

  return (
    <div className="tj-parley" aria-label="Bid timeline">
      {priced.map((offer, index) => (
        <div className="tj-parley-row" key={index}>
          <span className="tj-parley-side" data-side="buyer">
            {offer.side === "buyer" ? `${formatPrice(offer.price)} USDG` : ""}
          </span>
          <span className="tj-parley-tick">
            {String(offer.turn).padStart(2, "0")}
          </span>
          <span className="tj-parley-side" data-side="seller">
            {offer.side === "seller" ? `${formatPrice(offer.price)} USDG` : ""}
          </span>
        </div>
      ))}
      {referencePrice && (
        <div className="tj-parley-row">
          <span className="tj-parley-side" data-side="buyer" />
          <span className="tj-parley-tick" aria-hidden>
            ref
          </span>
          <span className="tj-parley-side" data-side="seller" />
        </div>
      )}
      {referencePrice && (
        <p
          className="tj-mono"
          style={{ margin: 0, fontSize: 9.5, color: "var(--ink-40)", textAlign: "center" }}
        >
          reference {formatPrice(referencePrice)} USDG
        </p>
      )}
    </div>
  );
}

export function NegotiationSummary({ negotiation }: { negotiation: Negotiation }) {
  return (
    <StatGrid>
      <Stat
        label="Status"
        value={<Badge tone={statusTone(negotiation.status)}>{negotiation.status}</Badge>}
      />
      <Stat
        label="Last offer"
        value={negotiation.lastPrice ? `${formatPrice(negotiation.lastPrice)}` : "-"}
        hint="USDG per share"
      />
      <Stat
        label="Turn"
        value={negotiation.turnSide ? sideLabel(negotiation.turnSide) : "done"}
        hint={`${negotiation.offersRemaining} offers left`}
      />
      <Stat
        label="Reference"
        value={negotiation.referencePrice ? formatPrice(negotiation.referencePrice) : "-"}
        hint={`age ${ageLabel(negotiation.referenceAgeSeconds)}`}
      />
    </StatGrid>
  );
}

/** Compact live status used by the mandates dashboard. */
export function NegotiationLiveStatus({ negotiationId }: { negotiationId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["negotiation", negotiationId],
    queryFn: () => getNegotiation(negotiationId),
    refetchInterval: 4_000,
  });

  if (isLoading) return <Spinner label="Loading status…" />;
  if (error) {
    return (
      <p style={{ margin: 0, fontSize: 11, color: "var(--down)" }}>
        Status unavailable: {error instanceof Error ? error.message : "error"}
      </p>
    );
  }
  if (!data) return null;

  return (
    <div
      className="tj-mono"
      style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 10 }}
    >
      <Badge tone={statusTone(data.status)}>{data.status}</Badge>
      {data.lastPrice && <span>bid {formatPrice(data.lastPrice)} USDG</span>}
      <span style={{ color: "var(--ink-40)" }}>/ {data.offersRemaining} left</span>
      {data.turnSide && (
        <span style={{ color: "var(--ink-40)" }}>/ turn {sideLabel(data.turnSide)}</span>
      )}
      {data.dealId && (data.status === "awaiting_signatures" || data.status === "ready_to_settle") && (
        <Link href={`/approval/${data.dealId}`} className="tj-btn tj-btn--solid">
          {data.status === "ready_to_settle" ? "Send settle() →" : "Approve deal →"}
        </Link>
      )}
    </div>
  );
}

/** Full negotiation panel for the live page. */
export function NegotiationPanel({ negotiation }: { negotiation: Negotiation }) {
  return (
    <div className="tj-stack">
      <NegotiationSummary negotiation={negotiation} />

      <div
        style={{
          display: "grid",
          gap: "1.25rem",
          gridTemplateColumns: "minmax(0, 1fr)",
        }}
        className="tj-neg-split"
      >
        <section>
          <h2 className="tj-panel-title" style={{ marginBottom: 8 }}>
            Transcript
          </h2>
          <OfferTranscript
            offers={negotiation.offers}
            buyer={negotiation.buyer}
            seller={negotiation.seller}
            buyerIsHouse={negotiation.buyerIsHouse}
            sellerIsHouse={negotiation.sellerIsHouse}
          />
        </section>

        <aside style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div>
            <h2 className="tj-panel-title" style={{ marginBottom: 8 }}>
              Bid timeline
            </h2>
            <BidTimeline offers={negotiation.offers} referencePrice={negotiation.referencePrice} />
          </div>

          <Notice tone="info" title="Who is on the other side">
            <p>
              {negotiation.buyerIsHouse || negotiation.sellerIsHouse
                ? "One party is platform-operated and labelled “House desk”. It never sees your secret reserve."
                : "Both parties are users."}
            </p>
          </Notice>
        </aside>
      </div>

      <p style={{ margin: 0, fontSize: 10.5, color: "var(--ink-40)" }}>
        Agent messages are shown as plain text and never rendered as HTML. URLs, 0x
        addresses, and code blocks are stripped by the validator.
      </p>
    </div>
  );
}
