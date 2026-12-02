// Sign-In with Ethereum (EIP-4361). Parses the message, checks nonce/domain/chain,
// then verifies the signature with viem. No `siwe` dependency (none is installed);
// the parser is strict about the fields Taojia actually relies on.
import { getAddress, verifyMessage } from "viem";
import type { Address } from "../env";

export interface SiweMessage {
  domain: string;
  address: Address;
  uri: string;
  version: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
  expirationTime?: string;
  statement?: string;
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HEADER_RE = /^(.+?) wants you to sign in with your Ethereum account:$/;

export function parseSiweMessage(message: string): SiweMessage | null {
  const lines = message.split("\n");
  const header = (lines[0] ?? "").trim();
  const headerMatch = HEADER_RE.exec(header);
  if (!headerMatch) return null;
  const addressLine = (lines[1] ?? "").trim();
  if (!ADDRESS_RE.test(addressLine)) return null;

  const field = (name: string): string | null => {
    const re = new RegExp(`^${name}:\\s*(.+)$`, "m");
    const found = re.exec(message);
    return found ? found[1]!.trim() : null;
  };

  const uri = field("URI");
  const version = field("Version");
  const chainIdRaw = field("Chain ID");
  const nonce = field("Nonce");
  const issuedAt = field("Issued At");
  if (!uri || !version || !chainIdRaw || !nonce || !issuedAt) return null;
  const chainId = Number.parseInt(chainIdRaw, 10);
  if (!Number.isSafeInteger(chainId) || chainId <= 0) return null;

  return {
    domain: headerMatch[1]!,
    address: getAddress(addressLine) as Address,
    uri,
    version,
    chainId,
    nonce,
    issuedAt,
    expirationTime: field("Expiration Time") ?? undefined,
    statement: extractStatement(lines),
  };
}

function extractStatement(lines: string[]): string | undefined {
  // Statement (if any) sits between the blank line after the address and the
  // first blank line before the "URI:" field block.
  const start = 2;
  const buffer: string[] = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (line.trim() === "") break;
    buffer.push(line);
  }
  const statement = buffer.join("\n").trim();
  return statement.length > 0 ? statement : undefined;
}

export interface SiweVerifyInput {
  message: string;
  signature: string;
  nonce: string;
  domain: string;
  chainId: number;
  now?: number;
  maxAgeSeconds?: number;
}

export type SiweResult =
  | { ok: true; address: Address }
  | { ok: false; code: string };

const DEFAULT_MAX_AGE_SECONDS = 600;

export async function verifySiwe(input: SiweVerifyInput): Promise<SiweResult> {
  const parsed = parseSiweMessage(input.message);
  if (!parsed) return { ok: false, code: "MalformedMessage" };
  if (parsed.nonce !== input.nonce) return { ok: false, code: "NonceMismatch" };
  if (parsed.chainId !== input.chainId) return { ok: false, code: "ChainMismatch" };
  if (parsed.domain.toLowerCase() !== input.domain.toLowerCase()) {
    return { ok: false, code: "DomainMismatch" };
  }

  const now = input.now ?? Math.floor(Date.now() / 1000);
  const issuedAt = Math.floor(new Date(parsed.issuedAt).getTime() / 1000);
  if (!Number.isFinite(issuedAt)) return { ok: false, code: "BadIssuedAt" };
  const maxAge = input.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (issuedAt > now + 300) return { ok: false, code: "IssuedInFuture" };
  if (now - issuedAt > maxAge) return { ok: false, code: "MessageExpired" };

  if (parsed.expirationTime) {
    const expires = Math.floor(new Date(parsed.expirationTime).getTime() / 1000);
    if (Number.isFinite(expires) && expires <= now) return { ok: false, code: "MessageExpired" };
  }

  const valid = await verifyMessage({
    address: parsed.address,
    message: input.message,
    signature: input.signature as `0x${string}`,
  });
  if (!valid) return { ok: false, code: "BadSignature" };
  return { ok: true, address: parsed.address };
}
