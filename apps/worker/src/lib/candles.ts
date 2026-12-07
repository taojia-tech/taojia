// Pure candle building from reference-price points. These are oracle updates, not
// trades: there is no volume, and a quiet bucket simply has no candle.
export interface PricePoint {
  /** unix seconds */
  t: number;
  /** 6dp USDG per raw share */
  p: bigint;
}

export interface Candle {
  t: number;
  o: bigint;
  h: bigint;
  l: bigint;
  c: bigint;
}

export const RANGES = {
  "24h": { seconds: 86_400, bucket: 3_600 },
  "7d": { seconds: 7 * 86_400, bucket: 4 * 3_600 },
  "30d": { seconds: 30 * 86_400, bucket: 86_400 },
} as const;

export type Range = keyof typeof RANGES;

export function isRange(value: string): value is Range {
  return Object.prototype.hasOwnProperty.call(RANGES, value);
}

/** Our own samples may only cover a few hours: use finer buckets so a line still shows. */
export function sampledBucket(points: readonly PricePoint[], bucket: number): number {
  if (points.length === 0) return bucket;
  const times = points.map((point) => point.t);
  const span = Math.max(...times) - Math.min(...times);
  return Math.min(bucket, Math.max(1, Math.ceil(span / 60 / 300)) * 300);
}

/**
 * Each candle opens at the previous close, so a bucket with a single oracle update
 * still shows the move it made. `points` may be unsorted and may start before
 * `from`: the last earlier point seeds the first open.
 */
export function buildCandles(points: readonly PricePoint[], from: number, bucket: number): Candle[] {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const candles: Candle[] = [];
  let previous: bigint | null = null;
  for (const point of sorted) {
    if (point.t < from) {
      previous = point.p;
      continue;
    }
    const start = Math.floor(point.t / bucket) * bucket;
    const last = candles[candles.length - 1];
    if (last && last.t === start) {
      if (point.p > last.h) last.h = point.p;
      if (point.p < last.l) last.l = point.p;
      last.c = point.p;
    } else {
      const open: bigint = previous ?? point.p;
      candles.push({
        t: start,
        o: open,
        h: point.p > open ? point.p : open,
        l: point.p < open ? point.p : open,
        c: point.p,
      });
    }
    previous = point.p;
  }
  return candles;
}
