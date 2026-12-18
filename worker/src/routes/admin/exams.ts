import { Hono, type Context } from "hono";
import type { GenerateTokenData, TokenRow } from "@ujianku/shared";
import {
  generateTokensSchema,
  nowIso,
  ujianCreateSchema,
  ujianUpdateSchema,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, bindMarks, parseNumberArray, type DbValue } from "../../lib/db";
import { aesEncryptText, randomBytes, wrapDek } from "../../lib/crypto";
import { writeEvent, writeEvents } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import {
  getUjianAdmin,
  getUjianRow,
  listUjianAdmin,
  viewerKelasIds,
} from "../../lib/exams";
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
  const results = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE ujian SET status = 'DIBATALKAN' WHERE id = ?").bind(ujianId),
    ...active.map((row) =>
      c.env.DB.prepare(
        // CAS on the live status: a session that finished between the read and
        // this write must keep its final status (SELESAI/WAKTU_HABIS), not be
        // relabelled DIBATALKAN.
        "UPDATE sesi_ujian SET status = 'DIBATALKAN', finished_at = ?, finish_mode = 'ADMIN_CANCEL' WHERE id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')",
      ).bind(now, row.id),
    ),
  ]);
  // Only sessions whose status actually changed get an audit event.
  const cancelled = active.filter((_row, index) => (results[index + 1]?.meta.changes ?? 0) > 0);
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
    // Moving the window close also moves the deadline of every session that is
    // still running (owner decision 8 Dec 2026): the student's deadline is the
    // exam window, so an active session must follow the new close. Completed or
    // cancelled sessions keep their historical ends_at.
    // A corrupt stored window_end yields NaN; never shift deadlines by NaN.
    const rawShift = Date.parse(nextEnd) - Date.parse(current.window_end);
    const geserEndsAtMs = Number.isFinite(rawShift) ? rawShift : 0;
    // One D1 batch keeps the exam window and every active session deadline in
    // the same transaction: a failed session update must not leave the exam on
    // a new schedule while students still count down to the old one.
    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare("UPDATE ujian SET window_start = ?, window_end = ? WHERE id = ?").bind(
        nextStart,
        nextEnd,
        id,
      ),
    ];
    if (geserEndsAtMs !== 0) {
      const active = await allRows<{ id: string; ends_at: string }>(
        c.env.DB,
        `SELECT id, ends_at FROM sesi_ujian
         WHERE ujian_id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')`,
        id,
      );
      if (active.length > 0) {
        // Group rows that resolve to the same new ISO string (sessions with extra
        // time differ), then update each group in chunks of <=90 ids so a class of
        // 300 students costs a handful of statements instead of one per student.
        const idsByEndsAt = new Map<string, string[]>();
        for (const row of active) {
          const before = Date.parse(row.ends_at);
          if (Number.isNaN(before)) {
            // Corrupt/manual row: leave it alone instead of throwing for the whole PATCH.
            continue;
          }
          const moved = new Date(before + geserEndsAtMs).toISOString();
          const ids = idsByEndsAt.get(moved) ?? [];
          ids.push(row.id);
          idsByEndsAt.set(moved, ids);
        }
        for (const [movedEndsAt, ids] of idsByEndsAt) {
          for (let offset = 0; offset < ids.length; offset += 90) {
            const chunk = ids.slice(offset, offset + 90);
            statements.push(
              c.env.DB.prepare(
                `UPDATE sesi_ujian SET ends_at = ? WHERE id IN (${bindMarks(chunk.length)})`,
              ).bind(movedEndsAt, ...chunk),
            );
          }
        }
      }
    }
    await c.env.DB.batch(statements);
    await writeEvent(c.env.DB, {
      ujian_id: id,
      type: "ADMIN_ACTION",
      ts: now,
    detail: {
      action: "UBAH_JADWAL_UJIAN",
      oleh_admin: c.get("admin").id,
      geser_ends_at: geserEndsAtMs,
    },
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
  // the exam as a draft instead of an active exam with no tokens.
  let tokenDibuat = 0;
  if (activating) {
    tokenDibuat = await generateMissingExamTokens(
      c.env.DB,
      c.env.TOKEN_PEPPER,
      c.env.MASTER_KEY,
      id,
      kelasIds,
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
      ? {
          action: "AKTIFKAN_UJIAN",
          oleh_admin: c.get("admin").id,
          token_dibuat: tokenDibuat,
        }
      : { action: "UBAH_UJIAN", oleh_admin: c.get("admin").id },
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
  const dibuat = await generateMissingExamTokens(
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
      jumlah: dibuat,
    },
  });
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
