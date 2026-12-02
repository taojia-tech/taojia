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
    const own = lastOwnMicro ?? reserveMicro;
    price = concessionCurve({ side, ownLastMicro: own, oppLastMicro: lastOppMicro, reserveMicro });
  } else if (fresh && refMicro != null) {
    // Open at the favourable edge of the anchor band.
    price = side === "buyer" ? (refMicro * BigInt(100 - LIMITS.anchorPct)) / 100n : (refMicro * BigInt(100 + LIMITS.anchorPct)) / 100n;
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
