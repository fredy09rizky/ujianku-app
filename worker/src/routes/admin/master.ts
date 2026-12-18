import { Hono } from "hono";
import type {
  ImportData,
  ImportRowResult,
  JurusanRow,
  KelasRow,
  SiswaRow,
} from "@ujianku/shared";
import {
  importCsvSchema,
  jurusanCreateSchema,
  kelasCreateSchema,
  kelasUpdateSchema,
  nowIso,
  siswaCreateSchema,
  siswaUpdateSchema,
  UMUM_JURUSAN_KODE,
  UMUM_JURUSAN_NAMA,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, first, isUniqueConstraintError, type DbValue } from "../../lib/db";
import { parseCsv, parseTingkat } from "@ujianku/shared";
import { hashPassword } from "../../lib/crypto";
import { writeEvent } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import { hasActiveSesiForSiswa } from "../../lib/sesi";
import {
  assertKelasScope,
  assertOwner,
  assertSiswaScope,
  kelasScope,
} from "../../lib/session";
import { ok } from "../../lib/response";
import { parseBody, parsePositiveId } from "../../lib/validate";

export const masterRoutes = new Hono<AppEnv>();

interface CountRow {
  n: number;
}

async function hasKelas(db: D1Database, id: number): Promise<KelasRow | null> {
  return first<KelasRow>(
    db,
    `SELECT k.id, k.jurusan_id, k.tingkat, k.nama, k.created_at,
            j.kode AS jurusan_kode, j.nama AS jurusan_nama,
            (SELECT COUNT(*) FROM siswa s WHERE s.kelas_id = k.id) AS jumlah_siswa
     FROM kelas k JOIN jurusan j ON j.id = k.jurusan_id WHERE k.id = ?`,
    id,
  );
}

async function getSiswaRow(db: D1Database, id: number): Promise<SiswaRow | null> {
  return first<SiswaRow>(
    db,
    `SELECT s.id, s.username, s.nama_display, s.kelas_id, s.status, s.last_device_fp,
            s.created_at, k.nama AS kelas_nama, j.kode AS jurusan_kode, j.nama AS jurusan_nama
     FROM siswa s
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     WHERE s.id = ?`,
    id,
  );
}

masterRoutes.get("/jurusan", async (c) => {
  const scope = kelasScope(c);
  const rows =
    scope === null
      ? await allRows<JurusanRow>(
          c.env.DB,
          `SELECT j.id, j.kode, j.nama, j.created_at,
                  (SELECT COUNT(*) FROM kelas k WHERE k.jurusan_id = j.id) AS jumlah_kelas
           FROM jurusan j ORDER BY j.kode ASC`,
        )
      : await allRows<JurusanRow>(
          c.env.DB,
          `SELECT j.id, j.kode, j.nama, j.created_at,
                  (SELECT COUNT(*) FROM kelas k WHERE k.jurusan_id = j.id) AS jumlah_kelas
           FROM jurusan j
           WHERE j.id IN (
             SELECT k2.jurusan_id FROM kelas k2
             WHERE k2.id IN (SELECT kelas_id FROM admin_kelas WHERE admin_id = ?)
           )
           ORDER BY j.kode ASC`,
          c.get("admin").id,
        );
  return ok(c, rows);
});

masterRoutes.post("/jurusan", async (c) => {
  assertOwner(c);
  const body = await parseBody(c, jurusanCreateSchema);
  const now = nowIso();
  try {
    await c.env.DB.prepare("INSERT INTO jurusan (kode, nama, created_at) VALUES (?, ?, ?)")
      .bind(body.kode, body.nama, now)
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Kode jurusan sudah dipakai.", 409);
    }
    throw error;
  }
  const row = await first<JurusanRow>(
    c.env.DB,
    `SELECT j.id, j.kode, j.nama, j.created_at, 0 AS jumlah_kelas FROM jurusan j WHERE j.kode = ?`,
    body.kode,
  );
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: now,
    detail: {
      action: "BUAT_JURUSAN",
      oleh_admin: c.get("admin").id,
      jurusan_id: row?.id ?? null,
      kode: body.kode,
      nama: body.nama,
    },
  });
  return ok(c, row, 201);
});

masterRoutes.patch("/jurusan/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID jurusan");
  const body = await parseBody(c, jurusanCreateSchema.partial());
  const current = await first<JurusanRow>(
    c.env.DB,
    `SELECT j.id, j.kode, j.nama, j.created_at,
            (SELECT COUNT(*) FROM kelas k WHERE k.jurusan_id = j.id) AS jumlah_kelas
     FROM jurusan j WHERE j.id = ?`,
    id,
  );
  if (!current) {
    throw new WorkerError("VALIDASI_GAGAL", "Jurusan tidak ditemukan.", 404);
  }
  try {
    await c.env.DB.prepare("UPDATE jurusan SET kode = ?, nama = ? WHERE id = ?")
      .bind(body.kode ?? current.kode, body.nama ?? current.nama, id)
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Kode jurusan sudah dipakai.", 409);
    }
    throw error;
  }
  const updated = await first<JurusanRow>(
    c.env.DB,
    `SELECT j.id, j.kode, j.nama, j.created_at,
            (SELECT COUNT(*) FROM kelas k WHERE k.jurusan_id = j.id) AS jumlah_kelas
     FROM jurusan j WHERE j.id = ?`,
    id,
  );
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "UBAH_JURUSAN",
      oleh_admin: c.get("admin").id,
      jurusan_id: id,
      kode: updated?.kode ?? body.kode,
      nama: updated?.nama ?? body.nama,
    },
  });
  return ok(c, updated);
});

masterRoutes.delete("/jurusan/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID jurusan");
  const count = await first<CountRow>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM kelas WHERE jurusan_id = ?",
    id,
  );
  if ((count?.n ?? 0) > 0) {
    throw new WorkerError("VALIDASI_GAGAL", "Jurusan masih punya kelas. Hapus kelasnya dulu.", 409);
  }
  await c.env.DB.prepare("DELETE FROM jurusan WHERE id = ?").bind(id).run();
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "HAPUS_JURUSAN",
      oleh_admin: c.get("admin").id,
      jurusan_id: id,
    },
  });
  return ok(c, { dihapus: true });
});

masterRoutes.get("/kelas", async (c) => {
  const scope = kelasScope(c);
  const rows =
    scope === null
      ? await allRows<KelasRow>(
          c.env.DB,
          `SELECT k.id, k.jurusan_id, k.tingkat, k.nama, k.created_at,
                  j.kode AS jurusan_kode, j.nama AS jurusan_nama,
                  (SELECT COUNT(*) FROM siswa s WHERE s.kelas_id = k.id) AS jumlah_siswa
           FROM kelas k JOIN jurusan j ON j.id = k.jurusan_id
           ORDER BY j.kode ASC, k.tingkat ASC, k.nama ASC`,
        )
      : scope.length === 0
        ? []
        : await allRows<KelasRow>(
            c.env.DB,
            `SELECT k.id, k.jurusan_id, k.tingkat, k.nama, k.created_at,
                    j.kode AS jurusan_kode, j.nama AS jurusan_nama,
                    (SELECT COUNT(*) FROM siswa s WHERE s.kelas_id = k.id) AS jumlah_siswa
             FROM kelas k JOIN jurusan j ON j.id = k.jurusan_id
             WHERE k.id IN (${scope.map(() => "?").join(", ")})
             ORDER BY j.kode ASC, k.tingkat ASC, k.nama ASC`,
            ...scope,
          );
  return ok(c, rows);
});

masterRoutes.post("/kelas", async (c) => {
  assertOwner(c);
  const body = await parseBody(c, kelasCreateSchema);
  const jurusan = await first<{ id: number }>(
    c.env.DB,
    "SELECT id FROM jurusan WHERE id = ?",
    body.jurusan_id,
  );
  if (!jurusan) {
    throw new WorkerError("VALIDASI_GAGAL", "Jurusan tidak ditemukan.", 404);
  }
  try {
    await c.env.DB.prepare(
      "INSERT INTO kelas (jurusan_id, tingkat, nama, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(body.jurusan_id, body.tingkat, body.nama, nowIso())
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Kelas dengan jurusan, tingkat, dan nama yang sama sudah ada.", 409);
    }
    throw error;
  }
  const row = await first<{ id: number }>(
    c.env.DB,
    "SELECT id FROM kelas WHERE jurusan_id = ? AND tingkat = ? AND nama = ?",
    body.jurusan_id,
    body.tingkat,
    body.nama,
  );
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "BUAT_KELAS",
      oleh_admin: c.get("admin").id,
      kelas_id: row?.id ?? null,
      nama: body.nama,
      tingkat: body.tingkat,
      jurusan_id: body.jurusan_id,
    },
  });
  return ok(c, row ? await hasKelas(c.env.DB, row.id) : null, 201);
});

masterRoutes.patch("/kelas/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID kelas");
  const body = await parseBody(c, kelasUpdateSchema);
  const current = await hasKelas(c.env.DB, id);
  if (!current) {
    throw new WorkerError("VALIDASI_GAGAL", "Kelas tidak ditemukan.", 404);
  }
  if (body.jurusan_id !== undefined) {
    const jurusan = await first<{ id: number }>(
      c.env.DB,
      "SELECT id FROM jurusan WHERE id = ?",
      body.jurusan_id,
    );
    if (!jurusan) {
      throw new WorkerError("VALIDASI_GAGAL", "Jurusan tidak ditemukan.", 404);
    }
  }
  try {
    await c.env.DB.prepare("UPDATE kelas SET jurusan_id = ?, tingkat = ?, nama = ? WHERE id = ?")
      .bind(
        body.jurusan_id ?? current.jurusan_id,
        body.tingkat ?? current.tingkat,
        body.nama ?? current.nama,
        id,
      )
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Kelas dengan jurusan, tingkat, dan nama yang sama sudah ada.", 409);
    }
    throw error;
  }
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "UBAH_KELAS",
      oleh_admin: c.get("admin").id,
      kelas_id: id,
      nama: body.nama ?? current.nama,
    },
  });
  return ok(c, await hasKelas(c.env.DB, id));
});

masterRoutes.delete("/kelas/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID kelas");
  const count = await first<CountRow>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM siswa WHERE kelas_id = ?",
    id,
  );
  if ((count?.n ?? 0) > 0) {
    throw new WorkerError("VALIDASI_GAGAL", "Kelas masih punya siswa. Pindahkan siswanya dulu.", 409);
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM admin_kelas WHERE kelas_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM kelas WHERE id = ?").bind(id),
  ]);
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "HAPUS_KELAS",
      oleh_admin: c.get("admin").id,
      kelas_id: id,
    },
  });
  return ok(c, { dihapus: true });
});

interface SiswaQueryRow {
  kelas_id: string | undefined;
  q: string | undefined;
  status: string | undefined;
}

masterRoutes.get("/siswa", async (c) => {
  const query: SiswaQueryRow = {
    kelas_id: c.req.query("kelas_id"),
    q: c.req.query("q"),
    status: c.req.query("status"),
  };
  const conditions: string[] = [];
  const params: DbValue[] = [];
  const scope = kelasScope(c);
  if (scope !== null) {
    if (scope.length === 0) {
      return ok(c, []);
    }
    conditions.push(`s.kelas_id IN (${scope.map(() => "?").join(", ")})`);
    params.push(...scope);
  }
  if (query.kelas_id) {
    const kelasId = Number(query.kelas_id);
    if (!Number.isInteger(kelasId) || kelasId <= 0) {
      throw new WorkerError("VALIDASI_GAGAL", "Filter kelas tidak valid.", 400);
    }
    if (scope !== null && !scope.includes(kelasId)) {
      throw new WorkerError("TIDAK_DIIZINKAN", "Kelas itu bukan bagian dari kelasmu.", 403);
    }
    conditions.push("s.kelas_id = ?");
    params.push(kelasId);
  }
  if (query.q && query.q.trim()) {
    // Escape LIKE wildcards so a name containing `%` or `_` is searched
    // literally, and cap the term so the query stays cheap.
    const term = query.q.trim().slice(0, 64).replace(/[\\%_]/g, "\\$&");
    const like = `%${term}%`;
    conditions.push(
      "(s.nama_display LIKE ? ESCAPE '\\' OR s.username LIKE ? ESCAPE '\\')",
    );
    params.push(like, like);
  }
  if (query.status) {
    if (query.status !== "AKTIF" && query.status !== "NONAKTIF") {
      throw new WorkerError("VALIDASI_GAGAL", "Filter status tidak valid.", 400);
    }
    conditions.push("s.status = ?");
    params.push(query.status);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await allRows<SiswaRow>(
    c.env.DB,
    `SELECT s.id, s.username, s.nama_display, s.kelas_id, s.status, s.last_device_fp,
            s.created_at, k.nama AS kelas_nama, j.kode AS jurusan_kode, j.nama AS jurusan_nama
     FROM siswa s
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     ${where}
     ORDER BY k.nama ASC, s.nama_display ASC`,
    ...params,
  );
  return ok(c, rows);
});

masterRoutes.post("/siswa", async (c) => {
  const body = await parseBody(c, siswaCreateSchema);
  assertKelasScope(c, [body.kelas_id]);
  const kelas = await first<{ id: number }>(
    c.env.DB,
    "SELECT id FROM kelas WHERE id = ?",
    body.kelas_id,
  );
  if (!kelas) {
    throw new WorkerError("VALIDASI_GAGAL", "Kelas tidak ditemukan.", 404);
  }
  const pwHash = await hashPassword(body.password);
  const now = nowIso();
  try {
    await c.env.DB.prepare(
      "INSERT INTO siswa (username, pw_hash, nama_display, kelas_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        body.username,
        pwHash,
        body.nama_display,
        body.kelas_id,
        body.status ?? "AKTIF",
        now,
      )
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Username sudah dipakai.", 409);
    }
    throw error;
  }
  const row = await first<{ id: number }>(
    c.env.DB,
    "SELECT id FROM siswa WHERE username = ?",
    body.username,
  );
  if (row) {
    await writeEvent(c.env.DB, {
      siswa_id: row.id,
      type: "ADMIN_ACTION",
      ts: now,
      detail: {
        action: "BUAT_SISWA",
        oleh_admin: c.get("admin").id,
        username: body.username,
        nama_display: body.nama_display,
        kelas_id: body.kelas_id,
      },
    });
  }
  return ok(c, row ? await getSiswaRow(c.env.DB, row.id) : null, 201);
});

masterRoutes.patch("/siswa/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID siswa");
  const body = await parseBody(c, siswaUpdateSchema);
  const current = await assertSiswaScope(c, id);
  if (body.kelas_id !== undefined) {
    assertKelasScope(c, [body.kelas_id]);
    const kelas = await first<{ id: number }>(
      c.env.DB,
      "SELECT id FROM kelas WHERE id = ?",
      body.kelas_id,
    );
    if (!kelas) {
      throw new WorkerError("VALIDASI_GAGAL", "Kelas tidak ditemukan.", 404);
    }
  }
  const activeExam = await hasActiveSesiForSiswa(c.env.DB, id);
  const changesIdentity =
    body.nama_display !== undefined ||
    body.kelas_id !== undefined ||
    body.password !== undefined ||
    (body.status !== undefined && body.status !== current.status);
  if (activeExam && changesIdentity) {
    throw new WorkerError(
      "AKUN_SEDANG_UJIAN",
      "Siswa sedang mengerjakan ujian. Nama, kelas, password, dan status tidak bisa diubah sampai ujiannya selesai.",
      409,
    );
  }
  const nextStatus = body.status ?? current.status;
  const pwHash = body.password ? await hashPassword(body.password) : null;
  const now = nowIso();
  // A password reset or deactivation logs the student out at once (unless the
  // exam protection above already refused the change).
  const endSession = pwHash !== null || nextStatus !== "AKTIF";
  await c.env.DB.prepare(
    `UPDATE siswa SET nama_display = ?, kelas_id = ?, status = ?
       ${pwHash ? ", pw_hash = ?" : ""}
       ${endSession ? ", active_session_id = NULL" : ""}
     WHERE id = ?`,
  )
    .bind(
      body.nama_display ?? current.nama_display,
      body.kelas_id ?? current.kelas_id,
      nextStatus,
      ...(pwHash ? [pwHash] : []),
      id,
    )
    .run();
  await writeEvent(c.env.DB, {
    siswa_id: id,
    type: "ADMIN_ACTION",
    ts: now,
    detail: {
      action: pwHash ? "RESET_PASSWORD_SISWA" : "UBAH_SISWA",
      oleh_admin: c.get("admin").id,
      username: current.username,
      nama_display: body.nama_display ?? current.nama_display,
      kelas_id: body.kelas_id ?? current.kelas_id,
      status: nextStatus,
    },
  });
  return ok(c, await getSiswaRow(c.env.DB, id));
});

masterRoutes.delete("/siswa/:id", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID siswa");
  const current = await assertSiswaScope(c, id);
  if (await hasActiveSesiForSiswa(c.env.DB, id)) {
    throw new WorkerError(
      "AKUN_SEDANG_UJIAN",
      "Siswa sedang mengerjakan ujian. Akun tidak bisa dihapus sampai ujiannya selesai.",
      409,
    );
  }
  const sessions = await first<CountRow>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM sesi_ujian WHERE siswa_id = ?",
    id,
  );
  if ((sessions?.n ?? 0) > 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Siswa punya riwayat ujian. Nonaktifkan akunnya agar riwayat tetap utuh.",
      409,
    );
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM token WHERE siswa_id = ?").bind(id),
    // A student who only ever ran a preflight check holds a preflight_lulus row
    // that references siswa(id); D1 enforces the FK, so drop it first.
    c.env.DB.prepare("DELETE FROM preflight_lulus WHERE siswa_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM siswa WHERE id = ?").bind(id),
  ]);
  await writeEvent(c.env.DB, {
    siswa_id: id,
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "HAPUS_SISWA",
      oleh_admin: c.get("admin").id,
      nama_display: current.nama_display,
    },
  });
  return ok(c, { dihapus: true });
});

const CSV_HEADER = ["username", "password", "nama_display", "kelas", "jurusan"];

/**
 * One password hash costs ~10 ms of CPU (PBKDF2 30k, PLAN 11.7) and the Workers
 * free plan allows 10 ms per invocation, so a whole class cannot be imported in
 * one request. The SPA sends one row per request and shows progress; this guard
 * only stops a stale/unknown client from hitting the CPU limit mid-import.
 */
const MAX_IMPORT_ROWS_PER_REQUEST = 1;

interface JurusanRef {
  id: number;
  kode: string;
}

async function resolveJurusan(
  db: D1Database,
  raw: string,
): Promise<JurusanRef | null> {
  const kode = (raw.trim() || UMUM_JURUSAN_KODE).toUpperCase();
  return first<JurusanRef>(db, "SELECT id, kode FROM jurusan WHERE kode = ?", kode);
}

async function ensureJurusan(db: D1Database, kodeRaw: string): Promise<JurusanRef> {
  const raw = kodeRaw.trim();
  // Import used to accept any string as a jurusan code (spaces, >12 chars),
  // producing master data that the manual endpoint would have rejected.
  const parsed = jurusanCreateSchema.safeParse({
    kode: raw || UMUM_JURUSAN_KODE,
    nama: raw ? raw.toUpperCase() : UMUM_JURUSAN_NAMA,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Kode jurusan tidak valid.");
  }
  const kode = parsed.data.kode;
  const existing = await first<JurusanRef>(
    db,
    "SELECT id, kode FROM jurusan WHERE kode = ?",
    kode,
  );
  if (existing) {
    return existing;
  }
  try {
    await db
      .prepare("INSERT INTO jurusan (kode, nama, created_at) VALUES (?, ?, ?)")
      .bind(kode, parsed.data.nama, nowIso())
      .run();
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    // Another import request created the same jurusan first; use its row.
  }
  const created = await first<JurusanRef>(
    db,
    "SELECT id, kode FROM jurusan WHERE kode = ?",
    kode,
  );
  if (!created) {
    throw new Error("Gagal membuat jurusan.");
  }
  return created;
}

async function ensureKelas(
  db: D1Database,
  jurusanId: number,
  nama: string,
  allowCreate: boolean,
): Promise<{ id: number } | null> {
  const existing = await first<{ id: number }>(
    db,
    "SELECT id FROM kelas WHERE jurusan_id = ? AND nama = ?",
    jurusanId,
    nama,
  );
  if (existing) {
    return existing;
  }
  if (!allowCreate) {
    return null;
  }
  const tingkat = parseTingkat(nama);
  if (!tingkat) {
    throw new Error("Tingkat kelas tidak dikenali (gunakan X, XI, XII, 10, 11, atau 12).");
  }
  const parsed = kelasCreateSchema.safeParse({ jurusan_id: jurusanId, tingkat, nama });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Nama kelas tidak valid.");
  }
  try {
    await db
      .prepare("INSERT INTO kelas (jurusan_id, tingkat, nama, created_at) VALUES (?, ?, ?, ?)")
      .bind(jurusanId, parsed.data.tingkat, parsed.data.nama, nowIso())
      .run();
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    // Another import request created the same class first; use its row.
  }
  const created = await first<{ id: number }>(
    db,
    "SELECT id FROM kelas WHERE jurusan_id = ? AND nama = ?",
    jurusanId,
    parsed.data.nama,
  );
  if (!created) {
    throw new Error("Gagal membuat kelas.");
  }
  return created;
}

masterRoutes.post("/siswa/import", async (c) => {
  const body = await parseBody(c, importCsvSchema);
  let parsed: string[][];
  try {
    parsed = parseCsv(body.csv).rows;
  } catch (error) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      error instanceof Error ? error.message : "CSV tidak valid.",
      400,
    );
  }
  if (parsed.length === 0) {
    throw new WorkerError("VALIDASI_GAGAL", "CSV kosong.", 400);
  }
  const header = (parsed[0] ?? []).map((cell) => cell.trim());
  if (header.length !== CSV_HEADER.length || CSV_HEADER.some((name, index) => header[index] !== name)) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Header CSV harus persis: username,password,nama_display,kelas,jurusan",
      400,
    );
  }
  const scope = kelasScope(c);
  // Unknown majors/classes are only auto-created when the owner explicitly
  // opts in; teachers can never create master data through the import.
  const allowCreate = scope === null && body.buat_kelas_baru === true;
  const results: ImportRowResult[] = [];
  const seenUsernames = new Set<string>();
  const dataRowCount = parsed.slice(1).filter((row) => row.some((cell) => cell.trim() !== "")).length;
  if (dataRowCount > MAX_IMPORT_ROWS_PER_REQUEST) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      `Impor maksimal ${MAX_IMPORT_ROWS_PER_REQUEST} baris sekali kirim. Muat ulang halaman admin agar impor dibagi otomatis.`,
      400,
    );
  }
  for (let index = 1; index < parsed.length; index += 1) {
    const row = parsed[index] ?? [];
    if (row.every((cell) => cell.trim() === "")) {
      continue;
    }
    const lineNumber = index + 1;
    const username = (row[0] ?? "").trim();
    const password = (row[1] ?? "").trim();
    const nama = (row[2] ?? "").trim();
    const kelasNama = (row[3] ?? "").trim();
    const jurusanKode = (row[4] ?? "").trim();
    const fail = (pesan: string): void => {
      results.push({ baris: lineNumber, username, ok: false, pesan });
    };
    if (seenUsernames.has(username.toLowerCase())) {
      fail("Username duplikat di dalam file.");
      continue;
    }
    seenUsernames.add(username.toLowerCase());
    try {
      const valid = siswaCreateSchema.safeParse({
        username,
        password,
        nama_display: nama,
        kelas_id: 1,
        status: "AKTIF",
      });
      if (!valid.success) {
        fail(valid.error.issues[0]?.message ?? "Data baris tidak valid.");
        continue;
      }
      const existing = await first<{ id: number }>(
        c.env.DB,
        "SELECT id FROM siswa WHERE username = ?",
        username,
      );
      if (existing) {
        fail("Username sudah dipakai.");
        continue;
      }
      const jurusan = allowCreate
        ? await ensureJurusan(c.env.DB, jurusanKode)
        : await resolveJurusan(c.env.DB, jurusanKode);
      if (!jurusan) {
        fail(
          scope === null
            ? 'Jurusan belum ada. Centang "Buat kelas/jurusan baru" atau tambahkan jurusannya di master data lebih dulu.'
            : "Jurusan belum ada. Minta pemilik menambahkannya lebih dulu.",
        );
        continue;
      }
      const kelas = await ensureKelas(c.env.DB, jurusan.id, kelasNama, allowCreate);
      if (!kelas) {
        fail(
          scope === null
            ? 'Kelas belum ada. Centang "Buat kelas/jurusan baru" atau tambahkan kelasnya di master data lebih dulu.'
            : "Kelas belum ada. Minta pemilik menambahkan kelasnya lebih dulu.",
        );
        continue;
      }
      if (scope !== null && !scope.includes(kelas.id)) {
        fail("Kelas itu bukan bagian dari kelasmu.");
        continue;
      }
      const pwHash = await hashPassword(password);
      await c.env.DB.prepare(
        "INSERT INTO siswa (username, pw_hash, nama_display, kelas_id, status, created_at) VALUES (?, ?, ?, ?, 'AKTIF', ?)",
      )
        .bind(username, pwHash, nama, kelas.id, nowIso())
        .run();
      results.push({ baris: lineNumber, username, ok: true, pesan: "Berhasil diimpor." });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        fail("Username sudah dipakai.");
      } else {
        fail(error instanceof Error ? error.message : "Baris gagal diimpor.");
      }
    }
  }
  const data: ImportData = {
    total: results.length,
    berhasil: results.filter((row) => row.ok).length,
    gagal: results.filter((row) => !row.ok).length,
    hasil: results,
  };
  // PLAN 11.7: one summary event for the whole import (the SPA sends a few rows
  // per request, so a per-row event would flood the audit log).
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "IMPOR_SISWA",
      oleh_admin: c.get("admin").id,
      jumlah: data.berhasil,
    },
  });
  return ok(c, data);
});
