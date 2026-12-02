// Prompt construction for the negotiation LLM.
//
// HARD RULE: the mandate reserve is NEVER passed to this module and therefore can
// never appear in a prompt. The only thing that leaves this file is what the engine
// already shows the agent (side, ticker, public reference price, sanitized history).
import { buildPrompt, type PromptCtx } from "@taojia/engine";

export interface NegotiationPromptInput {
  side: "buyer" | "seller";
  ticker: string;
  refMicro?: bigint | null;
  refAgeSec?: number;
  /** The agent's own target price (not the reserve). */
  targetMicro?: bigint | null;
  history?: Array<{ side: string; action: string; priceMicro?: bigint; message: string }>;
  turn: number;
  remainingOffers: number;
  style?: string;
}

export function buildNegotiationPrompt(input: NegotiationPromptInput): { system: string; user: string } {
  const ctx: PromptCtx = {
    side: input.side,
    ticker: input.ticker,
    refMicro: input.refMicro,
    refAgeSec: input.refAgeSec,
    targetMicro: input.targetMicro,
    history: input.history,
    turn: input.turn,
    remainingOffers: input.remainingOffers,
    style: input.style,
  };
  return buildPrompt(ctx);
}

/**
 * Guard used by tests and by the negotiation DO before logging: proves no part of
 * the reserve materialised into the rendered prompt.
 */
export function promptContainsReserve(prompt: { system: string; user: string }, reserveMicro: bigint): boolean {
  const needle = reserveMicro.toString();
  const rendered = `${prompt.system}\n${prompt.user}`;
  if (rendered.includes(needle)) return true;
  // Also check the trimmed decimal form ("351.2").
  const whole = reserveMicro / 1_000_000n;
  const frac = (reserveMicro % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  const decimal = frac.length ? `${whole}.${frac}` : whole.toString();
  return rendered.includes(decimal);
}
