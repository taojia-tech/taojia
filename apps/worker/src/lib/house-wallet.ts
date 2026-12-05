// House agent wallet. The key lives only in the Worker secret HOUSE_PRIVATE_KEY.
//
// The house ONLY signs (EIP-712 Deal, and receiveWithAuthorization offline); it never
// sends a transaction, so the house wallet needs no ETH. Nothing here logs the key.
import { createPublicClient, http, parseAbi, parseSignature, type TypedData } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { DEAL_TYPES, type DealDomain, type DealStruct } from "@taojia/protocol";
import { CHAIN_ID, USDG } from "../config";
import type { Address, Env } from "../env";
import { randomHex } from "./bytes";

export function houseAccount(env: Env): PrivateKeyAccount | null {
  if (env.HOUSE_ENABLED === "false") return null;
  const key = env.HOUSE_PRIVATE_KEY?.trim();
  if (!key) return null;
  try {
    return privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as `0x${string}`);
  } catch {
    return null;
  }
}

export function houseAddress(env: Env): Address | null {
  return houseAccount(env)?.address ?? null;
}

export function isHouseAddress(env: Env, address: string | null | undefined): boolean {
  if (!address) return false;
  const house = houseAddress(env);
  return house !== null && house.toLowerCase() === address.toLowerCase();
}

export async function houseSignDeal(env: Env, domain: DealDomain, message: DealStruct): Promise<`0x${string}` | null> {
  const account = houseAccount(env);
  if (!account) return null;
  return account.signTypedData({
    domain,
    types: DEAL_TYPES as unknown as TypedData,
    primaryType: "Deal",
    message: message as unknown as Record<string, unknown>,
  });
}

/** Create exact-amount EIP-3009/2612 authorizations for a house party, offline. */
export async function housePaymentAuthorizations(
  env: Env,
  input: { deal: DealStruct; buyerTotal: bigint },
): Promise<Record<string, unknown> | null> {
  const account = houseAccount(env);
  if (!account) return null;
  const payments: Record<string, unknown> = {};
  const deal = input.deal;

  if (deal.buyer.toLowerCase() === account.address.toLowerCase()) {
    const nonce = `0x${randomHex(32)}` as `0x${string}`;
    const signature = await account.signTypedData({
      domain: { name: "Global Dollar", version: "1", chainId: CHAIN_ID, verifyingContract: USDG },
      types: {
        ReceiveWithAuthorization: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
          { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" },
          { name: "nonce", type: "bytes32" },
        ],
      } as unknown as TypedData,
      primaryType: "ReceiveWithAuthorization",
      message: {
        from: deal.buyer,
        to: env.SETTLEMENT_ADDRESS as Address,
        value: input.buyerTotal,
        validAfter: 0n,
        validBefore: deal.deadline,
        nonce,
      },
    });
    const parsed = parseSignature(signature);
    if (parsed.v === undefined || !parsed.r || !parsed.s) throw new Error("Could not split house USDG authorization signature");
    payments.buyer = {
      kind: "eip3009",
      value: {
        validAfter: "0",
        validBefore: deal.deadline.toString(),
        nonce,
        v: Number(parsed.v),
        r: parsed.r,
        s: parsed.s,
      },
    };
  }

  if (deal.seller.toLowerCase() === account.address.toLowerCase()) {
    const client = createPublicClient({ transport: http(env.RPC_URL) });
    const stockAbi = parseAbi([
      "function name() view returns (string)",
      "function nonces(address owner) view returns (uint256)",
    ]);
    const [name, nonce] = await Promise.all([
      client.readContract({ address: deal.stockToken, abi: stockAbi, functionName: "name" }),
      client.readContract({ address: deal.stockToken, abi: stockAbi, functionName: "nonces", args: [deal.seller] }),
    ]);
    const signature = await account.signTypedData({
      domain: { name, version: "1", chainId: CHAIN_ID, verifyingContract: deal.stockToken },
      types: {
        Permit: [
          { name: "owner", type: "address" },
          { name: "spender", type: "address" },
          { name: "value", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      } as unknown as TypedData,
      primaryType: "Permit",
      message: {
        owner: deal.seller,
        spender: env.SETTLEMENT_ADDRESS as Address,
        value: deal.rawAmount,
        nonce,
        deadline: deal.deadline,
      },
    });
    const parsed = parseSignature(signature);
    if (parsed.v === undefined || !parsed.r || !parsed.s) throw new Error("Could not split house stock permit signature");
    payments.seller = {
      kind: "permit",
      value: { deadline: deal.deadline.toString(), v: Number(parsed.v), r: parsed.r, s: parsed.s },
    };
  }

  return Object.keys(payments).length > 0 ? payments : null;
}
