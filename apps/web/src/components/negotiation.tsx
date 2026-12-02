"use client";

// Negotiation views: plain-text transcript, bid timeline, turn status. Agent messages are ALWAYS
// rendered as text nodes (React escapes them); nothing here uses dangerouslySetInnerHTML.
import { useQuery } from "@tanstack/react-query";
import { getNegotiation } from "@/lib/api";
import { ageLabel, formatDate, formatPrice, shortAddress } from "@/lib/format";
import type { Negotiation, NegotiationOffer, Side } from "@/lib/types";
import { Badge, Notice, Spinner, Stat } from "./ui";

export function sideLabel(side: Side): string {
  return side === "buyer" ? "Pembeli" : "Penjual";
}

export function agentLabel(isHouse: boolean, address: string): string {
  return isHouse ? "Agent rumah" : shortAddress(address);
}

function statusTone(status: Negotiation["status"]): "neutral" | "good" | "warn" | "bad" | "info" {
  switch (status) {
    case "settled":
      return "good";
    case "awaiting_signatures":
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
  offer: "menawar",
  accept: "menerima",
  walk_away: "mundur",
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
    return <p className="text-sm text-slate-400">Belum ada tawaran.</p>;
  }
  return (
    <ol className="space-y-2" aria-label="Transkrip negosiasi">
      {offers.map((offer, index) => (
        <li
          key={`${offer.turn}-${index}`}
          className="rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="tj-mono">#{offer.turn}</span>
            <Badge tone={offer.side === "buyer" ? "info" : "warn"}>{sideLabel(offer.side)}</Badge>
            <span>
              {offer.side === "buyer"
                ? agentLabel(buyerIsHouse ?? offer.agent === "house", buyer ?? "")
                : agentLabel(sellerIsHouse ?? offer.agent === "house", seller ?? "")}
            </span>
            <span>·</span>
            <span>{ACTION_LABEL[offer.action]}</span>
            {offer.price && (
              <>
                <span>·</span>
                <span className="font-semibold text-slate-200">{formatPrice(offer.price)} USDG</span>
              </>
            )}
            {!offer.valid && <Badge tone="bad">ditolak: {offer.reason ?? "validator"}</Badge>}
            <span className="ml-auto">{formatDate(offer.at)}</span>
          </div>
          {/* Plain text only. Never HTML, never clickable. */}
          <p className="mt-1 whitespace-pre-wrap break-words text-slate-200">{offer.message}</p>
        </li>
      ))}
    </ol>
  );
}

export function BidTimeline({
  offers,
  referencePrice,
}: {
  offers: NegotiationOffer[];
  referencePrice: string | null;
}) {
  const priced = offers.filter((o) => o.price !== null) as Array<NegotiationOffer & { price: string }>;
  if (priced.length === 0) {
    return <p className="text-sm text-slate-400">Belum ada tawaran berharga.</p>;
  }

  const values = priced.map((o) => Number(o.price));
  if (referencePrice) values.push(Number(referencePrice));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  return (
    <ol className="space-y-2" aria-label="Garis waktu tawaran">
      {priced.map((offer, index) => {
        const pct = ((Number(offer.price) - min) / span) * 100;
        return (
          <li key={index} className="text-sm">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                #{offer.turn} {sideLabel(offer.side)}
              </span>
              <span className="font-semibold text-slate-200">{formatPrice(offer.price)}</span>
            </div>
            <div className="mt-1 h-2 w-full rounded-full bg-slate-800" aria-hidden>
              <div
                className={`h-2 rounded-full ${offer.side === "buyer" ? "bg-sky-400" : "bg-amber-400"}`}
                style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
              />
            </div>
          </li>
        );
      })}
      {referencePrice && (
        <li className="pt-1 text-xs text-slate-400">
          Harga acuan: <span className="font-semibold text-slate-300">{formatPrice(referencePrice)}</span>
        </li>
      )}
    </ol>
  );
}

export function NegotiationSummary({ negotiation }: { negotiation: Negotiation }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Status" value={<Badge tone={statusTone(negotiation.status)}>{negotiation.status}</Badge>} />
      <Stat
        label="Tawaran terakhir"
        value={negotiation.lastPrice ? `${formatPrice(negotiation.lastPrice)} USDG` : "—"}
      />
      <Stat
        label="Giliran"
        value={negotiation.turnSide ? sideLabel(negotiation.turnSide) : "selesai"}
        hint={`Sisa tawaran: ${negotiation.offersRemaining}`}
      />
      <Stat
        label="Harga acuan"
        value={negotiation.referencePrice ? formatPrice(negotiation.referencePrice) : "—"}
        hint={`Umur: ${ageLabel(negotiation.referenceAgeSeconds)}`}
      />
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

  if (isLoading) return <Spinner label="Memuat status negosiasi…" />;
  if (error) {
    return (
      <p className="text-xs text-rose-300">
        Status tidak tersedia: {error instanceof Error ? error.message : "kesalahan"}
      </p>
    );
  }
  if (!data) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
      <Badge tone={statusTone(data.status)}>{data.status}</Badge>
      {data.lastPrice && <span>tawaran: {formatPrice(data.lastPrice)} USDG</span>}
      <span>· sisa tawaran: {data.offersRemaining}</span>
      {data.turnSide && <span>· giliran: {sideLabel(data.turnSide)}</span>}
    </div>
  );
}

/** Full negotiation panel for the live page. */
export function NegotiationPanel({ negotiation }: { negotiation: Negotiation }) {
  return (
    <div className="space-y-5">
      <NegotiationSummary negotiation={negotiation} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section>
          <h2 className="mb-2 text-lg font-semibold">Transkrip percakapan</h2>
          <OfferTranscript
            offers={negotiation.offers}
            buyer={negotiation.buyer}
            seller={negotiation.seller}
            buyerIsHouse={negotiation.buyerIsHouse}
            sellerIsHouse={negotiation.sellerIsHouse}
          />
        </section>

        <aside className="space-y-4">
          <div>
            <h2 className="mb-2 text-lg font-semibold">Garis waktu tawaran</h2>
            <BidTimeline offers={negotiation.offers} referencePrice={negotiation.referencePrice} />
          </div>

          <Notice tone="info" title="Siapa lawannya">
            <p>
              {negotiation.buyerIsHouse || negotiation.sellerIsHouse
                ? "Salah satu pihak dioperasikan platform dan berlabel “Agent rumah”. Agent rumah tidak pernah melihat batas harga rahasiamu."
                : "Kedua pihak adalah pengguna."}
            </p>
          </Notice>
        </aside>
      </div>

      <p className="text-xs text-slate-400">
        Pesan agent ditampilkan sebagai teks polos dan tidak pernah dirender sebagai HTML. URL, alamat 0x,
        dan blok kode sudah dibuang oleh validator.
      </p>
    </div>
  );
}
