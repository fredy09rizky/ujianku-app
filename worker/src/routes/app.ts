import { Hono, type Context } from "hono";
import type { D1Database } from "@cloudflare/workers-types";
import type {
  AttestationChallengeData,
  ClaimData,
  ClientEventType,
  EventType,
  FinishData,
  HeartbeatData,
  PreflightBlockReason,
  PreflightData,
  ProfileData,
  RiwayatItem,
  SesiAktifInfo,
  SesiStatus,
  TokenCheckData,
  UnlockData,
} from "@ujianku/shared";
import {
  BLOCK_BATTERY_BELOW,
  claimSchema,
  CLOCK_TAMPER_LOG_INTERVAL_SEC,
  CLOCK_TAMPER_THRESHOLD_SEC,
  finishSchema,
  flushEventSchema,
  heartbeatSchema,
  integrityChallengeSchema,
  loginSiswaSchema,
  MAX_EXIT_FORCED_DEFAULT,
  nowIso,
  POPUP_COPY,
  preflightSchema,
  resumeSchema,
  tokenLookupSchema,
  unlockSchema,
} from "@ujianku/shared";
import type { AppEnv } from "../env";
import { allRows, first, isUniqueConstraintError, parseNumberArray } from "../lib/db";
import { writeClientEvents, writeEvent, writeEvents, type AuditEvent } from "../lib/audit";
import { buildClaimEnvelope } from "../lib/claim";
import { issueAttestationNonce, verifyRequestAttestation } from "../lib/attestation";
import { generateSid, tokenHmac, verifyPasswordOrDummy } from "../lib/crypto";
import { WorkerError } from "../lib/errors";
import { getUjianRow } from "../lib/exams";
import {
  clearPreflightPass,
  consumePreflightPass,
  hasPreflightPass,
  recordPreflightPass,
} from "../lib/preflight";
import {
  appTrafficAllowed,
  assertClaimAllowed,
  assertLoginAllowed,
  clientIp,
  recordClaimFailure,
  recordLoginFailure,
} from "../lib/rate-limit";
import {
  evaluateDeviceRisk,
  hasEmulatorRiskFlag,
  hasEmulatorStrongFlag,
  hasRootRiskFlag,
  wantRootOrCaBlock,
} from "../lib/scoring";
import {
  isActiveSesiStatus,
  expireSesiIfNeeded,
  getSesi,
  lockSesiIfActive,
  type SesiRow,
} from "../lib/sesi";
import { signStudentSession, requireSiswa } from "../lib/session";
import { ok } from "../lib/response";
import { loadSettings } from "../lib/settings";
import {
  activeSessionIsUsable,
  getActiveSesi,
  getSiswaProfile,
  getStudentExams,
  toSesiAktifInfo,
  type ActiveSesiRow,
} from "../lib/student";
import { parseBody } from "../lib/validate";

const appRoutes = new Hono<AppEnv>();

/**
 * A claim reserves `token.used_at` before inserting the session row. The repair
 * path must never clear a reservation that another request is still using (that
 * race left a session without a used token), so only reservations older than this
 * window are treated as crashed claims.
 */
const CLAIM_RESERVATION_STALE_MS = 60_000;

/**
 * Releases a token reservation that was made for a claim which then failed for a
 * reason that is NOT the student's fault (wrong class, another device, a device
 * that could not prove its hardware identity). Owner decision 24 Dec 2026: a
 * token may only stay consumed when it was really used for an exam or when the
 * session it created is locked and needs a backup token. The `NOT EXISTS` guard
 * keeps a claim that succeeded concurrently intact.
 */
async function releaseTokenClaim(
  db: D1Database,
  tokenId: number,
  reservedAt: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE token SET used_at = NULL
       WHERE id = ? AND used_at = ?
         AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE token_id = token.id)`,
    )
    .bind(tokenId, reservedAt)
    .run();
}

interface LoginRow {
  id: number;
  username: string;
  pw_hash: string;
  nama_display: string;
  kelas_id: number;
  status: "AKTIF" | "NONAKTIF";
  last_device_fp: string | null;
  active_session_id: string | null;
  kelas_nama: string;
  jurusan_kode: string;
  jurusan_nama: string;
}

interface TokenDbRow {
  id: number;
  ujian_id: number;
  siswa_id: number;
  token_hmac: string;
  token_plain_enc: string | null;
  used_at: string | null;
  created_at: string;
}

interface BackupTokenRow {
  id: number;
  sesi_id: string;
  token_hmac: string;
  used_at: string | null;
  created_at: string;
  siswa_id: number;
  device_fp: string;
  sesi_status: SesiStatus;
  ujian_id: number;
}

interface IncomingEvent {
  id?: string;
  type: ClientEventType;
  ts?: string;
  detail?: Record<string, unknown>;
}

async function loadOwnedSesi(
  db: D1Database,
  sesiId: string,
  siswaId: number,
): Promise<SesiRow> {
  const row = await getSesi(db, sesiId);
  if (row && row.siswa_id === siswaId) {
    return row;
  }
  throw new WorkerError("SESI_KEDALUARSA", "Sesi ujian tidak ditemukan.", 401);
}

appRoutes.post("/login", async (c) => {
  const body = await parseBody(c, loginSiswaSchema);
  const now = nowIso();
  const ip = clientIp(c);
  const loginBucket = await assertLoginAllowed(
    c.env.DB,
    c.env.SESSION_SECRET,
    ip,
    "siswa",
    body.username,
  );
  const row = await first<LoginRow>(
    c.env.DB,
    `SELECT s.id, s.username, s.pw_hash, s.nama_display, s.kelas_id, s.status,
            s.last_device_fp, s.active_session_id,
            k.nama AS kelas_nama, j.kode AS jurusan_kode, j.nama AS jurusan_nama
     FROM siswa s
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     WHERE s.username = ?`,
    body.username,
  );
  const passwordValid = await verifyPasswordOrDummy(body.password, row?.pw_hash ?? null);
  if (!row || !passwordValid) {
    await recordLoginFailure(c.env.DB, loginBucket, now);
    throw new WorkerError("LOGIN_GAGAL", undefined, 401);
  }
  if (row.status !== "AKTIF") {
    await recordLoginFailure(c.env.DB, loginBucket, now);
    throw new WorkerError("LOGIN_GAGAL", "Akun ujianmu tidak aktif. Hubungi guru.", 401);
  }
  const active = await getActiveSesi(c.env.DB, row.id);
  let usableActive: ActiveSesiRow | null = null;
  if (active) {
    const fresh = await expireSesiIfNeeded(c.env.DB, active, now);
    if (isActiveSesiStatus(fresh.status)) {
      if (fresh.device_fp !== body.device_fp) {
        // Bound the audit write: without this an authenticated account with a
        // running exam could write one event per request forever (audit 19 Dec
        // 2026, extra finding). Still answers 409 when the cap is hit.
        if (appTrafficAllowed(`login-tolak:${row.id}`, 0)) {
          await writeEvent(c.env.DB, {
            siswa_id: row.id,
            ujian_id: active.ujian_id,
            type: "LOGIN_DITOLAK_SESI_AKTIF",
            ts: now,
            detail: { reason: "DEVICE_BERBEDA" },
          });
        }
        throw new WorkerError("SESIBERJALAN_DI_PERANGKAT_LAIN", undefined, 409);
      }
      usableActive = { ...active, ...fresh };
    }
  }

  // N2/BE-01 + audit 19 Dec 2026 (W-02): a normal successful login writes one
  // UPDATE + one event. Once the per-isolate burst quota is exhausted, NO write
  // happens at all: the stored session id is reused (or the request is refused
  // with 429 when no session exists). Relying on `device_fp` here let a client
  // rotate the fingerprint and keep writing forever, so that path is gone.
  //
  // Owner decision 24 Dec 2026 (K1): a login on a DIFFERENT device while an exam
  // session is running was already refused above with 409 and
  // LOGIN_DITOLAK_SESI_AKTIF (DEVICE_BERBEDA), so the exam phone keeps working.
  // Reaching this point with `usableActive` means the student logged in again on
  // the SAME exam device (e.g. the app lost its local session or the student
  // logged out). That must succeed and resume the running exam, not lock the
  // student out until the exam ends. Reuse the existing login session id without
  // rotating it: no DB write, the old token stays valid, and the login response
  // carries `sesi_aktif` so the app can resume.
  const resumeExistingSid =
    usableActive !== null && row.active_session_id !== null ? row.active_session_id : null;
  const existingSid = row.active_session_id;
  const quotaExhausted = !appTrafficAllowed(`login:${row.id}`, 0);
  let sid: string;
  if (resumeExistingSid !== null) {
    sid = resumeExistingSid;
  } else if (quotaExhausted) {
    if (existingSid === null) {
      throw new WorkerError("RATE_LIMIT", undefined, 429);
    }
    sid = existingSid;
  } else {
    sid = generateSid();
  }
  const sessionToken = await signStudentSession(row.id, sid, c.env.SESSION_SECRET);
  if (resumeExistingSid === null && !quotaExhausted) {
    await c.env.DB.prepare("UPDATE siswa SET active_session_id = ?, last_device_fp = ? WHERE id = ?")
      .bind(sid, body.device_fp, row.id)
      .run();
    const changedDevice = Boolean(row.last_device_fp && row.last_device_fp !== body.device_fp);
    await writeEvent(c.env.DB, {
      siswa_id: row.id,
      ujian_id: usableActive?.ujian_id ?? null,
      type: changedDevice ? "LOGIN_GANTI_PERANGKAT" : "LOGIN_SISWA",
      ts: now,
      detail: { device_changed: changedDevice },
    });
  }

  const profile = {
    id: row.id,
    username: row.username,
    nama_display: row.nama_display,
    kelas_id: row.kelas_id,
    kelas_nama: row.kelas_nama,
    jurusan_kode: row.jurusan_kode,
    jurusan_nama: row.jurusan_nama,
    status: row.status,
  };
  // The locked screen needs the real exit limit for its copy; load settings only
  // when there is an active session to describe.
  const activeSettings = usableActive ? await loadSettings(c.env.DB) : null;
  const exams = await getStudentExams(
    c.env.DB,
    row.id,
    row.kelas_id,
    now,
  );
  return c.json({
    ok: true,
    data: {
      session_token: sessionToken,
      siswa: profile,
      ujian: exams,
      sesi_aktif: usableActive
        ? toSesiAktifInfo(
            usableActive,
            activeSettings?.max_exit_forced ?? MAX_EXIT_FORCED_DEFAULT,
          )
        : null,
    },
    server_time: now,
  });
});

appRoutes.use("/preflight", requireSiswa);
appRoutes.use("/exam/*", requireSiswa);
appRoutes.use("/heartbeat", requireSiswa);
appRoutes.use("/event", requireSiswa);
appRoutes.use("/profile", requireSiswa);
appRoutes.use("/integrity/*", requireSiswa);

appRoutes.post("/integrity/challenge", async (c) => {
  const body = await parseBody(c, integrityChallengeSchema);
  const siswa = c.get("siswa");
  if (!appTrafficAllowed(`attestation-challenge:${siswa.id}`, 0)) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  const issued = await issueAttestationNonce(
    c.env.SESSION_SECRET,
    siswa.id,
    body.purpose,
    Date.now(),
  );
  const data: AttestationChallengeData = {
    nonce: issued.nonce,
    expires_at: issued.expiresAt,
  };
  return ok(c, data);
});

appRoutes.post("/preflight", async (c) => {
  const body = await parseBody(c, preflightSchema);
  const siswa = c.get("siswa");
  // Device checks themselves are read-only, but each call can write up to five
  // audit events plus the pass row (N2/BE-01). Cap repeated checks per student.
  if (!appTrafficAllowed(`preflight:${siswa.id}`, 0)) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  const settings = await loadSettings(c.env.DB);
  const now = nowIso();
  // Owner policy (9 Dec 2026): only APK v11+ is supported. A client that does not
  // report the raw `signals` snapshot cannot be scored, so it is refused with an
  // actionable message instead of falling back to the old boolean claims. This is
  // also the gate that makes every test use the current APK.
  if (!body.signals) {
    throw new WorkerError(
      "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
      "APK yang kamu pakai belum mendukung pemeriksaan perangkat terbaru. Minta APK resmi UjianKu terbaru dari pengawas, lalu periksa ulang.",
      409,
    );
  }
  const blokir: PreflightBlockReason[] = [];
  const peringatan: string[] = [];
  const pesan: string[] = [];
  const events: AuditEvent[] = [];

  const mode = settings.device_check_mode;
  // Owner decision 24 Dec 2026: attach the device-check audit to the exam the
  // student is about to claim. A valid token that belongs to this student
  // resolves the exam, so a teacher reading Aktivitas sees WHICH exam the
  // suspicious device belongs to instead of an empty column. The lookup is
  // read-only and never decides anything: a token that is unknown or belongs to
  // another student simply leaves `ujian_id` empty.
  let examIdForAudit: number | null = null;
  if (body.token) {
    const auditToken = await first<{ ujian_id: number; siswa_id: number }>(
      c.env.DB,
      "SELECT ujian_id, siswa_id FROM token WHERE token_hmac = ?",
      await tokenHmac(body.token, c.env.TOKEN_PEPPER),
    );
    if (auditToken && auditToken.siswa_id === siswa.id) {
      examIdForAudit = auditToken.ujian_id;
    }
  }
  // APK v11+ always reports the raw snapshot; the server owns the weights and the
  // final decision. Legacy booleans (`emulator`/`root`) are no longer trusted.
  {
    const risk = evaluateDeviceRisk({
      signals: body.signals,
      accel: body.accel ?? null,
      mode,
      signatureValid: body.signature_valid,
    });
    // Keep every scored reason in the audit detail: the monitor's "Catatan" panel
    // shows this list to the teacher, so an arbitrary 10-flag cut would hide part
    // of the evidence (the scoring module's flag set is bounded by its rules).
    const riskDetail = { skor: risk.score, flags: risk.flags.slice(0, 32) };
    // `evaluateDeviceRisk` also hard-blocks a bad signature, but that is reported
    // separately below. Map a block to emulator/root only when the score found
    // device evidence; otherwise a repacked APK would also claim "emulator".
    if (risk.decision === "BLOCK" && risk.flags.length > 0) {
      const emulatorGroup = hasEmulatorRiskFlag(risk.flags);
      const strongEmulatorGroup = hasEmulatorStrongFlag(risk.flags);
      const rootGroup = hasRootRiskFlag(risk.flags);
      // Keep the legacy blocker codes. A weak context flag (no SIM) must not make
      // a rooted WiFi-only tablet look like an emulator, so only strong emulator
      // evidence is shown when root is also present.
      if (strongEmulatorGroup || (emulatorGroup && !rootGroup) || (!emulatorGroup && !rootGroup)) {
        blokir.push("EMULATOR");
        pesan.push(POPUP_COPY.preflight.emulator);
        events.push({
          siswa_id: siswa.id,
          ujian_id: examIdForAudit,
          type: "EMULATOR_BLOKIR",
          ts: now,
          detail: riskDetail,
        });
      }
      if (rootGroup) {
        blokir.push("ROOT");
        pesan.push(POPUP_COPY.preflight.root);
        events.push({
          siswa_id: siswa.id,
          ujian_id: examIdForAudit,
          type: "ROOT_BLOKIR",
          ts: now,
          detail: riskDetail,
        });
      }
    } else if (risk.decision === "ALLOW_FLAGGED") {
      peringatan.push(POPUP_COPY.preflight.suspicious);
      events.push({
        siswa_id: siswa.id,
        ujian_id: examIdForAudit,
        type: "PERANGKAT_MENCURIGAKAN",
        ts: now,
        detail: riskDetail,
      });
    }
  }
  if (body.user_ca) {
    if (wantRootOrCaBlock(mode)) {
      blokir.push("CA_USER");
      pesan.push(POPUP_COPY.preflight.ca);
      events.push({ siswa_id: siswa.id, type: "USER_CA_BLOKIR", ts: now });
    } else {
      // LONGGAR: no block and no audit event, so use a warning that does not
      // claim the incident was recorded (the PLAN 18.1 `ca` copy says it is).
      peringatan.push(POPUP_COPY.preflight.caWarning);
    }
  } else if (body.ca_check_failed) {
    // The device could not be examined (audit #76). Never treat that as "clean":
    // it does not block the exam (the student may be innocent), but the teacher
    // gets a visible marker so a wave of failures cannot go unnoticed.
    peringatan.push(
      "Pemeriksaan sertifikat tidak bisa dijalankan di HP ini. Kejadian ini dicatat pengawas.",
    );
      events.push({
        siswa_id: siswa.id,
        ujian_id: examIdForAudit,
        type: "PREFLIGHT_TAK_LENGKAP",
        ts: now,
        detail: { bagian: "CA" },
      });
  }
  if (!body.signature_valid) {
    blokir.push("SIGNATURE");
    pesan.push(POPUP_COPY.preflight.signature);
    events.push({
      siswa_id: siswa.id,
      ujian_id: examIdForAudit,
      type: "SIGNATURE_BLOKIR",
      ts: now,
      detail: { reason: "APK_TIDAK_ASLI" },
    });
  }
  // Split-screen / floating window can never be clean. The client may report the
  // mode through `window_state` (new clients) or the legacy `multi_window` flag;
  // write the audit event only once when both are set.
  const windowBlocked = body.window_state === "SPLIT" || body.window_state === "FLOATING";
  if (body.multi_window || windowBlocked) {
    blokir.push("MULTI_WINDOW");
    pesan.push(POPUP_COPY.preflight.multiWindow);
    events.push({
      siswa_id: siswa.id,
      ujian_id: examIdForAudit,
      type: "MULTI_WINDOW",
      ts: now,
      detail: windowBlocked ? { via: body.window_state, stage: "PREFLIGHT" } : undefined,
    });
  }
  if (body.battery < BLOCK_BATTERY_BELOW) {
    blokir.push("BATTERY");
    pesan.push(POPUP_COPY.preflight.battery);
  } else if (body.battery < settings.min_battery_to_start) {
    peringatan.push(POPUP_COPY.lowBattery(Math.round(body.battery)));
  }
  if (Math.abs(body.clock_offset) > CLOCK_TAMPER_THRESHOLD_SEC) {
    peringatan.push("Jam perangkatmu tidak sesuai dengan server. Timer tetap mengikuti server.");
    events.push({
      siswa_id: siswa.id,
      ujian_id: examIdForAudit,
      type: "CLOCK_TAMPER",
      ts: now,
      detail: { offset_sec: Math.round(body.clock_offset), stage: "PREFLIGHT" },
    });
  }
  await writeEvents(c.env.DB, events);
  const lolos = blokir.length === 0;
  // Claim only checks this flag (N1). A clean run writes/refreshes the pass;
  // any blocker clears it so the next claim asks for a fresh device check.
  if (lolos) {
    await recordPreflightPass(c.env.DB, siswa.id, body.device_fp, now);
  } else {
    await clearPreflightPass(c.env.DB, siswa.id);
  }
  const data: PreflightData = {
    lolos,
    blokir,
    peringatan,
    pesan,
  };
  return c.json({ ok: true, data, server_time: now });
});

/**
 * Validates a token BEFORE the device check runs (owner decision 24 Dec 2026).
 *
 * Without this the app used to run the whole device inspection for whatever six
 * characters a student typed, so a typo produced device-check events (and cost a
 * full inspection) before "token not found" appeared. This endpoint answers the
 * three questions the student must get right first: does the token exist, is it
 * this student's, and is its exam still open. It never reserves the token and
 * never starts a session.
 */
appRoutes.post("/exam/token/check", async (c) => {
  const body = await parseBody(c, tokenLookupSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  if (!appTrafficAllowed(`token-check:${siswa.id}`, 0)) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  const tokenRow = await first<TokenDbRow>(
    c.env.DB,
    "SELECT id, ujian_id, siswa_id, token_hmac, token_plain_enc, used_at, created_at FROM token WHERE token_hmac = ?",
    await tokenHmac(body.token, c.env.TOKEN_PEPPER),
  );
  // A typo stays a typo: no audit row per keystroke, only a clear message.
  if (!tokenRow) {
    throw new WorkerError(
      "TOKEN_SALAH",
      "Token tidak ditemukan. Periksa kembali kartu tokenmu.",
      404,
    );
  }
  const exam = await getUjianRow(c.env.DB, tokenRow.ujian_id);
  const rejectToken = async (
    message: string,
    reason: string,
  ): Promise<never> => {
    await writeEvent(c.env.DB, {
      siswa_id: siswa.id,
      ujian_id: tokenRow.ujian_id,
      type: "CLAIM_GAGAL",
      ts: now,
      detail: { reason, stage: "TOKEN_CHECK" },
    });
    throw new WorkerError("TOKEN_SALAH", message, 409);
  };
  if (tokenRow.siswa_id !== siswa.id) {
    // Owner decision 24 Dec 2026: log the exam id, so Aktivitas shows WHICH exam
    // the student tried. Only the exam NAME is returned, never whose token it is.
    await rejectToken("Token ini bukan milik akunmu. Gunakan token di kartumu.", "TOKEN_BUKAN_MILIK");
  }
  if (exam && exam.status !== "AKTIF") {
    await rejectToken("Ujian untuk token ini sudah ditutup.", "UJIAN_TIDAK_AKTIF");
  }
  if (exam && (Date.parse(now) < Date.parse(exam.window_start) || Date.parse(now) > Date.parse(exam.window_end))) {
    await rejectToken("Ujian untuk token ini belum dibuka atau sudah ditutup.", "DI_LUAR_JADWAL");
  }
  if (exam && !parseNumberArray(exam.kelas_ids).includes(siswa.kelas_id)) {
    await rejectToken("Token ini bukan untuk kelasmu. Hubungi pengawas.", "KELAS_TIDAK_SESUAI");
  }
  const data: TokenCheckData = {
    ujian_id: tokenRow.ujian_id,
    ujian_judul: exam?.judul ?? "",
    sudah_terpakai: tokenRow.used_at !== null,
  };
  return c.json({ ok: true, data, server_time: now });
});

appRoutes.post("/exam/claim", async (c) => {
  const body = await parseBody(c, claimSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  const ip = clientIp(c);
  const claimBucket = await assertClaimAllowed(c.env.DB, c.env.SESSION_SECRET, ip, siswa.id);
  const settings = await loadSettings(c.env.DB);
  // N1: a client that skips the preflight screen must not be able to claim.
  // Checked before token validation; resume/unlock/heartbeat stay ungated.
  // The pass is device-bound and single-use (owner policy, 5 Des 2026).
  if (!(await hasPreflightPass(c.env.DB, siswa.id, body.device_fp, now))) {
    throw new WorkerError("PEMERIKSAAN_PERANGKAT_DIPERLUKAN", undefined, 409);
  }
  // The window mode is reported alongside the claim: an exam must never start
  // while the screen is split or the app floats. Clearing the pass forces the
  // student back through a fresh device check instead of reusing this one.
  if (body.window_state !== undefined && body.window_state !== "SAFE") {
    await clearPreflightPass(c.env.DB, siswa.id);
    await writeEvent(c.env.DB, {
      siswa_id: siswa.id,
      type: "MULTI_WINDOW",
      ts: now,
      detail: { via: body.window_state, stage: "CLAIM" },
    });
    throw new WorkerError(
      "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
      body.window_state === "SPLIT"
        ? POPUP_COPY.preflight.multiWindow
        : POPUP_COPY.windowGuard.floating,
      409,
    );
  }

  async function reject(
    code: "TOKEN_SALAH" | "TOKEN_SUDAH_DIPAKAI" | "DI_LUAR_JADWAL" | "SESI_DIPAKAI_PERANGKAT_LAIN",
    message: string | undefined,
    reason: string,
    ujianId: number | null,
  ): Promise<never> {
    await recordClaimFailure(c.env.DB, claimBucket, "token", now);
    await writeEvent(c.env.DB, {
      siswa_id: siswa.id,
      ujian_id: ujianId,
      type: "CLAIM_GAGAL",
      ts: now,
      detail: { reason },
    });
    throw new WorkerError(code, message);
  }

  const hmac = await tokenHmac(body.token, c.env.TOKEN_PEPPER);
  const tokenRow = await first<TokenDbRow>(
    c.env.DB,
    "SELECT id, ujian_id, siswa_id, token_hmac, token_plain_enc, used_at, created_at FROM token WHERE token_hmac = ?",
    hmac,
  );
  if (!tokenRow) {
    return reject(
      "TOKEN_SALAH",
      "Token tidak ditemukan. Periksa kembali kartu tokenmu.",
      "TOKEN_TIDAK_DITEMUKAN",
      null,
    );
  }
  if (tokenRow.siswa_id !== siswa.id) {
    return reject(
      "TOKEN_SALAH",
      "Token ini bukan milik akunmu. Gunakan token yang tertera di kartu tokenmu.",
      "TOKEN_BUKAN_MILIK",
      tokenRow.ujian_id,
    );
  }
  const existingSesi = await first<{ id: string }>(
    c.env.DB,
    "SELECT id FROM sesi_ujian WHERE token_id = ? LIMIT 1",
    tokenRow.id,
  );
  if (tokenRow.used_at) {
    if (existingSesi) {
      return reject(
        "TOKEN_SUDAH_DIPAKAI",
        "Token ini sudah pernah digunakan.",
        "TOKEN_SUDAH_DIPAKAI",
        tokenRow.ujian_id,
      );
    }
    // A previous claim reserved the token but crashed before inserting the
    // session (the two writes are deliberately not one atomic batch). Repair only
    // a *stale* reservation: clearing a fresh one could steal another request's
    // in-flight claim and leave the final row with a session but `used_at = NULL`.
    const staleBefore = new Date(Date.parse(now) - CLAIM_RESERVATION_STALE_MS).toISOString();
    const repair = await c.env.DB.prepare(
      `UPDATE token SET used_at = NULL
       WHERE id = ? AND used_at = ? AND used_at <= ?
         AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE token_id = token.id)`,
    )
      .bind(tokenRow.id, tokenRow.used_at, staleBefore)
      .run();
    if ((repair.meta.changes ?? 0) === 0) {
      return reject(
        "TOKEN_SUDAH_DIPAKAI",
        "Token ini sedang diproses. Tunggu sebentar lalu coba lagi.",
        "TOKEN_SEDANG_DIPROSES",
        tokenRow.ujian_id,
      );
    }
    tokenRow.used_at = null;
  }
  const exam = await getUjianRow(c.env.DB, tokenRow.ujian_id);
  if (!exam) {
    return reject("TOKEN_SALAH", undefined, "UJIAN_TIDAK_DITEMUKAN", tokenRow.ujian_id);
  }
  if (exam.status !== "AKTIF") {
    await releaseTokenClaim(c.env.DB, tokenRow.id, now);
    return reject(
      "DI_LUAR_JADWAL",
      "Ujian belum dibuka atau sudah ditutup.",
      "UJIAN_TIDAK_AKTIF",
      exam.id,
    );
  }
  if (Date.parse(now) < Date.parse(exam.window_start) || Date.parse(now) > Date.parse(exam.window_end)) {
    await releaseTokenClaim(c.env.DB, tokenRow.id, now);
    return reject(
      "DI_LUAR_JADWAL",
      "Ujian belum dibuka atau sudah ditutup.",
      "DI_LUAR_JADWAL",
      exam.id,
    );
  }
  if (!parseNumberArray(exam.kelas_ids).includes(siswa.kelas_id)) {
    // The teacher picked the wrong class in the exam form; the student did
    // nothing wrong, so the token must stay usable after the exam is fixed.
    await releaseTokenClaim(c.env.DB, tokenRow.id, now);
    return reject(
      "TOKEN_SALAH",
      "Token ini bukan untuk kelasmu. Hubungi pengawas.",
      "KELAS_TIDAK_SESUAI",
      exam.id,
    );
  }
  if (siswa.last_device_fp && siswa.last_device_fp !== body.device_fp) {
    await releaseTokenClaim(c.env.DB, tokenRow.id, now);
    return reject(
      "SESI_DIPAKAI_PERANGKAT_LAIN",
      "Perangkat tidak cocok dengan sesi login.",
      "DEVICE_TIDAK_COCOK",
      exam.id,
    );
  }
  // One student can only run one exam at a time. Without this, overlapping exam
  // schedules could create two active sessions, duplicate the attendance record
  // and confuse the monitor/berita acara (owner decision 9 Dec 2026).
  const otherActive = await first<{ ujian_id: number }>(
    c.env.DB,
    `SELECT ujian_id FROM sesi_ujian
     WHERE siswa_id = ? AND ujian_id != ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')
     LIMIT 1`,
    siswa.id,
    exam.id,
  );
  if (otherActive) {
    throw new WorkerError(
      "SESIBERJALAN_DI_PERANGKAT_LAIN",
      "Kamu masih punya ujian lain yang sedang berjalan. Selesaikan dulu ujian itu sebelum memulai ujian ini.",
      409,
    );
  }

  // Hardware key attestation (owner decision 19 Dec 2026): a fresh key in the
  // device's TEE/StrongBox signs this exact claim. Any missing/invalid proof is
  // a hard block, including phones without a Google-rooted hardware keystore.
  const integrity = await verifyRequestAttestation(c.env, {
    siswaId: siswa.id,
    purpose: "CLAIM",
    subject: body.token,
    clientPublicKey: body.client_ecdh_pub,
    deviceFp: body.device_fp,
    chain: body.attestation_chain,
    signature: body.attestation_signature,
    nonce: body.attestation_nonce,
  });
  if (!integrity.ok) {
    // Owner decision 24 Dec 2026: a phone that cannot prove its hardware
    // identity loses the exam, but the token is not the student's mistake, so it
    // is released again (the reservation was only taken to keep two claims apart).
    await releaseTokenClaim(c.env.DB, tokenRow.id, now);
    await writeEvent(c.env.DB, {
      siswa_id: siswa.id,
      ujian_id: exam.id,
      type: "INTEGRITAS_BLOKIR",
      ts: now,
      detail: { reason: integrity.reason, stage: "CLAIM" },
    });
    if (integrity.code === "INTEGRITAS_PERANGKAT_GAGAL") {
      await recordClaimFailure(c.env.DB, claimBucket, "integrity", now);
    }
    throw new WorkerError(
      integrity.code,
      integrity.message,
      integrity.code === "INTEGRITAS_TIDAK_TERSEDIA" ? 503 : 403,
    );
  }

  // Every student stops at the same wall clock: the exam window close. The
  // start time only decides how much of that window they still have.
  const endsAt = exam.window_end;
  const envelope = await buildClaimEnvelope(
    c.env,
    exam,
    tokenRow.id,
    body.client_ecdh_pub,
    now,
  );
  const sesiId = crypto.randomUUID();
  // Compare-and-swap on `used_at` so two parallel claim requests cannot both
  // create a session for the same token (the pre-check above is not atomic).
  const claimUpdate = await c.env.DB.prepare(
    "UPDATE token SET used_at = ? WHERE id = ? AND used_at IS NULL",
  )
    .bind(now, tokenRow.id)
    .run();
  if ((claimUpdate.meta.changes ?? 0) === 0) {
    return reject(
      "TOKEN_SUDAH_DIPAKAI",
      "Token ini sudah pernah digunakan.",
      "TOKEN_SUDAH_DIPAKAI",
      exam.id,
    );
  }
  // Single-use pass: consume it only after the token reservation succeeded. If
  // it cannot be consumed (another claim already used it, it expired, or it is
  // bound to another device) the token must be released again, otherwise the
  // student would be left with a consumed token and no session.
  if (!(await consumePreflightPass(c.env.DB, siswa.id, body.device_fp, now))) {
    await c.env.DB.prepare(
      `UPDATE token SET used_at = NULL
       WHERE id = ? AND used_at = ?
         AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE token_id = token.id)`,
    )
      .bind(tokenRow.id, now)
      .run();
    throw new WorkerError("PEMERIKSAAN_PERANGKAT_DIPERLUKAN", undefined, 409);
  }
  // Undo the reservation so the student can retry instead of being left with a
  // consumed token but no session. The NOT EXISTS guard keeps a concurrent
  // successful claim's token row intact.
  const releaseClaimToken = async (): Promise<void> => {
    await c.env.DB.prepare(
      `UPDATE token SET used_at = NULL
       WHERE id = ? AND used_at = ?
         AND NOT EXISTS (SELECT 1 FROM sesi_ujian WHERE token_id = token.id)`,
    )
      .bind(tokenRow.id, now)
      .run();
  };
  // Atomic guard (audit 13 Dec 2026): the pre-check above is advisory only. The
  // INSERT succeeds only while the exam is still AKTIF and the student has no
  // other active session, so a parallel claim or an exam cancellation between
  // the checks and this write cannot create an orphaned/running session. The
  // partial unique index `idx_sesi_siswa_aktif` (migration 0010) is the last
  // backstop if two claims still interleave.
  let inserted = false;
  try {
    const insert = await c.env.DB.prepare(
      `INSERT INTO sesi_ujian
        (id, token_id, siswa_id, ujian_id, device_fp, started_at, ends_at, status,
         exit_forced_count, extra_time_sec, last_beat_at, submitted_detected, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, 'BERJALAN', 0, 0, ?, 0, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM sesi_ujian
          WHERE siswa_id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')
       )
         AND EXISTS (
           SELECT 1 FROM ujian
            WHERE id = ? AND status = 'AKTIF'
              AND judul = ? AND mapel = ? AND kelas_ids = ?
              AND link_ciphertext = ? AND link_wrapped_dek = ?
              AND link_iv = ? AND link_tag = ?
              AND window_start = ? AND window_end = ?
         )`,
    )
      .bind(
        sesiId,
        tokenRow.id,
        siswa.id,
        exam.id,
        body.device_fp,
        now,
        endsAt,
        now,
        now,
        siswa.id,
        exam.id,
        exam.judul,
        exam.mapel,
        exam.kelas_ids,
        exam.link_ciphertext,
        exam.link_wrapped_dek,
        exam.link_iv,
        exam.link_tag,
        exam.window_start,
        exam.window_end,
      )
      .run();
    inserted = (insert.meta.changes ?? 0) > 0;
  } catch (error) {
    await releaseClaimToken();
    if (isUniqueConstraintError(error)) {
      throw new WorkerError(
        "SESIBERJALAN_DI_PERANGKAT_LAIN",
        "Kamu masih punya ujian lain yang sedang berjalan. Selesaikan dulu ujian itu sebelum memulai ujian ini.",
        409,
      );
    }
    throw error;
  }
  if (!inserted) {
    await releaseClaimToken();
    const otherActive = await first<{ ujian_id: number }>(
      c.env.DB,
      `SELECT ujian_id FROM sesi_ujian
        WHERE siswa_id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')
        LIMIT 1`,
      siswa.id,
    );
    if (otherActive) {
      throw new WorkerError(
        "SESIBERJALAN_DI_PERANGKAT_LAIN",
        "Kamu masih punya ujian lain yang sedang berjalan. Selesaikan dulu ujian itu sebelum memulai ujian ini.",
        409,
      );
    }
    const latestExam = await getUjianRow(c.env.DB, exam.id);
    if (!latestExam || latestExam.status !== "AKTIF") {
      // The exam was cancelled/closed between the checks and the insert.
      return reject(
        "DI_LUAR_JADWAL",
        "Ujian belum dibuka atau sudah ditutup.",
        "UJIAN_TIDAK_AKTIF",
        exam.id,
      );
    }
    // The exam details/schedule changed while this claim was in flight; the
    // INSERT guard refused to attach a session to the stale snapshot. A fresh
    // attempt will read the new exam row and use the new link/schedule.
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Ujian diubah saat kamu memulai. Tekan Saya siap sekali lagi.",
      409,
    );
  }
  await writeEvent(c.env.DB, {
    sesi_id: sesiId,
    siswa_id: siswa.id,
    ujian_id: exam.id,
    type: "CLAIM_SUCCESS",
    ts: now,
    detail: { token_id: tokenRow.id, integrity: integrity.securityLevel },
  });

  const data: ClaimData = {
    sesi_id: sesiId,
    token_id: tokenRow.id,
    ujian: {
      id: exam.id,
      judul: exam.judul,
      mapel: exam.mapel,
      window_start: exam.window_start,
      window_end: exam.window_end,
    },
    started_at: now,
    ends_at: endsAt,
    server_ecdh_pub: envelope.server_ecdh_pub,
    server_sig: envelope.server_sig,
    ciphertext: envelope.ciphertext,
    iv: envelope.iv,
    tag: envelope.tag,
    iat: envelope.iat,
    heartbeat_sec: settings.heartbeat_sec,
    offline_tolerance_sec: settings.offline_tolerance_sec,
    grace_submit_sec: settings.grace_submit_sec,
    max_exit_forced: settings.max_exit_forced,
  };
  return c.json({ ok: true, data, server_time: now });
});

appRoutes.post("/exam/resume", async (c) => {
  const body = await parseBody(c, resumeSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  // Each resume writes one event (N2/BE-01); cap it like the other write paths.
  if (!appTrafficAllowed(`resume:${siswa.id}`, 0)) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  const settings = await loadSettings(c.env.DB);
  const row = await loadOwnedSesi(c.env.DB, body.sesi_id, siswa.id);
  if (row.device_fp !== body.device_fp) {
    throw new WorkerError(
      "SESI_DIPAKAI_PERANGKAT_LAIN",
      "Perangkat tidak cocok dengan sesi ujian.",
      401,
    );
  }
  const fresh = await expireSesiIfNeeded(c.env.DB, row, now);
  if (fresh.status === "TERKUNCI") {
    throw new WorkerError("TERKUNCI", undefined, 423);
  }
  if (!isActiveSesiStatus(fresh.status)) {
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian sudah berakhir.", 409);
  }
  const exam = await getUjianRow(c.env.DB, fresh.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  const resumeIntegrity = await verifyRequestAttestation(c.env, {
    siswaId: siswa.id,
    purpose: "RESUME",
    subject: fresh.id,
    clientPublicKey: body.client_ecdh_pub,
    deviceFp: body.device_fp,
    chain: body.attestation_chain,
    signature: body.attestation_signature,
    nonce: body.attestation_nonce,
  });
  if (!resumeIntegrity.ok) {
    await writeEvent(c.env.DB, {
      sesi_id: fresh.id,
      siswa_id: siswa.id,
      ujian_id: fresh.ujian_id,
      type: "INTEGRITAS_BLOKIR",
      ts: now,
      detail: { reason: resumeIntegrity.reason, stage: "RESUME" },
    });
    throw new WorkerError(
      resumeIntegrity.code,
      resumeIntegrity.message,
      resumeIntegrity.code === "INTEGRITAS_TIDAK_TERSEDIA" ? 503 : 403,
    );
  }
  const envelope = await buildClaimEnvelope(
    c.env,
    exam,
    fresh.token_id,
    body.client_ecdh_pub,
    now,
  );
  await writeEvent(c.env.DB, {
    sesi_id: fresh.id,
    siswa_id: siswa.id,
    ujian_id: fresh.ujian_id,
    type: "RETURN_KE_APLIKASI",
    ts: now,
    detail: { via: "RESUME", integrity: resumeIntegrity.securityLevel },
  });
  const data: ClaimData = {
    sesi_id: fresh.id,
    token_id: fresh.token_id,
    ujian: {
      id: exam.id,
      judul: exam.judul,
      mapel: exam.mapel,
      window_start: exam.window_start,
      window_end: exam.window_end,
    },
    started_at: fresh.started_at,
    ends_at: fresh.ends_at,
    server_ecdh_pub: envelope.server_ecdh_pub,
    server_sig: envelope.server_sig,
    ciphertext: envelope.ciphertext,
    iv: envelope.iv,
    tag: envelope.tag,
    iat: envelope.iat,
    heartbeat_sec: settings.heartbeat_sec,
    offline_tolerance_sec: settings.offline_tolerance_sec,
    grace_submit_sec: settings.grace_submit_sec,
    max_exit_forced: settings.max_exit_forced,
  };
  return c.json({ ok: true, data, server_time: now });
});

interface EventApplyResult {
  exitForcedCount: number;
  locked: boolean;
}

/** Fields the client may attach to each event type. Keeps event_log auditable. */
const ALLOWED_DETAIL_FIELDS: Partial<Record<ClientEventType, readonly string[]>> = {
  // `via` distinguishes the 5 s background rule from an instant screen unpin,
  // so the teacher can tell how the student left the exam (DECISIONS 30 Nov).
  EXIT_FORCED: ["duration_ms", "via"],
  // `via` tells the server (and the teacher) whether the student used real
  // split-screen (immediate lock, owner policy) or a floating app (strike).
  MULTI_WINDOW: ["via", "duration_ms"],
  RETURN_KE_APLIKASI: ["duration_ms"],
  CLOCK_TAMPER: ["offset_sec"],
  OFFLINE_SELESAI: ["duration_sec"],
  GRACE_SUBMIT_OFFLINE: ["duration_sec", "grace_sec"],
  KIOSK_PINNED: ["whitelisted", "via"],
  KIOSK_NOT_SUPPORTED: ["whitelisted", "via"],
  KIOSK_EXIT_ATTEMPT: ["via"],
};

const MAX_DETAIL_LENGTH = 512;

/**
 * Sanitises client-supplied event detail: unknown keys are dropped, numbers must
 * be finite, strings are truncated, and the serialised payload is capped so a
 * modified client cannot flood the audit log.
 */
function sanitizeEventDetail(
  type: ClientEventType,
  detail: Record<string, unknown> | undefined,
): Record<string, unknown> | null {
  if (!detail) {
    return null;
  }
  const allowed = ALLOWED_DETAIL_FIELDS[type];
  if (!allowed) {
    return null;
  }
  const clean: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = detail[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = Math.round(value);
    } else if (typeof value === "boolean") {
      clean[key] = value;
    } else if (typeof value === "string") {
      clean[key] = value.slice(0, 64);
    }
  }
  if (Object.keys(clean).length === 0) {
    return null;
  }
  if (JSON.stringify(clean).length > MAX_DETAIL_LENGTH) {
    return null;
  }
  return clean;
}

async function applyClientEvents(
  c: Context<AppEnv>,
  sesi: SesiRow,
  events: IncomingEvent[],
  now: string,
  options: { countExit: boolean },
): Promise<EventApplyResult> {
  const auditEvents: AuditEvent[] = events.map((event) => ({
    sesi_id: sesi.id,
    siswa_id: sesi.siswa_id,
    ujian_id: sesi.ujian_id,
    type: event.type as EventType,
    ts: now,
    detail: sanitizeEventDetail(event.type, event.detail),
    client_event_id: event.id ?? null,
  }));
  const inserted = await writeClientEvents(c.env.DB, auditEvents);
  let exitCount = 0;
  let splitLock = false;
  if (options.countExit) {
    for (let index = 0; index < events.length; index += 1) {
      // A duplicate (retried) event was ignored by the unique index; it must not
      // raise the strike counter a second time.
      if (!inserted[index]) {
        continue;
      }
      const event = events[index];
      if (!event) {
        continue;
      }
      if (event.type === "MULTI_WINDOW" && event.detail?.via === "SPLIT") {
        // Real split-screen locks the session at once; it is NOT a strike, so a
        // single event must never be counted twice (owner policy, 5 Des 2026).
        splitLock = true;
      } else if (event.type === "EXIT_FORCED" || event.type === "MULTI_WINDOW") {
        // Floating apps, and legacy APKs that do not send `via`, keep the old
        // 3-strike behaviour.
        exitCount += 1;
      }
    }
  }
  if (exitCount > 0) {
    const settings = await loadSettings(c.env.DB);
    const updated = await c.env.DB.prepare(
      // CAS on the running statuses so a concurrent finish/expiry is never
      // resurrected by a counter update.
      `UPDATE sesi_ujian SET exit_forced_count = MIN(exit_forced_count + ?, ?)
       WHERE id = ? AND status IN ('BERJALAN', 'TERPUTUS', 'TERKUNCI')`,
    )
      .bind(exitCount, settings.max_exit_forced, sesi.id)
      .run();
    if ((updated.meta.changes ?? 0) > 0) {
      const counted = await first<{ exit_forced_count: number }>(
        c.env.DB,
        "SELECT exit_forced_count FROM sesi_ujian WHERE id = ?",
        sesi.id,
      );
      const newCount = counted?.exit_forced_count ?? sesi.exit_forced_count + exitCount;
      if (newCount >= settings.max_exit_forced) {
        await lockSesiIfActive(c.env.DB, sesi, now, { exit_forced_count: newCount });
      }
    }
  }
  if (splitLock) {
    await lockSesiIfActive(c.env.DB, sesi, now, { reason: "MULTI_WINDOW_SPLIT" });
  }
  if (exitCount === 0 && !splitLock) {
    return { exitForcedCount: sesi.exit_forced_count, locked: sesi.status === "TERKUNCI" };
  }
  // Read back the authoritative row: another request may have finished or locked
  // the session while the events above were written.
  const current = await getSesi(c.env.DB, sesi.id);
  return {
    exitForcedCount: current?.exit_forced_count ?? sesi.exit_forced_count,
    locked: current ? current.status === "TERKUNCI" : sesi.status === "TERKUNCI",
  };
}

function heartbeatPayload(sesi: SesiRow, legacyEcho = false): HeartbeatData {
  return {
    sesi_id: sesi.id,
    status: sesi.status,
    ends_at: sesi.ends_at,
    extra_time_sec: sesi.extra_time_sec,
    exit_forced_count: sesi.exit_forced_count,
    // Legacy APK <= v16 reads this for its summary only; it never decides status.
    submitted_detected: legacyEcho || sesi.submitted_detected === 1,
    finished_at: sesi.finished_at,
  };
}

/**
 * Writes an offline flush that arrives after the session was finalised. Only
 * accepted inside the offline-tolerance window plus a minute; older batches are
 * dropped so a modified client cannot keep writing audit rows for a dead session
 * indefinitely. Returns how many events were accepted (0 = dropped).
 */
async function persistLateClientEvents(
  c: Context<AppEnv>,
  sesi: SesiRow,
  events: IncomingEvent[],
  now: string,
): Promise<number> {
  if (events.length === 0) {
    return 0;
  }
  const settings = await loadSettings(c.env.DB);
  const finishedMs = Date.parse(sesi.finished_at ?? sesi.ends_at);
  const deadlineMs = finishedMs + (settings.offline_tolerance_sec + 60) * 1000;
  if (!Number.isFinite(deadlineMs) || Date.parse(now) > deadlineMs) {
    return 0;
  }
  // Offline flushes can arrive after the session ended. They still go through
  // the same whitelist as live events: a modified client must not be able to
  // write arbitrary detail into the append-only audit log during this window.
  await writeClientEvents(
    c.env.DB,
    events.map((event) => ({
      sesi_id: sesi.id,
      siswa_id: sesi.siswa_id,
      ujian_id: sesi.ujian_id,
      type: event.type as EventType,
      ts: now,
      detail: sanitizeEventDetail(event.type, event.detail),
      client_event_id: event.id ?? null,
    })),
  );
  return events.length;
}

/**
 * Forwards heartbeat/event bookkeeping onto a session that is still running,
 * using a compare-and-swap on the active statuses. Returns the authoritative row:
 * when another request finalised the session first, the row is re-read so the
 * response never resurrects or overwrites SELESAI/WAKTU_HABIS/DIBATALKAN/TERKUNCI.
 */
async function commitActiveSession(
  db: D1Database,
  sesi: SesiRow,
  now: string,
  nextStatus: SesiStatus,
  exitForcedCount: number,
): Promise<SesiRow> {
  const updated = await db
    .prepare(
      `UPDATE sesi_ujian SET last_beat_at = ?, status = ?
       WHERE id = ? AND status IN ('BERJALAN', 'TERPUTUS')`,
    )
    .bind(now, nextStatus, sesi.id)
    .run();
  if ((updated.meta.changes ?? 0) > 0) {
    return {
      ...sesi,
      last_beat_at: now,
      status: nextStatus,
      exit_forced_count: exitForcedCount,
    };
  }
  return (await getSesi(db, sesi.id)) ?? sesi;
}

appRoutes.post("/heartbeat", async (c) => {
  const body = await parseBody(c, heartbeatSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  const settings = await loadSettings(c.env.DB);
  const row = await loadOwnedSesi(c.env.DB, body.sesi_id, siswa.id);
  const fresh = await expireSesiIfNeeded(c.env.DB, row, now);
  const events: IncomingEvent[] = [...(body.events ?? [])];
  // Echo only: legacy APK <= v16 shows this on its summary. It is never stored
  // and never decides whether the session is finished.
  const legacyEcho = body.submitted_detected === true;
  // Abuse guard (audit N2/K4): answer normally but skip every write once a
  // session floods the endpoints, so the free D1 write quota cannot be
  // exhausted. `dropped_events` tells the client to keep its queue.
  if (!appTrafficAllowed(`sesi:${fresh.id}`, events.length)) {
    return c.json({
      ok: true,
      data: { ...heartbeatPayload(fresh, legacyEcho), dropped_events: events.length },
      server_time: now,
    });
  }
  if (!isActiveSesiStatus(fresh.status)) {
    const late = body.events ?? [];
    const accepted = await persistLateClientEvents(c, fresh, late, now);
    return c.json({
      ok: true,
      data: {
        ...heartbeatPayload(fresh, legacyEcho),
        ...(accepted === 0 && late.length > 0 ? { dropped_events: late.length } : {}),
      },
      server_time: now,
    });
  }

  // Owner policy: a split-screen window locks the session immediately, even if
  // the client did not send a MULTI_WINDOW event in this batch. The events are
  // still audited, without raising the strike counter (the session is locked).
  if (body.window_state === "SPLIT") {
    await lockSesiIfActive(c.env.DB, fresh, now, { reason: "MULTI_WINDOW_SPLIT" });
    await persistLateClientEvents(c, fresh, events, now);
    const current = (await getSesi(c.env.DB, fresh.id)) ?? fresh;
    return c.json({ ok: true, data: heartbeatPayload(current, legacyEcho), server_time: now });
  }

  // Second layer: an idle heartbeat repeating within 20 seconds cannot add any
  // information, so skip its single UPDATE. Beats that carry events always
  // continue (they hold audit data).
  const sinceLastBeat = fresh.last_beat_at ? Date.parse(now) - Date.parse(fresh.last_beat_at) : -1;
  if (events.length === 0 && sinceLastBeat >= 0 && sinceLastBeat < 20_000) {
    return c.json({ ok: true, data: heartbeatPayload(fresh, legacyEcho), server_time: now });
  }

  const extraAudit: AuditEvent[] = [];
  const clientOffset = (Date.parse(body.client_time) - Date.parse(now)) / 1000;
  if (Math.abs(clientOffset) > CLOCK_TAMPER_THRESHOLD_SEC) {
    const lastTamper = await first<{ ts: string }>(
      c.env.DB,
      "SELECT ts FROM event_log WHERE sesi_id = ? AND type = 'CLOCK_TAMPER' ORDER BY ts DESC LIMIT 1",
      fresh.id,
    );
    const throttled =
      lastTamper &&
      Date.parse(now) - Date.parse(lastTamper.ts) < CLOCK_TAMPER_LOG_INTERVAL_SEC * 1000;
    if (!throttled) {
      extraAudit.push({
        sesi_id: fresh.id,
        siswa_id: siswa.id,
        ujian_id: fresh.ujian_id,
        type: "CLOCK_TAMPER",
        ts: now,
        detail: { offset_sec: Math.round(clientOffset), stage: "HEARTBEAT" },
      });
    }
  }
  if (
    fresh.last_beat_at &&
    Date.parse(now) - Date.parse(fresh.last_beat_at) > settings.heartbeat_sec * 3 * 1000
  ) {
    extraAudit.push({
      sesi_id: fresh.id,
      siswa_id: siswa.id,
      ujian_id: fresh.ujian_id,
      type: "HEARTBEAT_MISS",
      ts: now,
      detail: {
        gap_sec: Math.round((Date.parse(now) - Date.parse(fresh.last_beat_at)) / 1000),
      },
    });
  }
  if (extraAudit.length > 0) {
    await writeEvents(c.env.DB, extraAudit);
  }
  const applied = await applyClientEvents(c, fresh, events, now, { countExit: true });
  if (applied.locked) {
    // A lock (MULTI_WINDOW SPLIT / third strike) is terminal: never write the
    // beat on top of it. Re-read because a concurrent finish may own the row.
    const current =
      (await getSesi(c.env.DB, fresh.id)) ?? {
        ...fresh,
        status: "TERKUNCI" as SesiStatus,
        exit_forced_count: applied.exitForcedCount,
      };
    return c.json({ ok: true, data: heartbeatPayload(current, legacyEcho), server_time: now });
  }
  const updated = await commitActiveSession(
    c.env.DB,
    fresh,
    now,
    // TERPUTUS is a derived monitor status, never a stored one, so the stored
    // status here is always BERJALAN.
    fresh.status,
    applied.exitForcedCount,
  );
  return c.json({ ok: true, data: heartbeatPayload(updated, legacyEcho), server_time: now });
});

appRoutes.post("/event", async (c) => {
  const body = await parseBody(c, flushEventSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  const row = await loadOwnedSesi(c.env.DB, body.sesi_id, siswa.id);
  const fresh = await expireSesiIfNeeded(c.env.DB, row, now);
  // Echo only for legacy APK <= v16; never stored or used as a decision.
  const legacyEcho = body.submitted_detected === true;
  // Same abuse guard as the heartbeat (audit N2/K4). An offline flush sends at
  // most 50 events, so real traffic stays far below the cap. Rejected events are
  // counted in `dropped_events` so the client keeps them queued.
  if (!appTrafficAllowed(`sesi:${fresh.id}`, body.events.length)) {
    return c.json({
      ok: true,
      data: { ...heartbeatPayload(fresh, legacyEcho), dropped_events: body.events.length },
      server_time: now,
    });
  }
  if (!isActiveSesiStatus(fresh.status)) {
    const accepted = await persistLateClientEvents(c, fresh, body.events, now);
    return c.json({
      ok: true,
      data: {
        ...heartbeatPayload(fresh, legacyEcho),
        ...(accepted === 0 ? { dropped_events: body.events.length } : {}),
      },
      server_time: now,
    });
  }
  const applied = await applyClientEvents(c, fresh, body.events, now, { countExit: true });
  if (applied.locked) {
    const current =
      (await getSesi(c.env.DB, fresh.id)) ?? {
        ...fresh,
        status: "TERKUNCI" as SesiStatus,
        exit_forced_count: applied.exitForcedCount,
      };
    return c.json({ ok: true, data: heartbeatPayload(current, legacyEcho), server_time: now });
  }
  const updated = await commitActiveSession(
    c.env.DB,
    fresh,
    now,
    fresh.status,
    applied.exitForcedCount,
  );
  return c.json({ ok: true, data: heartbeatPayload(updated, legacyEcho), server_time: now });
});

appRoutes.post("/exam/finish", async (c) => {
  const body = await parseBody(c, finishSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  const row = await loadOwnedSesi(c.env.DB, body.sesi_id, siswa.id);
  // Expire first so a finish arriving after ends_at records WAKTU_HABIS.
  let fresh = await expireSesiIfNeeded(c.env.DB, row, now);
  if (body.mode === "AUTO") {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Mode selesai otomatis tidak didukung lagi. Perbarui aplikasi UjianKu, lalu tekan tombol Selesai untuk mengakhiri ujian.",
      409,
    );
  }
  // Only MANUAL reaches this point. The flag is echoed for legacy APK <= v16
  // summaries only; it is never written or used to decide the outcome.
  const legacyEcho = body.submitted_detected === true || fresh.submitted_detected === 1;
  // Owner policy: a split-screen window locks the session instead of finishing
  // it, and a floating app is refused.
  if (isActiveSesiStatus(fresh.status)) {
    if (body.window_state === "SPLIT") {
      const locked = await lockSesiIfActive(c.env.DB, fresh, now, {
        reason: "MULTI_WINDOW_SPLIT",
      });
      if (locked) {
        throw new WorkerError("TERKUNCI", undefined, 423);
      }
      // A concurrent request already finalised the session: fall through to the
      // idempotent branch below.
      fresh = (await getSesi(c.env.DB, fresh.id)) ?? fresh;
    } else if (body.window_state === "FLOATING") {
      throw new WorkerError("VALIDASI_GAGAL", POPUP_COPY.windowGuard.finishBlocked, 409);
    }
  }
  if (fresh.status === "SELESAI" || fresh.status === "WAKTU_HABIS" || fresh.status === "DIBATALKAN") {
    const data: FinishData = {
      sesi_id: fresh.id,
      status: fresh.status,
      finished_at: fresh.finished_at ?? now,
      finish_mode: fresh.finish_mode ?? (fresh.status === "WAKTU_HABIS" ? "EXPIRED" : "MANUAL"),
      submitted_detected: legacyEcho || fresh.submitted_detected === 1,
    };
    return c.json({ ok: true, data, server_time: now });
  }
  if (fresh.status === "TERKUNCI") {
    throw new WorkerError("TERKUNCI", undefined, 423);
  }
  // CAS on the running statuses: if a heartbeat/expiry locked the session in the
  // meantime, that outcome wins and this request must not overwrite it. The
  // legacy submitted_detected column is deliberately not written.
  const committed = await c.env.DB.prepare(
    `UPDATE sesi_ujian SET status = 'SELESAI', finished_at = ?, finish_mode = 'MANUAL'
     WHERE id = ? AND status IN ('BERJALAN', 'TERPUTUS')`,
  )
    .bind(now, fresh.id)
    .run();
  if ((committed.meta.changes ?? 0) === 0) {
    const current = (await getSesi(c.env.DB, fresh.id)) ?? fresh;
    if (current.status === "TERKUNCI") {
      throw new WorkerError("TERKUNCI", undefined, 423);
    }
    // Another request finished it first: return the same payload a retry would
    // get, without writing a second audit event.
    const data: FinishData = {
      sesi_id: current.id,
      status: current.status,
      finished_at: current.finished_at ?? now,
      finish_mode:
        current.finish_mode ?? (current.status === "WAKTU_HABIS" ? "EXPIRED" : "MANUAL"),
      submitted_detected: legacyEcho || current.submitted_detected === 1,
    };
    return c.json({ ok: true, data, server_time: now });
  }
  await writeEvent(c.env.DB, {
    sesi_id: fresh.id,
    siswa_id: siswa.id,
    ujian_id: fresh.ujian_id,
    type: "SELESAI_MANUAL",
    ts: now,
    detail: { submitted_detected: legacyEcho },
  });
  const data: FinishData = {
    sesi_id: fresh.id,
    status: "SELESAI",
    finished_at: now,
    finish_mode: "MANUAL",
    submitted_detected: legacyEcho,
  };
  return c.json({ ok: true, data, server_time: now });
});

appRoutes.post("/exam/unlock", async (c) => {
  const body = await parseBody(c, unlockSchema);
  const siswa = c.get("siswa");
  const now = nowIso();
  const claimBucket = await assertClaimAllowed(
    c.env.DB,
    c.env.SESSION_SECRET,
    clientIp(c),
    siswa.id,
  );
  const tokenHash = await tokenHmac(body.backup_token, c.env.TOKEN_PEPPER);
  const backup = await first<BackupTokenRow>(
    c.env.DB,
    `SELECT tc.id, tc.sesi_id, tc.token_hmac, tc.used_at, tc.created_at,
            su.siswa_id, su.device_fp, su.status AS sesi_status, su.ujian_id
     FROM token_cadangan tc
     JOIN sesi_ujian su ON su.id = tc.sesi_id
     WHERE tc.token_hmac = ?`,
    tokenHash,
  );
  if (!backup || backup.siswa_id !== siswa.id) {
    await recordClaimFailure(c.env.DB, claimBucket, "backup-token", now);
    await writeEvent(c.env.DB, {
      siswa_id: siswa.id,
      // When the token belongs to another student, attaching the victim's
      // session/exam id here would stamp CLAIM_GAGAL onto the victim's monitor
      // row (audit S-08). Only the attacker's own account is referenced.
      sesi_id: null,
      ujian_id: null,
      type: "CLAIM_GAGAL",
      ts: now,
      detail: { reason: "BACKUP_TOKEN_SALAH" },
    });
    throw new WorkerError(
      "TOKEN_SALAH",
      backup
        ? "Token cadangan ini bukan milik akunmu. Minta token cadangan kepada pengawas."
        : "Token cadangan tidak ditemukan. Periksa kembali.",
      400,
    );
  }
  if (backup.used_at) {
    throw new WorkerError("TOKEN_SUDAH_DIPAKAI", "Token cadangan sudah pernah digunakan.", 409);
  }
  if (backup.device_fp !== body.device_fp) {
    throw new WorkerError(
      "SESI_DIPAKAI_PERANGKAT_LAIN",
      "Perangkat tidak cocok dengan sesi ujian.",
      401,
    );
  }
  if (body.sesi_id && body.sesi_id !== backup.sesi_id) {
    throw new WorkerError("VALIDASI_GAGAL", "Token cadangan bukan untuk sesi ini.", 400);
  }
  const row = await getSesi(c.env.DB, backup.sesi_id);
  if (!row) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const fresh = await expireSesiIfNeeded(c.env.DB, row, now);
  if (!isActiveSesiStatus(fresh.status)) {
    throw new WorkerError("DI_LUAR_JADWAL", "Waktu ujian sudah berakhir.", 409);
  }
  if (fresh.status !== "TERKUNCI") {
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian tidak sedang terkunci.", 409);
  }
  const consumed = await c.env.DB.prepare(
    "UPDATE token_cadangan SET used_at = ? WHERE id = ? AND used_at IS NULL",
  )
    .bind(now, backup.id)
    .run();
  if ((consumed.meta.changes ?? 0) === 0) {
    throw new WorkerError("TOKEN_SUDAH_DIPAKAI", "Token cadangan sudah pernah digunakan.", 409);
  }
  const unlocked = await c.env.DB.prepare(
    "UPDATE sesi_ujian SET status = 'BERJALAN', exit_forced_count = 0, last_beat_at = ? WHERE id = ? AND status = 'TERKUNCI'",
  )
    .bind(now, fresh.id)
    .run();
  if ((unlocked.meta.changes ?? 0) === 0) {
    // Put the backup token back if the session stopped being locked between the
    // read above and this write.
    await c.env.DB.prepare("UPDATE token_cadangan SET used_at = NULL WHERE id = ?")
      .bind(backup.id)
      .run();
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian tidak sedang terkunci.", 409);
  }
  await writeEvent(c.env.DB, {
    sesi_id: fresh.id,
    siswa_id: siswa.id,
    ujian_id: fresh.ujian_id,
    type: "BACKUP_DIGUNAKAN",
    ts: now,
    detail: { backup_token_id: backup.id },
  });
  const data: UnlockData = {
    sesi_id: fresh.id,
    status: "BERJALAN",
    ends_at: fresh.ends_at,
    exit_forced_count: 0,
  };
  return c.json({ ok: true, data, server_time: now });
});

interface RiwayatRow {
  sesi_id: string;
  ujian_id: number;
  ujian_judul: string;
  mapel: string;
  started_at: string;
  ends_at: string;
  finished_at: string | null;
  status: SesiStatus;
  finish_mode: RiwayatItem["finish_mode"];
  exit_forced_count: number;
}

appRoutes.get("/profile", async (c) => {
  const siswa = c.get("siswa");
  const now = nowIso();
  const profile = await getSiswaProfile(c.env.DB, siswa.id);
  if (!profile) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const rows = await allRows<RiwayatRow>(
    c.env.DB,
    `SELECT su.id AS sesi_id, su.ujian_id, u.judul AS ujian_judul, u.mapel,
            su.started_at, su.ends_at, su.finished_at, su.status, su.finish_mode,
            su.exit_forced_count
     FROM sesi_ujian su
     JOIN ujian u ON u.id = su.ujian_id
     WHERE su.siswa_id = ?
     ORDER BY su.started_at DESC
     LIMIT 20`,
    siswa.id,
  );
  const active = await getActiveSesi(c.env.DB, siswa.id);
  let activeInfo: SesiAktifInfo | null = null;
  if (active) {
    const fresh = await expireSesiIfNeeded(c.env.DB, active, now);
    if (isActiveSesiStatus(fresh.status) && activeSessionIsUsable(active)) {
      const activeSettings = await loadSettings(c.env.DB);
      activeInfo = toSesiAktifInfo(
        { ...active, ...fresh },
        activeSettings.max_exit_forced,
      );
    }
  }
  const data: ProfileData = {
    siswa: profile,
    ujian: await getStudentExams(c.env.DB, siswa.id, profile.kelas_id, now),
    riwayat: rows,
    sesi_aktif: activeInfo,
  };
  return c.json({ ok: true, data, server_time: now });
});

export default appRoutes;
