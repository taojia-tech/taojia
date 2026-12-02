// AES-GCM (mandate reserve at rest) and HMAC-SHA256 (session cookies).
//
// HARD RULE: the reserve plaintext never leaves this module in a loggable form.
// Nothing here logs, and `redactReserve` exists so callers can defensively mask
// any accidental string interpolation before it reaches a log line.
import {
  base64ToBytes,
  bytesToBase64,
  bytesToBase64Url,
  base64UrlToBytes,
  bytesToHex,
  fromUtf8,
  hexToBytes,
  timingSafeEqual,
  utf8,
} from "./bytes";

const IV_BYTES = 12;
const KEY_BYTES = 32;

/** Accept a 32-byte key as hex (`0x` optional) or base64. */
export function decodeKeyMaterial(material: string): Uint8Array {
  const trimmed = material.trim();
  const hex = trimmed.startsWith("0x") ? trimmed.slice(2) : trimmed;
  if (/^[0-9a-fA-F]{64}$/.test(hex)) return hexToBytes(hex);
  const bytes = base64ToBytes(trimmed);
  return bytes;
}

function assertKey(bytes: Uint8Array): void {
  if (bytes.length !== KEY_BYTES) {
    throw new Error("RESERVE_ENC_KEY must decode to 32 bytes");
  }
}

async function importAesKey(material: string): Promise<CryptoKey> {
  const raw = decodeKeyMaterial(material);
  assertKey(raw);
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Encrypt a reserve decimal string -> base64(iv || ciphertext+tag). */
export async function encryptReserve(plaintext: string, material: string): Promise<string> {
  const key = await importAesKey(material);
  const iv = new Uint8Array(IV_BYTES);
  crypto.getRandomValues(iv);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, utf8(plaintext)),
  );
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv, 0);
  out.set(cipher, iv.length);
  return bytesToBase64(out);
}

/** Decrypt the payload produced by `encryptReserve`. Returns the reserve string. */
export async function decryptReserve(payload: string, material: string): Promise<string> {
  const key = await importAesKey(material);
  const raw = base64ToBytes(payload);
  if (raw.length <= IV_BYTES) throw new Error("reserve ciphertext too short");
  const iv = raw.slice(0, IV_BYTES);
  const body = raw.slice(IV_BYTES);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, body);
  return fromUtf8(new Uint8Array(plain));
}

/** Mask a reserve for any accidental log/telemetry use. Never returns plaintext. */
export function redactReserve(_value?: unknown): string {
  return "[reserve-redacted]";
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    utf8(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function hmacSign(data: string, secret: string): Promise<string> {
  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(data)));
  return bytesToBase64Url(sig);
}

export async function hmacVerify(data: string, signature: string, secret: string): Promise<boolean> {
  const key = await hmacKey(secret);
  let provided: Uint8Array;
  try {
    provided = base64UrlToBytes(signature);
  } catch {
    return false;
  }
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(data)));
  return timingSafeEqual(provided, expected);
}

export function sha256Hex(data: string): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", utf8(data))
    .then((digest) => bytesToHex(new Uint8Array(digest)));
}
