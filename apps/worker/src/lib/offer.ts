// Turn resolution: turn an LLM candidate into a validator-approved offer, or fall
// back to the code concession curve (Plan section 6/7). The engine is the final
// authority: `validateOffer` decides whether anything becomes state.
import {
  LIMITS,
  concessionCurve,
  fromMicro,
  parseOffer,
  validateOffer,
  type ValidateCtx,
} from "@taojia/engine";

export interface ResolvedOffer {
  action: "offer" | "accept" | "walk_away";
  priceMicro?: bigint;
  message: string;
}

export interface TurnResolution {
  offer: ResolvedOffer;
  /** llm = model produced a valid offer; code = concession curve (LLM absent/failed). */
  source: "llm" | "code";
  reason: string;
}

/** Strip optional markdown fences and parse JSON. Returns null on any problem. */
export function parseLlmJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return null;
  }
}

function clampToReserve(side: "buyer" | "seller", price: bigint, reserveMicro: bigint): bigint {
  if (price < 0n) return 0n;
  if (side === "buyer" && price > reserveMicro) return reserveMicro;
  if (side === "seller" && price < reserveMicro) return reserveMicro;
  return price;
}

function anchorBand(refMicro: bigint): { low: bigint; high: bigint } {
  return {
    low: (refMicro * BigInt(100 - LIMITS.anchorPct)) / 100n,
    high: (refMicro * BigInt(100 + LIMITS.anchorPct)) / 100n,
  };
}

/**
 * Deterministic fallback quote. Monotonic, reserve-clamped, and anchor-clamped
 * while the reference is fresh. Used when the LLM fails schema twice or is down.
 */
export function codeOfferPrice(ctx: ValidateCtx): bigint {
  const { side, reserveMicro, lastOwnMicro, lastOppMicro, refMicro, refAgeSec } = ctx;
  const fresh = refMicro != null && refAgeSec != null && refAgeSec < LIMITS.freshSeconds;

  let price: bigint;
  if (lastOppMicro != null) {
    // A first counter starts at the reference, not at the secret reserve.
    const own = lastOwnMicro ?? (fresh && refMicro != null ? clampToReserve(side, refMicro, reserveMicro) : reserveMicro);
    price = concessionCurve({ side, ownLastMicro: own, oppLastMicro: lastOppMicro, reserveMicro });
  } else if (fresh && refMicro != null) {
    // Open at the reference (clamped below): the old anchor-edge opening converged too
    // slowly to cross within the 8-offer cap.
    price = refMicro;
  } else {
    price = reserveMicro;
  }

  price = clampToReserve(side, price, reserveMicro);
  if (fresh && refMicro != null) {
    const band = anchorBand(refMicro);
    if (price < band.low) price = band.low;
    if (price > band.high) price = band.high;
    // Anchor clamp must never push past the reserve; reserve wins.
    price = clampToReserve(side, price, reserveMicro);
  }
  return price;
}

export function codeTurn(ctx: ValidateCtx): TurnResolution {
  const priceMicro = codeOfferPrice(ctx);
  const candidate = { action: "offer", price_usdg: fromMicro(priceMicro), message: "Automated concession." };
  const result = validateOffer(ctx, candidate);
  if (result.ok && result.offer.action === "offer" && result.priceMicro !== undefined) {
    return {
      offer: { action: "offer", priceMicro: result.priceMicro, message: result.offer.message },
      source: "code",
      reason: result.code,
    };
  }
  return {
    offer: { action: "walk_away", message: "No valid automated quote available." },
    source: "code",
    reason: result.ok ? "CodeWalkAway" : result.code,
  };
}

/**
 * Try the LLM candidate through the engine validator; on any failure use the code curve.
 * `rawCandidate` is the already-parsed JSON from the model (or null).
 */
export function resolveAgentTurn(ctx: ValidateCtx, rawCandidate: unknown): TurnResolution {
  if (rawCandidate !== null && rawCandidate !== undefined) {
    const parsed = parseOffer(rawCandidate);
    if (parsed.ok) {
      const result = validateOffer(ctx, rawCandidate);
      if (result.ok) {
        return {
          offer: {
            action: result.offer.action,
            priceMicro: result.priceMicro ?? result.offer.priceMicro,
            message: result.offer.message,
          },
          source: "llm",
          reason: result.code,
        };
      }
      const fallback = codeTurn(ctx);
      return { ...fallback, reason: `CodeFallback:${result.code}` };
    }
    const fallback = codeTurn(ctx);
    return { ...fallback, reason: `CodeFallback:${parsed.code}` };
  }
  return codeTurn(ctx);
}

/** Gap, as a fraction of the reference, at which the house closes instead of countering (10 bps). */
const CLOSE_GAP_DIVISOR = 1_000n;

/**
 * Fractional concessions approach each other without ever crossing, so the last turns
 * close the gap:
 *  - accept when the opponent's price is within reserve and this side has no later turn
 *    (or the house sees a negligible gap): countering instead can lose an overlapping deal;
 *  - otherwise a user agent's own last offer moves halfway to the opponent, within reserve.
 */
export function closeIfAcceptable(
  ctx: ValidateCtx,
  resolution: TurnResolution,
  opts: { isFinal: boolean; isLastOwn: boolean; isHouse: boolean },
): TurnResolution {
  const { side, reserveMicro, lastOwnMicro, lastOppMicro, refMicro } = ctx;
  const price = resolution.offer.priceMicro;
  if (resolution.offer.action !== "offer" || price === undefined || lastOppMicro == null) return resolution;
  const crosses = side === "buyer" ? price >= lastOppMicro : price <= lastOppMicro;
  if (crosses) return resolution;
  const acceptable = side === "buyer" ? lastOppMicro <= reserveMicro : lastOppMicro >= reserveMicro;
  const gap = lastOwnMicro == null ? null : lastOwnMicro > lastOppMicro ? lastOwnMicro - lastOppMicro : lastOppMicro - lastOwnMicro;
  const negligible = gap !== null && refMicro != null && gap <= refMicro / CLOSE_GAP_DIVISOR;
  if (acceptable && (opts.isFinal || opts.isLastOwn || (opts.isHouse && negligible))) {
    return {
      offer: { action: "accept", priceMicro: lastOppMicro, message: "Closing at your last price." },
      source: resolution.source,
      reason: "ClosingAccept",
    };
  }
  if (opts.isHouse || !opts.isLastOwn) return resolution;
  const halfway = clampToReserve(side, (price + lastOppMicro) / 2n, reserveMicro);
  return {
    offer: { action: "offer", priceMicro: halfway, message: "Final offer, meeting you halfway." },
    source: resolution.source,
    reason: "ClosingOffer",
  };
}
