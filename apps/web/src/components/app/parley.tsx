"use client";

// The haggle as a price ladder: buyer bids step up, seller asks step down, and the
// handshake marks where they met. Flat colour, arrows for offers. Display only.
import { useCallback, useState, type ReactNode } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Handshake, Lock, Minus, Target } from "lucide-react";
import { TokenMark } from "./token-mark";

export interface ParleyOffer {
  side: "buyer" | "seller";
  /** USDG per base share as a decimal string. */
  price: string;
}

const COLOR = { buyer: "#1c4bff", seller: "#e8273f" } as const;
const INK = "#0b0c10";

export function Parley({
  offers,
  reference,
  deal,
  caption,
  ticker,
  fill,
}: {
  offers: ParleyOffer[];
  reference?: string | null;
  /** Agreed price; draws the handshake. */
  deal?: string | null;
  caption?: ReactNode;
  ticker?: string;
  /** Take the height of the parent instead of deriving it from the width. */
  fill?: boolean;
}) {
  // Draw at the real pixel width so labels stay the same size on a phone and a wide screen.
  const [W, setWidth] = useState(640);
  const [boxHeight, setHeight] = useState(0);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setWidth(Math.max(280, Math.round(entry.contentRect.width)));
      setHeight(Math.round(entry.contentRect.height));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const H = fill && boxHeight > 0 ? Math.max(150, boxHeight) : Math.round(Math.min(360, Math.max(250, W * 0.42)));
  const PAD = { top: 34, right: 84, bottom: 30, left: 14 };
  const points = offers.map((offer, index) => ({ ...offer, index, value: Number(offer.price) }));
  const ref = reference ? Number(reference) : null;
  const dealValue = deal ? Number(deal) : null;
  const values = [...points.map((p) => p.value), ref, dealValue].filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );

  const head = (
    <div className="tj-parley-head">
      <span className="tj-parley-title">
        {ticker && <TokenMark ticker={ticker} size={30} />}
        <span className="tj-parley-key" data-k="buy">
          <ArrowUpRight size={15} aria-hidden /> Buyer bids
        </span>
        <span className="tj-parley-key" data-k="sell">
          <ArrowDownRight size={15} aria-hidden /> Seller asks
        </span>
        {ref !== null && (
          <span className="tj-parley-key">
            <Minus size={15} aria-hidden /> Reference
          </span>
        )}
      </span>
      {caption && <span>{caption}</span>}
    </div>
  );

  if (points.length === 0) {
    return (
      <figure className="tj-parley" data-fill={fill || undefined}>
        {head}
        <div className="tj-parley-empty">The agents are taking their seats. First bid in a few seconds.</div>
      </figure>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const room = (max - min || max * 0.002) * 0.18;
  const lo = min - room;
  const hi = max + room;
  const slots = Math.max(points.length + (dealValue !== null ? 1 : 0), 4);
  const step = (W - PAD.left - PAD.right) / slots;
  const x = (slot: number) => PAD.left + slot * step + step / 2;
  const y = (value: number) => PAD.top + (1 - (value - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const dealX = x(points.length);
  const summary = `${points.length} offers${dealValue !== null ? `, deal at ${dealValue} USDG` : ""}`;

  return (
    <figure className="tj-parley" data-fill={fill || undefined}>
      {head}
      <div ref={measure} className="tj-parley-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Negotiation chart: ${summary}`}>
          {Array.from({ length: slots }, (_, i) => (
            <rect key={i} x={PAD.left + i * step} y={0} width={step} height={H} fill={i % 2 ? "#ffffff" : "#f3f4f7"} />
          ))}
          {ref !== null && (
            <g>
              <line x1={PAD.left} x2={W - PAD.right + 6} y1={y(ref)} y2={y(ref)} stroke={INK} strokeWidth="1" opacity="0.45" />
              <rect x={W - PAD.right + 6} y={y(ref) - 11} width={PAD.right - 8} height="22" rx="4" fill={INK} />
              <text x={W - PAD.right / 2 + 2} y={y(ref) + 4} textAnchor="middle" fontSize="11.5" fill="#fff">
                {ref.toFixed(2)}
              </text>
            </g>
          )}
          {(["buyer", "seller"] as const).map((side) => {
            const mine = points.filter((p) => p.side === side);
            if (mine.length === 0) return null;
            // A price holds until its owner moves again: draw it as a staircase.
            let path = "";
            mine.forEach((p, i) => {
              path += i ? `H${x(p.index)}V${y(p.value)}` : `M${x(p.index)} ${y(p.value)}`;
            });
            const last = mine[mine.length - 1]!;
            if (dealValue !== null) path += `H${dealX}V${y(dealValue)}`;
            return (
              <g key={side}>
                <path className="tj-parley-line" d={path} pathLength={1} stroke={COLOR[side]} />
                {mine.map((p) => {
                  const cy = y(p.value);
                  const cx = x(p.index);
                  const up = side === "buyer";
                  return (
                    <g key={p.index} className="tj-parley-point" style={{ animationDelay: `${0.15 + p.index * 0.1}s` }}>
                      <path
                        d={up ? `M${cx} ${cy - 8}L${cx + 9} ${cy + 7}H${cx - 9}Z` : `M${cx} ${cy + 8}L${cx + 9} ${cy - 7}H${cx - 9}Z`}
                        fill={COLOR[side]}
                        stroke="#fff"
                        strokeWidth="2"
                      />
                      {(W > 520 || p.index === 0 || p.index === last.index) && (
                        <text x={cx} y={cy + (up ? -15 : 24)} textAnchor="middle" fontSize="11.5" fill={COLOR[side]}>
                          {p.value.toFixed(2)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
          {dealValue !== null && (
            <g className="tj-parley-point" style={{ animationDelay: `${0.2 + points.length * 0.1}s` }}>
              <rect x={dealX - 17} y={y(dealValue) - 17} width="34" height="34" rx="8" fill={INK} />
              <Handshake x={dealX - 11} y={y(dealValue) - 11} width={22} height={22} color="#fff" />
              <text x={dealX} y={y(dealValue) - 25} textAnchor="middle" fontSize="13.5" fill={INK}>
                {dealValue.toFixed(2)}
              </text>
            </g>
          )}
        </svg>
      </div>
    </figure>
  );
}

/**
 * The mandate as a price ladder: the market, your public target, and the sealed
 * limit your agent will never cross. Only the browser sees these numbers.
 */
export function Envelope({
  ticker,
  side,
  reference,
  target,
  reserve,
}: {
  ticker: string;
  side: "buyer" | "seller";
  reference: number | null;
  target: number | null;
  reserve: number | null;
}) {
  const buying = side === "buyer";
  const limit = {
    key: "limit",
    icon: Lock,
    label: buying ? "Never pay above" : "Never sell below",
    note: "Your secret reserve",
    value: reserve,
  };
  const market = { key: "ref", icon: Activity, label: "Market now", note: `${ticker} reference price`, value: reference };
  const aim = { key: "target", icon: Target, label: "Your target", note: "The price you ask for", value: target };
  // Highest price on top. Until all three exist, keep the usual order for this side.
  const usual = buying ? [limit, market, aim] : [aim, market, limit];
  const complete = usual.every((r) => r.value !== null && r.value > 0);
  const rows = complete ? [...usual].sort((a, b) => b.value! - a.value!) : usual;

  const gap = (value: number) => {
    if (!reference) return null;
    const pct = ((value - reference) / reference) * 100;
    return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
  };

  return (
    <div className="tj-ladder" data-side={side}>
      <div className="tj-ladder-head">
        <TokenMark ticker={ticker} size={34} />
        <strong>{buying ? `Buying ${ticker}` : `Selling ${ticker}`}</strong>
        <span>
          <Lock size={14} aria-hidden /> Limit stays sealed
        </span>
      </div>
      <ol className="tj-ladder-rows">
        {rows.map((r) => {
          const set = r.value !== null && r.value > 0;
          return (
            <li key={r.key} data-k={r.key} data-set={set}>
              <r.icon size={20} aria-hidden />
              <span>
                <b>{r.label}</b>
                <small>{r.note}</small>
              </span>
              <em>
                {set ? r.value!.toFixed(2) : r.key === "ref" ? "…" : "Not set"}
                {set && r.key !== "ref" && gap(r.value!) && <small>{gap(r.value!)} vs market</small>}
              </em>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
