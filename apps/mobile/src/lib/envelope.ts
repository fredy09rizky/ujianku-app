import type { ClaimData } from "@ujianku/shared";
import {
  buildClaimSigningPayload,
  createClaimKeypair,
  decryptLinkEnvelope,
  verifyServerSignature,
  type ClaimClientKeypair,
} from "@ujianku/shared";
import { SERVER_SIGN_PUB } from "../config";

export class SecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecurityError";
  }
}

export function newClaimKeypair(): ClaimClientKeypair {
  return createClaimKeypair();
}

export function openClaimEnvelope(data: ClaimData, keypair: ClaimClientKeypair): string {
  if (!SERVER_SIGN_PUB) {
    keypair.privateKey.fill(0);
    throw new SecurityError(
      "Kunci verifikasi server belum terpasang di aplikasi. Minta pengawas membagikan APK resmi.",
    );
  }
  const payload = buildClaimSigningPayload(
    data.server_ecdh_pub,
    keypair.publicKey,
    data.token_id,
    data.iat,
  );
  if (!verifyServerSignature(data.server_sig, payload, SERVER_SIGN_PUB)) {
    keypair.privateKey.fill(0);
    throw new SecurityError(
      "Verifikasi keamanan server gagal. Jangan lanjutkan; hubungi pengawas.",
    );
  }
  let link: string;
  try {
    link = decryptLinkEnvelope({
      clientPrivateKey: keypair.privateKey,
      serverEcdhPub: data.server_ecdh_pub,
      ciphertext: data.ciphertext,
      iv: data.iv,
      tag: data.tag,
    });
  } catch {
    throw new SecurityError("Gagal membuka link ujian dengan aman. Minta bantuan pengawas.");
  } finally {
    keypair.privateKey.fill(0);
  }
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Protokol tidak didukung");
    }
  } catch {
    throw new SecurityError("Link ujian dari server tidak valid. Hubungi pengawas.");
  }
  return link;
}
