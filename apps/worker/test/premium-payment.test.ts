import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseAbiItem, type Log } from "viem";
import { verifyPremiumPayment } from "../src/lib/premium-payment";

const token = "0x0000000000000000000000000000000000000010";
const payer = "0x0000000000000000000000000000000000000020";
const treasury = "0x0000000000000000000000000000000000000030";
const other = "0x0000000000000000000000000000000000000040";
const transfer = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

function log(from = payer, to = treasury, value = 10_000_000n, address = token): Log {
  return {
    address,
    topics: encodeEventTopics({ abi: [transfer], eventName: "Transfer", args: { from: from as `0x${string}`, to: to as `0x${string}` } }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
    blockHash: `0x${"11".repeat(32)}`,
    blockNumber: 100n,
    logIndex: 0,
    transactionHash: `0x${"22".repeat(32)}`,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

function verify(overrides: Partial<Parameters<typeof verifyPremiumPayment>[0]> = {}): boolean {
  return verifyPremiumPayment({
    txFrom: payer,
    txTo: token,
    receiptStatus: "success",
    logs: [log()],
    token,
    payer,
    treasury,
    amount: 10_000_000n,
    ...overrides,
  });
}

describe("premium payment receipt verification", () => {
  it("accepts only an exact USDG transfer from the session wallet to treasury", () => {
    expect(verify()).toBe(true);
  });

  it("rejects reverted, wrong-wallet, wrong-token, wrong-recipient, and wrong-amount payments", () => {
    expect(verify({ receiptStatus: "reverted" })).toBe(false);
    expect(verify({ txFrom: other })).toBe(false);
    expect(verify({ txTo: other })).toBe(false);
    expect(verify({ logs: [log(payer, other)] })).toBe(false);
    expect(verify({ logs: [log(payer, treasury, 9_999_999n)] })).toBe(false);
    expect(verify({ logs: [log(payer, treasury, 10_000_000n, other)] })).toBe(false);
    expect(verify({ logs: [] })).toBe(false);
  });
});
