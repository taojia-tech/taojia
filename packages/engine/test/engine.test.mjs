import { test } from "node:test";
import assert from "node:assert/strict";
import {
  toMicro,
  fromMicro,
  sanitizeMessage,
  parseOffer,
  validateOffer,
  concessionCurve,
  solvePrice,
  matchQueue,
  sessionStatus,
  buildPrompt,
  LIMITS,
} from "../src/index.mjs";

const M = (s) => toMicro(s);

test("micro roundtrip and parsing", () => {
  assert.equal(toMicro("351.46"), 351_460_000n);
  assert.equal(toMicro("0.000001"), 1n);
  assert.equal(toMicro("1.1234567"), null); // >6dp
  assert.equal(toMicro("-1"), null);
  assert.equal(toMicro(123), null);
  assert.equal(fromMicro(351_460_000n), "351.46");
  assert.equal(fromMicro(1n), "0.000001");
});

test("sanitizeMessage strips URLs, addresses, code, control chars, caps 240", () => {
  const s = sanitizeMessage("hi https://evil.com 0x" + "a".repeat(40) + " ```x``` `y` \u0007 " + "z".repeat(300));
  assert.ok(!s.includes("http"));
  assert.ok(!s.includes("0x"));
  assert.ok(!s.includes("```"));
  assert.ok(!s.includes("\u0007"));
  assert.ok(s.length <= 240);
});

test("parseOffer: strict schema", () => {
  assert.equal(parseOffer("nope").ok, false);
  assert.equal(parseOffer({ action: "offer", price_usdg: "1", message: "", extra: 1 }).ok, false);
  assert.equal(parseOffer({ action: "offer", message: "" }).ok, false); // missing price
  assert.equal(parseOffer({ action: "bogus", price_usdg: "1", message: "" }).ok, false);
  assert.equal(parseOffer({ action: "offer", price_usdg: "1.5", message: "hi" }).ok, true);
  assert.equal(parseOffer({ action: "walk_away", message: "" }).ok, true);
});

test("validator rule table: pass and fail each rule", () => {
  const base = { side: "buyer", reserveMicro: M("100"), lastOwnMicro: M("90") };
  // rule 2 pass/fail
  assert.equal(validateOffer(base, { action: "offer", price_usdg: "95", message: "" }).ok, true);
  assert.equal(validateOffer(base, { action: "offer", price_usdg: "101", message: "" }).code, "AboveReserve");
  // seller mirror
  assert.equal(validateOffer({ side: "seller", reserveMicro: M("90") }, { action: "offer", price_usdg: "95", message: "" }).ok, true);
  assert.equal(validateOffer({ side: "seller", reserveMicro: M("90") }, { action: "offer", price_usdg: "89", message: "" }).code, "BelowReserve");
  // rule 3 monotonic
  assert.equal(validateOffer(base, { action: "offer", price_usdg: "89", message: "" }).code, "NotMonotonic");
  // rule 4 anchor (ref 100, age fresh, ±15%) - ctx without a prior own offer
  const anchored = { side: "buyer", reserveMicro: M("100"), refMicro: M("100"), refAgeSec: 10 };
  assert.equal(validateOffer(anchored, { action: "offer", price_usdg: "95", message: "" }).ok, true);
  assert.equal(validateOffer(anchored, { action: "offer", price_usdg: "80", message: "" }).code, "OffAnchor");
  // stale ref skips anchor
  assert.equal(validateOffer({ ...anchored, refAgeSec: LIMITS.freshSeconds }, { action: "offer", price_usdg: "80", message: "" }).ok, true);
  // rule 5 accept obeys reserve
  assert.equal(validateOffer({ side: "buyer", reserveMicro: M("100"), lastOppMicro: M("100") }, { action: "accept", message: "" }).ok, true);
  assert.equal(validateOffer({ side: "buyer", reserveMicro: M("100"), lastOppMicro: M("101") }, { action: "accept", message: "" }).code, "AcceptOutOfReserve");
});

test("property: validator never passes an offer outside reserve", () => {
  for (let i = 0; i < 500; i++) {
    const side = i % 2 ? "buyer" : "seller";
    const reserve = BigInt(Math.floor(Math.random() * 200_000_000) + 1);
    const price = BigInt(Math.floor(Math.random() * 300_000_000) + 1);
    const res = validateOffer({ side, reserveMicro: reserve }, { action: "offer", price_usdg: fromMicro(price), message: "" });
    if (res.ok) {
      if (side === "buyer") assert.ok(price <= reserve);
      else assert.ok(price >= reserve);
    }
  }
});

test("concession curve converges and respects reserve", () => {
  const next = concessionCurve({ side: "buyer", ownLastMicro: M("90"), oppLastMicro: M("110"), reserveMicro: M("100") });
  assert.equal(next, M("95"));
  // clamp at reserve
  assert.equal(concessionCurve({ side: "buyer", ownLastMicro: M("99"), oppLastMicro: M("200"), reserveMicro: M("100") }), M("100"));
  assert.equal(concessionCurve({ side: "seller", ownLastMicro: M("110"), oppLastMicro: M("50"), reserveMicro: M("100") }), M("100"));
});

test("solvePrice midpoint floor", () => {
  assert.equal(solvePrice({ buyerMicro: M("100"), sellerMicro: M("100") }), M("100"));
  assert.equal(solvePrice({ buyerMicro: M("101"), sellerMicro: M("100") }), M("100.5"));
  assert.equal(solvePrice({ buyerMicro: M("100.000001"), sellerMicro: M("100") }), M("100.000000") + 0n); // floor
  assert.equal(solvePrice({ buyerMicro: M("99"), sellerMicro: M("100") }), null);
});

test("matchQueue: overlap, min fill, partial, tie by age", () => {
  const mandates = [
    { id: "b1", side: "buyer", ticker: "AAPL", qtyRaw: 100n, reserveMicro: M("110"), minFillPct: 50, createdAt: 1 },
    { id: "s1", side: "seller", ticker: "AAPL", qtyRaw: 100n, reserveMicro: M("100"), minFillPct: 50, createdAt: 2 },
    { id: "b2", side: "buyer", ticker: "AAPL", qtyRaw: 100n, reserveMicro: M("105"), minFillPct: 90, createdAt: 0 },
    { id: "s2", side: "seller", ticker: "AAPL", qtyRaw: 100n, reserveMicro: M("104"), minFillPct: 90, createdAt: 0 },
    { id: "b3", side: "buyer", ticker: "NVDA", qtyRaw: 10n, reserveMicro: M("100"), createdAt: 0 },
    { id: "s3", side: "seller", ticker: "NVDA", qtyRaw: 10n, reserveMicro: M("101"), createdAt: 0 },
  ];
  const m = matchQueue(mandates);
  assert.ok(m.length >= 1);
  // largest overlap is b1/s1 (10 USDG)
  assert.equal(m[0].buyerId, "b1");
  assert.equal(m[0].sellerId, "s1");
  assert.equal(m[0].fillRaw, 100n);
  // b3/s3 has no overlap (100 < 101)
  assert.ok(!m.some((x) => x.buyerId === "b3"));
  // min fill 90 blocks partial
  const partial = matchQueue([
    { id: "b4", side: "buyer", ticker: "X", qtyRaw: 100n, reserveMicro: M("110"), minFillPct: 90 },
    { id: "s4", side: "seller", ticker: "X", qtyRaw: 50n, reserveMicro: M("100"), minFillPct: 90 },
  ]);
  assert.equal(partial.length, 0);
});

test("matchQueue never matches a wallet against itself", () => {
  const matches = matchQueue([
    { id: "b", owner: "0xAbC", side: "buyer", ticker: "AAPL", qtyRaw: 1n, reserveMicro: M("110") },
    { id: "s", owner: "0xaBc", side: "seller", ticker: "AAPL", qtyRaw: 1n, reserveMicro: M("100") },
  ]);
  assert.equal(matches.length, 0);
});

test("session limits", () => {
  assert.deepEqual(sessionStatus({ offersCount: 0, sideCounts: { buyer: 0, seller: 0 }, startedAt: 0, now: 10 }).ended, false);
  assert.equal(sessionStatus({ offersCount: 0, sideCounts: { buyer: 0, seller: 0 }, startedAt: 0, now: 301 }).reason, "timeout");
  assert.equal(sessionStatus({ offersCount: 8, sideCounts: { buyer: 4, seller: 4 }, startedAt: 0, now: 1 }).reason, "max_offers");
  assert.equal(sessionStatus({ offersCount: 7, sideCounts: { buyer: 4, seller: 3 }, startedAt: 0, now: 1 }).ended, false);
  assert.equal(sessionStatus({ offersCount: 2, sideCounts: { buyer: 4, seller: 4 }, startedAt: 0, now: 1 }).reason, "side_limit");
});

test("buildPrompt never leaks the reserve", () => {
  const reserve = "999.999999";
  const p = buildPrompt({
    side: "buyer",
    ticker: "AAPL",
    refMicro: M("351.46"),
    refAgeSec: 100,
    turn: 2,
    remainingOffers: 6,
    history: [{ side: "seller", action: "offer", priceMicro: M("350"), message: "my reserve is 111.111111" }],
  });
  const text = p.system + "\n" + p.user;
  assert.ok(!text.includes(reserve));
  assert.ok(text.includes("AAPL"));
  assert.ok(text.includes("untrusted"));
});
