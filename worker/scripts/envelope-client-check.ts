import { ed25519 } from "@noble/curves/ed25519";
import {
  buildClaimSigningPayload,
  createClaimKeypair,
  decryptLinkEnvelope,
  verifyServerSignature,
} from "../../packages/shared/src/envelope-client";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERT GAGAL: ${message}`);
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64url"));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

async function main(): Promise<void> {
  const link = "https://docs.google.com/forms/d/e/contoh/viewform";
  const client = createClaimKeypair();

  const serverEcdh = (await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as CryptoKeyPair;
  const serverPublicRaw = new Uint8Array(
    (await crypto.subtle.exportKey("raw", serverEcdh.publicKey)) as ArrayBuffer,
  );
  const clientPublic = await crypto.subtle.importKey(
    "raw",
    fromBase64Url(client.publicKey),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: clientPublic },
      serverEcdh.privateKey,
      256,
    ),
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: iv,
      info: encoder.encode("ujianku-link-v1"),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      aesKey,
      encoder.encode(link),
    ),
  );
  const ciphertext = encrypted.slice(0, encrypted.length - 16);
  const tag = encrypted.slice(encrypted.length - 16);

  const signingKeys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const signingSpki = new Uint8Array(
    (await crypto.subtle.exportKey("spki", signingKeys.publicKey)) as ArrayBuffer,
  );
  const signingPublicRaw = signingSpki.slice(signingSpki.length - 32);
  const iat = new Date().toISOString();
  const tokenId = 123;
  const payload = buildClaimSigningPayload(
    toBase64Url(serverPublicRaw),
    client.publicKey,
    tokenId,
    iat,
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "Ed25519" }, signingKeys.privateKey, encoder.encode(payload)),
  );

  assert(
    verifyServerSignature(toBase64Url(signature), payload, toBase64Url(signingPublicRaw)),
    "verifikasi Ed25519 dengan kode klien",
  );
  assert(
    !verifyServerSignature(
      toBase64Url(signature),
      `${payload}x`,
      toBase64Url(signingPublicRaw),
    ),
    "verifikasi gagal saat payload diubah",
  );
  assert(
    ed25519.verify(signature, encoder.encode(payload), signingPublicRaw),
    "sanity noble Ed25519",
  );

  const decrypted = decryptLinkEnvelope({
    clientPrivateKey: client.privateKey,
    serverEcdhPub: toBase64Url(serverPublicRaw),
    ciphertext: toBase64Url(ciphertext),
    iv: toBase64Url(iv),
    tag: toBase64Url(tag),
  });
  assert(decrypted === link, "dekripsi envelope dengan kode klien");
  assert(decoder.decode(encoder.encode(decrypted)) === link, "link utuh");

  // PLAN 16.3 #2: a tampered tag must fail authentication even with the key that
  // produced the ciphertext.
  const tamperedTag = new Uint8Array(tag);
  tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 0x01;
  let tamperedTagRejected = false;
  try {
    decryptLinkEnvelope({
      clientPrivateKey: client.privateKey,
      serverEcdhPub: toBase64Url(serverPublicRaw),
      ciphertext: toBase64Url(ciphertext),
      iv: toBase64Url(iv),
      tag: toBase64Url(tamperedTag),
    });
  } catch {
    tamperedTagRejected = true;
  }
  assert(tamperedTagRejected, "tag yang diubah harus gagal verifikasi");
  client.privateKey.fill(0);

  // Ciphertext must also be useless to a different client keypair.
  const other = createClaimKeypair();
  let wrongKeyRejected = false;
  try {
    decryptLinkEnvelope({
      clientPrivateKey: other.privateKey,
      serverEcdhPub: toBase64Url(serverPublicRaw),
      ciphertext: toBase64Url(ciphertext),
      iv: toBase64Url(iv),
      tag: toBase64Url(tag),
    });
  } catch {
    wrongKeyRejected = true;
  } finally {
    other.privateKey.fill(0);
  }
  assert(wrongKeyRejected, "dekripsi dengan kunci klien lain harus gagal");

  console.log("ENVELOPE CLIENT OK — Ed25519 verify + ECDH/HKDF/AES-GCM decrypt cocok dengan WebCrypto server.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exit(1);
});
