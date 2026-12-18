import { KDF_INFO, TOKEN_ALPHABET, TOKEN_LENGTH } from "@ujianku/shared";
import { WorkerError } from "./errors";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_LOOKUP: Record<string, number> = (() => {
  const table: Record<string, number> = {};
  for (let i = 0; i < B64_ALPHABET.length; i += 1) {
    const char = B64_ALPHABET.charAt(i);
    table[char] = i;
  }
  return table;
})();

const PBKDF2_ITERATIONS = 30_000;
const AES_TAG_BYTES = 16;

export function utf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function fromUtf8(value: Uint8Array): string {
  return textDecoder.decode(value);
}

export function toBase64Url(bytes: Uint8Array): string {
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

export function fromBase64Url(value: string): Uint8Array {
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

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function hmacSha256(key: string, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    utf8(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, data);
  return new Uint8Array(signature);
}

export async function tokenHmac(token: string, pepper: string): Promise<string> {
  const digest = await hmacSha256(pepper, utf8(token));
  return toBase64Url(digest);
}

export async function ipHash(ip: string, secret: string): Promise<string> {
  const digest = await hmacSha256(secret, utf8(`ip:${ip}`));
  return toBase64Url(digest);
}

export function generateToken(length = TOKEN_LENGTH): string {
  const bytes = randomBytes(length);
  let output = "";
  for (const byte of bytes) {
    output += TOKEN_ALPHABET.charAt(byte % TOKEN_ALPHABET.length);
  }
  return output;
}

export function generateSid(): string {
  return toBase64Url(randomBytes(18));
}

export function parseKey32(value: string, name: string): Uint8Array {
  const key = fromBase64Url(value);
  if (key.length !== 32) {
    throw new Error(`${name} harus 32 byte (base64url).`);
  }
  return key;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const cryptoKey = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    cryptoKey,
    256,
  );
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(
    new Uint8Array(bits),
  )}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") {
    return false;
  }
  const iterations = Number(parts[1]);
  const saltB64 = parts[2];
  const hashB64 = parts[3];
  if (!Number.isInteger(iterations) || iterations < 1 || !saltB64 || !hashB64) {
    return false;
  }
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = fromBase64Url(saltB64);
    expected = fromBase64Url(hashB64);
  } catch {
    return false;
  }
  const cryptoKey = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    cryptoKey,
    expected.length * 8,
  );
  return constantTimeEqual(new Uint8Array(bits), expected);
}

/**
 * Valid PBKDF2 digest with a fixed dummy salt/hash. Login uses it when the
 * account does not exist so a missing user still pays for one PBKDF2
 * derivation, keeping response timing close to a wrong password (audit S-04).
 */
const DUMMY_PASSWORD_HASH = `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${"A".repeat(22)}$${"A".repeat(43)}`;

export async function verifyPasswordOrDummy(
  password: string,
  stored: string | null,
): Promise<boolean> {
  return verifyPassword(password, stored ?? DUMMY_PASSWORD_HASH);
}

export interface AesCiphertext {
  ciphertext: string;
  iv: string;
  tag: string;
}

async function importAesKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function aesEncryptBytes(
  key: Uint8Array,
  plaintext: Uint8Array,
  iv: Uint8Array = randomBytes(12),
): Promise<AesCiphertext> {
  const cryptoKey = await importAesKey(key);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, cryptoKey, plaintext),
  );
  const splitAt = encrypted.length - AES_TAG_BYTES;
  if (splitAt <= 0) {
    throw new Error("Hasil enkripsi tidak valid.");
  }
  return {
    ciphertext: toBase64Url(encrypted.slice(0, splitAt)),
    iv: toBase64Url(iv),
    tag: toBase64Url(encrypted.slice(splitAt)),
  };
}

export async function aesDecryptBytes(key: Uint8Array, payload: AesCiphertext): Promise<Uint8Array> {
  const cryptoKey = await importAesKey(key);
  const ciphertext = fromBase64Url(payload.ciphertext);
  const tag = fromBase64Url(payload.tag);
  const iv = fromBase64Url(payload.iv);
  const combined = concatBytes(ciphertext, tag);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, tagLength: 128 },
    cryptoKey,
    combined,
  );
  return new Uint8Array(decrypted);
}

export async function aesEncryptText(
  key: Uint8Array,
  plaintext: string,
  iv: Uint8Array = randomBytes(12),
): Promise<AesCiphertext> {
  return aesEncryptBytes(key, utf8(plaintext), iv);
}

export async function aesDecryptText(key: Uint8Array, payload: AesCiphertext): Promise<string> {
  const plaintext = await aesDecryptBytes(key, payload);
  try {
    return fromUtf8(plaintext);
  } finally {
    plaintext.fill(0);
  }
}

export function parseAesCiphertext(value: string): AesCiphertext {
  // Stored ciphertext (link form, token reprint) must be valid JSON. A parse
  // failure is corrupted DB data, not a bad client body: throwing SyntaxError
  // here would surface as "Body JSON tidak valid" (400) and hide the real bug.
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Data terenkripsi di database tidak valid.");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Payload terenkripsi tidak valid.");
  }
  const record = parsed as Record<string, unknown>;
  if (
    typeof record.ciphertext !== "string" ||
    typeof record.iv !== "string" ||
    typeof record.tag !== "string"
  ) {
    throw new Error("Payload terenkripsi tidak valid.");
  }
  return { ciphertext: record.ciphertext, iv: record.iv, tag: record.tag };
}

export async function encryptTokenForReprint(masterKey: string, token: string): Promise<string> {
  const payload = await aesEncryptText(parseKey32(masterKey, "MASTER_KEY"), token);
  return JSON.stringify(payload);
}

export async function decryptTokenForReprint(masterKey: string, stored: string): Promise<string> {
  return aesDecryptText(parseKey32(masterKey, "MASTER_KEY"), parseAesCiphertext(stored));
}

export async function wrapDek(masterKey: string, dek: Uint8Array): Promise<string> {
  const payload = await aesEncryptBytes(parseKey32(masterKey, "MASTER_KEY"), dek);
  return JSON.stringify(payload);
}

export async function unwrapDek(masterKey: string, wrapped: string): Promise<Uint8Array> {
  const dek = await aesDecryptBytes(
    parseKey32(masterKey, "MASTER_KEY"),
    parseAesCiphertext(wrapped),
  );
  if (dek.length !== 32) {
    throw new Error("DEK tidak valid.");
  }
  return dek;
}

export interface ServerEcdhKeypair {
  privateKey: CryptoKey;
  publicKey: string;
}

export async function generateServerEcdhKeypair(): Promise<ServerEcdhKeypair> {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer;
  return {
    privateKey: pair.privateKey,
    publicKey: toBase64Url(new Uint8Array(raw)),
  };
}

export async function deriveEcdhSharedSecret(
  privateKey: CryptoKey,
  clientPublicKey: string,
): Promise<Uint8Array> {
  const raw = fromBase64Url(clientPublicKey);
  // The client sends an uncompressed P-256 point: 0x04 || X(32) || Y(32).
  if (raw.length !== 65 || raw[0] !== 0x04) {
    throw new WorkerError("VALIDASI_GAGAL", "Kunci publik klien tidak valid.", 400);
  }
  let publicKey: CryptoKey;
  try {
    publicKey = await crypto.subtle.importKey(
      "raw",
      raw,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
  } catch {
    // A point that is not on the curve reaches here; that is a client error.
    throw new WorkerError("VALIDASI_GAGAL", "Kunci publik klien tidak valid.", 400);
  }
  const bits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: publicKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
    privateKey,
    256,
  );
  return new Uint8Array(bits);
}

export async function deriveLinkKey(sharedSecret: Uint8Array, salt: Uint8Array): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: utf8(KDF_INFO),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
}

export async function encryptWithDerivedKey(
  key: CryptoKey,
  plaintext: string,
  iv: Uint8Array = randomBytes(12),
): Promise<AesCiphertext> {
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      key,
      utf8(plaintext),
    ),
  );
  const splitAt = encrypted.length - AES_TAG_BYTES;
  return {
    ciphertext: toBase64Url(encrypted.slice(0, splitAt)),
    iv: toBase64Url(iv),
    tag: toBase64Url(encrypted.slice(splitAt)),
  };
}

export async function signEd25519(privateKeyPkcs8: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    fromBase64Url(privateKeyPkcs8),
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign({ name: "Ed25519" }, key, utf8(message));
  return toBase64Url(new Uint8Array(signature));
}

export function validateSigningPublicKey(publicKey: string): string {
  const raw = fromBase64Url(publicKey);
  if (raw.length !== 32) {
    throw new Error("SERVER_SIGN_PUB harus berupa public key Ed25519 32 byte (base64url).");
  }
  return publicKey;
}
