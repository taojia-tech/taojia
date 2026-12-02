// Random identifiers. Uses crypto.getRandomValues (Workers + Node >= 18).
import { randomHex } from "./bytes";

export function newId(prefix: string): string {
  return `${prefix}_${randomHex(16)}`;
}

export function newMandateId(): string {
  return newId("man");
}

export function newNegotiationId(): string {
  return newId("neg");
}

/** SIWE nonce: 16 random bytes as hex (ASCII, >= 8 chars per EIP-4361). */
export function newNonce(): string {
  return randomHex(16);
}

export function newSessionId(): string {
  return newId("ses");
}
