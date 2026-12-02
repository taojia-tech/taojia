// Zod validation at ingress (Plan section 8). Every request body is parsed here
// before any business logic runs. Addresses are checksummed with viem getAddress.
import { z } from "zod";
import { getAddress, isAddress } from "viem";
import type { Address } from "../env";
import { badRequest } from "./errors";
import { isKnownTicker } from "../config";

/** 6-decimal USDG decimal string (engine `toMicro` shape, enforced again later). */
export const usdgDecimal = z
  .string()
  .max(40)
  .regex(/^\d+(\.\d{1,6})?$/, "expected a decimal USDG value with at most 6 decimals");

/** uint256 as an unsigned decimal string. */
export const uintString = z
  .string()
  .max(78)
  .regex(/^\d+$/, "expected an unsigned integer string")
  .refine((v) => BigInt(v) > 0n, "expected a positive integer");

export const hexData = z
  .string()
  .min(3)
  .max(2 + 65_536)
  .regex(/^0x[0-9a-fA-F]*$/, "expected 0x-prefixed hex")
  .refine((v) => (v.length - 2) % 2 === 0, "expected even-length hex");

export const addressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "expected a 20-byte EVM address");

export const tickerSchema = z
  .string()
  .min(1)
  .max(8)
  .regex(/^[A-Z0-9]+$/, "expected an uppercase ticker")
  .refine((t) => isKnownTicker(t), "unknown ticker");

export const nonceRequest = z.object({
  address: addressSchema,
});

export const verifyRequest = z.object({
  message: z.string().min(1).max(8_000),
  signature: hexData,
});

export const createMandateRequest = z.object({
  ticker: tickerSchema,
  side: z.enum(["buyer", "seller"]),
  qty_raw: uintString,
  reserve_usdg: usdgDecimal,
  target_price: usdgDecimal.optional(),
  min_fill_pct: z.number().int().min(1).max(100).optional(),
  expires_at: z.number().int().positive().optional(),
  style: z.string().min(1).max(64).optional(),
  attest_non_us: z.boolean().optional(),
});

export const signRequest = z.object({
  role: z.enum(["buyer", "seller"]),
  deal_signature: hexData,
  payment: z
    .object({
      kind: z.enum(["permit", "eip3009", "none"]),
      value: z.record(z.unknown()).optional(),
    })
    .optional(),
});

export const paginationQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type CreateMandateInput = z.infer<typeof createMandateRequest>;
export type SignInput = z.infer<typeof signRequest>;

/** Normalise to an EIP-55 checksummed address or throw a 400 ApiError. */
export function checksumAddress(value: string): Address {
  if (!isAddress(value)) throw badRequest("BadAddress", "invalid EVM address");
  return getAddress(value) as Address;
}

/** Parse a JSON request body and validate it. Throws 400 with the field paths. */
export async function readJson<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw badRequest("BadJson", "request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "<body>"}: ${issue.message}`)
      .join("; ");
    throw badRequest("ValidationFailed", detail);
  }
  return parsed.data;
}

export function parseQuery<T extends z.ZodTypeAny>(url: URL, schema: T): z.infer<T> {
  const obj: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    obj[key] = value;
  });
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "<query>"}: ${issue.message}`)
      .join("; ");
    throw badRequest("ValidationFailed", detail);
  }
  return parsed.data;
}
