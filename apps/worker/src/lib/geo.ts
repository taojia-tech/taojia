// Regional compliance helpers. IP country blocking is removed; no countries are blocked.

/** The non-US attestation is required unless a deployment explicitly turns it off. */
export function attestationRequired(env: { ATTESTATION_REQUIRED?: string }): boolean {
  return env.ATTESTATION_REQUIRED !== "false";
}
