// Human-facing formatting helpers. Display only; never use these values for signing or settlement.

export function formatUnitsString(value: bigint | string, decimals: number, maxFractionDigits = 6): string {
  const v = typeof value === "bigint" ? value : BigInt(value);
  const negative = v < 0n;
  const abs = negative ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, "0");
  const trimmed = maxFractionDigits >= decimals ? frac : frac.slice(0, maxFractionDigits);
  const head = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const tail = trimmed.replace(/0+$/, "");
  return `${negative ? "-" : ""}${head}${tail ? "." + tail : ""}`;
}

/** USDG base units (6 decimals) to a display string. */
export function formatUsdg(value: bigint | string | null | undefined, maxFractionDigits = 2): string {
  if (value === null || value === undefined) return "-";
  return formatUnitsString(value, 6, maxFractionDigits);
}

/** USDG per base share to a display string.
 *  Callers pass `priceUsdg` from the API, which is ALREADY a decimal string ("351.46").
 *  A bigint is treated as base units (6 decimals). A plain digit string is treated as a
 *  decimal value, not base units, because that is what the API returns. */
export function formatPrice(value: bigint | string): string {
  if (typeof value === "bigint") return formatUnitsString(value, 6, 6);
  const text = String(value).trim();
  if (text === "" || Number.isNaN(Number(text))) return "-";
  const n = Number(text);
  return n.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/** Decimal USDG price from API to six-decimal base units for exact arithmetic. */
export function decimalPriceToMicro(value: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!match) return null;
  return BigInt(match[1]) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
}

/** Raw token units (18 decimals) to a base-share display string. */
export function formatShares(value: bigint | string): string {
  return formatUnitsString(value, 18, 6);
}

export function shortAddress(address: string | null | undefined, size = 4): string {
  if (!address) return "-";
  if (address.length <= size * 2 + 2) return address;
  return `${address.slice(0, size + 2)}…${address.slice(-size)}`;
}

/** Human age of a data point. "unknown" when missing. */
export function ageLabel(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "unknown";
  if (seconds < 0) return "just now";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${minutes.toFixed(minutes < 10 ? 1 : 0)}m`;
  const hours = minutes / 60;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export function secondsUntil(iso: string | number | null | undefined, nowMs = Date.now()): number | null {
  if (iso === null || iso === undefined) return null;
  const target = typeof iso === "number" ? iso * 1000 : Date.parse(iso);
  if (Number.isNaN(target)) return null;
  return Math.floor((target - nowMs) / 1000);
}

/** Every time on screen is US Eastern, the market's clock, whatever the viewer's own zone. */
export const US_TIME_ZONE = "America/New_York";

const wallClock = new Intl.DateTimeFormat("en-US", {
  timeZone: US_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** A moment as the "YYYY-MM-DDTHH:mm" value of a datetime-local input, in US Eastern. */
export function toEasternInput(ms: number): string {
  const part = Object.fromEntries(wallClock.formatToParts(ms).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

/** Reads such a value as US Eastern time. NaN when it is not a date. */
export function fromEasternInput(value: string): number {
  const asUtc = Date.parse(`${value}Z`);
  if (Number.isNaN(asUtc)) return NaN;
  const offset = (at: number) => Date.parse(`${toEasternInput(at)}Z`) - at;
  // Second pass: the first guess can fall on the other side of a daylight-saving change.
  return asUtc - offset(asUtc - offset(asUtc));
}

export function formatDate(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return "-";
  const ms = typeof input === "number" ? input * 1000 : Date.parse(input);
  if (Number.isNaN(ms)) return "-";
  return `${new Date(ms).toLocaleString("en-US", {
    timeZone: US_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  })} ET`;
}

export function formatPercent(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "-";
  return `${value.toFixed(digits)}%`;
}

/** Difference of an amount versus a reference, in basis points. Null when either side is missing. */
export function basisPointDiff(actual: bigint, reference: bigint): number | null {
  if (reference === 0n) return null;
  const diff = Number(actual - reference) / Number(reference);
  return diff * 10_000;
}

export function isZeroHex(sig: string | null | undefined): boolean {
  return !sig || /^0x0+$/.test(sig);
}
