import type { D1Database } from "@cloudflare/workers-types";
import type { AdminRole, UjianAdmin, UjianStatus } from "@ujianku/shared";
import { examPhase, nowIso } from "@ujianku/shared";
import { allRows, first, parseNumberArray, bindMarks } from "./db";
import { WorkerError } from "./errors";

export interface UjianDbRow {
  id: number;
  judul: string;
  mapel: string;
  kelas_ids: string;
  link_ciphertext: string;
  link_wrapped_dek: string;
  link_iv: string;
  link_tag: string;
  window_start: string;
  window_end: string;
  status: UjianStatus;
  created_by: number;
  created_at: string;
  token_count: number;
  token_terpakai: number;
  sesi_count: number;
  sesi_aktif_count: number;
}

const SELECT_UJIAN = `
  SELECT u.id, u.judul, u.mapel, u.kelas_ids, u.link_ciphertext, u.link_wrapped_dek,
         u.link_iv, u.link_tag, u.window_start, u.window_end, u.status,
         u.created_by, u.created_at,
         (SELECT COUNT(*) FROM token t WHERE t.ujian_id = u.id) AS token_count,
         (SELECT COUNT(*) FROM token t WHERE t.ujian_id = u.id AND t.used_at IS NOT NULL) AS token_terpakai,
         (SELECT COUNT(*) FROM sesi_ujian s WHERE s.ujian_id = u.id) AS sesi_count,
         (SELECT COUNT(*) FROM sesi_ujian s WHERE s.ujian_id = u.id
            AND s.status IN ('BERJALAN','TERPUTUS','TERKUNCI')) AS sesi_aktif_count
  FROM ujian u
`;

interface KelasNameRow {
  id: number;
  nama: string;
}

async function kelasNames(db: D1Database, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) {
    return new Map<number, string>();
  }
  const rows = await allRows<KelasNameRow>(
    db,
    `SELECT id, nama FROM kelas WHERE id IN (${bindMarks(ids.length)})`,
    ...ids,
  );
  return new Map(rows.map((row) => [row.id, row.nama]));
}

export interface ExamViewer {
  adminId: number;
}

/**
 * WHERE fragment that limits `ujian` aliased as `alias` to the exams a guru may
 * see: the exams they created plus the exams targeting at least one of their
 * assigned classes (`admin_kelas`). Returns an empty fragment for the owner.
 *
 * `json_each` is available in D1; using it avoids fragile string matching on the
 * JSON `kelas_ids` array (class id 1 must not match class id 11).
 */
export function examScopeSql(
  viewer: ExamViewer | null,
  alias = "u",
): { sql: string; params: number[] } {
  if (!viewer) {
    return { sql: "", params: [] };
  }
  return {
    sql: `(${alias}.created_by = ? OR EXISTS (
      SELECT 1 FROM json_each(${alias}.kelas_ids) je
      JOIN admin_kelas ak ON ak.kelas_id = CAST(je.value AS INTEGER)
      WHERE ak.admin_id = ?
    ))`,
    params: [viewer.adminId, viewer.adminId],
  };
}

function mapUjian(row: UjianDbRow, names: Map<number, string>): UjianAdmin {
  const kelasIds = parseNumberArray(row.kelas_ids);
  return {
    id: row.id,
    judul: row.judul,
    mapel: row.mapel,
    kelas_ids: kelasIds,
    kelas_nama: kelasIds.map((id) => names.get(id) ?? `Kelas #${id}`),
    window_start: row.window_start,
    window_end: row.window_end,
    status: row.status,
    fase: examPhase(row.status, row.window_start, row.window_end, nowIso()),
    created_by: row.created_by,
    created_at: row.created_at,
    token_count: row.token_count,
    token_terpakai: row.token_terpakai,
    sesi_count: row.sesi_count,
    sesi_aktif_count: row.sesi_aktif_count,
  };
}

/**
 * `viewer` scopes the list for a guru: their own exams plus exams that include
 * one of their assigned classes. The owner passes `null` and sees every exam.
 */
export async function listUjianAdmin(
  db: D1Database,
  viewer: ExamViewer | null,
): Promise<UjianAdmin[]> {
  const scope = examScopeSql(viewer);
  const where = scope.sql ? `WHERE ${scope.sql}` : "";
  const rows = await allRows<UjianDbRow>(
    db,
    `${SELECT_UJIAN} ${where} ORDER BY u.created_at DESC`,
    ...scope.params,
  );
  const ids = new Set<number>();
  for (const row of rows) {
    for (const id of parseNumberArray(row.kelas_ids)) {
      ids.add(id);
    }
  }
  const names = await kelasNames(db, Array.from(ids));
  return rows.map((row) => mapUjian(row, names));
}

export async function getUjianAdmin(db: D1Database, id: number): Promise<UjianAdmin | null> {
  const row = await first<UjianDbRow>(db, `${SELECT_UJIAN} WHERE u.id = ?`, id);
  if (!row) {
    return null;
  }
  const names = await kelasNames(db, parseNumberArray(row.kelas_ids));
  return mapUjian(row, names);
}

export async function getUjianRow(db: D1Database, id: number): Promise<UjianDbRow | null> {
  return first<UjianDbRow>(db, `${SELECT_UJIAN} WHERE u.id = ?`, id);
}

/** Minimal admin shape needed to decide which student classes a viewer may see. */
export interface KelasScopedAdmin {
  role: AdminRole;
  kelas_ids: number[];
}

/**
 * `null` means "all classes" (owner); an array is the guru's assigned scope.
 * Student data (monitor rows, token cards, exports, berita acara, per-student
 * actions) is ALWAYS limited to these classes, even on a multi-class exam
 * (owner decision 8 Dec 2026). The exam-level view scope stays `assertExamView`.
 */
export function viewerKelasIds(admin: KelasScopedAdmin): number[] | null {
  return admin.role === "OWNER" ? null : admin.kelas_ids;
}

/** Narrows an exam's classes to the ones the viewer may print/export. */
export function viewerExamKelasIds(
  examKelasIds: number[],
  admin: KelasScopedAdmin,
): number[] {
  const scope = viewerKelasIds(admin);
  if (scope === null) {
    return examKelasIds;
  }
  return examKelasIds.filter((kelasId) => scope.includes(kelasId));
}

/** Rejects a per-student action when the student is outside the guru's classes. */
export function assertViewerSiswaKelas(admin: KelasScopedAdmin, kelasId: number): void {
  const scope = viewerKelasIds(admin);
  if (scope !== null && !scope.includes(kelasId)) {
    throw new WorkerError(
      "TIDAK_DIIZINKAN",
      "Siswa ini bukan dari kelas yang ditugaskan kepadamu.",
      403,
    );
  }
}
