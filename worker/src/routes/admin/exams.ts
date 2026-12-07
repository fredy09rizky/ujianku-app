import { Hono, type Context } from "hono";
import type { GenerateTokenData, TokenRow } from "@ujianku/shared";
import {
  generateTokensSchema,
  nowIso,
  ujianCreateSchema,
  ujianUpdateSchema,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, bindMarks, parseNumberArray } from "../../lib/db";
import { aesEncryptText, randomBytes, wrapDek } from "../../lib/crypto";
import { writeEvent, writeEvents } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import { getUjianAdmin, getUjianRow, listUjianAdmin } from "../../lib/exams";
import { generateMissingExamTokens, revealTokenForReprint } from "../../lib/tokens";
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
  const admin = c.get("admin");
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
    detail: { action: "BUAT_UJIAN", judul: body.judul, mapel: body.mapel },
  });
  return ok(c, await getUjianAdmin(c.env.DB, ujianId), 201);
});

examRoutes.get("/ujian/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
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
      : (JSON.parse(current.kelas_ids) as unknown);
  if (body.kelas_ids !== undefined) {
    assertKelasScope(c, kelasIds as number[]);
  }
  const kelasIdsJson = Array.isArray(kelasIds)
    ? JSON.stringify(kelasIds.filter((item): item is number => typeof item === "number"))
    : current.kelas_ids;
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
  // the exam as a draft instead of an active exam with no tokens.
  let tokenDibuat = 0;
  if (activating) {
    const scopedKelas = (JSON.parse(kelasIdsJson) as unknown[]).filter(
      (item): item is number => typeof item === "number",
    );
    tokenDibuat = await generateMissingExamTokens(
      c.env.DB,
      c.env.TOKEN_PEPPER,
      c.env.MASTER_KEY,
      id,
      scopedKelas,
    );
  }
  await c.env.DB.prepare(
    `UPDATE ujian SET judul = ?, mapel = ?, kelas_ids = ?, link_ciphertext = ?,
       link_wrapped_dek = ?, link_iv = ?, link_tag = ?,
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
      nextStart,
      nextEnd,
      nextStatus,
      id,
    )
    .run();
  await writeEvent(c.env.DB, {
    ujian_id: id,
    type: "ADMIN_ACTION",
    ts: now,
    detail: activating
      ? { action: "AKTIFKAN_UJIAN", token_dibuat: tokenDibuat }
      : { action: "UBAH_UJIAN" },
  });
  return ok(c, await getUjianAdmin(c.env.DB, id));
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
  assertExamView(c, exam);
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
  const dibuat = await generateMissingExamTokens(
    c.env.DB,
    c.env.TOKEN_PEPPER,
    c.env.MASTER_KEY,
    id,
    kelasIds,
    body.count,
  );
  const tokenRows = await getTokenRows(c, id);
  const data: GenerateTokenData = {
    ujian_id: id,
    dibuat,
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
  assertExamView(c, exam);
  const rows = await getTokenRows(c, id);
  return ok(c, rows);
});
