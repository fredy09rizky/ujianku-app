import type { Env } from "../env";
import type { UjianDbRow } from "./exams";
import {
  aesDecryptText,
  deriveEcdhSharedSecret,
  deriveLinkKey,
  encryptWithDerivedKey,
  generateServerEcdhKeypair,
  randomBytes,
  signEd25519,
  unwrapDek,
  validateSigningPublicKey,
} from "./crypto";
import { buildClaimSigningPayload } from "@ujianku/shared";

export interface ClaimEnvelope {
  token_id: number;
  server_ecdh_pub: string;
  server_sig: string;
  ciphertext: string;
  iv: string;
  tag: string;
  iat: string;
}

export async function buildClaimEnvelope(
  env: Env,
  exam: UjianDbRow,
  tokenId: number,
  clientPublicKey: string,
  iat: string,
): Promise<ClaimEnvelope> {
  validateSigningPublicKey(env.SERVER_SIGN_PUB);
  const dek = await unwrapDek(env.MASTER_KEY, exam.link_wrapped_dek);
  let link = "";
  try {
    link = await aesDecryptText(dek, {
      ciphertext: exam.link_ciphertext,
      iv: exam.link_iv,
      tag: exam.link_tag,
    });
  } finally {
    dek.fill(0);
  }
  try {
    const serverKeys = await generateServerEcdhKeypair();
    const sharedSecret = await deriveEcdhSharedSecret(serverKeys.privateKey, clientPublicKey);
    const iv = randomBytes(12);
    const aesKey = await deriveLinkKey(sharedSecret, iv);
    sharedSecret.fill(0);
    const encrypted = await encryptWithDerivedKey(aesKey, link, iv);
    const payload = buildClaimSigningPayload(
      serverKeys.publicKey,
      clientPublicKey,
      tokenId,
      iat,
    );
    const signature = await signEd25519(env.SERVER_SIGN_PRIV, payload);
    return {
      token_id: tokenId,
      server_ecdh_pub: serverKeys.publicKey,
      server_sig: signature,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      tag: encrypted.tag,
      iat,
    };
  } finally {
    link = "";
  }
}
