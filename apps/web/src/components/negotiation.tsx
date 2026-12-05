"use client";

// Negotiation views: plain-text transcript, bid timeline, turn status. Agent messages are ALWAYS
// rendered as text nodes (React escapes them); nothing here uses dangerouslySetInnerHTML.
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bot, Landmark, Loader2, MessagesSquare, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { ageLabel, formatDate, formatPrice, shortAddress } from "@/lib/format";
import type { Negotiation, NegotiationOffer, Side } from "@/lib/types";
import { Parley } from "./app/parley";
import { Badge, Spinner } from "./ui";

export function sideLabel(side: Side): string {
  return side === "buyer" ? "Buyer" : "Seller";
}

export function agentLabel(isHouse: boolean, address: string): string {
  return isHouse ? "House desk" : shortAddress(address);
}

export function statusLabel(status: Negotiation["status"]): string {
  return status.replace(/_/g, " ");
}

export function statusTone(status: Negotiation["status"]): "neutral" | "good" | "warn" | "bad" | "info" {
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

/** Swaps long dashes for commas. */
function plainDashes(text: string): string {
  return text.replace(/\s*[\u2014\u2015]\s*/g, ", ");
}

export function OfferTranscript({
  offers,
  buyer,
  seller,
  buyerIsHouse,
  sellerIsHouse,
  thinking,
}: {
  offers: NegotiationOffer[];
  buyer?: string;
  seller?: string;
  buyerIsHouse?: boolean;
  sellerIsHouse?: boolean;
  /** Side whose agent is composing, while the session runs. */
  thinking?: Side | null;
}) {
  const list = useRef<HTMLOListElement | null>(null);
  // Follow the conversation as new bids arrive.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [offers.length, thinking]);

  if (offers.length === 0 && !thinking) {
    return <p className="tj-chat-empty">No offers yet.</p>;
  }
  return (
    <ol ref={list} className="tj-chat" aria-label="Negotiation transcript">
      {offers.map((offer, index) => {
        const house = offer.side === "buyer" ? buyerIsHouse : sellerIsHouse;
        return (
          <li key={`${offer.turn}-${index}`} className="tj-bubble" data-side={offer.side}>
            <span className="tj-bubble-who" aria-hidden>
              {house ? <Landmark size={18} /> : <Bot size={18} />}
            </span>
            <div className="tj-bubble-body">
              <p className="tj-bubble-meta">
                <b>{sideLabel(offer.side)}</b>
                <span>
                  {offer.side === "buyer"
                    ? agentLabel(buyerIsHouse ?? offer.agent === "house", buyer ?? "")
                    : agentLabel(sellerIsHouse ?? offer.agent === "house", seller ?? "")}
                </span>
                <span>
                  #{offer.turn} {ACTION_LABEL[offer.action]}
                </span>
                <time>{formatDate(offer.at)}</time>
              </p>
              {offer.price && (
                <p className="tj-bubble-price">
                  {formatPrice(offer.price)} <small>USDG</small>
                </p>
              )}
              {/* Plain text only. Never HTML, never clickable. */}
              <p className="tj-bubble-msg">{plainDashes(offer.message)}</p>
              {!offer.valid && <Badge tone="bad">rejected: {offer.reason ?? "validator"}</Badge>}
            </div>
          </li>
        );
      })}
      {thinking && (
        <li className="tj-bubble" data-side={thinking} data-thinking>
          <span className="tj-bubble-who" aria-hidden>
            <Bot size={18} />
          </span>
          <div className="tj-bubble-body">
            <p className="tj-bubble-meta">
              <Loader2 size={14} className="tj-spin" aria-hidden /> {sideLabel(thinking)} agent is thinking
            </p>
          </div>
        </li>
      )}
    </ol>
  );
}

/** One corner of the table: who sits there and where their price stands. */
function Corner({ negotiation, side }: { negotiation: Negotiation; side: Side }) {
  const house = side === "buyer" ? negotiation.buyerIsHouse : negotiation.sellerIsHouse;
  const mine = negotiation.offers.filter((o) => o.side === side && o.price !== null);
  const last = mine[mine.length - 1]?.price;
  return (
    <div className="tj-corner" data-side={side} data-turn={negotiation.status === "running" && negotiation.turnSide === side}>
      <span aria-hidden>{house ? <Landmark size={22} /> : <Bot size={22} />}</span>
      <div>
        <p>
          {side === "buyer" ? <ArrowUpRight size={14} aria-hidden /> : <ArrowDownRight size={14} aria-hidden />}
          {sideLabel(side)} · {agentLabel(house, negotiation[side])}
        </p>
        <b>{last ? formatPrice(last) : "-"}</b>
      </div>
    </div>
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
    <div className="tj-live-status">
      <p>
        <Activity size={15} aria-hidden />
        <span>
          <b>{data.lastPrice ? `${formatPrice(data.lastPrice)} USDG` : statusLabel(data.status)}</b>
          {data.status === "running"
            ? `${data.turnSide ? `${sideLabel(data.turnSide)} to move · ` : ""}${data.offersRemaining} offers left`
            : statusLabel(data.status)}
        </span>
      </p>
      {data.dealId && (data.status === "awaiting_signatures" || data.status === "ready_to_settle") && (
        <Link href={`/approval/${data.dealId}`} className="tj-btn tj-btn--solid">
          {data.status === "ready_to_settle" ? "Send settle()" : "Approve deal"}
          <ArrowRight size={15} aria-hidden />
        </Link>
      )}
    </div>
  );
}

/** Full negotiation panel for the live page. */
export function NegotiationPanel({ negotiation }: { negotiation: Negotiation }) {
  const running = negotiation.status === "running";
  const house = negotiation.buyerIsHouse || negotiation.sellerIsHouse;
  return (
    <div className="tj-table">
      <div className="tj-table-left">
        <div className="tj-corners">
          <Corner negotiation={negotiation} side="buyer" />
          <Corner negotiation={negotiation} side="seller" />
        </div>

        <Parley
          offers={negotiation.offers.filter((o) => o.price !== null).map((o) => ({ side: o.side, price: o.price! }))}
          reference={negotiation.referencePrice}
          deal={negotiation.dealId ? negotiation.lastPrice : null}
          ticker={negotiation.ticker}
          fill
          caption={`${
            running
              ? `${negotiation.offersRemaining} offers left`
              : negotiation.dealId
                ? "Handshake marks the price"
                : "Session closed"
          } · reference age ${ageLabel(negotiation.referenceAgeSeconds)}`}
        />
      </div>

      <section className="tj-table-talk" aria-label="What they said">
        <h2>
          <MessagesSquare size={18} aria-hidden /> What they said
        </h2>
        <OfferTranscript
          offers={negotiation.offers}
          buyer={negotiation.buyer}
          seller={negotiation.seller}
          buyerIsHouse={negotiation.buyerIsHouse}
          sellerIsHouse={negotiation.sellerIsHouse}
          thinking={running ? negotiation.turnSide : null}
        />
        <p className="tj-table-note">
          <ShieldCheck size={16} aria-hidden />
          {house
            ? "One party is platform-operated and labelled “House desk”. It never sees your secret reserve."
            : "Both parties are users."}{" "}
          Messages are plain text; links, addresses and code are stripped.
        </p>
      </section>
    </div>
  );
}
