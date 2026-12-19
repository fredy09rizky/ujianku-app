import type { D1Database } from "@cloudflare/workers-types";
import { BACKUP_TOKEN_LENGTH, EXAM_TOKEN_BATCH_MAX, TOKEN_LENGTH } from "@ujianku/shared";
import {
  decryptTokenForReprint,
  encryptTokenForReprint,
  generateToken,
  tokenHmac,
} from "./crypto";
import { allRows, bindMarks, isUniqueConstraintError } from "./db";
import { WorkerError } from "./errors";
import { nowIso } from "@ujianku/shared";

export async function createExamToken(
  pepper: string,
): Promise<{ token: string; tokenHmac: string }> {
  const token = generateToken(TOKEN_LENGTH);
  return { token, tokenHmac: await tokenHmac(token, pepper) };
}

export async function createBackupToken(
  pepper: string,
): Promise<{ token: string; tokenHmac: string }> {
  const token = generateToken(BACKUP_TOKEN_LENGTH);
  return { token, tokenHmac: await tokenHmac(token, pepper) };
}

export async function protectTokenForReprint(masterKey: string, token: string): Promise<string> {
  return encryptTokenForReprint(masterKey, token);
}

export async function revealTokenForReprint(
  masterKey: string,
  stored: string | null,
): Promise<string | null> {
  if (!stored) {
    return null;
  }
  try {
    return await decryptTokenForReprint(masterKey, stored);
  } catch {
    return null;
  }
}

interface MissingStudentRow {
  id: number;
}

export interface GenerateMissingResult {
  /** Tokens created by this call (bounded by `EXAM_TOKEN_BATCH_MAX`). */
  dibuat: number;
  /** Students still missing a token after this batch. */
  sisa: number;
}

/**
 * Creates a token for every active student in the exam classes that does not
 * have one yet. Used by BOTH the manual button and the automatic generation when
 * an exam is activated, so a teacher can never forget to create tokens.
 *
 * Tokens are generated in memory and inserted in batches: a per-student SELECT
 * would exceed the free plan's queries-per-invocation limit on a normal
 * multi-class exam. The 6-character space (32^6) makes cross-exam collisions
 * negligible and the UNIQUE constraint stays the backstop.
 *
 * At most `EXAM_TOKEN_BATCH_MAX` tokens are created per call (free-tier CPU
 * budget); callers generate the rest with further calls while `sisa` is > 0.
 */
export async function generateMissingExamTokens(
  db: D1Database,
  pepper: string,
  masterKey: string,
  ujianId: number,
  kelasIds: number[],
  limit?: number,
): Promise<GenerateMissingResult> {
  if (kelasIds.length === 0) {
    return { dibuat: 0, sisa: 0 };
  }
  const batchLimit = Math.min(limit ?? EXAM_TOKEN_BATCH_MAX, EXAM_TOKEN_BATCH_MAX);
  const missing = await allRows<MissingStudentRow>(
    db,
    `SELECT s.id
     FROM siswa s
     LEFT JOIN token t ON t.ujian_id = ? AND t.siswa_id = s.id
     WHERE s.status = 'AKTIF' AND s.kelas_id IN (${bindMarks(kelasIds.length)})
       AND t.id IS NULL
     ORDER BY s.nama_display ASC`,
    ujianId,
    ...kelasIds,
  );
  const targets = missing.slice(0, batchLimit);
  if (targets.length === 0) {
    return { dibuat: 0, sisa: 0 };
  }
  const now = nowIso();
  const usedHmacs = new Set<string>();
  const statements: D1PreparedStatement[] = [];
  for (const student of targets) {
    let createdToken = "";
    let createdHash = "";
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = await createExamToken(pepper);
      if (usedHmacs.has(candidate.tokenHmac)) {
        continue;
      }
      usedHmacs.add(candidate.tokenHmac);
      createdToken = candidate.token;
      createdHash = candidate.tokenHmac;
      break;
    }
    if (!createdToken) {
      throw new Error("Gagal membuat token unik.");
    }
    const encrypted = await protectTokenForReprint(masterKey, createdToken);
    statements.push(
      db
        .prepare(
          "INSERT INTO token (ujian_id, siswa_id, token_hmac, token_plain_enc, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
        )
        .bind(ujianId, student.id, createdHash, encrypted, now),
    );
  }
  try {
    for (let offset = 0; offset < statements.length; offset += 40) {
      await db.batch(statements.slice(offset, offset + 40));
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      if (message.includes("token.token_hmac")) {
        // A cross-exam HMAC collision means two different plaintext tokens hashed
        // to the same value, which the 32^6 space makes practically impossible.
        // Treat it as a real server fault instead of silently returning 0.
        throw new WorkerError(
          "INTERNAL",
          "Gagal membuat token unik karena bentrok dengan token lain. Coba lagi.",
          500,
        );
      }
      // The UNIQUE(ujian_id, siswa_id) index fired: a concurrent request already
      // created tokens for some of these students. The caller can re-run; a
      // generated token is never lost.
      return { dibuat: 0, sisa: Math.max(0, missing.length - targets.length) };
    }
    throw error;
  }
  return { dibuat: targets.length, sisa: missing.length - targets.length };
}
