import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  adminCreateSchema,
  adminPasswordProblem,
  buildAttestationMessage,
  buildCsv,
  canManageExam,
  clientEventSchema,
  EVENT_RETENTION_DAYS,
  examIsEditable,
  finishSchema,
  formatWibCsv,
  formatWibHuman,
  formatEventRow,
  eventsQuerySchema,
  heartbeatSchema,
  importCsvSchema,
  isoToWibInput,
  parseCsv,
  siswaCreateSchema,
  tokenSchema,
  ujianCreateSchema,
  wibInputToIso,
  type AccelStats,
  type DeviceCheckMode,
  type DeviceSignals,
  type EventRow,
} from "../../packages/shared/src";
import { evaluateDeviceRisk, wantRootOrCaBlock } from "../../worker/src/lib/scoring";
import {
  formatRemaining,
  formatWibOrDash,
  formatWibLabel,
  sessionStatusLabel,
} from "../../apps/mobile/src/lib/format";
import {
  classifyWindow,
  FLOATING_BLOCK_MS,
  FLOATING_STRIKE_MS,
} from "../../apps/mobile/src/lib/windowGuard";
import {
  attestationChainSerialHexes,
  decodeAttestationNonce,
  issueAttestationNonce,
  verifyAttestationNonce,
  verifyKeyAttestation,
} from "../../worker/src/lib/attestation";
import { parseRevokedSerials } from "../../worker/src/lib/attestation-crl";

function check(name: string, fn: () => void): void {
  fn();
  console.log(`- ${name}`);
}

function normalAccel(): AccelStats {
  return { samples: 120, distinct: 60, variance_x: 0.42, variance_y: 0.31, variance_z: 0.27 };
}

/** A clean, genuine Android phone snapshot (all checks ran, nothing suspicious). */
function genuinePhoneSignals(): DeviceSignals {
  return {
    v: 1,
    build: {
      fingerprint: "samsung/a54x/a54x:13/TP1A.220624.014/1:user/release-keys",
      android_release: "13",
      sdk_int: 33,
    },
    fingerprint_coherent: true,
    first_api_level: 31,
    first_api_level_anomaly: false,
    abis: ["arm64-v8a", "armeabi-v7a"],
    x86_abi: false,
    mixed_abi: false,
    native_bridge: { enabled: false, bridge: null },
    emulator_build: false,
    phone_type: 1,
    sim_state: 5,
    network_operator: "Telkomsel",
    has_telephony: true,
    sensor_count: 12,
    has_accelerometer: true,
    has_gyroscope: true,
    feature_sensor_desync: 0,
    gl: { vendor: "Qualcomm", renderer: "Adreno (TM) 730" },
    vm_packages: [],
    cloner_packages: [],
    root_packages: [],
    hook_packages: [],
    source_dir: "/data/user/0/com.ujianku.app",
    files_dir: "/data/user/0/com.ujianku.app/files",
    user_id: 0,
    source_dir_suspicious: false,
    files_dir_suspicious: false,
    su_paths: [],
    test_keys: false,
    rooted: false,
    xposed_class: false,
    hook_map_hits: [],
    dev_options: false,
    adb_enabled: false,
    accessibility_services: [],
    kernel_version: "Linux version 5.10.198-android13",
  };
}

function riskOf(
  signals: DeviceSignals,
  mode: DeviceCheckMode,
  accel: AccelStats | null = null,
  signatureValid = true,
): ReturnType<typeof evaluateDeviceRisk> {
  return evaluateDeviceRisk({ signals, accel, mode, signatureValid });
}

const DECISION_RANK: Record<string, number> = { ALLOW: 0, ALLOW_FLAGGED: 1, BLOCK: 2 };

check("token dinormalisasi ke huruf besar dan divalidasi", () => {
  assert.equal(tokenSchema.parse("abcdef"), "ABCDEF");
  assert.equal(tokenSchema.safeParse("ABCDE0").success, false);
});

check("kebijakan password admin: minimal 12, tolak umum & username; siswa tetap 6", () => {
  assert.match(adminPasswordProblem("Pendek!1") ?? "", /minimal 12/i);
  assert.match(adminPasswordProblem("password123456") ?? "", /terlalu umum/i);
  assert.match(adminPasswordProblem("Aa1!budi12345", "budi") ?? "", /username/i);
  assert.equal(adminPasswordProblem("GuruAwal!2026"), null);
  const baseAdmin = {
    username: "guru.baru",
    nama_display: "Guru Baru",
  };
  assert.equal(adminCreateSchema.safeParse({ ...baseAdmin, password: "rahasia123" }).success, false);
  assert.equal(
    adminCreateSchema.safeParse({ ...baseAdmin, password: "password123456" }).success,
    false,
  );
  assert.equal(
    adminCreateSchema.safeParse({ ...baseAdmin, password: "GuruAwal!2026" }).success,
    true,
  );
  const siswa = {
    username: "siswa.baru",
    nama_display: "Siswa Baru",
    kelas_id: 1,
  };
  assert.equal(siswaCreateSchema.safeParse({ ...siswa, password: "123456" }).success, true);
});

check("link form wajib https tanpa user@host, host bebas", () => {
  const exam = {
    judul: "Ujian Link",
    mapel: "Informatika",
    kelas_ids: [1],
    window_start: "2026-12-18T01:00:00.000Z",
    window_end: "2026-12-18T03:00:00.000Z",
  };
  assert.equal(
    ujianCreateSchema.safeParse({ ...exam, link_form: "https://forms.sekolah.example/u/abc" })
      .success,
    true,
  );
  assert.equal(
    ujianCreateSchema.safeParse({ ...exam, link_form: "http://example.com/form" }).success,
    false,
  );
  assert.equal(
    ujianCreateSchema.safeParse({ ...exam, link_form: "https://user@example.com/form" }).success,
    false,
  );
});

check("impor membutuhkan flag eksplisit; finish manual tidak wajib flag legacy", () => {
  const csv = { csv: "username,password,nama_display,kelas,jurusan\n" };
  assert.equal(importCsvSchema.safeParse(csv).success, true);
  assert.equal(importCsvSchema.parse({ ...csv, buat_kelas_baru: true }).buat_kelas_baru, true);
  const manual = finishSchema.parse({ sesi_id: "sesi-12345678", mode: "MANUAL" });
  assert.equal(manual.submitted_detected, undefined);
  assert.equal(
    heartbeatSchema.safeParse({
      sesi_id: "sesi-12345678",
      client_time: "2026-12-18T01:00:00.000Z",
    }).success,
    true,
  );
});

check("retensi aktivitas 30 hari", () => {
  assert.equal(EVENT_RETENTION_DAYS, 30);
});

check("konversi WIB dua arah", () => {
  const iso = wibInputToIso("2026-12-05T07:15");
  assert.equal(iso, "2026-12-05T00:15:00.000Z");
  assert.equal(isoToWibInput(iso), "2026-12-05T07:15");
  assert.equal(formatWibHuman(iso), "5 Des 2026, 07.15");
  assert.equal(formatWibCsv(iso), "2026-12-05 07:15:00");
});

check("parser CSV menangani kutip, koma, dan CRLF", () => {
  const parsed = parseCsv('\uFEFFusername,password\r\n"a,b","-rahasia,123"\r\n');
  assert.deepEqual(parsed.rows, [
    ["username", "password"],
    ["a,b", "-rahasia,123"],
  ]);
});

check("serializer ekspor menetralkan formula, serializer impor tidak", () => {
  const exported = buildCsv(["username", "password"], [["=cmd", "-rahasia123"]]);
  assert.equal(exported.includes("'=cmd"), true);
  assert.equal(exported.includes("'-rahasia123"), true);
  const raw = buildCsv(["username", "password"], [["=cmd", "-rahasia123"]], {
    escapeFormulas: false,
  });
  assert.equal(raw.includes("'=cmd"), false);
  assert.equal(raw.includes("-rahasia123"), true);
  const roundTrip = parseCsv(raw);
  assert.deepEqual(roundTrip.rows[1], ["=cmd", "-rahasia123"]);
});

check("event klien menerima id idempotensi dan heartbeat dibatasi 50", () => {
  const event = clientEventSchema.parse({ id: "12345678-abcd", type: "EXIT_FORCED" });
  assert.equal(event.id, "12345678-abcd");
  const events = Array.from({ length: 51 }, () => ({ type: "EXIT_FORCED" as const }));
  const parsed = heartbeatSchema.safeParse({
    sesi_id: "sesi-12345678",
    events,
    client_time: new Date().toISOString(),
  });
  assert.equal(parsed.success, false);
});

check("format mobile", () => {
  assert.equal(formatRemaining(0), "00:00");
  assert.equal(formatRemaining(65), "01:05");
  assert.equal(formatRemaining(3661), "1:01:01");
  assert.equal(formatWibOrDash(null), "-");
  assert.equal(formatWibLabel("2026-12-05T00:15:00.000Z"), "5 Des 2026, 07.15 WIB");
  assert.equal(sessionStatusLabel("WAKTU_HABIS"), "Waktu habis");
});

check("format detail aktivitas: JSON server menjadi kalimat Indonesia", () => {
  const row = (type: EventRow["type"], detail: Record<string, unknown> | null): EventRow => ({
    id: 1,
    sesi_id: null,
    siswa_id: null,
    ujian_id: null,
    ts: "2026-12-16T00:00:00.000Z",
    type,
    detail: detail === null ? null : JSON.stringify(detail),
    siswa_nama: null,
    kelas_nama: null,
    ujian_judul: null,
  });
  assert.equal(
    formatEventRow(row("PERANGKAT_MENCURIGAKAN", { skor: 63, flags: ["vm_package", "dev_options"] })),
    "Skor 63: Aplikasi virtual Android terpasang, Opsi pengembang aktif",
  );
  assert.equal(
    formatEventRow(row("MULTI_WINDOW", { via: "SPLIT", stage: "CLAIM" })),
    "layar terbagi · saat mulai ujian",
  );
  assert.equal(
    formatEventRow(row("TERKUNCI", { exit_forced_count: 3 })),
    "Batas keluar paksa tercapai (3×)",
  );
  assert.equal(
    formatEventRow(row("ADMIN_ACTION", { action: "UBAH_JADWAL_UJIAN", geser_ends_at: 300_000 })),
    "Jadwal ujian digeser: +5 menit",
  );
  assert.equal(
    formatEventRow(row("ADMIN_ACTION", { action: "BUAT_JURUSAN", nama: "TKJ", kode: "TKJ" })),
    "Jurusan dibuat: TKJ · TKJ",
  );
  assert.equal(
    formatEventRow(row("ADMIN_ACTION", { action: "BUAT_SISWA", username: "budi" })),
    "Siswa dibuat: budi",
  );
  assert.equal(
    formatEventRow(row("ADMIN_ACTION", { action: "RESET_PASSWORD_SISWA", username: "budi" })),
    "Password siswa direset: budi",
  );
  assert.equal(
    formatEventRow(row("SELESAI_MANUAL", { submitted_detected: false })),
    "Jawaban belum terdeteksi",
  );
  assert.equal(formatEventRow(row("CLOCK_TAMPER", { offset_sec: 95, stage: "HEARTBEAT" })), "95 dtk · selama ujian");
});

check("tanggal query dinormalkan ke UTC sebelum dibandingkan", () => {
  const parsed = eventsQuerySchema.parse({
    from: "2026-12-17T00:00:00+07:00",
    until: "2026-12-17T23:59:59+07:00",
  });
  assert.equal(parsed.from, "2026-12-16T17:00:00.000Z");
  assert.equal(parsed.until, "2026-12-17T16:59:59.000Z");
  assert.equal(eventsQuerySchema.safeParse({ from: "bukan-tanggal" }).success, false);
});

check("hak kelola ujian mengikuti seluruh kelas sasaran yang masih ditugaskan", () => {
  const owner = { id: 1, role: "OWNER" as const, kelas_ids: [] as number[] };
  const guru = { id: 5, role: "ADMIN" as const, kelas_ids: [2, 3] };
  assert.equal(canManageExam(owner, { created_by: 9, kelas_ids: [2, 4] }), true);
  assert.equal(canManageExam(guru, { created_by: 5, kelas_ids: [2, 3] }), true);
  assert.equal(canManageExam(guru, { created_by: 5, kelas_ids: [3] }), true);
  assert.equal(canManageExam(guru, { created_by: 1, kelas_ids: [2, 3] }), false);
  assert.equal(canManageExam(guru, { created_by: 5, kelas_ids: [2, 4] }), false);
  assert.equal(canManageExam(guru, { created_by: 5, kelas_ids: [] }), false);
  assert.equal(
    canManageExam({ id: 5, role: "ADMIN", kelas_ids: [] }, { created_by: 5, kelas_ids: [2] }),
    false,
  );
});

check("ubah ujian hanya untuk DRAF; ujian yang sudah diaktifkan terkunci", () => {
  // Owner decision 23 Dec 2026: editing an active exam mid-session would disturb
  // students (changed form link or shifted close time), so only the draft state
  // is editable. Driving the admin form and the server guard both read this.
  assert.equal(examIsEditable("DRAF"), true);
  assert.equal(examIsEditable("AKTIF"), false);
  assert.equal(examIsEditable("SELESAI"), false);
  assert.equal(examIsEditable("DIBATALKAN"), false);
});


check("classifier layar: SPLIT, FLOATING, SAFE, exempt, app tidak aktif", () => {
  const noCall = { inCall: false, lastCallAt: 0 };
  const safe = { multiWindow: false, pip: false, focused: true, resumed: true, ...noCall };
  const split = { multiWindow: true, pip: false, focused: true, resumed: true, ...noCall };
  const pip = { multiWindow: false, pip: true, focused: true, resumed: true, ...noCall };
  const floating = { multiWindow: false, pip: false, focused: false, resumed: true, ...noCall };
  // An incoming call takes the focus, but it is never treated as cheating.
  const call = { multiWindow: false, pip: false, focused: false, resumed: true, inCall: true, lastCallAt: 1 };
  assert.equal(classifyWindow(safe, { appActive: true, exempt: false }), "SAFE");
  assert.equal(classifyWindow(split, { appActive: true, exempt: false }), "SPLIT");
  // Picture-in-picture counts as a split screen: the exam lost the full screen.
  assert.equal(classifyWindow(pip, { appActive: true, exempt: false }), "SPLIT");
  assert.equal(classifyWindow(floating, { appActive: true, exempt: false }), "FLOATING");
  // A sanctioned prompt/detour must never become a floating strike.
  assert.equal(classifyWindow(floating, { appActive: true, exempt: true }), "SAFE");
  assert.equal(classifyWindow(call, { appActive: true, exempt: false }), "SAFE");
  // An app that is not active has no visible exam screen to guard.
  assert.equal(classifyWindow(floating, { appActive: false, exempt: false }), "SAFE");
  // A window that was never resumed (e.g. mid-transition) is not floating.
  assert.equal(
    classifyWindow({ ...floating, resumed: false }, { appActive: true, exempt: false }),
    "SAFE",
  );
  assert.equal(FLOATING_BLOCK_MS, 1200);
  assert.equal(FLOATING_STRIKE_MS, 10_000);
});

check("skor perangkat: HP asli bersih -> ALLOW (skor < 15)", () => {
  const result = riskOf(genuinePhoneSignals(), "SEIMBANG", normalAccel());
  assert.equal(result.hardBlock, false);
  assert.equal(result.decision, "ALLOW");
  assert.ok(result.score < 15, `skor ${result.score} harus < 15`);
  assert.deepEqual(result.flags, []);
});

check("skor perangkat: tablet WiFi jujur tidak diblokir", () => {
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    phone_type: 0,
    sim_state: 1,
    network_operator: "",
    has_telephony: false,
  };
  const result = riskOf(signals, "SEIMBANG", normalAccel());
  assert.equal(result.hardBlock, false);
  assert.notEqual(result.decision, "BLOCK");
});

check("skor perangkat: AVD x86 diblokir di semua mode", () => {
  const signals: DeviceSignals = {
    v: 1,
    build: { android_release: "13" },
    abis: ["x86_64"],
    x86_abi: true,
    build_hits: ["goldfish"],
    fingerprint_coherent: false,
  };
  for (const mode of ["LONGGAR", "SEIMBANG", "KETAT"] as const) {
    const result = riskOf(signals, mode);
    assert.equal(result.decision, "BLOCK", `mode ${mode} harus BLOCK`);
    assert.ok(result.flags.includes("x86_abi"), "flag x86_abi harus ada");
  }
});

check("skor perangkat: VMOS (VM + root + Xposed) diblokir", () => {
  const signals: DeviceSignals = {
    v: 1,
    build: { android_release: "13" },
    vm_packages: ["com.vmos.pro"],
    root_packages: ["com.topjohnwu.magisk"],
    xposed_class: true,
  };
  const result = riskOf(signals, "SEIMBANG");
  assert.equal(result.decision, "BLOCK");
  assert.equal(result.hardBlock, true);
  assert.ok(result.flags.includes("vm_package"), "flag vm_package harus ada");
});

check("skor perangkat: cloner + direktori mencurigakan diblokir", () => {
  const signals: DeviceSignals = {
    v: 1,
    cloner_packages: ["com.clone.app"],
    source_dir_suspicious: true,
  };
  const result = riskOf(signals, "SEIMBANG");
  assert.equal(result.decision, "BLOCK");
  assert.ok(result.flags.includes("cloner_package"), "flag cloner_package harus ada");
});

check("skor perangkat: bukti lemah hanya ditandai, tidak diblokir", () => {
  // No telephony/SIM setting here is weak context only: dev options + ADB + no SIM.
  const signals: DeviceSignals = {
    v: 1,
    dev_options: true,
    adb_enabled: true,
    sim_state: 1,
  };
  for (const mode of ["LONGGAR", "SEIMBANG", "KETAT"] as const) {
    const result = riskOf(signals, mode);
    assert.equal(result.hardBlock, false);
    assert.notEqual(result.decision, "BLOCK", `mode ${mode} tidak boleh BLOCK`);
  }
});

check("skor perangkat: root diblokir di SEIMBANG, hanya ditandai di LONGGAR", () => {
  const signals: DeviceSignals = {
    v: 1,
    su_paths: ["/system/xbin/su"],
    build: { android_release: "13" },
  };
  const seimbang = riskOf(signals, "SEIMBANG");
  assert.equal(seimbang.decision, "BLOCK");
  assert.equal(seimbang.hardBlock, true);
  assert.ok(seimbang.flags.includes("su_binary"), "flag su_binary harus ada");
  const longgar = riskOf(signals, "LONGGAR");
  assert.equal(longgar.hardBlock, false);
  assert.equal(longgar.decision, "ALLOW_FLAGGED");
});

check("skor perangkat: snapshot tanpa sinyal tidak pernah BLOCK", () => {
  // `v` is the protocol version, not evidence: every optional signal is absent.
  const result = riskOf({ v: 1 }, "SEIMBANG");
  assert.equal(result.hardBlock, false);
  assert.notEqual(result.decision, "BLOCK");
  assert.deepEqual(result.flags, []);
});

check("skor perangkat: signature tidak valid selalu hard-block", () => {
  const result = riskOf(genuinePhoneSignals(), "LONGGAR", normalAccel(), false);
  assert.equal(result.hardBlock, true);
  assert.equal(result.decision, "BLOCK");
});

check("skor perangkat: ambang KETAT >= SEIMBANG >= LONGGAR", () => {
  const signals: DeviceSignals = {
    v: 1,
    fingerprint_coherent: false,
    qemu_files: ["/system/lib/libqemu.so"],
  };
  const longgar = riskOf(signals, "LONGGAR");
  const seimbang = riskOf(signals, "SEIMBANG");
  const ketat = riskOf(signals, "KETAT");
  assert.equal(longgar.score, seimbang.score);
  assert.equal(seimbang.score, ketat.score);
  assert.ok(
    (DECISION_RANK[ketat.decision] ?? 0) >= (DECISION_RANK[seimbang.decision] ?? 0),
    "KETAT harus sama atau lebih ketat dari SEIMBANG",
  );
  assert.ok(
    (DECISION_RANK[seimbang.decision] ?? 0) >= (DECISION_RANK[longgar.decision] ?? 0),
    "SEIMBANG harus sama atau lebih ketat dari LONGGAR",
  );
  assert.equal(longgar.decision, "ALLOW_FLAGGED");
  assert.equal(seimbang.decision, "ALLOW_FLAGGED");
  assert.equal(ketat.decision, "BLOCK");
});

check("skor perangkat: Virtual Master (Android 9 di kernel android15) diblokir", () => {
  // Reproduction of the owner's Virtual Master test on 9 Dec 2026: the container
  // claims Android 9 while sharing the host's Android 15 kernel, spoofs the
  // fingerprint and does not forward several sensors.
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "google/marlin/marlin:9/PQ3A.190801.002/1:user/release-keys",
      android_release: "9",
      sdk_int: 28,
    },
    fingerprint_coherent: false,
    has_accelerometer: false,
    feature_sensor_desync: 2,
    kernel_version: "Linux version 6.6.30-android15-g6b55ce738535-4k (eng.android)",
  };
  const seimbang = riskOf(signals, "SEIMBANG");
  assert.equal(seimbang.decision, "BLOCK", "container harus diblokir di SEIMBANG");
  assert.ok(seimbang.flags.includes("kernel_mismatch"), "flag kernel_mismatch harus ada");
  // LONGGAR stays lenient for score-based blocks: allowed but flagged.
  const longgar = riskOf(signals, "LONGGAR");
  assert.equal(longgar.decision, "ALLOW_FLAGGED");
});

check("skor perangkat: Android lama dengan kernel aslinya tidak diblokir", () => {
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "samsung/j2corelte/j2corelte:9/PPR1.180610.011/1:user/release-keys",
      android_release: "9",
      sdk_int: 28,
    },
    first_api_level: 23,
    kernel_version: "Linux version 4.9.186-perf",
  };
  const result = riskOf(signals, "SEIMBANG", normalAccel());
  assert.equal(result.decision, "ALLOW");
  assert.equal(
    result.flags.includes("kernel_mismatch"),
    false,
    "Android 9 + kernel 4.9 adalah kombinasi asli",
  );
});

check("skor perangkat: kombinasi container tanpa kernel tetap diblokir", () => {
  // Reproduction of the 9 Dec 2026 Virtual Master retest: the container hid the
  // host kernel/root/package, so the only evidence was this triplet at score 19.
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    fingerprint_coherent: false,
    feature_sensor_desync: 2,
    has_accelerometer: false,
    kernel_version: null,
  };
  const seimbang = riskOf(signals, "SEIMBANG");
  assert.equal(seimbang.hardBlock, true, "triplet container harus hard-block");
  assert.equal(seimbang.decision, "BLOCK");
  const ketat = riskOf(signals, "KETAT");
  assert.equal(ketat.decision, "BLOCK");
  const longgar = riskOf(signals, "LONGGAR");
  assert.equal(longgar.hardBlock, false, "LONGGAR tetap longgar");
  assert.notEqual(longgar.decision, "BLOCK", "LONGGAR tidak boleh memblokir triplet ini");
});

check("skor perangkat: VMOS+ Android 7 (Build disamarkan) diblokir via properti sistem", () => {
  // Reproduction of the owner's VMOS+ Android 7.1.2 retest on 11 Dec 2026: the
  // guest spoofs the Java Build class coherently, hides root and shares the host's
  // sensors, but the native property store still exposes a different identity.
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "OnePlus/OnePlus5T/OnePlus5T:7.1.2/N2G47H/20191015:user/release-keys",
      model: "OnePlus A5010",
      manufacturer: "OnePlus",
      brand: "oneplus",
      device: "OnePlus5T",
      product: "OnePlus5T",
      android_release: "7.1.2",
      sdk_int: 25,
    },
    fingerprint_coherent: true,
    kernel_version: "Linux version 4.9.112-perf+ (build.20191015.144423)",
    platform: {
      model: "vivo Y75A",
      manufacturer: "vivo",
      brand: "vivo",
      device: "PD1718",
      product: "PD1718",
      fingerprint: "vivo/PD1718/PD1718:7.1.2/N2G47H/20191015:user/release-keys",
      sdk_int: 25,
      release: "7.1.2",
    },
  };
  const ketat = riskOf(signals, "KETAT");
  assert.ok(ketat.flags.includes("platform_prop_mismatch"), "flag platform_prop_mismatch harus ada");
  assert.equal(ketat.hardBlock, true, "spoof properti sistem harus hard-block");
  assert.equal(ketat.decision, "BLOCK");
  assert.equal(
    riskOf(signals, "LONGGAR").decision,
    "BLOCK",
    "bukti spoof yang jelas diblokir di semua mode",
  );
});

check("skor perangkat: properti khas VM/container memblokir", () => {
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    vm_prop_hits: ["ro.vmos.version"],
  };
  const result = riskOf(signals, "SEIMBANG");
  assert.ok(result.flags.includes("vm_prop_hit"), "flag vm_prop_hit harus ada");
  assert.equal(result.hardBlock, true, "properti khas VM harus hard-block");
  assert.equal(result.decision, "BLOCK");
});

check("skor perangkat: properti sistem yang cocok tidak diblokir", () => {
  const fingerprint = "samsung/a54x/a54x:13/TP1A.220624.014/1:user/release-keys";
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint,
      model: "SM-A546E",
      manufacturer: "samsung",
      brand: "samsung",
      device: "a54x",
      product: "a54x",
      android_release: "13",
      sdk_int: 33,
    },
    platform: {
      model: "SM-A546E",
      manufacturer: "samsung",
      brand: "samsung",
      device: "a54x",
      product: "a54x",
      fingerprint,
      sdk_int: 33,
      release: "13",
      system_fingerprint: fingerprint,
    },
  };
  const result = riskOf(signals, "SEIMBANG", normalAccel());
  assert.equal(
    result.flags.includes("platform_prop_mismatch"),
    false,
    "nilai Build dan properti sistem yang sama tidak boleh ditandai",
  );
  assert.notEqual(result.decision, "BLOCK", "HP asli dengan properti cocok tidak diblokir");
});

check("skor perangkat: Android 7 + kernel 4.9 hanya ditandai, bukan diblokir", () => {
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "OnePlus/OnePlus5T/OnePlus5T:7.1.2/N2G47H/20191015:user/release-keys",
      android_release: "7.1.2",
      sdk_int: 25,
    },
    kernel_version: "Linux version 4.9.112-perf+",
  };
  const ketat = riskOf(signals, "KETAT");
  assert.ok(
    ketat.flags.includes("kernel_vintage_mismatch"),
    "flag kernel_vintage_mismatch harus ada",
  );
  assert.equal(ketat.decision, "ALLOW_FLAGGED", "bukti kernel saja hanya menandai di KETAT");
});

check("skor perangkat: VMOS+ Android 7 v13 (kernel vintage + sensor desync) diblokir", () => {
  // Reproduction of the 11 Dec 2026 APK v13 retest: the guest also spoofed its
  // getprop values (no platform_prop_mismatch), but still leaked the host kernel
  // 4.9.112 with a feature/sensor desync (score 30, ALLOW_FLAGGED before the
  // combination hard-block was added).
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "OnePlus/OnePlus5T/OnePlus5T:7.1.2/N2G47H/20191015:user/release-keys",
      android_release: "7.1.2",
      sdk_int: 25,
    },
    fingerprint_coherent: true,
    feature_sensor_desync: 2,
    kernel_version: "Linux version 4.9.112-perf+",
    os_version: "4.9.112-perf+",
  };
  const ketat = riskOf(signals, "KETAT");
  assert.ok(ketat.flags.includes("kernel_vintage_mismatch"), "flag kernel_vintage_mismatch harus ada");
  assert.ok(ketat.flags.includes("feature_sensor_desync"), "flag sensor desync harus ada");
  assert.equal(ketat.hardBlock, true, "kombinasi kernel vintage + sensor desync harus hard-block");
  assert.equal(ketat.decision, "BLOCK");
  assert.equal(riskOf(signals, "SEIMBANG").decision, "BLOCK");
  // LONGGAR stays lenient: allowed but flagged.
  assert.notEqual(riskOf(signals, "LONGGAR").decision, "BLOCK");
});

check("skor perangkat: Android 7 dengan kernel aslinya tidak diblokir", () => {
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "samsung/j2corelte/j2corelte:7.1.2/N2G47H/1:user/release-keys",
      android_release: "7.1.2",
      sdk_int: 25,
    },
    kernel_version: "Linux version 3.18.140-perf",
  };
  const ketat = riskOf(signals, "KETAT");
  assert.equal(
    ketat.flags.includes("kernel_vintage_mismatch"),
    false,
    "kernel 3.18 pada Android 7 adalah kombinasi asli",
  );
  assert.notEqual(ketat.decision, "BLOCK");
});

check("skor perangkat: fingerprint vendor berbeda hanya ditandai", () => {
  const fingerprint = "samsung/a54x/a54x:13/TP1A.220624.014/1:user/release-keys";
  const signals: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint,
      brand: "samsung",
      device: "a54x",
      android_release: "13",
      sdk_int: 33,
    },
    platform: {
      vendor_fingerprint: "google/raven/raven:13/TQ3A.230805.001/1:user/release-keys",
    },
  };
  const ketat = riskOf(signals, "KETAT");
  assert.ok(
    ketat.flags.includes("vendor_fingerprint_mismatch"),
    "flag vendor_fingerprint_mismatch harus ada",
  );
  assert.notEqual(ketat.decision, "BLOCK", "GSI/custom ROM tidak boleh langsung diblokir");
});

check("skor perangkat: fingerprint vendor HP asli tidak ditandai", () => {
  // Redmi 13C (Android 15) in the field: the vendor fingerprint uses the Xiaomi
  // brand label while Build.BRAND is Redmi, and the codename may gain a region
  // suffix. Neither is evidence of a container.
  const xiaomi: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "Redmi/gust/gust:15/AP3A.240905.015.A2/V816.0.3.0.VGPIDXM:user/release-keys",
      brand: "Redmi",
      device: "gust",
      android_release: "15",
      sdk_int: 35,
    },
    platform: {
      system_fingerprint:
        "Xiaomi/gust_id/gust:15/AP3A.240905.015.A2/V816.0.3.0.VGPIDXM:user/release-keys",
      vendor_fingerprint:
        "Xiaomi/gust_id/gust:15/AP3A.240905.015.A2/V816.0.3.0.VGPIDXM:user/release-keys",
    },
  };
  assert.equal(
    riskOf(xiaomi, "KETAT").flags.includes("vendor_fingerprint_mismatch"),
    false,
    "alias merek Xiaomi/Redmi + akhiran region bukan bukti container",
  );

  // Samsung M51 (Android 12): the vendor fingerprint writes the product name in
  // the device slot (`m51nsxx`) while Build.DEVICE stays `m51`.
  const samsung: DeviceSignals = {
    ...genuinePhoneSignals(),
    build: {
      fingerprint: "samsung/m51nsxx/m51:12/SP1A.210812.016/M515FXXS6DXE3:user/release-keys",
      brand: "samsung",
      device: "m51",
      android_release: "12",
      sdk_int: 31,
    },
    platform: {
      vendor_fingerprint:
        "samsung/m51nsxx/m51nsxx:12/SP1A.210812.016/M515FXXS6DXE3:user/release-keys",
    },
  };
  assert.equal(
    riskOf(samsung, "KETAT").flags.includes("vendor_fingerprint_mismatch"),
    false,
    "nama produk vs codename pada fingerprint Samsung bukan bukti container",
  );
});

check("mode perangkat: root/CA diblokir kecuali LONGGAR", () => {
  assert.equal(wantRootOrCaBlock("LONGGAR"), false);
  assert.equal(wantRootOrCaBlock("SEIMBANG"), true);
  assert.equal(wantRootOrCaBlock("KETAT"), true);
});

interface AttestationFixture {
  trusted_root_pem: string;
  package_name: string;
  signing_cert_sha256: string;
  challenge: string;
  message: string;
  valid: { chain: string[]; signature: string };
  unsafe: { chain: string[]; signature: string };
}

const fixture = JSON.parse(
  fs.readFileSync(
    path.resolve(process.cwd(), "worker/scripts/fixtures/key-attestation-test.json"),
    "utf8",
  ),
) as AttestationFixture;

const attestationBase = {
  expectedPackage: fixture.package_name,
  expectedSignatureSha256: fixture.signing_cert_sha256,
  expectedChallenge: fixture.challenge,
  trustedRootPems: [fixture.trusted_root_pem],
};

check("pesan kanonik attestation cocok dengan fixture", () => {
  assert.equal(
    buildAttestationMessage({
      purpose: "CLAIM",
      nonce: fixture.challenge,
      subject: "ABC234",
      clientPublicKey: "A".repeat(87),
      deviceFp: "b".repeat(64),
    }),
    fixture.message,
  );
});

{
  const valid = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.deepEqual(valid, {
    ok: true,
    securityLevel: "TEE",
    origin: 0,
    packageName: fixture.package_name,
  });
  // Some Keystore builds omit the root from getCertificateChain; the top
  // certificate must still verify against a pinned root.
  const withoutRoot = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain.slice(0, -1),
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.equal(withoutRoot.ok, true, "rantai tanpa root eksplisit tetap lolos via root terpin");
  const missingPin = await verifyKeyAttestation({
    ...attestationBase,
    trustedRootPems: undefined,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.equal(missingPin.ok, false, "root uji sintetis bukan root Google resmi");

  const unsafeStrict = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.unsafe.chain,
    signatureBase64Url: fixture.unsafe.signature,
    message: fixture.message,
  });
  assert.deepEqual(unsafeStrict, { ok: false, reason: "INTEGRITY_PERANGKAT_TIDAK_LOLOS" });
  const unsafeLoose = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.unsafe.chain,
    signatureBase64Url: fixture.unsafe.signature,
    message: fixture.message,
    enforceDeviceState: false,
  });
  assert.equal(unsafeLoose.ok, true, "opsi uji tanpa policy boot state");

  const wrongPackage = await verifyKeyAttestation({
    ...attestationBase,
    expectedPackage: "id.smk.palsu",
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.deepEqual(wrongPackage, { ok: false, reason: "INTEGRITY_APLIKASI_TIDAK_COCOK" });
  const wrongSigningCert = await verifyKeyAttestation({
    ...attestationBase,
    expectedSignatureSha256: "00".repeat(32),
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.deepEqual(wrongSigningCert, { ok: false, reason: "INTEGRITY_APLIKASI_TIDAK_COCOK" });
  const wrongChallenge = await verifyKeyAttestation({
    ...attestationBase,
    expectedChallenge: "tantangan-lain",
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.deepEqual(wrongChallenge, { ok: false, reason: "INTEGRITY_TANTANGAN_TIDAK_COCOK" });
  const tampered = [...fixture.valid.chain];
  const firstCert = Buffer.from(tampered[0] ?? "", "base64url");
  firstCert[firstCert.length - 5] = (firstCert[firstCert.length - 5] ?? 0) ^ 1;
  tampered[0] = firstCert.toString("base64url");
  const tamperedChain = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: tampered,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
  });
  assert.deepEqual(tamperedChain, { ok: false, reason: "INTEGRITY_RANTAI_TIDAK_VALID" });
  const wrongMessage = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: `${fixture.message}|extra`,
  });
  assert.deepEqual(wrongMessage, { ok: false, reason: "INTEGRITY_TANDA_TANGAN_TIDAK_VALID" });
  const badSignature = Buffer.from(fixture.valid.signature, "base64url");
  badSignature[badSignature.length - 2] = (badSignature[badSignature.length - 2] ?? 0) ^ 1;
  const badProof = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: badSignature.toString("base64url"),
    message: fixture.message,
  });
  assert.deepEqual(badProof, { ok: false, reason: "INTEGRITY_TANDA_TANGAN_TIDAK_VALID" });

  // CRL: anything in the revocation list is rejected, everything else passes.
  const chainSerials = attestationChainSerialHexes(fixture.valid.chain);
  assert.ok(chainSerials.length >= 2, "rantai fixture punya leaf + issuer");
  assert.ok(
    chainSerials.every((serial) => /^[0-9a-f]+$/.test(serial)),
    "serial sertifikat berformat hex",
  );
  const revokedChain = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
    revokedSerials: new Set([chainSerials[0] ?? ""]),
  });
  assert.deepEqual(revokedChain, { ok: false, reason: "INTEGRITY_SERTIFIKAT_DICABUT" });
  const cleanCrl = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
    revokedSerials: new Set(["deadbeef"]),
  });
  assert.equal(cleanCrl.ok, true, "rantai bersih tetap lolos cek CRL");
  console.log("- verifikasi key attestation: rantai, root, challenge, paket, sertifikat, boot state, tanda tangan");
}

check("CRL attestation: hanya serial REVOKED/SUSPENDED dipakai", () => {
  const revoked = parseRevokedSerials({
    entries: {
      "00AB": { status: "REVOKED", reason: "KEY_COMPROMISE" },
      c8: { status: "SUSPENDED" },
      dd: { status: "GOOD" },
      zz: { status: "REVOKED" },
    },
  });
  assert.deepEqual(revoked, ["ab", "c8"]);
  assert.throws(() => parseRevokedSerials(null), /CRL/);
  assert.throws(() => parseRevokedSerials({}), /entries/);
});

{
  // A-01: certificates at the pre-2021 RSA factory root are still trusted after
  // their validity period ends (Google's documented rule); RKP chains stay strict.
  const expired = Date.parse("2037-01-01T00:00:00.000Z");
  const legacyExpired = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
    nowMs: expired,
    legacyFactoryRootPems: [fixture.trusted_root_pem],
  });
  assert.equal(legacyExpired.ok, true, "rantai legacy tetap dipercaya meski kedaluwarsa");
  const rkpExpired = await verifyKeyAttestation({
    ...attestationBase,
    chainBase64Url: fixture.valid.chain,
    signatureBase64Url: fixture.valid.signature,
    message: fixture.message,
    nowMs: expired,
  });
  assert.deepEqual(rkpExpired, { ok: false, reason: "INTEGRITY_RANTAI_TIDAK_VALID" });
  console.log("- attestation: rantai legacy kedaluwarsa diterima, rantai RKP tetap dicek ketat");
}

{
  const secret = "test-attestation-secret-0123456789";
  const now = Date.parse("2026-12-19T00:00:00.000Z");
  const issued = await issueAttestationNonce(secret, 42, "CLAIM", now);
  // Android rejects an attestation challenge longer than 128 bytes.
  assert.ok(issued.nonce.length <= 128, "nonce attestation muat di batas 128 byte");
  assert.equal((await decodeAttestationNonce(secret, issued.nonce, 42, "CLAIM", now + 1000))?.uid, 42);
  assert.equal(await verifyAttestationNonce(secret, issued.nonce, 42, "CLAIM", now + 1000), true);
  assert.equal(await verifyAttestationNonce(secret, issued.nonce, 43, "CLAIM", now + 1000), false);
  assert.equal(await verifyAttestationNonce(secret, issued.nonce, 42, "RESUME", now + 1000), false);
  assert.equal(await verifyAttestationNonce(secret, `${issued.nonce}x`, 42, "CLAIM", now + 1000), false);
  assert.equal(
    await verifyAttestationNonce(secret, issued.nonce, 42, "CLAIM", now + 181_000),
    false,
  );
  console.log("- challenge attestation: HMAC, ikatan siswa/tujuan, kedaluwarsa");
}

console.log("LOGIC OK — skema token/CSV/WIB/event/mobile/skoring perangkat/attestation lulus.");
