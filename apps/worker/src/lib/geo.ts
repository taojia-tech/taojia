// Geo-block decision (Plan section 8 "Geo-block dan kepatuhan di tepi").
// Pure: the caller passes the CF-IPCountry value and the blocked list.
//
// Known limitation (owner-accepted): IP geolocation is not proof; VPNs bypass it.
// Cloudflare sends "XX" for unknown and "T1" for Tor exits.

export interface GeoDecision {
  blocked: boolean;
  country: string | null;
  reason: "blocked_country" | "unknown_country" | "unknown_allowed" | "allowed";
}

const UNKNOWN_CODES = new Set(["", "XX", "T1"]);

export function geoDecision(
  country: string | null | undefined,
  blocked: readonly string[],
  allowUnknown = false,
): GeoDecision {
  const normalised = (country ?? "").trim().toUpperCase();
  if (UNKNOWN_CODES.has(normalised)) {
    return { blocked: !allowUnknown, country: null, reason: allowUnknown ? "unknown_allowed" : "unknown_country" };
  }
  const blockedSet = new Set(blocked.map((c) => c.toUpperCase()));
  if (blockedSet.has(normalised)) {
    return { blocked: true, country: normalised, reason: "blocked_country" };
  }
  return { blocked: false, country: normalised, reason: "allowed" };
}

/** The non-US attestation is required unless a deployment explicitly turns it off. */
export function attestationRequired(env: { ATTESTATION_REQUIRED?: string }): boolean {
  return env.ATTESTATION_REQUIRED !== "false";
}

export function isCountryBlocked(country: string | null | undefined, blocked: readonly string[]): boolean {
  return geoDecision(country, blocked, false).blocked;
}
