import {
  ATTESTATION_NONCE_TTL_SEC,
  ATTESTATION_PACKAGE_NAME,
  ATTESTATION_SIGNING_CERT_SHA256,
  buildAttestationMessage,
  POPUP_COPY,
  type IntegrityPurpose,
} from "@ujianku/shared";
import type { Env } from "../env";
import {
  constantTimeEqual,
  fromBase64Url,
  fromUtf8,
  hmacSha256,
  randomBytes,
  toBase64Url,
  utf8,
} from "./crypto";
import { ATTESTATION_ROOTS } from "./attestation-roots";
import { loadRevokedSerials } from "./attestation-crl";

/**
 * Server-side verification of Android hardware key attestation.
 *
 * The client generates a fresh EC P-256 key in AndroidKeyStore with the
 * server's signed challenge as attestationChallenge and sends the certificate
 * chain plus an ECDSA signature made by that key. This module verifies the
 * chain up to Google's pinned roots, reads the first KeyDescription extension,
 * checks the challenge/package/signing-certificate/boot state, and verifies
 * the request signature with the leaf key. No Google Play Services or Play
 * Console project is needed at runtime.
 */

const ATTESTATION_EXTENSION_OID = "1.3.6.1.4.1.11129.2.1.17";
const NONCE_CONTEXT = "ujianku-attestation-nonce-v1";
const ECDSA_SHA256_OID = "1.2.840.10045.4.3.2";
const MAX_CHAIN_LENGTH = 8;
const MAX_CERT_BYTES = 6144;

export type AttestationFailureReason =
  | "INTEGRITY_DATA_KOSONG"
  | "INTEGRITY_NONCE_TIDAK_VALID"
  | "INTEGRITY_FORMAT_TIDAK_VALID"
  | "INTEGRITY_RANTAI_TIDAK_VALID"
  | "INTEGRITY_AKAR_TIDAK_DIPERCAYA"
  | "INTEGRITY_TANTANGAN_TIDAK_COCOK"
  | "INTEGRITY_APLIKASI_TIDAK_COCOK"
  | "INTEGRITY_PERANGKAT_TIDAK_LOLOS"
  | "INTEGRITY_TANDA_TANGAN_TIDAK_VALID"
  | "INTEGRITY_SERTIFIKAT_DICABUT"
  | "INTEGRITY_TIDAK_DIDUKUNG"
  | "INTEGRITY_KONFIGURASI";

export type AttestationCheck =
  | { ok: true; securityLevel: "TEE" | "STRONGBOX" | "TEST" }
  | {
      ok: false;
      code: "INTEGRITAS_PERANGKAT_GAGAL" | "INTEGRITAS_TIDAK_TERSEDIA";
      reason: AttestationFailureReason;
      message: string;
    };

// ---------------------------------------------------------------------------
// Minimal DER reader (definite lengths only; X.509 and KeyDescription use DER)
// ---------------------------------------------------------------------------

class DerError extends Error {}

interface DerNode {
  tagClass: number;
  constructed: boolean;
  tag: number;
  start: number;
  contentStart: number;
  end: number;
  raw: Uint8Array;
  content: Uint8Array;
  children: DerNode[];
}

function parseDer(bytes: Uint8Array, offset = 0, limit = bytes.length): DerNode {
  const start = offset;
  if (offset >= limit) {
    throw new DerError("DER kosong");
  }
  const first = bytes[offset] ?? 0;
  offset += 1;
  const tagClass = (first >> 6) & 0x03;
  const constructed = (first & 0x20) !== 0;
  let tag = first & 0x1f;
  if (tag === 0x1f) {
    tag = 0;
    let count = 0;
    for (;;) {
      if (offset >= limit || count > 4) {
        throw new DerError("Tag DER tidak valid");
      }
      const value = bytes[offset] ?? 0;
      offset += 1;
      tag = tag * 128 + (value & 0x7f);
      count += 1;
      if ((value & 0x80) === 0) {
        break;
      }
    }
  }
  if (offset >= limit) {
    throw new DerError("Panjang DER hilang");
  }
  const lengthByte = bytes[offset] ?? 0;
  offset += 1;
  let length: number;
  if ((lengthByte & 0x80) === 0) {
    length = lengthByte;
  } else {
    const count = lengthByte & 0x7f;
    if (count === 0 || count > 4 || offset + count > limit) {
      throw new DerError("Panjang DER tidak didukung");
    }
    length = 0;
    for (let index = 0; index < count; index += 1) {
      length = length * 256 + (bytes[offset + index] ?? 0);
    }
    offset += count;
  }
  const contentStart = offset;
  const end = contentStart + length;
  if (end > limit || end > bytes.length) {
    throw new DerError("DER terpotong");
  }
  const children: DerNode[] = [];
  if (constructed) {
    let childOffset = contentStart;
    while (childOffset < end) {
      const child = parseDer(bytes, childOffset, end);
      children.push(child);
      childOffset = child.end;
    }
    if (childOffset !== end) {
      throw new DerError("Anak DER tidak sejajar");
    }
  }
  return {
    tagClass,
    constructed,
    tag,
    start,
    contentStart,
    end,
    raw: bytes.subarray(start, end),
    content: bytes.subarray(contentStart, end),
    children,
  };
}

function parseSingleDer(bytes: Uint8Array): DerNode {
  const node = parseDer(bytes);
  if (node.end !== bytes.length) {
    throw new DerError("Data tambahan setelah DER");
  }
  return node;
}

function expectUniversal(node: DerNode, tag: number, constructed?: boolean): void {
  if (node.tagClass !== 0 || node.tag !== tag || (constructed !== undefined && node.constructed !== constructed)) {
    throw new DerError("Tag DER tidak sesuai");
  }
}

function readOid(node: DerNode): string {
  expectUniversal(node, 6, false);
  const bytes = node.content;
  if (bytes.length === 0) {
    throw new DerError("OID kosong");
  }
  const first = bytes[0] ?? 0;
  const arcs: number[] = [];
  if (first < 40) {
    arcs.push(0, first);
  } else if (first < 80) {
    arcs.push(1, first - 40);
  } else {
    arcs.push(2, first - 80);
  }
  let value = 0;
  let inArc = false;
  for (let index = 1; index < bytes.length; index += 1) {
    const byte = bytes[index] ?? 0;
    value = value * 128 + (byte & 0x7f);
    inArc = true;
    if ((byte & 0x80) === 0) {
      arcs.push(value);
      value = 0;
      inArc = false;
    }
    if (value > Number.MAX_SAFE_INTEGER) {
      throw new DerError("OID terlalu besar");
    }
  }
  if (inArc) {
    throw new DerError("OID terpotong");
  }
  return arcs.join(".");
}

function readUnsignedNumber(node: DerNode): number {
  const bytes = node.content;
  let value = 0;
  for (const byte of bytes) {
    value = value * 256 + byte;
    if (value > Number.MAX_SAFE_INTEGER) {
      throw new DerError("Integer terlalu besar");
    }
  }
  return value;
}

function readInteger(node: DerNode): number {
  if (node.tagClass !== 0 || (node.tag !== 2 && node.tag !== 10) || node.constructed) {
    throw new DerError("Bukan integer");
  }
  return readUnsignedNumber(node);
}

function readOctets(node: DerNode): Uint8Array {
  expectUniversal(node, 4, false);
  return node.content;
}

function readBoolean(node: DerNode): boolean {
  expectUniversal(node, 1, false);
  if (node.content.length !== 1) {
    throw new DerError("Boolean tidak valid");
  }
  return node.content[0] !== 0;
}

function readBitString(node: DerNode): Uint8Array {
  expectUniversal(node, 3, false);
  if (node.content.length < 1) {
    throw new DerError("BIT STRING kosong");
  }
  return node.content.subarray(1);
}

function readTimeMs(node: DerNode): number | null {
  if (node.tagClass !== 0 || node.constructed || (node.tag !== 23 && node.tag !== 24)) {
    return null;
  }
  const value = fromUtf8(node.content);
  let year: number;
  let rest: string;
  if (node.tag === 23) {
    const match = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(value);
    if (!match) {
      return null;
    }
    const yy = Number(match[1]);
    year = yy >= 50 ? 1900 + yy : 2000 + yy;
    rest = value.slice(2);
  } else {
    const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(value);
    if (!match) {
      return null;
    }
    year = Number(match[1]);
    rest = value.slice(4);
  }
  const month = Number(rest.slice(0, 2));
  const day = Number(rest.slice(2, 4));
  const hour = Number(rest.slice(4, 6));
  const minute = Number(rest.slice(6, 8));
  const second = Number(rest.slice(8, 10));
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  return Number.isFinite(ms) ? ms : null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return constantTimeEqual(a, b);
}

// ---------------------------------------------------------------------------
// X.509 certificate parsing and signature verification
// ---------------------------------------------------------------------------

const CURVES: Record<string, { name: string; size: number }> = {
  "1.2.840.10045.3.1.7": { name: "P-256", size: 32 },
  "1.3.132.0.34": { name: "P-384", size: 48 },
  "1.3.132.0.35": { name: "P-521", size: 66 },
};

const SIG_ALGS: Record<string, { kind: "RSA" | "ECDSA"; hash: "SHA-256" | "SHA-384" | "SHA-512" }> = {
  "1.2.840.113549.1.1.11": { kind: "RSA", hash: "SHA-256" },
  "1.2.840.113549.1.1.12": { kind: "RSA", hash: "SHA-384" },
  "1.2.840.113549.1.1.13": { kind: "RSA", hash: "SHA-512" },
  "1.2.840.10045.4.3.2": { kind: "ECDSA", hash: "SHA-256" },
  "1.2.840.10045.4.3.3": { kind: "ECDSA", hash: "SHA-384" },
  "1.2.840.10045.4.3.4": { kind: "ECDSA", hash: "SHA-512" },
};

interface SpkiInfo {
  raw: Uint8Array;
  keyType: "RSA" | "EC";
  curveName: string | null;
  curveSize: number;
}

interface ParsedCert {
  raw: Uint8Array;
  tbs: Uint8Array;
  /** X.509 serial as lowercase hex without leading zeros (CRL format). */
  serialHex: string;
  signatureAlgorithmOid: string;
  signature: Uint8Array;
  spki: SpkiInfo;
  notBeforeMs: number | null;
  notAfterMs: number | null;
  extensions: Map<string, Uint8Array>;
}

function readAlgorithmOid(node: DerNode): string {
  expectUniversal(node, 16, true);
  const oidNode = node.children[0];
  if (!oidNode) {
    throw new DerError("AlgorithmIdentifier kosong");
  }
  return readOid(oidNode);
}

function parseSpki(node: DerNode): SpkiInfo {
  expectUniversal(node, 16, true);
  const algNode = node.children[0];
  const keyNode = node.children[1];
  if (!algNode || !keyNode) {
    throw new DerError("SPKI tidak lengkap");
  }
  const algOid = readAlgorithmOid(algNode);
  if (algOid === "1.2.840.113549.1.1.1") {
    return { raw: node.raw, keyType: "RSA", curveName: null, curveSize: 0 };
  }
  if (algOid !== "1.2.840.10045.2.1") {
    throw new DerError("Algoritma kunci tidak didukung");
  }
  const curveNode = algNode.children[1];
  if (!curveNode) {
    throw new DerError("Kurva EC tidak ada");
  }
  const curve = CURVES[readOid(curveNode)];
  if (!curve) {
    throw new DerError("Kurva EC tidak didukung");
  }
  return { raw: node.raw, keyType: "EC", curveName: curve.name, curveSize: curve.size };
}

function parseCertificate(raw: Uint8Array): ParsedCert {
  if (raw.length > MAX_CERT_BYTES) {
    throw new DerError("Sertifikat terlalu besar");
  }
  const cert = parseSingleDer(raw);
  expectUniversal(cert, 16, true);
  const [tbsNode, sigAlgNode, sigValueNode] = cert.children;
  if (!tbsNode || !sigAlgNode || !sigValueNode) {
    throw new DerError("Sertifikat tidak lengkap");
  }
  expectUniversal(tbsNode, 16, true);
  const tbsChildren = tbsNode.children;
  let index = 0;
  if (
    tbsChildren[0] &&
    tbsChildren[0].tagClass === 2 &&
    tbsChildren[0].tag === 0 &&
    tbsChildren[0].constructed
  ) {
    index = 1;
  }
  // serialNumber, signature, issuer, validity, subject, subjectPublicKeyInfo
  const serial = tbsChildren[index];
  const tbsSigAlg = tbsChildren[index + 1];
  const issuer = tbsChildren[index + 2];
  const validity = tbsChildren[index + 3];
  const subject = tbsChildren[index + 4];
  const spkiNode = tbsChildren[index + 5];
  if (!serial || !tbsSigAlg || !issuer || !validity || !subject || !spkiNode) {
    throw new DerError("TBSCertificate tidak lengkap");
  }
  const tbsSigOid = readAlgorithmOid(tbsSigAlg);
  const outerSigOid = readAlgorithmOid(sigAlgNode);
  if (tbsSigOid !== outerSigOid) {
    throw new DerError("Algoritma tanda tangan tidak konsisten");
  }
  const validityChildren = validity.children;
  const notBeforeMs = validityChildren[0] ? readTimeMs(validityChildren[0]) : null;
  const notAfterMs = validityChildren[1] ? readTimeMs(validityChildren[1]) : null;
  const extensions = new Map<string, Uint8Array>();
  for (let cursor = index + 6; cursor < tbsChildren.length; cursor += 1) {
    const maybeExt = tbsChildren[cursor];
    if (!maybeExt || maybeExt.tagClass !== 2 || maybeExt.tag !== 3 || !maybeExt.constructed) {
      continue;
    }
    const seq = maybeExt.children[0];
    if (!seq) {
      continue;
    }
    expectUniversal(seq, 16, true);
    for (const extNode of seq.children) {
      if (extNode.tagClass !== 0 || extNode.tag !== 16 || !extNode.constructed) {
        continue;
      }
      const oidNode = extNode.children[0];
      const valueNode = extNode.children[extNode.children.length - 1];
      if (!oidNode || !valueNode || valueNode.tag !== 4) {
        continue;
      }
      extensions.set(readOid(oidNode), valueNode.content);
    }
  }
  return {
    raw,
    tbs: tbsNode.raw,
    serialHex: (bytesToHex(serial.content).replace(/^0+/, "") || "0").toLowerCase(),
    signatureAlgorithmOid: outerSigOid,
    signature: readBitString(sigValueNode),
    spki: parseSpki(spkiNode),
    notBeforeMs,
    notAfterMs,
    extensions,
  };
}

function ecdsaDerSignatureToRaw(signature: Uint8Array, size: number): Uint8Array {
  const seq = parseSingleDer(signature);
  expectUniversal(seq, 16, true);
  const [rNode, sNode] = seq.children;
  if (!rNode || !sNode || seq.children.length !== 2) {
    throw new DerError("Tanda tangan ECDSA tidak valid");
  }
  const trimInteger = (node: DerNode): Uint8Array => {
    expectUniversal(node, 2, false);
    let start = 0;
    while (start < node.content.length - 1 && node.content[start] === 0) {
      start += 1;
    }
    return node.content.subarray(start);
  };
  const r = trimInteger(rNode);
  const s = trimInteger(sNode);
  if (r.length > size || s.length > size) {
    throw new DerError("Panjang ECDSA tidak sesuai kurva");
  }
  const raw = new Uint8Array(size * 2);
  raw.set(r, size - r.length);
  raw.set(s, size * 2 - s.length);
  return raw;
}

async function verifyWithSpki(
  spki: SpkiInfo,
  signatureAlgorithmOid: string,
  signature: Uint8Array,
  data: Uint8Array,
): Promise<boolean> {
  const algorithm = SIG_ALGS[signatureAlgorithmOid];
  if (!algorithm) {
    return false;
  }
  try {
    if (algorithm.kind === "RSA") {
      if (spki.keyType !== "RSA") {
        return false;
      }
      const key = await crypto.subtle.importKey(
        "spki",
        spki.raw,
        { name: "RSASSA-PKCS1-v1_5", hash: algorithm.hash },
        false,
        ["verify"],
      );
      return await crypto.subtle.verify(
        { name: "RSASSA-PKCS1-v1_5" },
        key,
        signature,
        data,
      ) as boolean;
    }
    if (spki.keyType !== "EC" || !spki.curveName || spki.curveSize === 0) {
      return false;
    }
    const key = await crypto.subtle.importKey(
      "spki",
      spki.raw,
      { name: "ECDSA", namedCurve: spki.curveName },
      false,
      ["verify"],
    );
    const rawSignature = ecdsaDerSignatureToRaw(signature, spki.curveSize);
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: algorithm.hash },
      key,
      rawSignature,
      data,
    ) as boolean;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// KeyDescription extension
// ---------------------------------------------------------------------------

interface RootOfTrust {
  verifiedBootKey: Uint8Array;
  deviceLocked: boolean;
  verifiedBootState: number;
  verifiedBootHash: Uint8Array;
}

interface KeyDescription {
  attestationVersion: number;
  attestationSecurityLevel: number;
  keyMintSecurityLevel: number;
  challenge: Uint8Array;
  rootOfTrust: RootOfTrust | null;
  packages: string[];
  signatureDigests: Uint8Array[];
  origin: number | null;
}

function isAllZero(bytes: Uint8Array): boolean {
  return bytes.every((byte) => byte === 0);
}

function parseAttestationApplicationId(value: Uint8Array): {
  packages: string[];
  signatureDigests: Uint8Array[];
} {
  const seq = parseSingleDer(value);
  expectUniversal(seq, 16, true);
  const packagesNode = seq.children[0];
  const digestsNode = seq.children[1];
  if (!packagesNode || !digestsNode) {
    throw new DerError("AttestationApplicationId tidak lengkap");
  }
  const packages: string[] = [];
  for (const packageNode of packagesNode.children) {
    expectUniversal(packageNode, 16, true);
    const nameNode = packageNode.children[0];
    if (!nameNode) {
      throw new DerError("Nama paket tidak ada");
    }
    packages.push(fromUtf8(readOctets(nameNode)));
  }
  const signatureDigests: Uint8Array[] = [];
  for (const digestNode of digestsNode.children) {
    signatureDigests.push(readOctets(digestNode));
  }
  return { packages, signatureDigests };
}

function parseKeyDescription(value: Uint8Array): KeyDescription {
  const seq = parseSingleDer(value);
  expectUniversal(seq, 16, true);
  const children = seq.children;
  if (children.length < 8) {
    throw new DerError("KeyDescription tidak lengkap");
  }
  const attestationVersion = readInteger(children[0]!);
  const attestationSecurityLevel = readInteger(children[1]!);
  readInteger(children[2]!);
  const keyMintSecurityLevel = readInteger(children[3]!);
  const challenge = readOctets(children[4]!);
  // children[5] is uniqueId; last two are softwareEnforced / hardwareEnforced.
  const software = children[children.length - 2]!;
  const hardware = children[children.length - 1]!;
  expectUniversal(software, 16, true);
  expectUniversal(hardware, 16, true);
  const tags = new Map<number, DerNode>();
  for (const list of [software, hardware]) {
    for (const item of list.children) {
      if (item.tagClass === 2 && item.constructed && item.children[0]) {
        tags.set(item.tag, item.children[0]);
      }
    }
  }
  let rootOfTrust: RootOfTrust | null = null;
  const rotNode = tags.get(704);
  if (rotNode) {
    expectUniversal(rotNode, 16, true);
    const [bootKeyNode, lockedNode, stateNode, hashNode] = rotNode.children;
    if (!bootKeyNode || !lockedNode || !stateNode) {
      throw new DerError("RootOfTrust tidak lengkap");
    }
    rootOfTrust = {
      verifiedBootKey: readOctets(bootKeyNode),
      deviceLocked: readBoolean(lockedNode),
      verifiedBootState: readInteger(stateNode),
      verifiedBootHash: hashNode ? readOctets(hashNode) : new Uint8Array(0),
    };
  }
  let origin: number | null = null;
  const originNode = tags.get(702);
  if (originNode) {
    origin = readInteger(originNode);
  }
  let packages: string[] = [];
  let signatureDigests: Uint8Array[] = [];
  const appIdNode = tags.get(709);
  if (appIdNode) {
    const parsed = parseAttestationApplicationId(readOctets(appIdNode));
    packages = parsed.packages;
    signatureDigests = parsed.signatureDigests;
  }
  return {
    attestationVersion,
    attestationSecurityLevel,
    keyMintSecurityLevel,
    challenge,
    rootOfTrust,
    packages,
    signatureDigests,
    origin,
  };
}

// ---------------------------------------------------------------------------
// Trust anchors
// ---------------------------------------------------------------------------

function decodePemCertificate(pem: string): Uint8Array {
  const body = pem
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("-----"))
    .join("")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

let cachedRoots: ParsedCert[] | null = null;
let cachedLegacyRoots: ParsedCert[] | null = null;

function parseRootPems(pems: readonly string[]): ParsedCert[] {
  return pems.map((pem) => parseCertificate(decodePemCertificate(pem)));
}

function trustedRoots(): ParsedCert[] {
  if (!cachedRoots) {
    cachedRoots = parseRootPems(ATTESTATION_ROOTS.map((root) => root.pem));
  }
  return cachedRoots;
}

function legacyFactoryRoots(): ParsedCert[] {
  if (!cachedLegacyRoots) {
    cachedLegacyRoots = parseRootPems(
      ATTESTATION_ROOTS.filter((root) => root.legacyFactoryKey).map((root) => root.pem),
    );
  }
  return cachedLegacyRoots;
}

// ---------------------------------------------------------------------------
// Public verification API
// ---------------------------------------------------------------------------

export interface KeyAttestationInput {
  chainBase64Url: string[];
  signatureBase64Url?: string;
  message?: string;
  expectedPackage: string;
  expectedSignatureSha256: string;
  expectedChallenge: string;
  enforceDeviceState?: boolean;
  nowMs?: number;
  /** Test seam only; production uses the embedded Google roots. */
  trustedRootPems?: readonly string[];
  /** Test seam only; production uses the embedded legacy factory root. */
  legacyFactoryRootPems?: readonly string[];
  /** Serial numbers revoked by Google (lowercase hex, no leading zeros). */
  revokedSerials?: ReadonlySet<string>;
}

export type KeyAttestationResult =
  | {
      ok: true;
      securityLevel: "TEE" | "STRONGBOX";
      origin: number;
      packageName: string;
    }
  | { ok: false; reason: AttestationFailureReason };

/** Test/diagnostic helper: serials of a chain (lowercase hex, no leading zeros). */
export function attestationChainSerialHexes(chainBase64Url: readonly string[]): string[] {
  return chainBase64Url.map((encoded) => parseCertificate(fromBase64Url(encoded)).serialHex);
}

/**
 * Verifies the hardware attestation chain and policy. `signatureBase64Url` and
 * `message` are optional only so unit tests can inspect real sample chains
 * without the private key; production callers always pass both.
 */
export async function verifyKeyAttestation(
  input: KeyAttestationInput,
): Promise<KeyAttestationResult> {
  const fail = (reason: AttestationFailureReason): KeyAttestationResult => ({ ok: false, reason });
  if (input.chainBase64Url.length < 1 || input.chainBase64Url.length > MAX_CHAIN_LENGTH) {
    return fail("INTEGRITY_FORMAT_TIDAK_VALID");
  }
  let certs: ParsedCert[];
  try {
    certs = input.chainBase64Url.map((encoded) => parseCertificate(fromBase64Url(encoded)));
  } catch {
    return fail("INTEGRITY_FORMAT_TIDAK_VALID");
  }
  const nowMs = input.nowMs ?? Date.now();
  // Each certificate must be signed by the next one up the chain.
  for (let index = 0; index < certs.length - 1; index += 1) {
    const child = certs[index]!;
    const issuer = certs[index + 1]!;
    const valid = await verifyWithSpki(
      issuer.spki,
      child.signatureAlgorithmOid,
      child.signature,
      child.tbs,
    );
    if (!valid) {
      return fail("INTEGRITY_RANTAI_TIDAK_VALID");
    }
  }
  const top = certs[certs.length - 1]!;
  const roots = input.trustedRootPems
    ? input.trustedRootPems.map((pem) => parseCertificate(decodePemCertificate(pem)))
    : trustedRoots();
  let anchorRoot: ParsedCert | null = roots.find((root) => equalBytes(root.raw, top.raw)) ?? null;
  if (!anchorRoot) {
    // Some Keystore implementations return only leaf+intermediates. Accept the
    // chain when its top certificate is signed by one of the pinned roots.
    for (const root of roots) {
      if (
        await verifyWithSpki(
          root.spki,
          top.signatureAlgorithmOid,
          top.signature,
          top.tbs,
        )
      ) {
        anchorRoot = root;
        break;
      }
    }
  }
  if (!anchorRoot) {
    return fail("INTEGRITY_AKAR_TIDAK_DIPERCAYA");
  }
  const anchor = anchorRoot;
  // Google: certificates chaining to the pre-2021 RSA factory root are trusted
  // regardless of their validity period. Every other chain (RKP) is checked
  // strictly. Checking before the anchor was known blocked genuine older phones.
  // Google's previously issued legacy roots (2016/2019/2021) share the same RSA
  // key as the pinned 2022 root, so the signature fallback above anchors them to
  // that pinned root; only then is the expired chain accepted.
  const legacyRoots = input.legacyFactoryRootPems
    ? input.legacyFactoryRootPems.map((pem) =>
        parseCertificate(decodePemCertificate(pem)),
      )
    : legacyFactoryRoots();
  const legacyAnchored = legacyRoots.some((root) => equalBytes(root.raw, anchor.raw));
  if (!legacyAnchored) {
    for (const cert of certs) {
      // A certificate whose validity cannot be parsed is not trusted.
      if (cert.notBeforeMs === null || cert.notAfterMs === null) {
        return fail("INTEGRITY_RANTAI_TIDAK_VALID");
      }
      if (nowMs < cert.notBeforeMs || nowMs > cert.notAfterMs) {
        return fail("INTEGRITY_RANTAI_TIDAK_VALID");
      }
    }
    // The pinned root is not always part of the returned chain; check it too.
    if (anchor.notBeforeMs !== null && anchor.notAfterMs !== null) {
      if (nowMs < anchor.notBeforeMs || nowMs > anchor.notAfterMs) {
        return fail("INTEGRITY_RANTAI_TIDAK_VALID");
      }
    }
  }
  // Certificate revocation list (Google). Serials are pre-normalized by the
  // cron refresh, so this check is a Set lookup per certificate.
  const revokedSerials = input.revokedSerials;
  if (revokedSerials && revokedSerials.size > 0) {
    for (const cert of certs) {
      if (revokedSerials.has(cert.serialHex)) {
        return fail("INTEGRITY_SERTIFIKAT_DICABUT");
      }
    }
    if (
      !certs.some((cert) => equalBytes(cert.raw, anchor.raw)) &&
      revokedSerials.has(anchor.serialHex)
    ) {
      return fail("INTEGRITY_SERTIFIKAT_DICABUT");
    }
  }
  const leaf = certs[0]!;
  const extension = leaf.extensions.get(ATTESTATION_EXTENSION_OID);
  if (!extension) {
    return fail("INTEGRITY_FORMAT_TIDAK_VALID");
  }
  let description: KeyDescription;
  try {
    description = parseKeyDescription(extension);
  } catch {
    return fail("INTEGRITY_FORMAT_TIDAK_VALID");
  }
  if (!equalBytes(description.challenge, utf8(input.expectedChallenge))) {
    return fail("INTEGRITY_TANTANGAN_TIDAK_COCOK");
  }
  if (
    (description.attestationSecurityLevel !== 1 && description.attestationSecurityLevel !== 2) ||
    (description.keyMintSecurityLevel !== 1 && description.keyMintSecurityLevel !== 2)
  ) {
    return fail("INTEGRITY_PERANGKAT_TIDAK_LOLOS");
  }
  // KeyMint Origin: GENERATED = 0 (verified against Android KeyAttestation
  // testdata: JSON "GENERATED" is encoded as INTEGER 0).
  if (description.origin !== 0) {
    return fail("INTEGRITY_PERANGKAT_TIDAK_LOLOS");
  }
  const expectedDigest = input.expectedSignatureSha256.toLowerCase();
  const packagesMatch = description.packages.includes(input.expectedPackage);
  const signatureMatches = description.signatureDigests.some(
    (digest) => bytesToHex(digest) === expectedDigest,
  );
  if (!packagesMatch || !signatureMatches) {
    return fail("INTEGRITY_APLIKASI_TIDAK_COCOK");
  }
  if (input.enforceDeviceState !== false) {
    const rot = description.rootOfTrust;
    if (
      !rot ||
      !rot.deviceLocked ||
      rot.verifiedBootState !== 0 ||
      rot.verifiedBootKey.length === 0 ||
      isAllZero(rot.verifiedBootKey)
    ) {
      return fail("INTEGRITY_PERANGKAT_TIDAK_LOLOS");
    }
  }
  if (input.signatureBase64Url !== undefined || input.message !== undefined) {
    if (!input.signatureBase64Url || input.message === undefined) {
      return fail("INTEGRITY_TANDA_TANGAN_TIDAK_VALID");
    }
    if (leaf.spki.keyType !== "EC" || leaf.spki.curveName !== "P-256") {
      return fail("INTEGRITY_TIDAK_DIDUKUNG");
    }
    let signature: Uint8Array;
    try {
      signature = fromBase64Url(input.signatureBase64Url);
    } catch {
      return fail("INTEGRITY_TANDA_TANGAN_TIDAK_VALID");
    }
    const signed = await verifyWithSpki(
      leaf.spki,
      ECDSA_SHA256_OID,
      signature,
      utf8(input.message),
    );
    if (!signed) {
      return fail("INTEGRITY_TANDA_TANGAN_TIDAK_VALID");
    }
  }
  const securityLevel = description.attestationSecurityLevel === 2 ? "STRONGBOX" : "TEE";
  const packageName = description.packages.find((name) => name === input.expectedPackage) ?? "";
  return { ok: true, securityLevel, origin: description.origin, packageName };
}

// ---------------------------------------------------------------------------
// Signed challenge and request-level check
// ---------------------------------------------------------------------------

export interface NoncePayload {
  v: number;
  uid: number;
  purpose: IntegrityPurpose;
  exp: number;
  jti: string;
}

/**
 * Android's `KeyGenParameterSpec.setAttestationChallenge` accepts at most 128
 * bytes, and the challenge becomes part of the attestation certificate. The
 * signed nonce therefore uses a compact binary body (22 bytes) instead of JSON:
 * version(1) | uid(4) | purpose(1) | exp(4) | jti(12), base64url, plus a 32-byte
 * HMAC. The whole string stays around 74 characters, far below the limit.
 */
const NONCE_VERSION = 1;
const NONCE_JTI_BYTES = 12;
const NONCE_BODY_BYTES = 22;

function encodeNonceBody(uid: number, purpose: IntegrityPurpose, exp: number, jti: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(NONCE_BODY_BYTES);
  const view = new DataView(bytes.buffer);
  bytes[0] = NONCE_VERSION;
  view.setUint32(1, uid, false);
  bytes[5] = purpose === "CLAIM" ? 0 : 1;
  view.setUint32(6, exp, false);
  bytes.set(jti, 10);
  return bytes;
}

export async function issueAttestationNonce(
  secret: string,
  siswaId: number,
  purpose: IntegrityPurpose,
  nowMs = Date.now(),
): Promise<{ nonce: string; expiresAt: string }> {
  const exp = Math.floor(nowMs / 1000) + ATTESTATION_NONCE_TTL_SEC;
  const jtiBytes = randomBytes(NONCE_JTI_BYTES);
  const body = toBase64Url(encodeNonceBody(siswaId, purpose, exp, jtiBytes));
  const signature = toBase64Url(await hmacSha256(secret, utf8(`${NONCE_CONTEXT}:${body}`)));
  return { nonce: `${body}.${signature}`, expiresAt: new Date(exp * 1000).toISOString() };
}

/**
 * Validates the HMAC, binding, and expiry of a challenge. Returns the decoded
 * payload so the caller can enforce single use via its `jti`.
 */
export async function decodeAttestationNonce(
  secret: string,
  nonce: string,
  siswaId: number,
  purpose: IntegrityPurpose,
  nowMs = Date.now(),
): Promise<NoncePayload | null> {
  try {
    const parts = nonce.split(".");
    if (parts.length !== 2) {
      return null;
    }
    const body = parts[0] ?? "";
    const signature = parts[1] ?? "";
    if (!body || !signature) {
      return null;
    }
    const expected = await hmacSha256(secret, utf8(`${NONCE_CONTEXT}:${body}`));
    if (!constantTimeEqual(expected, fromBase64Url(signature))) {
      return null;
    }
    const bytes = fromBase64Url(body);
    if (bytes.length !== NONCE_BODY_BYTES || bytes[0] !== NONCE_VERSION) {
      return null;
    }
    if (bytes[5] !== 0 && bytes[5] !== 1) {
      return null;
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const payload: NoncePayload = {
      v: NONCE_VERSION,
      uid: view.getUint32(1, false),
      purpose: bytes[5] === 0 ? "CLAIM" : "RESUME",
      exp: view.getUint32(6, false),
      jti: toBase64Url(bytes.slice(10, 10 + NONCE_JTI_BYTES)),
    };
    const valid =
      payload.uid === siswaId &&
      payload.purpose === purpose &&
      payload.exp > Math.floor(nowMs / 1000);
    return valid ? payload : null;
  } catch {
    return null;
  }
}

export async function verifyAttestationNonce(
  secret: string,
  nonce: string,
  siswaId: number,
  purpose: IntegrityPurpose,
  nowMs = Date.now(),
): Promise<boolean> {
  return (await decodeAttestationNonce(secret, nonce, siswaId, purpose, nowMs)) !== null;
}

export interface RequestAttestationInput {
  siswaId: number;
  purpose: IntegrityPurpose;
  /** Normalized exam token for CLAIM, sesi_id for RESUME. */
  subject: string;
  clientPublicKey: string;
  deviceFp: string;
  chain: string[] | undefined;
  signature: string | undefined;
  nonce: string | undefined;
}

/**
 * Full request check used by claim/resume: signed nonce, hardware chain,
 * challenge, package/signing certificate, boot state, and proof signature.
 */
export async function verifyRequestAttestation(
  env: Env,
  input: RequestAttestationInput,
  nowMs = Date.now(),
): Promise<AttestationCheck> {
  const failed = (
    reason: AttestationFailureReason,
    code: "INTEGRITAS_PERANGKAT_GAGAL" | "INTEGRITAS_TIDAK_TERSEDIA" = "INTEGRITAS_PERANGKAT_GAGAL",
  ): AttestationCheck => ({
    ok: false,
    code,
    reason,
    message:
      code === "INTEGRITAS_TIDAK_TERSEDIA"
        ? POPUP_COPY.integrity.unavailable
        : POPUP_COPY.integrity.blocked,
  });
  if (!input.chain?.length || !input.signature || !input.nonce) {
    return failed("INTEGRITY_DATA_KOSONG");
  }
  const noncePayload = await decodeAttestationNonce(
    env.SESSION_SECRET,
    input.nonce,
    input.siswaId,
    input.purpose,
    nowMs,
  );
  if (!noncePayload) {
    return failed("INTEGRITY_NONCE_TIDAK_VALID");
  }
  // Single use (audit 19 Dec 2026, W-03): the signed challenge can only be spent
  // once, so a captured proof cannot be replayed inside its 180 s lifetime. A
  // UNIQUE conflict means the nonce was already spent.
  const consumed = await env.DB.prepare(
    "INSERT INTO attestation_nonce (jti, siswa_id, purpose, expires_at) VALUES (?, ?, ?, ?) ON CONFLICT(jti) DO NOTHING",
  )
    .bind(
      noncePayload.jti,
      input.siswaId,
      input.purpose,
      new Date(noncePayload.exp * 1000).toISOString(),
    )
    .run();
  if ((consumed.meta.changes ?? 0) === 0) {
    return failed("INTEGRITY_NONCE_TIDAK_VALID");
  }
  // Local development/smoke only: production has ENVIRONMENT=production and no
  // test token, so this branch is unreachable there.
  if (
    env.ENVIRONMENT !== "production" &&
    env.KEY_ATTESTATION_TEST_TOKEN &&
    input.signature === env.KEY_ATTESTATION_TEST_TOKEN
  ) {
    return { ok: true, securityLevel: "TEST" };
  }
  const message = buildAttestationMessage({
    purpose: input.purpose,
    nonce: input.nonce,
    subject: input.subject,
    clientPublicKey: input.clientPublicKey,
    deviceFp: input.deviceFp,
  });
  const revokedSerials = await loadRevokedSerials(env, nowMs);
  let result: KeyAttestationResult;
  try {
    result = await verifyKeyAttestation({
      chainBase64Url: input.chain,
      signatureBase64Url: input.signature,
      message,
      expectedPackage: ATTESTATION_PACKAGE_NAME,
      expectedSignatureSha256: ATTESTATION_SIGNING_CERT_SHA256,
      expectedChallenge: input.nonce,
      enforceDeviceState: true,
      nowMs,
      revokedSerials,
    });
  } catch {
    return failed("INTEGRITY_KONFIGURASI", "INTEGRITAS_TIDAK_TERSEDIA");
  }
  if (!result.ok) {
    return failed(result.reason);
  }
  return { ok: true, securityLevel: result.securityLevel };
}
