// Narrow casts of the shared protocol ABIs into viem's `Abi` type.
// The ABI arrays in @taojia/protocol are plain JS literals (no `as const`), so the
// inferred `stateMutability` is `string` and does not satisfy `AbiItem` directly.
import type { Abi } from "viem";
import { AGGREGATOR_V3_ABI, ERC8056_ABI, TAOJIA_SETTLEMENT_ABI } from "@taojia/protocol";

export const aggregatorAbi: Abi = AGGREGATOR_V3_ABI as unknown as Abi;
export const erc8056Abi: Abi = ERC8056_ABI as unknown as Abi;
export const settlementAbi: Abi = TAOJIA_SETTLEMENT_ABI as unknown as Abi;
