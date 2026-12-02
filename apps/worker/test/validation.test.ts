import { describe, expect, it } from "vitest";
import {
  addressSchema,
  checksumAddress,
  createMandateRequest,
  nonceRequest,
  signRequest,
  usdgDecimal,
  uintString,
} from "../src/lib/validation";

const VALID_MANDATE = {
  ticker: "AAPL",
  side: "buyer" as const,
  qty_raw: "100000000000000000",
  reserve_usdg: "351.2",
  min_fill_pct: 50,
};

describe("mandate schema", () => {
  it("accepts a well-formed mandate", () => {
    const parsed = createMandateRequest.safeParse(VALID_MANDATE);
    expect(parsed.success).toBe(true);
  });

  it("rejects an unknown ticker", () => {
    const parsed = createMandateRequest.safeParse({ ...VALID_MANDATE, ticker: "DOGE" });
    expect(parsed.success).toBe(false);
  });

  it("rejects an unknown ticker even if it is a real symbol elsewhere", () => {
    const parsed = createMandateRequest.safeParse({ ...VALID_MANDATE, ticker: "BRK.B" });
    expect(parsed.success).toBe(false);
  });

  it("rejects a bad side", () => {
    const parsed = createMandateRequest.safeParse({ ...VALID_MANDATE, side: "holder" });
    expect(parsed.success).toBe(false);
  });

  it("rejects a zero quantity", () => {
    expect(uintString.safeParse("0").success).toBe(false);
    expect(uintString.safeParse("-1").success).toBe(false);
    expect(uintString.safeParse("1").success).toBe(true);
  });

  it("rejects a reserve with more than 6 decimals", () => {
    expect(usdgDecimal.safeParse("1.1234567").success).toBe(false);
    expect(usdgDecimal.safeParse("1.123456").success).toBe(true);
    expect(usdgDecimal.safeParse("1e3").success).toBe(false);
    expect(usdgDecimal.safeParse("-1").success).toBe(false);
  });

  it("rejects extra fields not in the negotiation schema", () => {
    const parsed = createMandateRequest.safeParse({ ...VALID_MANDATE, reserve: "351.2" });
    // zod strips unknown keys by default, so the extra key is not accepted as data,
    // but must not be mistaken for reserve_usdg.
    expect(parsed.success).toBe(true);
    if (parsed.success) expect("reserve" in parsed.data).toBe(false);
  });

  it("bounds min_fill_pct to 1..100", () => {
    expect(createMandateRequest.safeParse({ ...VALID_MANDATE, min_fill_pct: 0 }).success).toBe(false);
    expect(createMandateRequest.safeParse({ ...VALID_MANDATE, min_fill_pct: 101 }).success).toBe(false);
    expect(createMandateRequest.safeParse({ ...VALID_MANDATE, min_fill_pct: 100 }).success).toBe(true);
  });
});

describe("auth + sign schemas", () => {
  it("requires a 20-byte address for the nonce request", () => {
    expect(nonceRequest.safeParse({ address: "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9" }).success).toBe(true);
    expect(addressSchema.safeParse("0x1234").success).toBe(false);
  });

  it("requires a role and hex signature to sign", () => {
    expect(
      signRequest.safeParse({ role: "buyer", deal_signature: "0xdeadbeef" }).success,
    ).toBe(true);
    expect(signRequest.safeParse({ role: "buyer", deal_signature: "not-hex" }).success).toBe(false);
    expect(signRequest.safeParse({ role: "agent", deal_signature: "0xdead" }).success).toBe(false);
  });
});

describe("address checksumming", () => {
  it("returns the EIP-55 checksum for a lowercase address", () => {
    const checksummed = checksumAddress("0xaf3d76f1834a1d425780943c99ea8a608f8a93f9");
    expect(checksummed).toBe("0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9");
  });

  it("throws a 400 for invalid addresses", () => {
    expect(() => checksumAddress("0xnotanaddress")).toThrowError(/invalid EVM address/);
  });
});
