// House agent wallet. The key lives only in the Worker secret HOUSE_PRIVATE_KEY.
//
// The house ONLY signs (EIP-712 Deal, and receiveWithAuthorization offline); it never
// sends a transaction, so the house wallet needs no ETH. Nothing here logs the key.
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import type { TypedData } from "viem";
import { DEAL_TYPES, type DealDomain, type DealStruct } from "@taojia/protocol";
import type { Address, Env } from "../env";

export function houseAccount(env: Env): PrivateKeyAccount | null {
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
