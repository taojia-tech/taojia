import { parseAbi, parseEventLogs, type Log } from "viem";

const transferAbi = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);

export function verifyPremiumPayment(input: {
  txFrom: string;
  txTo: string | null;
  receiptStatus: "success" | "reverted";
  logs: readonly Log[];
  token: string;
  payer: string;
  treasury: string;
  amount: bigint;
}): boolean {
  if (input.receiptStatus !== "success") return false;
  if (input.txFrom.toLowerCase() !== input.payer.toLowerCase()) return false;
  if (!input.txTo || input.txTo.toLowerCase() !== input.token.toLowerCase()) return false;
  return parseEventLogs({ abi: transferAbi, logs: [...input.logs], strict: false }).some((event) => {
    const { from, to, value } = event.args;
    return Boolean(from && to) &&
      event.address.toLowerCase() === input.token.toLowerCase() &&
      from!.toLowerCase() === input.payer.toLowerCase() &&
      to!.toLowerCase() === input.treasury.toLowerCase() &&
      value === input.amount;
  });
}
