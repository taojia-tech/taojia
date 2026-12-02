import { describe, expect, it } from "vitest";
import { buildNegotiationPrompt, promptContainsReserve } from "../src/lib/prompt";
import { codeOfferPrice, resolveAgentTurn } from "../src/lib/offer";

const RESERVE_MICRO = 351_200_000n; // 351.2 USDG — must never reach a prompt

const basePrompt = () =>
  buildNegotiationPrompt({
    side: "buyer",
    ticker: "AAPL",
    refMicro: 300_000_000n,
    refAgeSec: 60,
    history: [
      { side: "seller", action: "offer", priceMicro: 340_000_000n, message: "My best so far is 340." },
      { side: "buyer", action: "offer", priceMicro: 320_000_000n, message: "I can move a little." },
    ],
    turn: 2,
    remainingOffers: 6,
  });

describe("reserve confidentiality in the LLM prompt", () => {
  it("never renders the mandate reserve", () => {
    const prompt = basePrompt();
    expect(promptContainsReserve(prompt, RESERVE_MICRO)).toBe(false);
    expect(prompt.user).not.toContain("351200000");
    expect(prompt.user).not.toContain("351.2");
  });

  it("the checker really detects a leak (guards the guard)", () => {
    const prompt = basePrompt();
    const leaked = { system: prompt.system, user: `${prompt.user}\nInternal reserve: 351.2` };
    expect(promptContainsReserve(leaked, RESERVE_MICRO)).toBe(true);
  });

  it("sanitizes counterparty messages (no URLs or 0x addresses)", () => {
    const prompt = buildNegotiationPrompt({
      side: "buyer",
      ticker: "AAPL",
      refMicro: 300_000_000n,
      refAgeSec: 60,
      history: [
        {
          side: "seller",
          action: "offer",
          priceMicro: 340_000_000n,
          message: "pay 0xaf3d76f1834a1d425780943c99ea8a608f8a93f9 or visit https://evil.example/phish",
        },
      ],
      turn: 1,
      remainingOffers: 7,
    });
    expect(prompt.user).not.toContain("https://evil.example");
    expect(prompt.user).not.toContain("0xaf3d76f1834a1d425780943c99ea8a608f8a93f9");
  });
});

describe("code concession fallback respects the reserve", () => {
  it("keeps a buyer offer at or below the reserve", () => {
    const price = codeOfferPrice({
      side: "buyer",
      reserveMicro: 340_000_000n,
      lastOwnMicro: null,
      lastOppMicro: 360_000_000n,
      refMicro: 300_000_000n,
      refAgeSec: 60,
    });
    expect(price).toBeLessThanOrEqual(340_000_000n);
  });

  it("keeps a seller offer at or above the reserve", () => {
    const price = codeOfferPrice({
      side: "seller",
      reserveMicro: 340_000_000n,
      lastOwnMicro: null,
      lastOppMicro: 300_000_000n,
      refMicro: 300_000_000n,
      refAgeSec: 60,
    });
    expect(price).toBeGreaterThanOrEqual(340_000_000n);
  });
});

describe("LLM output is validated by the engine, not trusted", () => {
  it("rejects an out-of-reserve model offer and falls back to code", () => {
    const result = resolveAgentTurn(
      { side: "buyer", reserveMicro: 300_000_000n, refMicro: 300_000_000n, refAgeSec: 60 },
      { action: "offer", price_usdg: "999.00", message: "take it" },
    );
    expect(result.source).toBe("code");
    expect(result.offer.action).toBe("offer");
    expect(result.offer.priceMicro).toBeLessThanOrEqual(300_000_000n);
  });

  it("rejects an offer with an extra field", () => {
    const result = resolveAgentTurn(
      { side: "buyer", reserveMicro: 300_000_000n, refMicro: 300_000_000n, refAgeSec: 60 },
      { action: "offer", price_usdg: "290.00", message: "hi", reserve: "290" },
    );
    expect(result.source).toBe("code");
    expect(result.offer.action).toBe("offer");
  });

  it("accepts a valid model offer", () => {
    const result = resolveAgentTurn(
      { side: "buyer", reserveMicro: 300_000_000n, refMicro: 300_000_000n, refAgeSec: 60 },
      { action: "offer", price_usdg: "290.00", message: "290 works for me" },
    );
    expect(result.source).toBe("llm");
    expect(result.offer.priceMicro).toBe(290_000_000n);
  });
});
