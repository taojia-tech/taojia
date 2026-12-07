"use client";

// Reference-price chart (candles or line) from oracle updates. No volume: these are
// not trades. Rising candles are hollow and falling ones solid, so colour is never
// the only cue.
import { CandlestickChart, LineChart } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPriceHistory } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import type { Candle, PriceRange } from "@/lib/types";
import { Spinner } from "@/components/ui";

const RANGE_LABELS: Array<{ key: PriceRange; label: string }> = [
  { key: "24h", label: "24H" },
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
];

export function usePriceHistory(ticker: string, range: PriceRange) {
  return useQuery({
    queryKey: ["history-candles", ticker, range],
    queryFn: () => getPriceHistory(ticker, range),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    retry: 1,
  });
}

const money = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function timeLabel(t: number, range: PriceRange): string {
  const date = new Date(t * 1000);
  return range === "24h"
    ? date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function changePct(candles: Candle[]): number | null {
  if (candles.length === 0) return null;
  const first = Number(candles[0]!.o);
  const last = Number(candles[candles.length - 1]!.c);
  return first > 0 ? ((last - first) / first) * 100 : null;
}

export function Change({ candles }: { candles: Candle[] }) {
  const pct = changePct(candles);
  if (pct === null) return null;
  return (
    <span className="tj-chart-change" data-dir={pct >= 0 ? "up" : "down"}>
      {pct >= 0 ? "▲ +" : "▼ "}
      {pct.toFixed(2)}%
    </span>
  );
}

/** A tiny closing-price line for market cards. */
export function Sparkline({ ticker }: { ticker: string }) {
  const { data } = usePriceHistory(ticker, "7d");
  const candles = data?.candles ?? [];
  if (candles.length < 2) return <div className="tj-spark tj-spark--empty">No 7-day history yet</div>;
  const values = [Number(candles[0]!.o), ...candles.map((c) => Number(c.c))];
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const path = values
    .map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 100).toFixed(2)},${(29 - ((v - min) / span) * 26).toFixed(2)}`)
    .join(" ");
  return (
    <div className="tj-spark">
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden data-dir={values[values.length - 1]! >= values[0]! ? "up" : "down"}>
        <path d={path} />
      </svg>
      <span>
        7D <Change candles={candles} />
      </span>
    </div>
  );
}

export interface ChartLevel {
  label: string;
  value: number;
  tone: "target" | "limit";
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function PriceChart({ ticker, height = 280, levels = [] }: { ticker: string; height?: number; levels?: ChartLevel[] }) {
  const [range, setRange] = useState<PriceRange>("7d");
  const [mode, setMode] = useState<"candles" | "line">("candles");
  const [hover, setHover] = useState<number | null>(null);
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const { data, isLoading, isError, refetch } = usePriceHistory(ticker, range);
  const candles = data?.candles ?? [];

  const axis = 58;
  const foot = 22;
  const plotW = Math.max(0, width - axis);
  const plotH = height - foot - 8;

  const rows = candles.map((c) => ({ t: c.t, o: Number(c.o), h: Number(c.h), l: Number(c.l), c: Number(c.c) }));
  const last = rows[rows.length - 1];
  // A level far from the market would flatten the candles; it is then left off the plot.
  const near = levels.filter((level) => last && Math.abs(level.value - last.c) / last.c <= 0.15);
  let min = Math.min(...rows.map((r) => r.l), ...near.map((l) => l.value));
  let max = Math.max(...rows.map((r) => r.h), ...near.map((l) => l.value));
  const pad = (max - min) * 0.08 || max * 0.002 || 1;
  min -= pad;
  max += pad;

  const slot = rows.length ? plotW / Math.max(rows.length, 12) : 0;
  const offset = plotW - slot * rows.length; // newest candle stays at the right edge
  const x = (i: number) => offset + slot * (i + 0.5);
  const y = (v: number) => 8 + (1 - (v - min) / (max - min)) * plotH;
  const body = Math.max(2, Math.min(14, slot - 2));
  const active = hover !== null ? rows[hover] : last;
  const ticks = rows.length ? [0, 1, 2, 3].map((i) => min + ((max - min) * (i + 0.5)) / 4) : [];
  const every = Math.max(1, Math.ceil(70 / (slot || 70)));

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!rows.length) return;
    const px = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setHover(Math.max(0, Math.min(rows.length - 1, Math.floor((px - offset) / slot))));
  };

  return (
    <figure className="tj-chart">
      <div className="tj-chart-bar">
        <figcaption>
          <b>{ticker}</b>
          {active && <em>{money(active.c)} USDG</em>}
          <Change candles={candles} />
        </figcaption>
        <div className="tj-chart-tabs" role="group" aria-label="Time range">
          {RANGE_LABELS.map((r) => (
            <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => { setRange(r.key); setHover(null); }}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="tj-chart-tabs" role="group" aria-label="Chart type">
          <button type="button" aria-pressed={mode === "candles"} aria-label="Candles" title="Candles" onClick={() => setMode("candles")}>
            <CandlestickChart size={15} aria-hidden />
          </button>
          <button type="button" aria-pressed={mode === "line"} aria-label="Line" title="Line" onClick={() => setMode("line")}>
            <LineChart size={15} aria-hidden />
          </button>
        </div>
      </div>

      <p className="tj-chart-readout">
        {active
          ? `${timeLabel(active.t, range)}${hover !== null && range !== "24h" ? `, ${timeLabel(active.t, "24h")}` : ""} · O ${money(active.o)} · H ${money(active.h)} · L ${money(active.l)} · C ${money(active.c)}`
          : " "}
      </p>

      <div ref={boxRef} className="tj-chart-plot" style={{ height }}>
        {isLoading ? (
          <div className="tj-chart-empty"><Spinner label="Loading price history…" /></div>
        ) : isError ? (
          <div className="tj-chart-empty">
            <span>Price history is unavailable right now.</span>
            <button type="button" className="tj-btn" onClick={() => void refetch()}>Retry</button>
          </div>
        ) : !rows.length ? (
          <div className="tj-chart-empty">No price history for {ticker} in this window yet.</div>
        ) : width > 0 ? (
          <svg width={width} height={height} role="img" aria-label={`${ticker} reference price, last ${range}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            {ticks.map((v) => (
              <g key={v}>
                <line className="tj-chart-grid" x1={0} x2={plotW} y1={y(v)} y2={y(v)} />
                <text x={plotW + 8} y={y(v) + 4}>{money(v)}</text>
              </g>
            ))}
            {rows.map((r, i) =>
              i % every === 0 && x(i) > 20 && x(i) < plotW - 20 ? (
                <text key={r.t} x={x(i)} y={height - 6} textAnchor="middle">{timeLabel(r.t, range)}</text>
              ) : null,
            )}
            {mode === "candles" ? (
              rows.map((r, i) => {
                const up = r.c >= r.o;
                const top = y(Math.max(r.o, r.c));
                const tall = Math.max(1.5, Math.abs(y(r.o) - y(r.c)));
                return (
                  <g key={r.t} className="tj-candle" data-dir={up ? "up" : "down"}>
                    <line x1={x(i)} x2={x(i)} y1={y(r.h)} y2={top} />
                    <line x1={x(i)} x2={x(i)} y1={top + tall} y2={y(r.l)} />
                    <rect x={x(i) - body / 2} y={top} width={body} height={tall} rx={1} />
                  </g>
                );
              })
            ) : (
              <path className="tj-chart-line" d={rows.map((r, i) => `${i ? "L" : "M"}${x(i)},${y(r.c)}`).join(" ")} />
            )}
            {near.map((level) => (
              <g key={level.label} className="tj-chart-level" data-tone={level.tone}>
                <line x1={0} x2={plotW} y1={y(level.value)} y2={y(level.value)} />
                <text x={4} y={y(level.value) - 4}>{level.label} {money(level.value)}</text>
              </g>
            ))}
            {hover !== null && rows[hover] && (
              <g className="tj-chart-cross">
                <line x1={x(hover)} x2={x(hover)} y1={8} y2={8 + plotH} />
                <circle cx={x(hover)} cy={y(rows[hover]!.c)} r={4} />
              </g>
            )}
          </svg>
        ) : null}
      </div>

      <p className="tj-chart-note">
        {data?.source === "chainlink" ? "Chainlink oracle updates" : "Sampled reference prices"}, not trades. Indicative only.
      </p>

      {rows.length > 0 && (
        <details className="tj-chart-table">
          <summary>Show as table</summary>
          <div className="tj-scroll">
            <table className="tj-table">
              <thead>
                <tr><th scope="col">Time</th><th scope="col">Open</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">Close</th></tr>
              </thead>
              <tbody>
                {[...candles].reverse().map((c) => (
                  <tr key={c.t}>
                    <th scope="row">{new Date(c.t * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}</th>
                    <td>{formatPrice(c.o)}</td><td>{formatPrice(c.h)}</td><td>{formatPrice(c.l)}</td><td>{formatPrice(c.c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}
