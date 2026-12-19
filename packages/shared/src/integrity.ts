export type IntegrityPurpose = "CLAIM" | "RESUME";

/**
 * Canonical bytes signed by the hardware-attested Keystore key. The Worker
 * rebuilds this exact string and verifies the signature with the leaf
 * certificate's public key, binding the attestation to this request.
 */
export function buildAttestationMessage(input: {
  purpose: IntegrityPurpose;
  nonce: string;
  /** Normalized exam token for CLAIM, or sesi_id for RESUME. */
  subject: string;
  clientPublicKey: string;
  deviceFp: string;
}): string {
  return [
    "ujianku-attestation-v1",
    input.purpose,
    input.nonce,
    input.subject,
    input.clientPublicKey,
    input.deviceFp,
  ].join("|");
}
