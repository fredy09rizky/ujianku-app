import type { D1Database } from "@cloudflare/workers-types";
import type { UjianAdmin, UjianStatus } from "@ujianku/shared";
import { examPhase, nowIso } from "@ujianku/shared";
import { allRows, first, parseNumberArray, bindMarks } from "./db";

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
 * `createdBy` scopes the list to the exams a guru created. The owner passes
 * `null`/undefined and sees every exam.
 */
export async function listUjianAdmin(
  db: D1Database,
  createdBy?: number | null,
): Promise<UjianAdmin[]> {
  const rows =
    createdBy === undefined || createdBy === null
      ? await allRows<UjianDbRow>(db, `${SELECT_UJIAN} ORDER BY u.created_at DESC`)
      : await allRows<UjianDbRow>(
          db,
          `${SELECT_UJIAN} WHERE u.created_by = ? ORDER BY u.created_at DESC`,
          createdBy,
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
