import { Hono, type Context } from "hono";
import type { GenerateTokenData, ReissueTokenData, TokenRow } from "@ujianku/shared";
import {
  examIsEditable,
  generateTokensSchema,
  nowIso,
  reissueTokenSchema,
  ujianCreateSchema,
  ujianUpdateSchema,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, bindMarks, first, parseNumberArray, type DbValue } from "../../lib/db";
import { aesEncryptText, randomBytes, wrapDek } from "../../lib/crypto";
import { writeEvent, writeEvents } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import {
  assertViewerSiswaKelas,
  closeExpiredExams,
  getUjianAdmin,
  getUjianRow,
  listUjianAdmin,
  viewerKelasIds,
} from "../../lib/exams";
import { generateMissingExamTokens, revealTokenForReprint } from "../../lib/tokens";
import { createExamToken, protectTokenForReprint } from "../../lib/tokens";
import { assertExamManage, assertExamView, assertKelasScope } from "../../lib/session";
import { ok } from "../../lib/response";
import { parseBody, parsePositiveId } from "../../lib/validate";

export const examRoutes = new Hono<AppEnv>();

interface IdRow {
  id: number;
}

interface TokenJoinRow {
  id: number;
  ujian_id: number;
  siswa_id: number;
  token_plain_enc: string | null;
  used_at: string | null;
  created_at: string;
  nama_display: string;
  username: string;
  kelas_nama: string;
  jurusan_kode: string;
  /** 1 when a session exists for this token row (0 = consumed without a session). */
  ada_sesi: number;
}

async function ensureKelasIds(db: D1Database, ids: number[]): Promise<number[]> {
  const unique = Array.from(new Set(ids));
  if (unique.length === 0) {
    throw new WorkerError("VALIDASI_GAGAL", "Pilih minimal satu kelas.", 400);
  }
  const rows = await allRows<IdRow>(
    db,
    `SELECT id FROM kelas WHERE id IN (${bindMarks(unique.length)})`,
    ...unique,
  );
  if (rows.length !== unique.length) {
    throw new WorkerError("VALIDASI_GAGAL", "Ada kelas yang tidak ditemukan.", 400);
  }
  return unique;
}

async function getTokenRows(c: Context<AppEnv>, ujianId: number): Promise<TokenRow[]> {
  // A guru only prints the token cards of the students in their assigned classes,
  // even when the exam targets several classes (owner decision 8 Dec 2026).
  const scope = viewerKelasIds(c.get("admin"));
  if (scope !== null && scope.length === 0) {
    return [];
  }
  const conditions = ["t.ujian_id = ?"];
  const params: DbValue[] = [ujianId];
  if (scope !== null) {
    conditions.push(`s.kelas_id IN (${bindMarks(scope.length)})`);
    params.push(...scope);
  }
  const rows = await allRows<TokenJoinRow>(
    c.env.DB,
    `SELECT t.id, t.ujian_id, t.siswa_id, t.token_plain_enc, t.used_at, t.created_at,
            CASE WHEN EXISTS (SELECT 1 FROM sesi_ujian su WHERE su.token_id = t.id) THEN 1 ELSE 0 END AS ada_sesi,
            s.nama_display, s.username, k.nama AS kelas_nama, j.kode AS jurusan_kode
     FROM token t
     JOIN siswa s ON s.id = t.siswa_id
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY k.nama ASC, s.nama_display ASC`,
    ...params,
  );
  const result: TokenRow[] = [];
  for (const row of rows) {
    const token = (await revealTokenForReprint(c.env.MASTER_KEY, row.token_plain_enc)) ?? "";
    if (row.token_plain_enc && !token) {
      // A stored ciphertext that cannot be decrypted means MASTER_KEY changed or
      // the row is corrupt. Printing a blank card would be worse than failing.
      throw new WorkerError(
        "INTERNAL",
        "Sebagian token tidak bisa dibuka karena kunci server berubah. Buat token baru untuk siswa tersebut.",
        500,
      );
    }
    result.push({
      id: row.id,
      ujian_id: row.ujian_id,
      siswa_id: row.siswa_id,
      token,
      status: row.used_at ? "TERPAKAI" : "BELUM",
      tanpa_sesi: row.used_at !== null && row.ada_sesi === 0,
      used_at: row.used_at,
      created_at: row.created_at,
      nama_display: row.nama_display,
      username: row.username,
      kelas_nama: row.kelas_nama,
      jurusan_kode: row.jurusan_kode,
    });
  }
  return result;
}

async function cancelUjian(c: Context<AppEnv>, ujianId: number, now: string): Promise<void> {
  // One D1 transaction: the exam loses AKTIF first, then every session that is
  // still live at that instant is cancelled and returned by the same UPDATE.
  // A claim that inserted a session just before this batch is caught by the
  // second statement; a claim that arrives after the batch is refused because
  // the exam is no longer AKTIF. No IDs are pre-selected, so a session that
  // finishes concurrently keeps its own final status (SELESAI/WAKTU_HABIS).
  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE ujian SET status = 'DIBATALKAN' WHERE id = ? AND status != 'DIBATALKAN'",
    ).bind(ujianId),
    c.env.DB.prepare(
      `UPDATE sesi_ujian SET status = 'DIBATALKAN', finished_at = ?, finish_mode = 'ADMIN_CANCEL'
       WHERE ujian_id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')
       RETURNING id, siswa_id`,
    ).bind(now, ujianId),
  ]);
  const cancelled = (results[1]?.results ?? []) as Array<{
    id: string;
    siswa_id: number;
  }>;
  // Only sessions whose status actually changed are returned and audited.
  await writeEvents(
    c.env.DB,
    cancelled.map((row) => ({
      sesi_id: row.id,
      siswa_id: row.siswa_id,
      ujian_id: ujianId,
      type: "ADMIN_CANCEL" as const,
      ts: now,
      detail: { reason: "UJIAN_DIBATALKAN" },
    })),
  );
  // Always leave an exam-level trail, including a cancellation before any
  // session started (previously that case wrote no event at all).
  await writeEvent(c.env.DB, {
    ujian_id: ujianId,
    type: "ADMIN_ACTION",
    ts: now,
    detail: {
      action: "BATALKAN_UJIAN",
      oleh_admin: c.get("admin").id,
      sesi_dibatalkan: cancelled.length,
    },
  });
}

examRoutes.get("/ujian", async (c) => {
  const admin = c.get("admin");
  // Exams whose close time has passed become SELESAI here, so the list never
  // shows a stale "AKTIF" row (owner decision 24 Dec 2026).
  await closeExpiredExams(c.env.DB, nowIso());
  const list = await listUjianAdmin(
    c.env.DB,
    admin.role === "OWNER" ? null : { adminId: admin.id },
  );
  return ok(c, list);
});

examRoutes.post("/ujian", async (c) => {
  const body = await parseBody(c, ujianCreateSchema);
  const kelasIds = await ensureKelasIds(c.env.DB, body.kelas_ids);
  assertKelasScope(c, kelasIds);
  const now = nowIso();
  const dek = randomBytes(32);
  let linkFields: { ciphertext: string; iv: string; tag: string };
  let wrapped: string;
  try {
    linkFields = await aesEncryptText(dek, body.link_form);
    wrapped = await wrapDek(c.env.MASTER_KEY, dek);
  } finally {
    dek.fill(0);
  }
  const inserted = await c.env.DB.prepare(
    `INSERT INTO ujian
      (judul, mapel, kelas_ids, link_ciphertext, link_wrapped_dek, link_iv, link_tag,
       window_start, window_end, status, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAF', ?, ?)`,
  )
    .bind(
      body.judul,
      body.mapel,
      JSON.stringify(kelasIds),
      linkFields.ciphertext,
      wrapped,
      linkFields.iv,
      linkFields.tag,
      body.window_start,
      body.window_end,
      c.get("admin").id,
      now,
    )
    .run();
  const ujianId = Number(inserted.meta.last_row_id);
  await writeEvent(c.env.DB, {
    siswa_id: null,
    ujian_id: ujianId,
    type: "ADMIN_ACTION",
    ts: now,
    detail: {
      action: "BUAT_UJIAN",
      oleh_admin: c.get("admin").id,
      judul: body.judul,
      mapel: body.mapel,
    },
  });
  return ok(c, await getUjianAdmin(c.env.DB, ujianId), 201);
});

examRoutes.get("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  await closeExpiredExams(c.env.DB, nowIso());
  const row = await getUjianRow(c.env.DB, id);
  if (!row) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, row);
  return ok(c, await getUjianAdmin(c.env.DB, id));
});

examRoutes.patch("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const body = await parseBody(c, ujianUpdateSchema);
  const current = await getUjianRow(c.env.DB, id);
  if (!current) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamManage(c, current);
  const now = nowIso();
  const keys = Object.keys(body);
  // Owner decision 23 Dec 2026: see `examIsEditable`. An activated exam is
  // frozen; the escape hatch for a wrong setup is "Batalkan ujian" (which also
  // stops the running sessions), never an edit. Cancelling works in every state.
  const cancelling = keys.length === 1 && body.status === "DIBATALKAN";
  if (!cancelling && !examIsEditable(current.status)) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian sudah diaktifkan sehingga tidak bisa diubah lagi. Batalkan ujian bila pengaturannya salah, lalu buat ujian baru.",
      409,
    );
  }
  if (current.sesi_count > 0) {
    if (cancelling) {
      await cancelUjian(c, id, now);
      return ok(c, await getUjianAdmin(c.env.DB, id));
    }
    // The exam is still DRAF, so nobody can hold a session for it; this branch
    // only guards a claim that slipped in between the read above and here.
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian baru saja dipakai siswa. Muat ulang data lalu batalkan ujian bila pengaturannya salah.",
      409,
    );
  }

  const nextStart = body.window_start ?? current.window_start;
  const nextEnd = body.window_end ?? current.window_end;
  if (Date.parse(nextEnd) <= Date.parse(nextStart)) {
    throw new WorkerError("VALIDASI_GAGAL", "Jadwal tutup harus setelah jadwal buka.", 400);
  }
  const kelasIds =
    body.kelas_ids !== undefined
      ? await ensureKelasIds(c.env.DB, body.kelas_ids)
      : parseNumberArray(current.kelas_ids);
  if (body.kelas_ids !== undefined) {
    assertKelasScope(c, kelasIds);
  }
  const kelasIdsJson = JSON.stringify(kelasIds);
  const nextStatus = body.status ?? current.status;
  const activating = nextStatus === "AKTIF" && current.status !== "AKTIF";
  if (activating && Date.parse(nextEnd) <= Date.parse(now)) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Jadwal tutup sudah lewat. Ubah jadwal tutup dulu sebelum mengaktifkan ujian.",
      400,
    );
  }
  let linkFields = {
    ciphertext: current.link_ciphertext,
    wrapped: current.link_wrapped_dek,
    iv: current.link_iv,
    tag: current.link_tag,
  };
  if (body.link_form) {
    const dek = randomBytes(32);
    try {
      const encrypted = await aesEncryptText(dek, body.link_form);
      const wrapped = await wrapDek(c.env.MASTER_KEY, dek);
      linkFields = {
        ciphertext: encrypted.ciphertext,
        wrapped,
        iv: encrypted.iv,
        tag: encrypted.tag,
      };
    } finally {
      dek.fill(0);
    }
  }
  // Tokens are created automatically at activation so the owner can never forget
  // them. Generating before the status update means a failed generation leaves
  // the exam as a draft instead of an active exam with no tokens. One batch per
  // request only; the SPA keeps calling the generate endpoint while tokens are
  // still missing so a large class cannot exceed the free-tier CPU budget.
  let tokenDibuat = 0;
  let tokenTersisa = 0;
  if (activating) {
    const generated = await generateMissingExamTokens(
      c.env.DB,
      c.env.TOKEN_PEPPER,
      c.env.MASTER_KEY,
      id,
      kelasIds,
    );
    tokenDibuat = generated.dibuat;
    tokenTersisa = generated.sisa;
  }
  // A student may claim the exam after our read above (sesi_count was 0 then).
  // The NOT EXISTS guard makes this full update a no-op in that case, so the
  // exam row never changes underneath a session that has just started. The
  // automatic tokens generated above are idempotent and harmless if this fails.
  const updated = await c.env.DB.prepare(
    `UPDATE ujian SET judul = ?, mapel = ?, kelas_ids = ?, link_ciphertext = ?,
       link_wrapped_dek = ?, link_iv = ?, link_tag = ?,
       window_start = ?, window_end = ?, status = ?
     WHERE id = ?
       AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE ujian_id = ?)`,
  )
    .bind(
      body.judul ?? current.judul,
      body.mapel ?? current.mapel,
      kelasIdsJson,
      linkFields.ciphertext,
      linkFields.wrapped,
      linkFields.iv,
      linkFields.tag,
      nextStart,
      nextEnd,
      nextStatus,
      id,
      id,
    )
    .run();
  if ((updated.meta.changes ?? 0) === 0) {
    // No ADMIN_ACTION is written for a change that never happened.
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian baru saja mulai dipakai siswa; muat ulang data lalu ubah hanya jadwal atau batalkan ujian.",
      409,
    );
  }
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: now,
    detail: activating
      ? {
          action: "AKTIFKAN_UJIAN",
          oleh_admin: c.get("admin").id,
          token_dibuat: tokenDibuat,
        }
      : { action: "UBAH_UJIAN", oleh_admin: c.get("admin").id },
  });
  const updatedExam = await getUjianAdmin(c.env.DB, id);
  if (!updatedExam) {
    throw new WorkerError("INTERNAL", "Ujian tidak ditemukan setelah diperbarui.", 500);
  }
  return ok(
    c,
    activating ? { ...updatedExam, token_tersisa: tokenTersisa } : updatedExam,
  );
});

examRoutes.delete("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const current = await getUjianRow(c.env.DB, id);
  if (!current) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamManage(c, current);
  if (current.sesi_count > 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian punya riwayat sesi. Batalkan ujian agar riwayat tetap utuh.",
      409,
    );
  }
  // A claim can insert a session right after the sesi_count read above. Both
  // deletes are guarded inside one D1 transaction: tokens are only removed when
  // the exam still has no session, and the exam row is only deleted under the
  // same condition. If a claim won the race nothing is deleted (tokens, exam and
  // audit trail stay intact) and the caller gets 409.
  const deleted = await c.env.DB.batch([
    c.env.DB.prepare(
      `DELETE FROM token
        WHERE ujian_id = ?
          AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE ujian_id = ?)`,
    ).bind(id, id),
    c.env.DB.prepare(
      `DELETE FROM ujian
        WHERE id = ?
          AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE ujian_id = ?)`,
    ).bind(id, id),
  ]);
  if ((deleted[1]?.meta.changes ?? 0) === 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian baru saja mulai dipakai siswa; muat ulang data lalu batalkan ujian agar riwayat tetap utuh.",
      409,
    );
  }
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "HAPUS_UJIAN",
      oleh_admin: c.get("admin").id,
      judul: current.judul,
    },
  });
  return ok(c, { dihapus: true });
});

examRoutes.post("/ujian/:id/tokens/generate", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const body = await parseBody(c, generateTokensSchema);
  const exam = await getUjianRow(c.env.DB, id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  // Creating tokens is an exam-writing action: only the creator or the owner may
  // do it. A guru who only invigilates a shared exam may GET the token cards
  // (scoped to their classes) but must not issue new tokens (owner decision 8 Dec).
  assertExamManage(c, exam);
  if (exam.status === "SELESAI" || exam.status === "DIBATALKAN") {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian sudah selesai atau dibatalkan. Token tidak bisa dibuat lagi.",
      409,
    );
  }
  const kelasIds = parseNumberArray(exam.kelas_ids);
  if (kelasIds.length === 0) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian belum punya kelas.", 409);
  }
  const generated = await generateMissingExamTokens(
    c.env.DB,
    c.env.TOKEN_PEPPER,
    c.env.MASTER_KEY,
    id,
    kelasIds,
    body.count,
  );
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "BUAT_TOKEN_MANUAL",
      oleh_admin: c.get("admin").id,
      ujian_id: id,
      jumlah: generated.dibuat,
    },
  });
  const data: GenerateTokenData = {
    ujian_id: id,
    dibuat: generated.dibuat,
    sisa: generated.sisa,
  };
  return ok(c, data);
});

examRoutes.get("/ujian/:id/tokens", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const exam = await getUjianRow(c.env.DB, id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  const rows = await getTokenRows(c, id);
  return ok(c, rows);
});

/**
 * Re-issues the exam token of ONE student whose token was consumed but whose
 * session was never created (owner decision 24 Dec 2026, T4).
 *
 * This is the missing rescue path: a student refused during claim has no
 * session, so the backup-token button in Monitor cannot help, and the normal
 * "generate" only fills students that have no token row at all. A new token is
 * generated for the same student and the old consumed row is simply replaced,
 * so the student's previous card stops working. Scope and role rules are the
 * same as every other token-writing action (`assertExamManage` + class scope).
 */
examRoutes.post("/ujian/:id/tokens/reissue", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const body = await parseBody(c, reissueTokenSchema);
  const exam = await getUjianRow(c.env.DB, id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamManage(c, exam);
  if (exam.status === "SELESAI" || exam.status === "DIBATALKAN") {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian sudah selesai atau dibatalkan. Token tidak bisa dibuat lagi.",
      409,
    );
  }
  const target = await first<{ id: number; ujian_id: number; used_at: string | null; kelas_id: number }>(
    c.env.DB,
    `SELECT t.id, t.ujian_id, t.used_at, s.kelas_id
       FROM token t JOIN siswa s ON s.id = t.siswa_id
      WHERE t.ujian_id = ? AND t.siswa_id = ?`,
    id,
    body.siswa_id,
  );
  if (!target) {
    throw new WorkerError("VALIDASI_GAGAL", "Token siswa ini tidak ditemukan pada ujian ini.", 404);
  }
  assertViewerSiswaKelas(c.get("admin"), target.kelas_id);
  if (!parseNumberArray(exam.kelas_ids).includes(target.kelas_id)) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Kelas siswa ini bukan sasaran ujian, jadi token ulang tidak akan membantunya. Perbaiki kelas sasaran ujian lebih dulu.",
      409,
    );
  }
  const adaSesi = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM sesi_ujian WHERE token_id = ?",
    target.id,
  );
  if ((adaSesi?.n ?? 0) > 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Siswa ini sudah punya sesi ujian dari token lamanya. Gunakan token cadangan bila sesinya terkunci.",
      409,
    );
  }
  // Replace the consumed row in one guarded UPDATE so the new token can never
  // coexist with a session created between the check above and this write.
  const created = await createExamToken(c.env.TOKEN_PEPPER);
  const encrypted = await protectTokenForReprint(c.env.MASTER_KEY, created.token);
  const now = nowIso();
  const updated = await c.env.DB.prepare(
    `UPDATE token SET token_hmac = ?, token_plain_enc = ?, used_at = NULL, created_at = ?
      WHERE id = ? AND ujian_id = ?
        AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE token_id = token.id)`,
  )
    .bind(created.tokenHmac, encrypted, now, target.id, id)
    .run();
  if ((updated.meta.changes ?? 0) === 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Token tidak bisa diperbarui; siswa ini baru saja memulai sesi. Muat ulang daftar.",
      409,
    );
  }
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: now,
    detail: {
      action: "TERBITKAN_ULANG_TOKEN",
      oleh_admin: c.get("admin").id,
      siswa_id: body.siswa_id,
      token_id: target.id,
    },
  });
  const outcome: ReissueTokenData = { siswa_id: body.siswa_id, token: created.token };
  return ok(c, outcome);
});
