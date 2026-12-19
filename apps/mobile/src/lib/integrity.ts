import {
  ApiError,
  buildAttestationMessage,
  POPUP_COPY,
  type AttestationChallengeData,
  type IntegrityPurpose,
} from "@ujianku/shared";
import { apiRequest } from "../api/client";
import { getUjiankuCore } from "./native";

/** Fields added to `/app/exam/claim` and `/app/exam/resume` for APK v17+. */
export interface AttestationProofFields {
  attestation_chain: string[];
  attestation_signature: string;
  attestation_nonce: string;
}

/**
 * Requests a one-time challenge, has the native module create a fresh
 * hardware-attested Keystore key and sign the canonical request binding, then
 * returns the proof fields for the claim/resume body.
 *
 * Native/keystore failures are mapped to fixed Indonesian ApiErrors so raw
 * exception text never reaches the student UI. Challenge HTTP errors from the
 * Worker (rate limit, expired session, 426, ...) propagate unchanged.
 */
export async function getAttestationProof(input: {
  token: string;
  purpose: IntegrityPurpose;
  subject: string;
  clientPublicKey: string;
  deviceFp: string;
}): Promise<AttestationProofFields> {
  const native = getUjiankuCore();
  if (!native || typeof native.createKeyAttestation !== "function") {
    throw new ApiError("INTEGRITAS_TIDAK_TERSEDIA", POPUP_COPY.integrity.unavailable, 0);
  }

  const challenge = await apiRequest<AttestationChallengeData>("/app/integrity/challenge", {
    method: "POST",
    token: input.token,
    body: { purpose: input.purpose },
  });
  if (!challenge || typeof challenge.nonce !== "string" || challenge.nonce.length === 0) {
    throw new ApiError("INTEGRITAS_TIDAK_TERSEDIA", POPUP_COPY.integrity.unavailable, 0);
  }

  const message = buildAttestationMessage({
    purpose: input.purpose,
    nonce: challenge.nonce,
    subject: input.subject,
    clientPublicKey: input.clientPublicKey,
    deviceFp: input.deviceFp,
  });

  let proof: { chain?: unknown; signature?: unknown };
  try {
    proof = await native.createKeyAttestation(challenge.nonce, message);
  } catch {
    // Never forward the raw Keystore exception; it is English/technical.
    throw new ApiError("INTEGRITAS_PERANGKAT_GAGAL", POPUP_COPY.integrity.checkFailed, 0);
  }

  const chain = proof?.chain;
  const signature = proof?.signature;
  const validChain =
    Array.isArray(chain) &&
    chain.length > 0 &&
    chain.every((entry): entry is string => typeof entry === "string" && entry.length > 0);
  if (!validChain || typeof signature !== "string" || signature.length === 0) {
    throw new ApiError("INTEGRITAS_PERANGKAT_GAGAL", POPUP_COPY.integrity.checkFailed, 0);
  }

  return {
    attestation_chain: chain,
    attestation_signature: signature,
    attestation_nonce: challenge.nonce,
  };
}
