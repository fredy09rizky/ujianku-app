import type { D1Database } from "@cloudflare/workers-types";
import type { SesiAktifInfo, SesiStatus, SiswaProfile, UjianSiswa } from "@ujianku/shared";
import { examPhase, type UjianStatus } from "@ujianku/shared";
import { allRows, first } from "./db";
import type { SesiRow } from "./sesi";
import { isActiveSesiStatus } from "./sesi";

interface SiswaProfileRow {
  id: number;
  username: string;
  nama_display: string;
  kelas_id: number;
  status: "AKTIF" | "NONAKTIF";
  kelas_nama: string;
  jurusan_kode: string;
  jurusan_nama: string;
}

export async function getSiswaProfile(
  db: D1Database,
  siswaId: number,
): Promise<SiswaProfile | null> {
  const row = await first<SiswaProfileRow>(
    db,
    `SELECT s.id, s.username, s.nama_display, s.kelas_id, s.status,
            k.nama AS kelas_nama, j.kode AS jurusan_kode, j.nama AS jurusan_nama
     FROM siswa s
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     WHERE s.id = ?`,
    siswaId,
  );
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    nama_display: row.nama_display,
    kelas_id: row.kelas_id,
    kelas_nama: row.kelas_nama,
    jurusan_kode: row.jurusan_kode,
    jurusan_nama: row.jurusan_nama,
    status: row.status,
  };
}

export interface ActiveSesiRow extends SesiRow {
  ujian_judul: string;
  mapel: string;
}

export async function getActiveSesi(
  db: D1Database,
  siswaId: number,
): Promise<ActiveSesiRow | null> {
  return first<ActiveSesiRow>(
    db,
    `SELECT su.*, u.judul AS ujian_judul, u.mapel AS mapel
     FROM sesi_ujian su
     JOIN ujian u ON u.id = su.ujian_id
     WHERE su.siswa_id = ? AND su.status IN ('BERJALAN','TERPUTUS','TERKUNCI')
     ORDER BY su.started_at DESC
     LIMIT 1`,
    siswaId,
  );
}

export function toSesiAktifInfo(row: ActiveSesiRow, maxExitForced: number): SesiAktifInfo {
  return {
    sesi_id: row.id,
    ujian_id: row.ujian_id,
    ujian_judul: row.ujian_judul,
    mapel: row.mapel,
    status: row.status,
    started_at: row.started_at,
    ends_at: row.ends_at,
    last_beat_at: row.last_beat_at,
    max_exit_forced: maxExitForced,
  };
}

interface UjianListRow {
  id: number;
  judul: string;
  mapel: string;
  window_start: string;
  window_end: string;
  status: UjianStatus;
}

interface TokenListRow {
  ujian_id: number;
  used_at: string | null;
}

interface SesiListRow {
  ujian_id: number;
  status: SesiStatus;
}

export async function getStudentExams(
  db: D1Database,
  siswaId: number,
  kelasId: number,
  now: string,
): Promise<UjianSiswa[]> {
  const exams = await allRows<UjianListRow>(
    db,
    // Filter by class in SQL: loading every exam and discarding most of them in
    // JS would grow into a full scan as semesters accumulate (audit 13 Dec 2026).
    `SELECT id, judul, mapel, window_start, window_end, status
     FROM ujian
     WHERE status IN ('AKTIF','SELESAI')
       AND EXISTS (SELECT 1 FROM json_each(ujian.kelas_ids) WHERE json_each.value = ?)
     ORDER BY window_start ASC`,
    kelasId,
  );
  const tokens = await allRows<TokenListRow>(
    db,
    "SELECT ujian_id, used_at FROM token WHERE siswa_id = ?",
    siswaId,
  );
  const sessions = await allRows<SesiListRow>(
    db,
    "SELECT ujian_id, status FROM sesi_ujian WHERE siswa_id = ? ORDER BY started_at DESC",
    siswaId,
  );
  const tokenMap = new Map(tokens.map((row) => [row.ujian_id, row.used_at]));
  const finishedSet = new Set(
    sessions
      .filter((row) => row.status === "SELESAI" || row.status === "WAKTU_HABIS")
      .map((row) => row.ujian_id),
  );
  // One student can only run one exam at a time (server claim rule). The profile
  // must say so instead of showing an enabled "Mulai" button that claim rejects.
  const activeExamIds = new Set(
    sessions.filter((row) => isActiveSesiStatus(row.status)).map((row) => row.ujian_id),
  );
  const result: UjianSiswa[] = [];
  for (const exam of exams) {
    const usedAt = tokenMap.get(exam.id);
    const tokenSiap = tokenMap.has(exam.id);
    const fase = examPhase(exam.status, exam.window_start, exam.window_end, now);
    const bisaClaim =
      exam.status === "AKTIF" &&
      fase === "BERLANGSUNG" &&
      tokenSiap &&
      usedAt === null &&
      // One student = one running exam at a time: any active session (this exam
      // or another one) means the student must finish/unlock that first.
      activeExamIds.size === 0 &&
      !finishedSet.has(exam.id);
    result.push({
      id: exam.id,
      judul: exam.judul,
      mapel: exam.mapel,
      window_start: exam.window_start,
      window_end: exam.window_end,
      status: exam.status,
      fase,
      token_siap: tokenSiap,
      bisa_claim: bisaClaim,
      sudah_selesai: finishedSet.has(exam.id),
    });
  }
  return result;
}

export function activeSessionIsUsable(row: ActiveSesiRow): boolean {
  return isActiveSesiStatus(row.status);
}
