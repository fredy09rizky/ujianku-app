import { gcm } from "@noble/ciphers/aes";
import { ed25519 } from "@noble/curves/ed25519";
import { p256 } from "@noble/curves/p256";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { KDF_INFO } from "./constants";

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_LOOKUP: Record<string, number> = (() => {
  const table: Record<string, number> = {};
  for (let i = 0; i < B64_ALPHABET.length; i += 1) {
    const char = B64_ALPHABET.charAt(i);
    table[char] = i;
  }
  return table;
})();

export function base64UrlEncode(bytes: Uint8Array): string {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    output += B64_ALPHABET.charAt(b0 >> 2);
    if (b1 === undefined) {
      output += B64_ALPHABET.charAt((b0 & 0x03) << 4);
      break;
    }
    output += B64_ALPHABET.charAt(((b0 & 0x03) << 4) | (b1 >> 4));
    if (b2 === undefined) {
      output += B64_ALPHABET.charAt((b1 & 0x0f) << 2);
      break;
    }
    output += B64_ALPHABET.charAt(((b1 & 0x0f) << 2) | (b2 >> 6));
    output += B64_ALPHABET.charAt(b2 & 0x3f);
  }
  return output;
}

export function base64UrlDecode(value: string): Uint8Array {
  const clean = value.replace(/=+$/, "");
  if (clean.length % 4 === 1) {
    throw new Error("Base64url tidak valid");
  }
  const output: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const digit = B64_LOOKUP[char];
    if (digit === undefined) {
      throw new Error("Base64url tidak valid");
    }
    buffer = (buffer << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(output);
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export interface ClaimClientKeypair {
  privateKey: Uint8Array;
  publicKey: string;
}

export function createClaimKeypair(): ClaimClientKeypair {
  const privateKey = p256.utils.randomPrivateKey();
  const publicKey = p256.getPublicKey(privateKey, false);
  return { privateKey, publicKey: base64UrlEncode(publicKey) };
}

/**
 * Canonical bytes signed by the server:
 * server_pub || "." || client_pub || "." || token_id || "." || iat
 */
export function buildClaimSigningPayload(
  serverEcdhPub: string,
  clientEcdhPub: string,
  tokenId: number,
  iat: string,
): string {
  return `${serverEcdhPub}.${clientEcdhPub}.${tokenId}.${iat}`;
}

export function verifyServerSignature(
  signatureB64Url: string,
  payload: string,
  serverSignPubB64Url: string,
): boolean {
  try {
    const signature = base64UrlDecode(signatureB64Url);
    const publicKey = base64UrlDecode(serverSignPubB64Url);
    if (publicKey.length !== 32) {
      return false;
    }
    return ed25519.verify(signature, new TextEncoder().encode(payload), publicKey);
  } catch {
    return false;
  }
}

export interface EnvelopeParams {
  clientPrivateKey: Uint8Array;
  serverEcdhPub: string;
  ciphertext: string;
  iv: string;
  tag: string;
}

/** Derive the ephemeral AES key and decrypt the form link in memory only. */
export function decryptLinkEnvelope(params: EnvelopeParams): string {
  const sharedPoint = p256.getSharedSecret(params.clientPrivateKey, base64UrlDecode(params.serverEcdhPub));
  const sharedSecret = sharedPoint.length === 33 ? sharedPoint.slice(1) : sharedPoint;
  const iv = base64UrlDecode(params.iv);
  const aesKey = hkdf(sha256, sharedSecret, iv, new TextEncoder().encode(KDF_INFO), 32);
  const ciphertext = concatBytes(base64UrlDecode(params.ciphertext), base64UrlDecode(params.tag));
  let plaintext: Uint8Array | null = null;
  try {
    plaintext = gcm(aesKey, iv).decrypt(ciphertext);
    return new TextDecoder().decode(plaintext);
  } finally {
    aesKey.fill(0);
    sharedSecret.fill(0);
    plaintext?.fill(0);
  }
}
