import { Hono, type Context } from "hono";
import type { GenerateTokenData, TokenRow } from "@ujianku/shared";
import {
  generateTokensSchema,
  nowIso,
  ujianCreateSchema,
  ujianUpdateSchema,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, bindMarks, isUniqueConstraintError } from "../../lib/db";
import { aesEncryptText, randomBytes, wrapDek } from "../../lib/crypto";
import { writeEvent, writeEvents } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import { getUjianAdmin, getUjianRow, listUjianAdmin } from "../../lib/exams";
import { createExamToken, protectTokenForReprint, revealTokenForReprint } from "../../lib/tokens";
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
  const rows = await allRows<TokenJoinRow>(
    c.env.DB,
    `SELECT t.id, t.ujian_id, t.siswa_id, t.token_plain_enc, t.used_at, t.created_at,
            s.nama_display, s.username, k.nama AS kelas_nama, j.kode AS jurusan_kode
     FROM token t
     JOIN siswa s ON s.id = t.siswa_id
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     WHERE t.ujian_id = ?
     ORDER BY k.nama ASC, s.nama_display ASC`,
    ujianId,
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
  const active = await allRows<{ id: string; siswa_id: number }>(
    c.env.DB,
    "SELECT id, siswa_id FROM sesi_ujian WHERE ujian_id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')",
    ujianId,
  );
  const statements = [
    c.env.DB.prepare("UPDATE ujian SET status = 'DIBATALKAN' WHERE id = ?").bind(ujianId),
    ...active.map((row) =>
      c.env.DB.prepare(
        "UPDATE sesi_ujian SET status = 'DIBATALKAN', finished_at = ?, finish_mode = 'ADMIN_CANCEL' WHERE id = ?",
      ).bind(now, row.id),
    ),
  ];
  await c.env.DB.batch(statements);
  await writeEvents(
    c.env.DB,
    active.map((row) => ({
      sesi_id: row.id,
      siswa_id: row.siswa_id,
      ujian_id: ujianId,
      type: "ADMIN_CANCEL" as const,
      ts: now,
      detail: { reason: "UJIAN_DIBATALKAN" },
    })),
  );
}

examRoutes.get("/ujian", async (c) => {
  const rows = await listUjianAdmin(c.env.DB);
  return ok(c, rows);
});

examRoutes.post("/ujian", async (c) => {
  const body = await parseBody(c, ujianCreateSchema);
  const kelasIds = await ensureKelasIds(c.env.DB, body.kelas_ids);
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
       durasi_menit, window_start, window_end, status, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAF', ?, ?)`,
  )
    .bind(
      body.judul,
      body.mapel,
      JSON.stringify(kelasIds),
      linkFields.ciphertext,
      wrapped,
      linkFields.iv,
      linkFields.tag,
      body.durasi_menit,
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
    detail: { action: "BUAT_UJIAN", judul: body.judul, mapel: body.mapel },
  });
  return ok(c, await getUjianAdmin(c.env.DB, ujianId), 201);
});

examRoutes.get("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const row = await getUjianAdmin(c.env.DB, id);
  if (!row) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  return ok(c, row);
});

examRoutes.patch("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const body = await parseBody(c, ujianUpdateSchema);
  const current = await getUjianRow(c.env.DB, id);
  if (!current) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  const now = nowIso();
  const keys = Object.keys(body);
  if (current.sesi_count > 0) {
    const onlyStatus = keys.length === 1 && body.status === "DIBATALKAN";
    const onlyWindow = keys.every((key) => key === "window_start" || key === "window_end");
    if (onlyStatus) {
      await cancelUjian(c, id, now);
      return ok(c, await getUjianAdmin(c.env.DB, id));
    }
    if (!onlyWindow) {
      throw new WorkerError(
        "VALIDASI_GAGAL",
        "Ujian sudah punya sesi berjalan. Setelah itu hanya jadwal yang boleh diubah, atau batalkan ujian.",
        409,
      );
    }
    const nextStart = body.window_start ?? current.window_start;
    const nextEnd = body.window_end ?? current.window_end;
    if (Date.parse(nextEnd) <= Date.parse(nextStart)) {
      throw new WorkerError("VALIDASI_GAGAL", "Jadwal tutup harus setelah jadwal buka.", 400);
    }
    await c.env.DB.prepare("UPDATE ujian SET window_start = ?, window_end = ? WHERE id = ?")
      .bind(nextStart, nextEnd, id)
      .run();
    await writeEvent(c.env.DB, {
      ujian_id: id,
      type: "ADMIN_ACTION",
      ts: now,
      detail: { action: "UBAH_JADWAL_UJIAN" },
    });
    return ok(c, await getUjianAdmin(c.env.DB, id));
  }

  const nextStart = body.window_start ?? current.window_start;
  const nextEnd = body.window_end ?? current.window_end;
  if (Date.parse(nextEnd) <= Date.parse(nextStart)) {
    throw new WorkerError("VALIDASI_GAGAL", "Jadwal tutup harus setelah jadwal buka.", 400);
  }
  const kelasIds =
    body.kelas_ids !== undefined
      ? await ensureKelasIds(c.env.DB, body.kelas_ids)
      : JSON.parse(current.kelas_ids) as unknown;
  const kelasIdsJson = Array.isArray(kelasIds)
    ? JSON.stringify(kelasIds.filter((item): item is number => typeof item === "number"))
    : current.kelas_ids;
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
  await c.env.DB.prepare(
    `UPDATE ujian SET judul = ?, mapel = ?, kelas_ids = ?, link_ciphertext = ?,
       link_wrapped_dek = ?, link_iv = ?, link_tag = ?, durasi_menit = ?,
       window_start = ?, window_end = ?, status = ? WHERE id = ?`,
  )
    .bind(
      body.judul ?? current.judul,
      body.mapel ?? current.mapel,
      kelasIdsJson,
      linkFields.ciphertext,
      linkFields.wrapped,
      linkFields.iv,
      linkFields.tag,
      body.durasi_menit ?? current.durasi_menit,
      nextStart,
      nextEnd,
      body.status ?? current.status,
      id,
    )
    .run();
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: now,
    detail: { action: "UBAH_UJIAN" },
  });
  return ok(c, await getUjianAdmin(c.env.DB, id));
});

examRoutes.delete("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const current = await getUjianRow(c.env.DB, id);
  if (!current) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  if (current.sesi_count > 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian punya riwayat sesi. Batalkan ujian agar riwayat tetap utuh.",
      409,
    );
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM token WHERE ujian_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM ujian WHERE id = ?").bind(id),
  ]);
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: { action: "HAPUS_UJIAN", judul: current.judul },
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
  const kelasIds = JSON.parse(exam.kelas_ids) as unknown;
  if (!Array.isArray(kelasIds) || kelasIds.length === 0) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian belum punya kelas.", 409);
  }
  const ids = kelasIds.filter((item): item is number => typeof item === "number");
  const missing = await allRows<{ id: number; nama_display: string }>(
    c.env.DB,
    `SELECT s.id, s.nama_display
     FROM siswa s
     LEFT JOIN token t ON t.ujian_id = ? AND t.siswa_id = s.id
     WHERE s.status = 'AKTIF' AND s.kelas_id IN (${bindMarks(ids.length)})
       AND t.id IS NULL
     ORDER BY s.nama_display ASC`,
    id,
    ...ids,
  );
  const targets = body.count ? missing.slice(0, body.count) : missing;
  const now = nowIso();
  const statements: D1PreparedStatement[] = [];
  // Generate all candidates in memory. The old code ran one SELECT per student
  // to pre-check collisions, which exceeded the free plan's 50-queries-per-
  // invocation limit on a normal multi-class exam. The 6-character token space
  // is 32^6 (~1.07e9), so a collision against rows outside this exam is
  // negligible; the UNIQUE constraint remains the backstop.
  const usedTokens = new Set<string>();
  for (const student of targets) {
    let createdToken = "";
    let createdHash = "";
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = await createExamToken(c.env.TOKEN_PEPPER);
      if (usedTokens.has(candidate.tokenHmac)) {
        continue;
      }
      usedTokens.add(candidate.tokenHmac);
      createdToken = candidate.token;
      createdHash = candidate.tokenHmac;
      break;
    }
    if (!createdToken) {
      throw new WorkerError("INTERNAL", "Gagal membuat token unik.", 500);
    }
    const encrypted = await protectTokenForReprint(c.env.MASTER_KEY, createdToken);
    statements.push(
      c.env.DB.prepare(
        "INSERT INTO token (ujian_id, siswa_id, token_hmac, token_plain_enc, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
      ).bind(id, student.id, createdHash, encrypted, now),
    );
  }
  try {
    for (let offset = 0; offset < statements.length; offset += 40) {
      await c.env.DB.batch(statements.slice(offset, offset + 40));
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError(
        "INTERNAL",
        "Token bentrok saat disimpan. Coba buat token lagi.",
        500,
      );
    }
    throw error;
  }
  const tokenRows = await getTokenRows(c, id);
  const data: GenerateTokenData = {
    ujian_id: id,
    dibuat: targets.length,
    token: tokenRows,
  };
  return ok(c, data);
});

examRoutes.get("/ujian/:id/tokens", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const exam = await getUjianRow(c.env.DB, id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  const rows = await getTokenRows(c, id);
  return ok(c, rows);
});
