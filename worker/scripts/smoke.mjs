import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ed25519 } from "@noble/curves/ed25519";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerDir = path.resolve(here, "..");
const rootDir = path.resolve(workerDir, "..");
const wranglerBin = path.join(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const base = arg("--base", "http://127.0.0.1:8787").replace(/\/+$/, "");
const ownerUser = arg("--owner-user", "owner");

// Smoke creates and deletes real rows. It must only ever run against a local
// wrangler dev server, never against a deployed Worker with real school data.
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
  console.error("test:smoke hanya boleh dijalankan terhadap server lokal (127.0.0.1/localhost).");
  process.exit(1);
}

// A password on the command line is visible in the process list and shell
// history (audit #41). The seed script already refuses it; the test scripts use
// the same rule: set SEED_OWNER_PASSWORD in the environment.
if (process.argv.includes("--owner-pass")) {
  console.error(
    "Jangan berikan password lewat argumen. Set variabel lingkungan SEED_OWNER_PASSWORD.",
  );
  process.exit(1);
}
const ownerPass = process.env.SEED_OWNER_PASSWORD ?? "";

if (!ownerPass) {
  console.error("Set variabel lingkungan SEED_OWNER_PASSWORD (password akun OWNER yang sudah di-seed).");
  process.exit(1);
}

const devVarsPath = path.join(workerDir, ".dev.vars");
if (!fs.existsSync(devVarsPath)) {
  console.error("worker/.dev.vars belum ada. Jalankan npm run gen:secrets -- --force.");
  process.exit(1);
}
const devVars = fs.readFileSync(devVarsPath, "utf8");
const signPub = devVars.match(/^SERVER_SIGN_PUB=(.+)$/m)?.[1]?.trim() ?? "";
if (!signPub) {
  console.error("SERVER_SIGN_PUB tidak ditemukan di worker/.dev.vars.");
  process.exit(1);
}

// Keep the test client's build header tied to the APK version in the repo and
// read the gate from wrangler.jsonc. A hardcoded "17" silently broke every
// /app/* call with HTTP 426 after MIN_APP_BUILD moved to 19.
const appBuildMatch = /APP_BUILD_CODE\s*=\s*(\d+)/.exec(
  fs.readFileSync(path.join(rootDir, "apps", "mobile", "app.config.ts"), "utf8"),
);
if (!appBuildMatch) {
  console.error("APP_BUILD_CODE tidak ditemukan di apps/mobile/app.config.ts.");
  process.exit(1);
}
const gateMatch = /"MIN_APP_BUILD"\s*:\s*"(\d+)"/.exec(
  fs.readFileSync(path.join(workerDir, "wrangler.jsonc"), "utf8"),
);
if (!gateMatch) {
  console.error("vars.MIN_APP_BUILD tidak ditemukan di worker/wrangler.jsonc.");
  process.exit(1);
}
const appBuild = appBuildMatch[1];
const minAppBuild = Number.parseInt(gateMatch[1], 10);
if (Number.parseInt(appBuild, 10) < minAppBuild) {
  console.error(
    `APP_BUILD_CODE=${appBuild} lebih rendah dari MIN_APP_BUILD=${minAppBuild}; smoke tidak bisa memanggil /app/*.`,
  );
  process.exit(1);
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64u = (bytes) => Buffer.from(bytes).toString("base64url");
const b64d = (value) => new Uint8Array(Buffer.from(value, "base64url"));
const concat = (...parts) => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
};

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERT GAGAL: ${message}`);
  }
}

function log(message) {
  console.log(`- ${message}`);
}

async function api(pathname, options = {}) {
  const headers = { Accept: "application/json" };
  // Use the repo's current APK build; the Worker rejects older builds on /app/*.
  headers["X-App-Build"] = options.appBuild ?? appBuild;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(`${base}${pathname}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`${pathname}: respons bukan JSON (HTTP ${response.status})`);
  }
  assert(
    payload && typeof payload.server_time === "string" && payload.server_time.length > 0,
    `${pathname}: server_time wajib ada`,
  );
  if (options.expectOk !== false) {
    assert(payload.ok === true, `${pathname}: ${payload.error?.code} ${payload.error?.message}`);
  }
  return { status: response.status, json: payload, data: payload.data };
}

const TEST_ATTESTATION_SIGNATURE = "ujianku-local-attestation-test-token-01";

/**
 * Local smoke only: the server accepts this test signature when
 * ENVIRONMENT != production and KEY_ATTESTATION_TEST_TOKEN matches .dev.vars.
 * It still verifies the signed nonce/purpose/student binding.
 */
async function attestationFor(token, purpose, subject, clientPublicKey, deviceFp) {
  const challenge = await api("/app/integrity/challenge", {
    method: "POST",
    token,
    body: { purpose },
  });
  assert(
    typeof challenge.data.nonce === "string" && challenge.data.nonce.length > 40,
    `challenge attestation ${purpose} tersedia`,
  );
  assert(
    typeof challenge.data.expires_at === "string",
    `kedaluwarsa challenge ${purpose} tersedia`,
  );
  void subject;
  void clientPublicKey;
  void deviceFp;
  return {
    attestation_chain: ["local-test-attestation-chain"],
    attestation_signature: TEST_ATTESTATION_SIGNATURE,
    attestation_nonce: challenge.data.nonce,
  };
}

async function apiText(pathname, token) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${base}${pathname}`, { headers });
  assert(response.ok, `${pathname}: HTTP ${response.status}`);
  return response.text();
}

async function apiBuffer(pathname, token) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${base}${pathname}`, { headers });
  assert(response.ok, `${pathname}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

function d1(sql) {
  const output = execFileSync(
    process.execPath,
    [wranglerBin, "d1", "execute", "ujianku-db", "--local", "--json", "--command", sql],
    { cwd: workerDir, encoding: "utf8" },
  );
  const start = output.indexOf("[");
  if (start < 0) {
    throw new Error(`Output wrangler tidak dikenali: ${output.slice(0, 120)}`);
  }
  const parsed = JSON.parse(output.slice(start));
  return parsed[0]?.results ?? [];
}

/** Runs a write statement against the local D1 (test fixtures only). */
function d1Exec(sql) {
  execFileSync(
    process.execPath,
    [wranglerBin, "d1", "execute", "ujianku-db", "--local", "--json", "--command", sql],
    { cwd: workerDir, encoding: "utf8" },
  );
}

function deviceFp(seed) {
  return createHash("sha256").update(seed).digest("hex");
}

/**
 * Raw snapshot a genuine ARM phone sends with APK v11+. Since 9 Dec 2026 the
 * server refuses `/app/preflight` without `signals`, so every preflight scenario
 * in this suite must use it (only the newest APK is supported).
 */
const CLEAN_SIGNALS = {
  v: 1,
  build: {
    fingerprint: "samsung/a54x/a54x:13/TP1A.220624.014/1:user/release-keys",
    android_release: "13",
    sdk_int: 33,
  },
  fingerprint_coherent: true,
  abis: ["arm64-v8a", "armeabi-v7a"],
  x86_abi: false,
  phone_type: 1,
  sim_state: 5,
  network_operator: "Telkomsel",
  has_telephony: true,
  sensor_count: 12,
  has_accelerometer: true,
  feature_sensor_desync: 0,
  gl: { vendor: "Qualcomm", renderer: "Adreno (TM) 730" },
  vm_packages: [],
  cloner_packages: [],
  root_packages: [],
  su_paths: [],
  test_keys: false,
  rooted: false,
  xposed_class: false,
  source_dir: "/data/app/~~clean/base.apk",
  files_dir: "/data/user/0/id.smk.ujianku/files",
  user_id: 0,
  dev_options: false,
  adb_enabled: false,
  accessibility_services: [],
  kernel_version: "Linux version 5.10.198-android13",
  // APK v13+ fields: a genuine phone's native property store agrees with Build.
  os_version: "5.10.198-android13",
  platform: {
    fingerprint: "samsung/a54x/a54x:13/TP1A.220624.014/1:user/release-keys",
    sdk_int: 33,
    release: "13",
  },
  vm_prop_hits: [],
};

const CLEAN_ACCEL = {
  samples: 120,
  distinct: 60,
  variance_x: 0.42,
  variance_y: 0.31,
  variance_z: 0.27,
};

function cleanPreflightBody(deviceFingerprint, windowState = "SAFE") {
  return {
    user_ca: false,
    multi_window: false,
    signature_valid: true,
    battery: 80,
    clock_offset: 0,
    device_fp: deviceFingerprint,
    window_state: windowState,
    signals: CLEAN_SIGNALS,
    accel: CLEAN_ACCEL,
  };
}

async function ecdhClient() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { pair, publicB64: b64u(publicKey) };
}

async function decryptEnvelope(data, pair) {
  const serverPublic = await crypto.subtle.importKey(
    "raw",
    b64d(data.server_ecdh_pub),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: serverPublic },
    pair.privateKey,
    256,
  );
  const hkdfKey = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: b64d(data.iv),
      info: enc.encode("ujianku-link-v1"),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64d(data.iv), tagLength: 128 },
    aesKey,
    concat(b64d(data.ciphertext), b64d(data.tag)),
  );
  return dec.decode(new Uint8Array(plaintext));
}

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const tokenPattern = new RegExp(`^[${alphabet}]{6}$`);
const backupPattern = new RegExp(`^[${alphabet}]{8}$`);

async function main() {
  const suffix = Date.now().toString(36).slice(-6).toUpperCase();
  const jurusanKode = `J${suffix}`;
  const kelasNama = `XI ${jurusanKode} 1`;
  const usernameA = `siswa${suffix.toLowerCase()}a`;
  const usernameB = `siswa${suffix.toLowerCase()}b`;
  const password = "rahasia123";
  const adminPassword = "GuruAwal!2026";
  const adminPasswordBaru = "GuruBaru!2026";
  const ownerPasswordBaru = "SandiBaru!2026xyz";
  const link = `https://docs.google.com/forms/d/e/smoke-${suffix}/viewform`;

  if (!process.argv.includes("--no-reset")) {
    log("Reset tabel rate limit lokal agar smoke idempoten");
    d1("DELETE FROM attempt_log");
    d1("DELETE FROM login_fail");
    d1("DELETE FROM attestation_nonce");
  }

  log("Health check");
  const health = await api("/health");
  assert(health.data.name === "UjianKu API", "health name");

  log(`Force update: APK tanpa header build / build ${minAppBuild - 1} ditolak HTTP 426`);
  for (const [label, extraHeaders] of [
    ["tanpa X-App-Build", {}],
    [`build ${minAppBuild - 1}`, { "X-App-Build": String(minAppBuild - 1) }],
  ]) {
    const blockedOld = await fetch(`${base}/app/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...extraHeaders },
      body: JSON.stringify({ username: "legacy", password: "lama", device_fp: "a".repeat(64) }),
    });
    const blockedJson = await blockedOld.json();
    assert(blockedOld.status === 426, `${label} ditolak 426`);
    assert(
      blockedJson.error?.code === "VERSI_APLIKASI_KEDALUARSA",
      `${label} memakai kode VERSI_APLIKASI_KEDALUARSA`,
    );
    assert(typeof blockedJson.server_time === "string", `${label} tetap memuat server_time`);
  }

  log("Admin login");
  const adminLogin = await api("/admin/login", {
    method: "POST",
    body: { username: ownerUser, password: ownerPass },
  });
  let adminToken = adminLogin.data.session_token;
  assert(adminToken.length > 40, "admin session token");

  log("Rate limit login admin per akun+IP tidak mengunci akun lain");
  const fakeAdmin = `tidakada.${suffix.toLowerCase()}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const failed = await api("/admin/login", {
      method: "POST",
      expectOk: false,
      body: { username: fakeAdmin, password: "salah-terus" },
    });
    assert(failed.status === 401, `login admin gagal ke-${attempt + 1} ditolak 401`);
  }
  const lockedFakeAdmin = await api("/admin/login", {
    method: "POST",
    expectOk: false,
    body: { username: fakeAdmin, password: "salah-terus" },
  });
  assert(lockedFakeAdmin.status === 429, "akun admin palsu terkunci sementara 429");
  const ownerStillWorks = await api("/admin/login", {
    method: "POST",
    body: { username: ownerUser, password: ownerPass },
  });
  adminToken = ownerStillWorks.data.session_token;

  const csvHeader = "username,password,nama_display,kelas,jurusan";
  log("Impor CSV tanpa centang menolak master baru");
  const noCreateImport = await api("/admin/siswa/import", {
    method: "POST",
    token: adminToken,
    body: {
      csv: `${csvHeader}\n${usernameA},${password},Siswa Satu,${kelasNama},${jurusanKode}\n`,
    },
  });
  assert(noCreateImport.data.berhasil === 0, "impor tanpa centang tidak membuat siswa");
  assert(noCreateImport.data.hasil[0].ok === false, "baris dengan master baru ditolak");
  assert(
    noCreateImport.data.hasil[0].pesan.includes("Buat kelas/jurusan baru"),
    "pesan penolakan menyebut centang eksplisit",
  );
  const masterAfterRejectedImport = await api("/admin/jurusan", { token: adminToken });
  assert(
    !masterAfterRejectedImport.data.some((row) => row.kode === jurusanKode),
    "jurusan tidak ikut dibuat saat centang mati",
  );

  log("Impor CSV dengan centang eksplisit (2 valid, 1 duplicate)");
  // Server policy imports exactly one row per request (audit 13 Dec 2026), so
  // the old single three-row body no longer exercises the real contract.
  const csvRows = [
    `${usernameA},${password},Siswa Satu,${kelasNama},${jurusanKode}`,
    `${usernameB},${password},Siswa Dua,${kelasNama},${jurusanKode}`,
    `${usernameA},${password},Duplikat,${kelasNama},${jurusanKode}`,
  ];
  const importResults = [];
  for (const row of csvRows) {
    importResults.push(
      await api("/admin/siswa/import", {
        method: "POST",
        token: adminToken,
        body: { csv: `${csvHeader}\n${row}\n`, buat_kelas_baru: true },
      }),
    );
  }
  const importedBerhasil = importResults.reduce((sum, row) => sum + row.data.berhasil, 0);
  const importedGagal = importResults.reduce((sum, row) => sum + row.data.gagal, 0);
  assert(importedBerhasil === 2, "import berhasil 2");
  assert(importedGagal === 1, "import gagal 1");

  const kelasRows = await api("/admin/kelas", { token: adminToken });
  const kelas = kelasRows.data.find(
    (row) => row.nama === kelasNama && row.jurusan_kode === jurusanKode,
  );
  assert(kelas, "kelas hasil import ditemukan");

  log("Rate limit login siswa per akun+IP tidak mengunci siswa lain di IP sama");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const failed = await api("/app/login", {
      method: "POST",
      expectOk: false,
      body: { username: `hantu${suffix.toLowerCase()}`, password, device_fp: deviceFp("ghost") },
    });
    assert(failed.status === 401, `login siswa gagal ke-${attempt + 1} ditolak 401`);
  }
  const lockedGhost = await api("/app/login", {
    method: "POST",
    expectOk: false,
    body: { username: `hantu${suffix.toLowerCase()}`, password, device_fp: deviceFp("ghost") },
  });
  assert(lockedGhost.status === 429, "akun siswa palsu terkunci sementara 429");

  log("Validasi jadwal ujian (durasi bukan input lagi)");
  const invalidExam = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    expectOk: false,
    body: {
      judul: "Ujian Jadwal Salah",
      mapel: "Tes",
      kelas_ids: [kelas.id],
      link_form: link,
      window_start: new Date(Date.now() + 3_600_000).toISOString(),
      window_end: new Date(Date.now() - 60_000).toISOString(),
    },
  });
  assert(invalidExam.status === 400, "jadwal tutup sebelum buka ditolak 400");
  assert(invalidExam.json.error.code === "VALIDASI_GAGAL", "kode validasi jadwal");
  for (const [label, badLink] of [
    ["http", "http://example.com/form"],
    ["kredensial tertanam", `https://user:pass@docs.google.com/forms/d/e/smoke-${suffix}/viewform`],
  ]) {
    const invalidLink = await api("/admin/ujian", {
      method: "POST",
      token: adminToken,
      expectOk: false,
      body: {
        judul: "Ujian Link Salah",
        mapel: "Tes",
        kelas_ids: [kelas.id],
        link_form: badLink,
        window_start: new Date(Date.now() + 3_600_000).toISOString(),
        window_end: new Date(Date.now() + 7_200_000).toISOString(),
      },
    });
    assert(invalidLink.status === 400, `link form ${label} ditolak 400`);
    assert(invalidLink.json.error.code === "VALIDASI_GAGAL", `kode link form ${label}`);
  }

  log("Buat dan aktifkan ujian (token dibuat otomatis)");
  const created = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    body: {
      judul: `Ujian Smoke ${suffix}`,
      mapel: "Matematika",
      kelas_ids: [kelas.id],
      link_form: link,
      window_start: new Date(Date.now() - 300_000).toISOString(),
      window_end: new Date(Date.now() + 7_200_000).toISOString(),
    },
  });
  const examId = created.data.id;
  assert(created.data.status === "DRAF", "ujian awal DRAF");
  assert(created.data.fase === "DRAF", "fase awal DRAF");
  assert(created.data.durasi_menit === undefined, "durasi_menit tidak ada di kontrak");
  assert(created.data.token_count === 0, "token belum dibuat saat DRAF");

  log("Token dibuat bertahap: batch dibatasi dan sisa dilaporkan (O-02)");
  const batchExam = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    body: {
      judul: `Ujian Batch ${suffix}`,
      mapel: "Matematika",
      kelas_ids: [kelas.id],
      link_form: link,
      window_start: new Date(Date.now() + 3_600_000).toISOString(),
      window_end: new Date(Date.now() + 7_200_000).toISOString(),
    },
  });
  const batchExamId = batchExam.data.id;
  const firstBatch = await api(`/admin/ujian/${batchExamId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: { count: 1 },
  });
  assert(firstBatch.data.dibuat === 1, "batch pertama membuat 1 token");
  assert(firstBatch.data.sisa === 1, "batch pertama melaporkan 1 token tersisa");
  const secondBatch = await api(`/admin/ujian/${batchExamId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: { count: 1 },
  });
  assert(secondBatch.data.dibuat === 1, "batch kedua membuat 1 token");
  assert(secondBatch.data.sisa === 0, "tidak ada token tersisa setelah batch kedua");
  const thirdBatch = await api(`/admin/ujian/${batchExamId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: {},
  });
  assert(thirdBatch.data.dibuat === 0, "batch berikutnya tidak menduplikasi token");
  await api(`/admin/ujian/${batchExamId}`, { method: "DELETE", token: adminToken });

  const activated = await api(`/admin/ujian/${examId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "AKTIF" },
  });
  assert(activated.data.status === "AKTIF", "ujian aktif");
  assert(activated.data.fase === "BERLANGSUNG", "fase BERLANGSUNG setelah aktif");
  assert(activated.data.token_count === 2, "token dibuat otomatis saat aktif");
  const tokenRowsAuto = await api(`/admin/ujian/${examId}/tokens`, { token: adminToken });
  assert(tokenRowsAuto.data.length === 2, "2 token tersedia setelah aktif");
  const tokenA = tokenRowsAuto.data.find((row) => row.username === usernameA);
  const tokenB = tokenRowsAuto.data.find((row) => row.username === usernameB);
  assert(tokenA && tokenPattern.test(tokenA.token), "token A format 6 karakter");
  assert(tokenB && tokenPattern.test(tokenB.token), "token B format 6 karakter");
  assert(tokenA.token !== tokenB.token, "token unik");

  log("Tombol buat token manual tidak menduplikasi token");
  const generated = await api(`/admin/ujian/${examId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: {},
  });
  assert(generated.data.dibuat === 0, "tidak ada token ganda saat siswa sudah punya token");

  log("Siswa baru di kelas mendapat token lewat tombol manual");
  const usernameC = `siswa${suffix.toLowerCase()}c`;
  const createdStudentC = await api("/admin/siswa", {
    method: "POST",
    token: adminToken,
    body: {
      username: usernameC,
      password,
      nama_display: "Siswa Tiga",
      kelas_id: kelas.id,
    },
  });
  const generatedC = await api(`/admin/ujian/${examId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: {},
  });
  assert(generatedC.data.dibuat === 1, "1 token untuk siswa baru");
  const tokenRowsC = await api(`/admin/ujian/${examId}/tokens`, { token: adminToken });
  const tokenC = tokenRowsC.data.find((row) => row.username === usernameC);
  assert(tokenC && tokenPattern.test(tokenC.token), "token siswa baru");
  await api(`/admin/siswa/${createdStudentC.data.id}`, {
    method: "DELETE",
    token: adminToken,
  });

  log("Login siswa A");
  const deviceA = deviceFp(`${usernameA}-device`);
  const deviceB = deviceFp(`${usernameB}-device`);
  const loginA = await api("/app/login", {
    method: "POST",
    body: { username: usernameA, password, device_fp: deviceA },
  });
  const studentTokenA = loginA.data.session_token;
  assert(loginA.data.siswa.username === usernameA, "profil siswa A");
  assert(loginA.data.ujian.some((exam) => exam.id === examId && exam.bisa_claim), "ujian bisa claim");

  log("Claim ditolak sebelum pemeriksaan perangkat (N1)");
  const gateClient = await ecdhClient();
  const gatedClaim = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: {
      token: "AAAAAA",
      client_ecdh_pub: gateClient.publicB64,
      device_fp: deviceA,
    },
  });
  assert(gatedClaim.status === 409, "claim tanpa preflight 409");
  assert(
    gatedClaim.json.error.code === "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
    "kode PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
  );

  log("Preflight APK lama (tanpa signals) ditolak");
  const legacyPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: {
      emulator: false,
      root: false,
      user_ca: false,
      multi_window: false,
      signature_valid: true,
      battery: 80,
      clock_offset: 0,
      device_fp: deviceA,
      window_state: "SAFE",
    },
  });
  assert(legacyPreflight.status === 409, "preflight tanpa signals ditolak 409");
  assert(
    legacyPreflight.json.error.code === "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
    "preflight tanpa signals memakai kode PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
  );

  log("Preflight bersih");
  const preflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: cleanPreflightBody(deviceA),
  });
  assert(preflight.data.lolos === true, "preflight lolos");

  log("Claim tanpa bukti attestation ditolak 403 (hard block)");
  const client = await ecdhClient();
  const withoutAttestation = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: { token: tokenA.token, client_ecdh_pub: client.publicB64, device_fp: deviceA },
  });
  assert(withoutAttestation.status === 403, "claim tanpa attestation ditolak 403");
  assert(
    withoutAttestation.json.error.code === "INTEGRITAS_PERANGKAT_GAGAL",
    "kode claim tanpa attestation",
  );
  const tokenAfterRejectedAttestation = d1(
    `SELECT used_at FROM token WHERE ujian_id = ${examId} AND siswa_id = (SELECT id FROM siswa WHERE username = '${usernameA}')`,
  );
  assert(
    tokenAfterRejectedAttestation[0]?.used_at === null,
    "token tidak terpakai saat attestation ditolak",
  );
  const blockedIntegrityEvent = await api(
    `/admin/events?type=INTEGRITAS_BLOKIR&ujian_id=${examId}&limit=5`,
    { token: adminToken },
  );
  assert(blockedIntegrityEvent.data.length >= 1, "event INTEGRITAS_BLOKIR tercatat");
  assert(
    JSON.parse(blockedIntegrityEvent.data[0].detail).reason === "INTEGRITY_DATA_KOSONG",
    "alasan INTEGRITY_DATA_KOSONG tercatat",
  );

  log("Claim + verifikasi envelope");
  const claimAttestation = await attestationFor(
    studentTokenA,
    "CLAIM",
    tokenA.token,
    client.publicB64,
    deviceA,
  );
  const claim = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenA,
    body: {
      token: tokenA.token,
      client_ecdh_pub: client.publicB64,
      device_fp: deviceA,
      ...claimAttestation,
    },
  });
  const sesiId = claim.data.sesi_id;
  const claimedLink = await decryptEnvelope(claim.data, client.pair);
  assert(claimedLink === link, "link hasil dekripsi sama");
  const signedPayload = `${claim.data.server_ecdh_pub}.${client.publicB64}.${claim.data.token_id}.${claim.data.iat}`;
  const signatureValid = ed25519.verify(
    b64d(claim.data.server_sig),
    enc.encode(signedPayload),
    b64d(signPub),
  );
  assert(signatureValid, "tanda tangan Ed25519 valid");
  const tampered = ed25519.verify(
    b64d(claim.data.server_sig),
    enc.encode(`${signedPayload}x`),
    b64d(signPub),
  );
  assert(tampered === false, "tanda tangan gagal bila payload diubah");
  assert(
    claim.data.ends_at === claim.data.ujian.window_end,
    "ends_at = jadwal tutup ujian (deadline sama untuk semua siswa)",
  );
  assert(claim.data.ujian.durasi_menit === undefined, "kontrak claim tanpa durasi_menit");
  assert(claim.data.ciphertext !== link, "ciphertext bukan plaintext");

  log("Akun siswa yang sedang ujian dilindungi");
  const siswaAList = await api(`/admin/siswa?q=${encodeURIComponent(usernameA)}`, {
    token: adminToken,
  });
  const siswaA = siswaAList.data[0];
  assert(siswaA && siswaA.username === usernameA, "siswa A ditemukan");
  const renameActive = await api(`/admin/siswa/${siswaA.id}`, {
    method: "PATCH",
    token: adminToken,
    expectOk: false,
    body: { nama_display: "Nama Diubah" },
  });
  assert(renameActive.status === 409, "ubah nama saat ujian ditolak 409");
  assert(renameActive.json.error.code === "AKUN_SEDANG_UJIAN", "kode AKUN_SEDANG_UJIAN");
  const deactivateActive = await api(`/admin/siswa/${siswaA.id}`, {
    method: "PATCH",
    token: adminToken,
    expectOk: false,
    body: { status: "NONAKTIF" },
  });
  assert(deactivateActive.status === 409, "nonaktifkan saat ujian ditolak 409");
  const deleteActive = await api(`/admin/siswa/${siswaA.id}`, {
    method: "DELETE",
    token: adminToken,
    expectOk: false,
  });
  assert(deleteActive.status === 409, "hapus saat ujian ditolak 409");

  log("3x keluar paksa -> TERKUNCI");
  for (let index = 1; index <= 3; index += 1) {
    const beat = await api("/app/heartbeat", {
      method: "POST",
      token: studentTokenA,
      body: {
        sesi_id: sesiId,
        events: [{ type: "EXIT_FORCED", detail: { smoke: index } }],
        client_time: new Date().toISOString(),
      },
    });
    assert(beat.data.exit_forced_count === index, `counter keluar ${index}`);
    if (index === 3) {
      assert(beat.data.status === "TERKUNCI", "status TERKUNCI");
    }
  }

  log("Monitor guru melihat TERKUNCI + flag");
  const monitor = await api(`/admin/monitor?ujian_id=${examId}`, { token: adminToken });
  const monitorRow = monitor.data.siswa.find((row) => row.username === usernameA);
  assert(monitorRow && monitorRow.status === "TERKUNCI", "monitor TERKUNCI");
  assert(monitorRow.flags.includes("EXIT_FORCED"), "flag EXIT_FORCED");
  assert(monitorRow.flags.includes("TERKUNCI"), "flag TERKUNCI");
  assert(monitor.data.ringkasan.terkunci >= 1, "ringkasan terkunci");
  // A student who has not claimed yet has no session: the LEFT JOIN yields NULL
  // counters, which used to make the admin monitor reject the whole response.
  const monitorNoSession = monitor.data.siswa.find((row) => row.username === usernameB);
  assert(monitorNoSession, "baris siswa tanpa sesi ada di monitor");
  assert(monitorNoSession.exit_forced_count === 0, "counter siswa tanpa sesi = 0, bukan null");
  assert(monitorNoSession.extra_time_sec === 0, "extra time siswa tanpa sesi = 0, bukan null");

  log("Terbitkan token cadangan + unlock");
  const backup = await api("/admin/backup-token", {
    method: "POST",
    token: adminToken,
    body: { sesi_id: sesiId },
  });
  assert(backupPattern.test(backup.data.token), "token cadangan 8 karakter");
  const unlocked = await api("/app/exam/unlock", {
    method: "POST",
    token: studentTokenA,
    body: { sesi_id: sesiId, backup_token: backup.data.token, device_fp: deviceA },
  });
  assert(unlocked.data.status === "BERJALAN", "unlock BERJALAN");
  assert(unlocked.data.exit_forced_count === 0, "counter reset");

  log("Monitor menghitung token cadangan terpakai, bukan status token utama");
  const monitorAfterBackup = await api(`/admin/monitor?ujian_id=${examId}`, {
    token: adminToken,
  });
  const rowAfterBackup = monitorAfterBackup.data.siswa.find(
    (row) => row.username === usernameA,
  );
  assert(rowAfterBackup, "baris monitor siswa A ada");
  assert(
    rowAfterBackup.backup_token_terpakai === 1,
    "monitor menampilkan 1 token cadangan terpakai",
  );
  assert(
    rowAfterBackup.token_status === undefined,
    "status token utama tidak lagi dikirim ke monitor",
  );

  log("Ekstra waktu +2 menit, maksimal sekali");
  const extra = await api("/admin/extra-time", {
    method: "POST",
    token: adminToken,
    body: { sesi_id: sesiId, menit: 2 },
  });
  assert(
    Date.parse(extra.data.ends_at) - Date.parse(unlocked.data.ends_at) === 120_000,
    "ends_at bertambah 120 detik",
  );
  const extraAgain = await api("/admin/extra-time", {
    method: "POST",
    token: adminToken,
    expectOk: false,
    body: { sesi_id: sesiId, menit: 2 },
  });
  assert(extraAgain.status === 409, "ekstra waktu kedua ditolak");

  log("Dedupe event klien: id sama dikirim ulang");
  const duplicateId = crypto.randomUUID();
  const firstDupe = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenA,
    body: {
      sesi_id: sesiId,
      events: [{ id: duplicateId, type: "EXIT_FORCED", detail: { duration_ms: 1 } }],
      client_time: new Date().toISOString(),
    },
  });
  assert(firstDupe.data.exit_forced_count === 1, "kiriman pertama menambah strike");
  const secondDupe = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenA,
    body: {
      sesi_id: sesiId,
      events: [{ id: duplicateId, type: "EXIT_FORCED", detail: { duration_ms: 1 } }],
      client_time: new Date().toISOString(),
    },
  });
  assert(secondDupe.data.exit_forced_count === 1, "kiriman ulang tidak menambah strike");
  const dupeRows = d1(
    `SELECT COUNT(*) AS n FROM event_log WHERE client_event_id = '${duplicateId}'`,
  );
  assert(dupeRows[0].n === 1, "event id sama hanya tercatat satu kali");

  const beatAfterExtra = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenA,
    body: {
      sesi_id: sesiId,
      events: [],
      client_time: new Date().toISOString(),
      submitted_detected: true,
    },
  });
  assert(beatAfterExtra.data.extra_time_sec === 120, "heartbeat memuat extra time");
  assert(beatAfterExtra.data.submitted_detected === true, "submitted terdeteksi");

  log("Selesai manual");
  const finished = await api("/app/exam/finish", {
    method: "POST",
    token: studentTokenA,
    body: { sesi_id: sesiId, mode: "MANUAL", submitted_detected: true },
  });
  assert(finished.data.status === "SELESAI", "status SELESAI");
  assert(finished.data.finish_mode === "MANUAL", "mode MANUAL");

  log("Pass preflight terikat device & sekali pakai");
  const preflightAgain = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: cleanPreflightBody(deviceA),
  });
  assert(preflightAgain.data.lolos === true, "preflight ulang lolos");
  const wrongDeviceClient = await ecdhClient();
  const wrongDevice = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: {
      token: tokenA.token,
      client_ecdh_pub: wrongDeviceClient.publicB64,
      device_fp: deviceB,
    },
  });
  assert(wrongDevice.status === 409, "pass untuk device lain ditolak 409");
  assert(
    wrongDevice.json.error.code === "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
    "pass terikat device: kode PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
  );

  log("Preflight APK v11+: sinyal emulator memblokir EMULATOR");
  const emulatorSignals = {
    v: 1,
    build: {
      fingerprint: "google/sdk_gphone64_x86_64/emu64x:13/TE1A.220922.021/1:userdebug/dev-keys",
      android_release: "13",
    },
    fingerprint_coherent: false,
    abis: ["x86_64"],
    x86_abi: true,
    build_hits: ["goldfish"],
    has_accelerometer: true,
  };
  const emulatorPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: {
      emulator: true,
      root: false,
      user_ca: false,
      multi_window: false,
      signature_valid: true,
      battery: 80,
      clock_offset: 0,
      device_fp: deviceA,
      window_state: "SAFE",
      signals: emulatorSignals,
      accel: { samples: 60, distinct: 1, variance_x: 0, variance_y: 0, variance_z: 0 },
    },
  });
  assert(emulatorPreflight.data.lolos === false, "preflight sinyal emulator tidak lolos");
  assert(
    emulatorPreflight.data.blokir.includes("EMULATOR"),
    "sinyal emulator memblokir EMULATOR",
  );

  log("Preflight APK v11+: sinyal HP asli lolos");
  const cleanSignals = {
    v: 1,
    build: {
      fingerprint: "samsung/a54x/a54x:13/TP1A.220624.014/1:user/release-keys",
      android_release: "13",
      sdk_int: 33,
    },
    fingerprint_coherent: true,
    abis: ["arm64-v8a", "armeabi-v7a"],
    x86_abi: false,
    phone_type: 1,
    sim_state: 5,
    network_operator: "Telkomsel",
    has_telephony: true,
    sensor_count: 12,
    has_accelerometer: true,
    feature_sensor_desync: 0,
    gl: { vendor: "Qualcomm", renderer: "Adreno (TM) 730" },
    vm_packages: [],
    cloner_packages: [],
    root_packages: [],
    su_paths: [],
    test_keys: false,
    rooted: false,
    xposed_class: false,
    source_dir: "/data/user/0/com.ujianku.app",
    files_dir: "/data/user/0/com.ujianku.app/files",
    user_id: 0,
    dev_options: false,
    adb_enabled: false,
    accessibility_services: [],
    kernel_version: "Linux version 5.10.198-android13",
  };
  const cleanSignalsPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: {
      emulator: false,
      root: false,
      user_ca: false,
      multi_window: false,
      signature_valid: true,
      battery: 80,
      clock_offset: 0,
      device_fp: deviceA,
      window_state: "SAFE",
      signals: cleanSignals,
      accel: { samples: 120, distinct: 60, variance_x: 0.42, variance_y: 0.31, variance_z: 0.27 },
    },
  });
  assert(cleanSignalsPreflight.data.lolos === true, "preflight sinyal HP asli lolos");

  log("Preflight APK v11+: kejanggalan lemah hanya ditandai");
  const weakPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: {
      emulator: false,
      root: false,
      user_ca: false,
      multi_window: false,
      signature_valid: true,
      battery: 80,
      clock_offset: 0,
      device_fp: deviceA,
      window_state: "SAFE",
      signals: { v: 1, source_dir_suspicious: true },
    },
  });
  assert(weakPreflight.data.lolos === true, "kejanggalan lemah tidak memblokir");
  assert(
    weakPreflight.data.peringatan.some((message) => message.includes("tidak wajar")),
    "peringatan perangkat mencurigakan dikirim ke siswa",
  );
  const suspiciousEvents = await api(
    `/admin/events?siswa_id=${siswaA.id}&type=PERANGKAT_MENCURIGAKAN`,
    { token: adminToken },
  );
  assert(suspiciousEvents.data.length >= 1, "event PERANGKAT_MENCURIGAKAN tersimpan");
  const suspiciousDetail = JSON.parse(suspiciousEvents.data[0].detail);
  assert(typeof suspiciousDetail.skor === "number", "detail event memuat skor");
  assert(Array.isArray(suspiciousDetail.flags), "detail event memuat daftar flag");

  log("Token tidak bisa dipakai ulang");
  const reuseClient = await ecdhClient();
  const reuse = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: {
      token: tokenA.token,
      client_ecdh_pub: reuseClient.publicB64,
      device_fp: deviceA,
    },
  });
  assert(reuse.status === 409, "reuse token 409");
  assert(reuse.json.error.code === "TOKEN_SUDAH_DIPAKAI", "reuse code");

  log("Preflight APK v11+: kombinasi container tanpa kernel diblokir");
  const containerPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: {
      ...cleanPreflightBody(deviceA),
      signals: {
        ...CLEAN_SIGNALS,
        fingerprint_coherent: false,
        feature_sensor_desync: 2,
        has_accelerometer: false,
        kernel_version: null,
      },
    },
  });
  assert(containerPreflight.data.lolos === false, "triplet container harus memblokir");
  assert(
    containerPreflight.data.blokir.includes("EMULATOR"),
    "triplet container memblokir EMULATOR",
  );

  log("Event offline/grace terlambat tetap diaudit setelah sesi selesai");
  const lateFlush = await api("/app/event", {
    method: "POST",
    token: studentTokenA,
    body: {
      sesi_id: sesiId,
      events: [
        {
          type: "GRACE_SUBMIT_OFFLINE",
          detail: { duration_sec: 5, grace_sec: 120, smoke: true },
        },
      ],
      submitted_detected: true,
    },
  });
  assert(lateFlush.data.status === "SELESAI", "flush terlambat mengembalikan status final");
  const lateEvents = await api(
    `/admin/events?ujian_id=${examId}&type=GRACE_SUBMIT_OFFLINE`,
    { token: adminToken },
  );
  assert(lateEvents.data.length >= 1, "event grace terlambat tersimpan");
  const lateDetail = JSON.parse(lateEvents.data[0].detail);
  assert(lateDetail.duration_sec === 5, "detail event grace tersimpan");
  assert(lateDetail.smoke === undefined, "field detail asing dibuang dari event terlambat");

  log("Event MULTI_WINDOW telat setelah SELESAI tidak mengubah status (d)");
  const lateSplit = await api("/app/event", {
    method: "POST",
    token: studentTokenA,
    body: {
      sesi_id: sesiId,
      events: [
        { type: "MULTI_WINDOW", detail: { via: "SPLIT", duration_ms: 1000 } },
      ],
    },
  });
  assert(lateSplit.data.status === "SELESAI", "status tetap SELESAI setelah event telat");
  const lateStatusRows = d1(`SELECT status FROM sesi_ujian WHERE id = '${sesiId}'`);
  assert(lateStatusRows[0].status === "SELESAI", "status DB tetap SELESAI");

  log("Monitor: cursor keyset & cursor rusak");
  const firstPoll = await api(
    `/admin/monitor?ujian_id=${examId}&since=1970-01-01T00:00:00.000Z`,
    { token: adminToken },
  );
  assert(Array.isArray(firstPoll.data.events), "poll pertama mengembalikan events");
  const nextCursor = firstPoll.data.next_cursor;
  assert(typeof nextCursor === "string" && nextCursor.includes("|"), "next_cursor berbentuk ts|id");
  const firstIds = new Set(firstPoll.data.events.map((event) => event.id));
  const secondPoll = await api(
    `/admin/monitor?ujian_id=${examId}&cursor=${encodeURIComponent(nextCursor)}`,
    { token: adminToken },
  );
  assert(Array.isArray(secondPoll.data.events), "poll kedua mengembalikan events");
  for (const event of secondPoll.data.events) {
    assert(!firstIds.has(event.id), "event tidak dikirim dua kali oleh cursor keyset");
  }
  const badCursor = await api(`/admin/monitor?ujian_id=${examId}&cursor=rusak`, {
    token: adminToken,
    expectOk: false,
  });
  assert(badCursor.status === 400, "cursor rusak ditolak 400");

  log("Ekspor CSV + berita acara");
  const activityBytes = await apiBuffer(
    `/admin/export/aktivitas?ujian_id=${examId}`,
    adminToken,
  );
  assert(
    activityBytes[0] === 0xef && activityBytes[1] === 0xbb && activityBytes[2] === 0xbf,
    "CSV aktivitas BOM UTF-8",
  );
  const activityCsv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(activityBytes);
  assert(activityCsv.includes(usernameA), "CSV aktivitas memuat siswa");
  assert(activityCsv.includes("EXIT_FORCED"), "CSV aktivitas memuat event");
  assert(
    activityCsv.includes("GRACE_SUBMIT_OFFLINE"),
    "CSV aktivitas memuat event grace terlambat",
  );
  // Owner "Semua ujian": pre-session events and every exam, without an exam id.
  const allActivity = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
    await apiBuffer("/admin/export/aktivitas", adminToken),
  );
  assert(allActivity.includes("waktu_wib,ujian,nama,"), "CSV semua aktivitas header");
  assert(allActivity.includes(usernameA), "CSV semua aktivitas memuat siswa");
  const allEvents = await api("/admin/events?limit=5", { token: adminToken });
  assert(allEvents.data.length >= 1, "feed semua aktivitas berisi data");
  assert("ujian_judul" in allEvents.data[0], "feed aktivitas memuat judul ujian");
  const nowMs = Date.now();
  const fromIso = encodeURIComponent(new Date(nowMs - 3_600_000).toISOString());
  const untilIso = encodeURIComponent(new Date(nowMs + 3_600_000).toISOString());
  const rangedEvents = await api(`/admin/events?from=${fromIso}&until=${untilIso}&limit=5`, {
    token: adminToken,
  });
  assert(rangedEvents.data.length >= 1, "filter tanggal Aktivitas mengembalikan event");
  const futureOnly = await api(
    `/admin/events?from=${encodeURIComponent(new Date(nowMs + 3_600_000).toISOString())}&limit=5`,
    { token: adminToken },
  );
  assert(futureOnly.data.length === 0, "filter tanggal masa depan tidak mengembalikan event");
  const adminActions = await api("/admin/events?type=ADMIN_ACTION&limit=200", {
    token: adminToken,
  });
  const actionDetails = adminActions.data.map((row) => JSON.parse(row.detail));
  assert(
    actionDetails.some((detail) => detail.action === "BUAT_UJIAN"),
    "audit ADMIN_ACTION BUAT_UJIAN tercatat",
  );
  const buatUjianAudit = actionDetails.find((detail) => detail.action === "BUAT_UJIAN");
  assert(
    buatUjianAudit && typeof buatUjianAudit.oleh_admin === "number",
    "ADMIN_ACTION baru mencatat aktor oleh_admin",
  );
  const recapBytes = await apiBuffer(`/admin/export/rekap?ujian_id=${examId}`, adminToken);
  assert(
    recapBytes[0] === 0xef && recapBytes[1] === 0xbb && recapBytes[2] === 0xbf,
    "CSV rekap BOM UTF-8",
  );
  const recapCsv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(recapBytes);
  assert(recapCsv.includes("offline_total"), "CSV rekap header");
  assert(recapCsv.includes("Siswa Satu"), "CSV rekap memuat siswa");
  const beritaAcara = await apiText(`/admin/ujian/${examId}/berita-acara`, adminToken);
  assert(beritaAcara.includes("BERITA ACARA UJIAN HARIAN"), "berita acara judul");
  assert(beritaAcara.includes("Siswa Satu"), "berita acara memuat siswa");
  assert(beritaAcara.includes("Token Cadangan"), "berita acara bagian token cadangan");

  log("Dashboard + pengaturan");
  const dashboard = await api("/admin/dashboard", { token: adminToken });
  assert(typeof dashboard.data.ujian_hari_ini === "number", "dashboard ujian hari ini");
  assert(dashboard.data.siswa_total >= 2, "dashboard siswa");
  const settings = await api("/admin/settings", { token: adminToken });
  assert(settings.data.settings.heartbeat_sec === 90, "default heartbeat 90");
  const updatedSettings = await api("/admin/settings", {
    method: "PUT",
    token: adminToken,
    body: { heartbeat_sec: 95 },
  });
  assert(updatedSettings.data.settings.heartbeat_sec === 95, "heartbeat tersimpan");
  await api("/admin/settings", {
    method: "PUT",
    token: adminToken,
    body: { heartbeat_sec: 90 },
  });
  const badExitLimit = await api("/admin/settings", {
    method: "PUT",
    token: adminToken,
    expectOk: false,
    body: { max_exit_forced: 4 },
  });
  assert(badExitLimit.status === 400, "batas keluar paksa 4 ditolak (rentang 1-3)");
  const badBackupLimit = await api("/admin/settings", {
    method: "PUT",
    token: adminToken,
    expectOk: false,
    body: { max_backup_token_per_sesi: 0 },
  });
  assert(badBackupLimit.status === 400, "batas token cadangan 0 ditolak (rentang 1-3)");
  const twoExitLimit = await api("/admin/settings", {
    method: "PUT",
    token: adminToken,
    body: { max_exit_forced: 2 },
  });
  assert(twoExitLimit.data.settings.max_exit_forced === 2, "batas keluar paksa 2 tersimpan");
  await api("/admin/settings", {
    method: "PUT",
    token: adminToken,
    body: { max_exit_forced: 3 },
  });

  log("Login admin kedua memutus sesi pertama");
  const secondLogin = await api("/admin/login", {
    method: "POST",
    body: { username: ownerUser, password: ownerPass },
  });
  const oldSession = await api("/admin/me", {
    token: adminToken,
    expectOk: false,
  });
  assert(oldSession.status === 401, "sesi lama 401");
  assert(
    oldSession.json.error.code === "SESI_DIPAKAI_PERANGKAT_LAIN",
    "sesi lama diputus",
  );
  adminToken = secondLogin.data.session_token;

  log("Akun guru dibatasi per kelas dan tidak bisa membuka menu pemilik");
  const guruUser = `smokeguru${Date.now().toString(36)}`;
  for (const [label, weakPassword] of [
    ["terlalu pendek", "Pendek!1"],
    ["terlalu umum", "password123456"],
    ["memuat username", `Aa1!${guruUser}`],
  ]) {
    const weakAdmin = await api("/admin/admins", {
      method: "POST",
      token: adminToken,
      expectOk: false,
      body: {
        username: guruUser,
        password: weakPassword,
        nama_display: "Guru Smoke",
        kelas_ids: [kelas.id],
      },
    });
    assert(weakAdmin.status === 400, `password admin ${label} ditolak 400`);
    assert(weakAdmin.json.error.code === "VALIDASI_GAGAL", `kode password admin ${label}`);
  }
  const createdAdmin = await api("/admin/admins", {
    method: "POST",
    token: adminToken,
    body: {
      username: guruUser,
      password: adminPassword,
      nama_display: "Guru Smoke",
      kelas_ids: [kelas.id],
    },
  });
  assert(createdAdmin.data.role === "ADMIN", "akun guru selalu role ADMIN");
  assert(createdAdmin.data.status === "AKTIF", "akun guru baru AKTIF");
  assert(
    createdAdmin.data.kelas_ids.length === 1 && createdAdmin.data.kelas_ids[0] === kelas.id,
    "kelas guru tersimpan",
  );
  const guruLogin = await api("/admin/login", {
    method: "POST",
    body: { username: guruUser, password: adminPassword },
  });
  const guruToken = guruLogin.data.session_token;
  assert(
    guruLogin.data.admin.kelas_ids.length === 1,
    "profil guru memuat kelas yang ditugaskan",
  );
  const guruKelas = await api("/admin/kelas", { token: guruToken });
  assert(
    guruKelas.data.length === 1 && guruKelas.data[0].id === kelas.id,
    "guru hanya melihat kelas yang ditugaskan",
  );
  const guruSiswa = await api("/admin/siswa", { token: guruToken });
  assert(
    guruSiswa.data.length >= 2 && guruSiswa.data.every((row) => row.kelas_id === kelas.id),
    "guru hanya melihat siswa di kelasnya",
  );
  const guruUjian = await api("/admin/ujian", { token: guruToken });
  assert(
    guruUjian.data.some((row) => row.id === examId),
    "guru melihat ujian untuk kelas yang ditugaskan meski dibuat pemilik",
  );
  const guruExamAccess = await api(`/admin/ujian/${examId}`, { token: guruToken });
  assert(guruExamAccess.data.id === examId, "guru bisa membuka ujian kelasnya");
  const guruEditExam = await api(`/admin/ujian/${examId}`, {
    method: "PATCH",
    token: guruToken,
    expectOk: false,
    body: { judul: "Diubah Guru" },
  });
  assert(guruEditExam.status === 403, "guru tidak bisa mengubah ujian milik pemilik");
  const guruMonitorAccess = await api(`/admin/monitor?ujian_id=${examId}`, {
    token: guruToken,
  });
  assert(guruMonitorAccess.data.ujian.id === examId, "guru bisa memantau ujian kelasnya");
  const guruTokens = await api(`/admin/ujian/${examId}/tokens`, { token: guruToken });
  assert(Array.isArray(guruTokens.data), "guru bisa melihat kartu token ujian kelasnya");

  log("Dashboard guru 200 dan angka wajar (A1)");
  const guruDashboard = await api("/admin/dashboard", { token: guruToken });
  assert(guruDashboard.status === 200, "dashboard guru 200 (bukan 500 no such column)");
  assert(typeof guruDashboard.data.ujian_hari_ini === "number", "dashboard guru: ujian hari ini angka");
  assert(guruDashboard.data.ujian_hari_ini >= 1, "dashboard guru menghitung ujian kelasnya hari ini");
  assert(guruDashboard.data.ujian_aktif >= 1, "dashboard guru menghitung ujian aktif kelasnya");
  assert(guruDashboard.data.siswa_total >= 2, "dashboard guru menghitung siswa kelasnya");
  assert(Array.isArray(guruDashboard.data.ujian), "dashboard guru memuat daftar 5 ujian terbaru");

  log("Guru non-pembuat tidak bisa membuat token (A7)");
  const guruGenerate = await api(`/admin/ujian/${examId}/tokens/generate`, {
    method: "POST",
    token: guruToken,
    expectOk: false,
    body: {},
  });
  assert(guruGenerate.status === 403, "generate token oleh guru non-pembuat ditolak 403");
  assert(guruGenerate.json.error.code === "TIDAK_DIIZINKAN", "kode generate token guru non-pembuat");

  log("Guru tidak melihat ujian untuk kelas lain");
  const jurusanRows = await api("/admin/jurusan", { token: adminToken });
  const otherJurusan = jurusanRows.data[0];
  assert(otherJurusan, "jurusan tersedia untuk kelas uji");
  const otherKelas = await api("/admin/kelas", {
    method: "POST",
    token: adminToken,
    body: { jurusan_id: otherJurusan.id, tingkat: 10, nama: `X ${otherJurusan.kode} Smoke` },
  });
  const kelasAudit = await api("/admin/events?type=ADMIN_ACTION&limit=50", {
    token: adminToken,
  });
  const kelasAuditDetails = kelasAudit.data.map((row) => JSON.parse(row.detail));
  const buatKelas = kelasAuditDetails.find((detail) => detail.action === "BUAT_KELAS");
  assert(buatKelas, "audit ADMIN_ACTION BUAT_KELAS tercatat");
  assert(typeof buatKelas.oleh_admin === "number", "audit BUAT_KELAS mencatat aktor");
  const otherExam = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    body: {
      judul: `Ujian Kelas Lain ${suffix}`,
      mapel: "Tes",
      kelas_ids: [otherKelas.data.id],
      link_form: link,
      window_start: new Date(Date.now() - 60_000).toISOString(),
      window_end: new Date(Date.now() + 3_600_000).toISOString(),
    },
  });
  const guruUjianAfter = await api("/admin/ujian", { token: guruToken });
  assert(
    !guruUjianAfter.data.some((row) => row.id === otherExam.data.id),
    "guru tidak melihat ujian kelas lain",
  );
  const guruOtherAccess = await api(`/admin/ujian/${otherExam.data.id}`, {
    token: guruToken,
    expectOk: false,
  });
  assert(guruOtherAccess.status === 403, "guru tidak bisa membuka ujian kelas lain");

  log("Ujian multi-kelas: guru hanya melihat/mencetak siswa kelasnya (A6)");
  const otherStudent = await api("/admin/siswa", {
    method: "POST",
    token: adminToken,
    body: {
      username: `siswa${suffix.toLowerCase()}d`,
      password,
      nama_display: "Siswa Kelas Lain",
      kelas_id: otherKelas.data.id,
    },
  });
  const multiExam = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    body: {
      judul: `Ujian Multi Kelas ${suffix}`,
      mapel: "Tes",
      kelas_ids: [kelas.id, otherKelas.data.id],
      link_form: link,
      window_start: new Date(Date.now() - 60_000).toISOString(),
      window_end: new Date(Date.now() + 3_600_000).toISOString(),
    },
  });
  await api(`/admin/ujian/${multiExam.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "AKTIF" },
  });
  const ownerMultiTokens = await api(`/admin/ujian/${multiExam.data.id}/tokens`, {
    token: adminToken,
  });
  assert(
    ownerMultiTokens.data.some((row) => row.username === otherStudent.data.username),
    "pemilik melihat token semua kelas",
  );
  const guruMultiTokens = await api(`/admin/ujian/${multiExam.data.id}/tokens`, {
    token: guruToken,
  });
  assert(guruMultiTokens.status === 200, "guru tetap boleh GET token ujian multi-kelas");
  assert(guruMultiTokens.data.length >= 2, "guru melihat token siswa kelasnya");
  assert(
    guruMultiTokens.data.every((row) => row.kelas_nama === kelasNama),
    "guru tidak melihat token dari kelas lain",
  );
  assert(
    !guruMultiTokens.data.some((row) => row.username === otherStudent.data.username),
    "token siswa kelas lain tidak ikut tercetak",
  );
  const guruMultiGenerate = await api(`/admin/ujian/${multiExam.data.id}/tokens/generate`, {
    method: "POST",
    token: guruToken,
    expectOk: false,
    body: {},
  });
  assert(guruMultiGenerate.status === 403, "guru non-pembuat tidak bisa generate token multi-kelas");
  await api(`/admin/ujian/${multiExam.data.id}`, { method: "DELETE", token: adminToken });
  await api(`/admin/siswa/${otherStudent.data.id}`, { method: "DELETE", token: adminToken });

  log("Guru pembuat kehilangan hak kelola saat kelas sasaran ujiannya dicabut (B-02)");
  await api(`/admin/admins/${createdAdmin.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { kelas_ids: [kelas.id, otherKelas.data.id] },
  });
  const guruOwnExam = await api("/admin/ujian", {
    method: "POST",
    token: guruToken,
    body: {
      judul: `Ujian Guru ${suffix}`,
      mapel: "Tes",
      kelas_ids: [kelas.id, otherKelas.data.id],
      link_form: link,
      window_start: new Date(Date.now() - 60_000).toISOString(),
      window_end: new Date(Date.now() + 3_600_000).toISOString(),
    },
  });
  const guruOwnEdit = await api(`/admin/ujian/${guruOwnExam.data.id}`, {
    method: "PATCH",
    token: guruToken,
    body: { judul: `Ujian Guru Diubah ${suffix}` },
  });
  assert(guruOwnEdit.status === 200, "guru pembuat boleh mengubah ujian selama semua kelasnya masih ditugaskan");
  await api(`/admin/admins/${createdAdmin.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { kelas_ids: [kelas.id] },
  });
  const guruRevokedEdit = await api(`/admin/ujian/${guruOwnExam.data.id}`, {
    method: "PATCH",
    token: guruToken,
    expectOk: false,
    body: { judul: "Diubah Setelah Pencabutan" },
  });
  assert(guruRevokedEdit.status === 403, "guru pembuat ditolak mengubah ujian bila ada kelas sasaran yang dicabut");
  assert(guruRevokedEdit.json.error.code === "TIDAK_DIIZINKAN", "kode 403 ubah ujian setelah pencabutan");
  const guruRevokedDelete = await api(`/admin/ujian/${guruOwnExam.data.id}`, {
    method: "DELETE",
    token: guruToken,
    expectOk: false,
  });
  assert(guruRevokedDelete.status === 403, "guru pembuat ditolak menghapus ujian bila kelas sasaran dicabut");
  const guruRevokedGenerate = await api(`/admin/ujian/${guruOwnExam.data.id}/tokens/generate`, {
    method: "POST",
    token: guruToken,
    expectOk: false,
    body: {},
  });
  assert(guruRevokedGenerate.status === 403, "guru pembuat ditolak membuat token bila kelas sasaran dicabut");
  const guruStillViewsOwn = await api(`/admin/ujian/${guruOwnExam.data.id}`, { token: guruToken });
  assert(guruStillViewsOwn.status === 200, "guru masih bisa melihat ujian untuk kelas yang masih diampu");
  await api(`/admin/ujian/${guruOwnExam.data.id}`, { method: "DELETE", token: adminToken });

  await api(`/admin/ujian/${otherExam.data.id}`, { method: "DELETE", token: adminToken });
  await api(`/admin/kelas/${otherKelas.data.id}`, { method: "DELETE", token: adminToken });
  const guruSettings = await api("/admin/settings", {
    token: guruToken,
    expectOk: false,
  });
  assert(guruSettings.status === 403, "guru tidak bisa membuka pengaturan");
  const guruAdmins = await api("/admin/admins", { token: guruToken, expectOk: false });
  assert(guruAdmins.status === 403, "guru tidak bisa mengelola akun");

  log("Nonaktifkan guru langsung memutus sesinya");
  await api(`/admin/admins/${createdAdmin.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "NONAKTIF" },
  });
  const guruAfterDeactivate = await api("/admin/me", {
    token: guruToken,
    expectOk: false,
  });
  assert(guruAfterDeactivate.status === 401, "sesi guru diputus saat dinonaktifkan");
  const guruLoginBlocked = await api("/admin/login", {
    method: "POST",
    expectOk: false,
    body: { username: guruUser, password: adminPassword },
  });
  assert(guruLoginBlocked.status === 401, "login guru nonaktif ditolak");

  log("Reset password guru memutus sesi lama");
  await api(`/admin/admins/${createdAdmin.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "AKTIF" },
  });
  const guruLoginAgain = await api("/admin/login", {
    method: "POST",
    body: { username: guruUser, password: adminPassword },
  });
  const resetAdmin = await api(`/admin/admins/${createdAdmin.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { password: adminPasswordBaru },
  });
  assert(resetAdmin.data.id === createdAdmin.data.id, "password guru direset");
  const oldAdminSession = await api("/admin/me", {
    token: guruLoginAgain.data.session_token,
    expectOk: false,
  });
  assert(oldAdminSession.status === 401, "sesi guru lama diputus setelah reset");
  await api("/admin/login", {
    method: "POST",
    body: { username: guruUser, password: adminPasswordBaru },
  });

  log("Pemilik wajib memasukkan password lama untuk mengubah password sendiri");
  const wrongOldPassword = await api("/admin/me/password", {
    method: "POST",
    token: adminToken,
    expectOk: false,
    body: { password_lama: "password-salah-123", password_baru: ownerPasswordBaru },
  });
  assert(wrongOldPassword.status === 403, "password lama salah ditolak 403");
  assert(
    wrongOldPassword.json.error.code === "PASSWORD_LAMA_SALAH",
    "kode PASSWORD_LAMA_SALAH",
  );
  for (let attempt = 2; attempt <= 5; attempt += 1) {
    const wrongAgain = await api("/admin/me/password", {
      method: "POST",
      token: adminToken,
      expectOk: false,
      body: { password_lama: `password-salah-${attempt}`, password_baru: ownerPasswordBaru },
    });
    assert(wrongAgain.status === 403, `tebakan password lama ke-${attempt} ditolak 403`);
  }
  const throttledPasswordChange = await api("/admin/me/password", {
    method: "POST",
    token: adminToken,
    expectOk: false,
    body: { password_lama: "password-salah-6", password_baru: ownerPasswordBaru },
  });
  assert(throttledPasswordChange.status === 429, "tebakan password lama ke-6 dibatasi 429");
  assert(
    throttledPasswordChange.json.error.code === "RATE_LIMIT",
    "kode RATE_LIMIT pada tebakan password lama",
  );

  await api(`/admin/admins/${createdAdmin.data.id}`, {
    method: "DELETE",
    token: adminToken,
  });

  log("Audit database: link & token tidak plaintext");
  const examRows = d1(
    `SELECT link_ciphertext, link_iv, link_tag, link_wrapped_dek FROM ujian WHERE id = ${examId}`,
  );
  assert(examRows.length === 1, "baris ujian ditemukan");
  const serializedExam = JSON.stringify(examRows[0]);
  assert(!serializedExam.includes("docs.google.com"), "link form tidak plaintext di DB");
  const tokenRows = d1(
    `SELECT token_hmac, token_plain_enc, used_at FROM token WHERE ujian_id = ${examId}`,
  );
  assert(tokenRows.length === 2, "2 token di DB");
  const plainTokens = [tokenA.token, tokenB.token];
  for (const row of tokenRows) {
    assert(row.token_hmac.length > 30, "token HMAC tersimpan");
    assert(!plainTokens.includes(row.token_hmac), "HMAC bukan plaintext token");
    assert(typeof row.token_plain_enc === "string", "token reprint terenkripsi");
    assert(row.token_plain_enc.startsWith("{"), "token reprint berbentuk ciphertext");
    for (const plain of plainTokens) {
      assert(!row.token_plain_enc.includes(plain), "plaintext token tidak ada di DB");
    }
  }

  log("Burst login sukses dari IP yang sama (skenario NAT sekolah)");
  const loginEventCount = () =>
    Number(
      d1(
        `SELECT COUNT(*) AS c FROM event_log
         WHERE siswa_id = (SELECT id FROM siswa WHERE username = '${usernameB}')
           AND type IN ('LOGIN_SISWA','LOGIN_GANTI_PERANGKAT')`,
      )[0]?.c ?? 0,
    );
  const loginEventsBefore = loginEventCount();
  for (let index = 0; index < 35; index += 1) {
    await api("/app/login", {
      method: "POST",
      body: { username: usernameB, password, device_fp: deviceB },
    });
  }
  assert(
    loginEventCount() - loginEventsBefore <= 8,
    "login berulang dengan device sama menulis maksimal 8 event (burst)",
  );
  log("Rotasi device_fp tidak menambah tulisan saat kuota burst habis (W-02)");
  const loginEventsBeforeRotate = loginEventCount();
  for (let index = 0; index < 10; index += 1) {
    await api("/app/login", {
      method: "POST",
      body: {
        username: usernameB,
        password,
        device_fp: deviceFp(`${usernameB}-rotate-${index}`),
      },
    });
  }
  assert(
    loginEventCount() === loginEventsBeforeRotate,
    "rotasi device_fp tidak menulis event login baru",
  );
  const loginB = await api("/app/login", {
    method: "POST",
    body: { username: usernameB, password, device_fp: deviceB },
  });
  const studentTokenB = loginB.data.session_token;

  log("Preflight SPLIT memblokir claim (g)");
  const splitPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: cleanPreflightBody(deviceB, "SPLIT"),
  });
  assert(splitPreflight.data.lolos === false, "preflight SPLIT tidak lolos");
  assert(
    splitPreflight.data.blokir.includes("MULTI_WINDOW"),
    "preflight SPLIT memblokir MULTI_WINDOW",
  );
  const blockedClient = await ecdhClient();
  const blockedClaim = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      token: tokenB.token,
      client_ecdh_pub: blockedClient.publicB64,
      device_fp: deviceB,
    },
  });
  assert(blockedClaim.status === 409, "claim setelah preflight SPLIT ditolak 409");
  assert(
    blockedClaim.json.error.code === "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
    "kode claim setelah preflight SPLIT",
  );

  log("Preflight APK v11+: kejanggalan perangkat dicatat untuk monitor");
  const weakDeviceB = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: {
      ...cleanPreflightBody(deviceB),
      signals: {
        ...CLEAN_SIGNALS,
        fingerprint_coherent: false,
        source_dir_suspicious: true,
        feature_sensor_desync: 2,
      },
    },
  });
  assert(weakDeviceB.data.lolos === true, "kejanggalan perangkat tidak memblokir");

  log("Preflight bersih siswa B + claim (pass sekali pakai)");
  const preflightBClean = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: cleanPreflightBody(deviceB),
  });
  assert(preflightBClean.data.lolos === true, "preflight bersih siswa B lolos");
  const clientB = await ecdhClient();
  const claimBAttestation = await attestationFor(
    studentTokenB,
    "CLAIM",
    tokenB.token,
    clientB.publicB64,
    deviceB,
  );
  const claimB = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenB,
    body: {
      token: tokenB.token,
      client_ecdh_pub: clientB.publicB64,
      device_fp: deviceB,
      window_state: "SAFE",
      ...claimBAttestation,
    },
  });
  const sesiB = claimB.data.sesi_id;
  assert(sesiB && sesiB !== sesiId, "sesi siswa B dibuat");

  log("Preflight APK v13: properti sistem tidak cocok dengan Build diblokir");
  const propSpoofPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: {
      ...cleanPreflightBody(deviceB),
      signals: {
        ...CLEAN_SIGNALS,
        platform: {
          model: "vivo Y75A",
          manufacturer: "vivo",
          brand: "vivo",
          device: "PD1718",
          fingerprint: "vivo/PD1718/PD1718:7.1.2/N2G47H/20191015:user/release-keys",
          sdk_int: 25,
          release: "7.1.2",
        },
        os_version: "4.9.112-perf+",
      },
    },
  });
  assert(propSpoofPreflight.data.lolos === false, "spoof properti sistem memblokir");
  assert(
    propSpoofPreflight.data.blokir.includes("EMULATOR"),
    "spoof properti sistem memblokir EMULATOR",
  );

  log("Preflight APK v13: properti khas VM/container diblokir");
  const vmPropPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: {
      ...cleanPreflightBody(deviceB),
      signals: {
        ...CLEAN_SIGNALS,
        vm_prop_hits: ["ro.vmos.version"],
      },
    },
  });
  assert(vmPropPreflight.data.lolos === false, "properti khas VM memblokir");
  assert(
    vmPropPreflight.data.blokir.includes("EMULATOR"),
    "properti khas VM memblokir EMULATOR",
  );

  log("Pass preflight sekali pakai: claim kedua ditolak (f)");
  const secondClaimClient = await ecdhClient();
  const secondClaim = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      token: tokenB.token,
      client_ecdh_pub: secondClaimClient.publicB64,
      device_fp: deviceB,
    },
  });
  assert(secondClaim.status === 409, "claim kedua dengan pass lama ditolak 409");
  assert(
    secondClaim.json.error.code === "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
    "pass preflight sudah dipakai (sekali pakai)",
  );

  log("Satu siswa tidak bisa memulai ujian kedua saat sesi lain masih berjalan");
  const secondExam = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    body: {
      judul: `Ujian Kedua ${suffix}`,
      mapel: "Tes",
      kelas_ids: [kelas.id],
      link_form: link,
      window_start: new Date(Date.now() - 60_000).toISOString(),
      window_end: new Date(Date.now() + 3_600_000).toISOString(),
    },
  });
  await api(`/admin/ujian/${secondExam.data.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "AKTIF" },
  });
  const secondExamTokens = await api(`/admin/ujian/${secondExam.data.id}/tokens`, {
    token: adminToken,
  });
  const tokenSecondExam = secondExamTokens.data.find((row) => row.username === usernameB);
  assert(tokenSecondExam?.token?.length === 6, "token ujian kedua tersedia");
  const preflightSecondExam = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: cleanPreflightBody(deviceB),
  });
  assert(preflightSecondExam.data.lolos === true, "preflight ujian kedua lolos");
  const secondExamClaimClient = await ecdhClient();
  const secondExamClaim = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      token: tokenSecondExam.token,
      client_ecdh_pub: secondExamClaimClient.publicB64,
      device_fp: deviceB,
      window_state: "SAFE",
    },
  });
  assert(secondExamClaim.status === 409, "claim ujian kedua ditolak 409");
  assert(
    secondExamClaim.json.error.code === "SESIBERJALAN_DI_PERANGKAT_LAIN",
    "kode claim: sesi ujian lain masih berjalan",
  );
  const secondExamTokenRow = d1(
    `SELECT used_at FROM token
     WHERE ujian_id = ${secondExam.data.id}
       AND siswa_id = (SELECT id FROM siswa WHERE username = '${usernameB}')`,
  );
  assert(secondExamTokenRow[0]?.used_at === null, "token ujian kedua tidak terpakai");
  await api(`/admin/ujian/${secondExam.data.id}`, { method: "DELETE", token: adminToken });

  log("Resume sesi BERJALAN setelah HP mati/restart, device sama (PLAN 8.1)");
  const resumeClient = await ecdhClient();
  const resumeAttestation = await attestationFor(
    studentTokenB,
    "RESUME",
    sesiB,
    resumeClient.publicB64,
    deviceB,
  );
  const resumed = await api("/app/exam/resume", {
    method: "POST",
    token: studentTokenB,
    body: {
      sesi_id: sesiB,
      client_ecdh_pub: resumeClient.publicB64,
      device_fp: deviceB,
      ...resumeAttestation,
    },
  });
  assert(resumed.data.sesi_id === sesiB, "resume memakai sesi yang sama (bukan mulai ulang)");
  assert(resumed.data.ends_at === claimB.data.ends_at, "resume mengembalikan deadline yang sama");
  // `server_time` lives in the response envelope (`json`), not inside `data`.
  const resumeRemainingMs =
    Date.parse(resumed.data.ends_at) - Date.parse(resumed.json.server_time);
  assert(resumeRemainingMs > 0, "sisa waktu resume masih positif");
  const replayedResume = await api("/app/exam/resume", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      sesi_id: sesiB,
      client_ecdh_pub: resumeClient.publicB64,
      device_fp: deviceB,
      ...resumeAttestation,
    },
  });
  assert(replayedResume.status === 403, "replay nonce attestation ditolak 403");
  assert(
    replayedResume.json.error.code === "INTEGRITAS_PERANGKAT_GAGAL",
    "kode replay nonce: INTEGRITAS_PERANGKAT_GAGAL",
  );
  const resumeWrongDevice = await api("/app/exam/resume", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      sesi_id: sesiB,
      client_ecdh_pub: resumeClient.publicB64,
      device_fp: deviceA,
    },
  });
  assert(resumeWrongDevice.status === 401, "resume dari perangkat berbeda ditolak");
  assert(
    resumeWrongDevice.json.error.code === "SESI_DIPAKAI_PERANGKAT_LAIN",
    "kode resume perangkat berbeda",
  );

  log("Login di HP kedua saat ujian berjalan tidak memutus HP yang sedang ujian (K1)");
  // Owner decision 24 Dec 2026: a login that happens while the student has a
  // running exam is refused, and the stored login session of the phone that is
  // actually taking the exam must stay untouched (otherwise one tap on a
  // friend's phone would kick the exam device offline).
  const sidBeforeSecondDevice = d1(
    `SELECT active_session_id FROM siswa WHERE username = '${usernameB}'`,
  )[0].active_session_id;
  const loginOtherDevice = await api("/app/login", {
    method: "POST",
    expectOk: false,
    body: { username: usernameB, password, device_fp: deviceFp(`${usernameB}-hp-kedua`) },
  });
  assert(loginOtherDevice.status === 409, "login HP kedua saat ujian ditolak 409");
  assert(
    loginOtherDevice.json.error.code === "SESIBERJALAN_DI_PERANGKAT_LAIN",
    "kode login HP kedua saat ujian",
  );
  const sidAfterSecondDevice = d1(
    `SELECT active_session_id FROM siswa WHERE username = '${usernameB}'`,
  )[0].active_session_id;
  assert(
    sidAfterSecondDevice === sidBeforeSecondDevice,
    "sesi login HP yang sedang ujian tidak diganti",
  );
  const examDeviceStillWorks = await api("/app/profile", { token: studentTokenB });
  assert(
    examDeviceStillWorks.data.sesi_aktif && examDeviceStillWorks.data.sesi_aktif.sesi_id === sesiB,
    "HP yang sedang ujian tetap memakai sesi yang sama",
  );

  log("Login ulang di HP yang sama saat ujian berjalan memakai sesi yang sama (K1)");
  const sameDeviceLogin = await api("/app/login", {
    method: "POST",
    body: { username: usernameB, password, device_fp: deviceB },
  });
  assert(sameDeviceLogin.data.session_token.length > 40, "login ulang HP yang sama mendapat token");
  assert(
    sameDeviceLogin.data.sesi_aktif && sameDeviceLogin.data.sesi_aktif.sesi_id === sesiB,
    "login ulang HP yang sama mengembalikan sesi ujian yang sedang berjalan",
  );
  const sidAfterSameDeviceLogin = d1(
    `SELECT active_session_id FROM siswa WHERE username = '${usernameB}'`,
  )[0].active_session_id;
  assert(
    sidAfterSameDeviceLogin === sidBeforeSecondDevice,
    "login ulang HP yang sama tidak merotasi active_session_id",
  );
  const oldTokenAfterSameDeviceLogin = await api("/app/profile", { token: studentTokenB });
  assert(
    oldTokenAfterSameDeviceLogin.data.sesi_aktif?.sesi_id === sesiB,
    "token login lama di HP yang sama tetap sah setelah login ulang",
  );

  log("Token check membedakan terpakai dengan sesi vs tanpa sesi (D1)");
  const usedWithSession = await api("/app/exam/token/check", {
    method: "POST",
    token: studentTokenB,
    body: { token: tokenB.token, device_fp: deviceB },
  });
  assert(usedWithSession.data.sudah_terpakai === true, "token B terpakai");
  assert(usedWithSession.data.ada_sesi === true, "token terpakai dengan sesi: ada_sesi=true");

  log("Sesi ujian basi memakai kode khusus dan tidak memutus login (D2 A)");
  const staleSesiId = "00000000-0000-4000-8000-000000000000";
  const staleHeartbeat = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      sesi_id: staleSesiId,
      events: [],
      client_time: new Date().toISOString(),
      window_state: "SAFE",
    },
  });
  assert(staleHeartbeat.status === 404, "heartbeat dengan sesi ujian basi ditolak 404");
  assert(
    staleHeartbeat.json.error.code === "SESI_UJIAN_TIDAK_DITEMUKAN",
    "kode heartbeat sesi ujian hilang = SESI_UJIAN_TIDAK_DITEMUKAN",
  );
  const staleFinish = await api("/app/exam/finish", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: { sesi_id: staleSesiId, mode: "MANUAL" },
  });
  assert(staleFinish.status === 404, "finish dengan sesi ujian basi ditolak 404");
  assert(
    staleFinish.json.error.code === "SESI_UJIAN_TIDAK_DITEMUKAN",
    "kode finish sesi ujian hilang = SESI_UJIAN_TIDAK_DITEMUKAN",
  );
  const staleResume = await api("/app/exam/resume", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      sesi_id: staleSesiId,
      client_ecdh_pub: resumeClient.publicB64,
      device_fp: deviceB,
    },
  });
  assert(staleResume.status === 404, "resume dengan sesi ujian basi ditolak 404");
  assert(
    staleResume.json.error.code === "SESI_UJIAN_TIDAK_DITEMUKAN",
    "kode resume sesi ujian hilang = SESI_UJIAN_TIDAK_DITEMUKAN",
  );
  const stillLoggedInAfterStaleSesi = await api("/app/profile", { token: studentTokenB });
  assert(
    stillLoggedInAfterStaleSesi.data.sesi_aktif?.sesi_id === sesiB,
    "login dan sesi ujian asli tetap sah setelah error sesi ujian basi",
  );
  const badLoginToken = await api("/app/profile", {
    token: "token.tidak.valid",
    expectOk: false,
  });
  assert(
    badLoginToken.status === 401 && badLoginToken.json.error.code === "SESI_KEDALUARSA",
    "token login tidak valid tetap memakai SESI_KEDALUARSA",
  );

  log("Token dicek lebih dulu: token salah ditolak tanpa pemeriksaan perangkat (T1)");
  const badTokenCheck = await api("/app/exam/token/check", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: { token: "ZZZZZZ", device_fp: deviceA },
  });
  assert(badTokenCheck.status === 404, "token tidak ditemukan ditolak 404");
  assert(
    badTokenCheck.json.error.code === "TOKEN_SALAH",
    "kode token asing = TOKEN_SALAH",
  );

  log("Token milik siswa lain: ujian_id tercatat di Aktivitas (T2)");
  const foreignCheck = await api("/app/exam/token/check", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: { token: tokenB.token, device_fp: deviceA },
  });
  assert(foreignCheck.status === 409, "token siswa lain ditolak 409");
  const foreignEvent = d1(
    `SELECT ujian_id, detail FROM event_log WHERE type = 'CLAIM_GAGAL' AND detail LIKE '%TOKEN_BUKAN_MILIK%' ORDER BY id DESC LIMIT 1`,
  )[0];
  assert(foreignEvent && foreignEvent.ujian_id === examId, "CLAIM_GAGAL mencatat ujian_id");

  log("Preflight membawa token valid mengisi ujian_id pada audit perangkat (T2)");
  // A device check reporting an odd signal (developer options/adb on) is audited
  // as PERANGKAT_MENCURIGAKAN. With a valid token of this student attached, that
  // audit row must point at the exam; otherwise the teacher sees an empty column.
  // A blocked device is audited as ROOT_BLOKIR/EMULATOR_BLOKIR and must carry the
  // same exam id, so either verdict proves the attribution.
  const flaggedPreflight = await api("/app/preflight", {
    method: "POST",
    token: studentTokenA,
    body: {
      ...cleanPreflightBody(deviceA),
      // `dev_options`/`adb_enabled` alone score only 8 points (below the
      // "suspicious" threshold of 20), so an installed root manager is added to
      // reliably produce a device-risk audit row.
      signals: { ...CLEAN_SIGNALS, dev_options: true, adb_enabled: true, root_packages: ["com.topjohnwu.magisk"] },
      token: tokenA.token,
    },
  });
  assert(
    Array.isArray(flaggedPreflight.data.blokir) || flaggedPreflight.data.lolos === true,
    "preflight dengan token tetap dijawab server",
  );
  const flaggedRows = d1(
    `SELECT ujian_id, type FROM event_log
      WHERE type IN ('PERANGKAT_MENCURIGAKAN','ROOT_BLOKIR','EMULATOR_BLOKIR')
        AND siswa_id = (SELECT id FROM siswa WHERE username = '${usernameA}')
      ORDER BY id DESC LIMIT 1`,
  );
  assert(
    flaggedRows[0] && flaggedRows[0].ujian_id === examId,
    "event risiko perangkat mencatat ujian_id yang diklaim",
  );

  log("Token tidak hangus saat claim ditolak karena perangkat berbeda (T3)");
  // Student B is already inside the exam on `deviceB`; claiming from a second
  // phone is refused, and the token must stay usable (owner decision 24 Dec 2026:
  // only a really used token, or a locked session, may consume it).
  const secondaryExam = await api("/admin/ujian", {
    method: "POST",
    token: adminToken,
    body: {
      judul: `Ujian Token Ulang ${suffix}`,
      mapel: "Matematika",
      kelas_ids: [kelas.id],
      link_form: link,
      window_start: new Date(Date.now() - 300_000).toISOString(),
      window_end: new Date(Date.now() + 3_600_000).toISOString(),
    },
  });
  const secondaryExamId = secondaryExam.data.id;
  await api(`/admin/ujian/${secondaryExamId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: {},
  });
  const secondaryTokens = (await api(`/admin/ujian/${secondaryExamId}/tokens`, {
    token: adminToken,
  })).data;
  const secondaryTokenA = secondaryTokens.find((row) => row.username === usernameA);
  assert(secondaryTokenA, "token ujian kedua untuk siswa A dibuat");
  const otherDeviceA = deviceFp(`${usernameA}-perangkat-lain`);
  const otherClient = await ecdhClient();
  const otherAttestation = await attestationFor(
    studentTokenA,
    "CLAIM",
    secondaryTokenA.token,
    otherClient.publicB64,
    otherDeviceA,
  );
  const mismatchDevice = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenA,
    expectOk: false,
    body: {
      token: secondaryTokenA.token,
      client_ecdh_pub: otherClient.publicB64,
      device_fp: otherDeviceA,
      window_state: "SAFE",
      ...otherAttestation,
    },
  });
  const mismatchReason = mismatchDevice.json.error?.message ?? "";
  assert(
    mismatchDevice.status === 409 || mismatchDevice.status === 403 || mismatchDevice.status === 401,
    `claim perangkat lain ditolak (HTTP ${mismatchDevice.status}: ${mismatchReason})`,
  );
  const secondaryTokenAfter = d1(
    `SELECT used_at FROM token WHERE ujian_id = ${secondaryExamId}
       AND siswa_id = (SELECT id FROM siswa WHERE username = '${usernameA}')`,
  )[0];
  assert(
    secondaryTokenAfter && secondaryTokenAfter.used_at === null,
    "token tidak hangus setelah claim ditolak (perangkat berbeda)",
  );

  log("Guru bisa menerbitkan token baru untuk token terpakai tanpa sesi (T4)");
  const stuckUsername = `siswa${suffix.toLowerCase()}e`;
  await api("/admin/siswa", {
    method: "POST",
    token: adminToken,
    body: {
      username: stuckUsername,
      password,
      nama_display: "Siswa Terjebak",
      kelas_id: kelas.id,
    },
  });
  await api(`/admin/ujian/${secondaryExamId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: {},
  });
  const stuckRow = d1(
    `SELECT t.id, t.siswa_id FROM token t JOIN siswa s ON s.id = t.siswa_id
      WHERE t.ujian_id = ${secondaryExamId} AND s.username = '${stuckUsername}'`,
  )[0];
  assert(stuckRow, "token siswa terjebak dibuat");
  // Simulate a token consumed without a session (what a refused claim leaves behind
  // before T3; the rescue path must still exist for data already in that state).
  d1Exec(`UPDATE token SET used_at = '${new Date().toISOString()}' WHERE id = ${stuckRow.id}`);
  // `d1()` runs its own wrangler process: give the local D1 a moment before the
  // next write, otherwise the schema cache can hide the row from the next call.
  await new Promise((resolve) => setTimeout(resolve, 500));
  const stuckList = (await api(`/admin/ujian/${secondaryExamId}/tokens`, {
    token: adminToken,
  })).data.find((row) => row.username === stuckUsername);
  assert(stuckList && stuckList.tanpa_sesi === true, "token ditandai terpakai tanpa sesi");
  const stuckDevice = deviceFp(`${stuckUsername}-device`);
  const stuckLogin = await api("/app/login", {
    method: "POST",
    body: { username: stuckUsername, password, device_fp: stuckDevice },
  });
  // token/check only answers for an AKTIF exam. Activate the secondary exam only
  // now (T3 already verified that a different device cannot claim its token).
  const activateSecondary = await api(`/admin/ujian/${secondaryExamId}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "AKTIF" },
  });
  assert(activateSecondary.data.status === "AKTIF", "ujian sekunder aktif untuk uji token check");
  const usedWithoutSession = await api("/app/exam/token/check", {
    method: "POST",
    token: stuckLogin.data.session_token,
    body: { token: stuckList.token, device_fp: stuckDevice },
  });
  assert(usedWithoutSession.data.sudah_terpakai === true, "token terjebak terpakai");
  assert(
    usedWithoutSession.data.ada_sesi === false,
    "token terpakai tanpa sesi: ada_sesi=false (arahan ke terbit-ulang guru)",
  );
  const reissued = await api(`/admin/ujian/${secondaryExamId}/tokens/reissue`, {
    method: "POST",
    token: adminToken,
    body: { siswa_id: stuckRow.siswa_id },
  });
  assert(
    reissued.data.token && reissued.data.token !== stuckList.token,
    "token baru berbeda dari token lama",
  );
  const stuckAfter = d1(
    `SELECT used_at FROM token WHERE id = ${stuckRow.id}`,
  )[0];
  assert(stuckAfter && stuckAfter.used_at === null, "token baru berstatus belum dipakai");
  // The secondary exam exists only for this scenario; remove it so later steps
  // keep counting tokens of the main exam (the suite deletes exams it created).
  await api(`/admin/ujian/${secondaryExamId}`, { method: "DELETE", token: adminToken });

  log("Ujian AKTIF terkunci: PATCH ditolak 409 dan deadline sesi tidak bergeser");
  // Owner decision 23 Dec 2026: an activated exam is frozen (only DRAF is
  // editable), so the old "shift the close time and move every live deadline"
  // flow is gone. This proves the server refuses the change AND that no session
  // deadline moves when a client still tries.
  const extraBeforeLock = await api("/admin/extra-time", {
    method: "POST",
    token: adminToken,
    body: { sesi_id: sesiB, menit: 1 },
  });
  assert(extraBeforeLock.data.extra_time_sec === 60, "sesi B punya waktu tambahan");
  const examBeforeLock = await api(`/admin/ujian/${examId}`, { token: adminToken });
  assert(examBeforeLock.data.status === "AKTIF", "ujian berstatus AKTIF sebelum percobaan ubah");
  const beforeLock = d1(
    `SELECT id, ends_at, extra_time_sec, status FROM sesi_ujian WHERE ujian_id = ${examId}`,
  );
  const lockAttempt = await api(`/admin/ujian/${examId}`, {
    method: "PATCH",
    token: adminToken,
    body: {
      window_end: new Date(Date.parse(examBeforeLock.data.window_end) + 600_000).toISOString(),
    },
    expectOk: false,
  });
  assert(lockAttempt.status === 409, "PATCH ujian AKTIF ditolak HTTP 409");
  assert(
    lockAttempt.json.error.code === "VALIDASI_GAGAL",
    "kode penolakan ubah ujian aktif = VALIDASI_GAGAL",
  );
  const afterLock = await api(`/admin/ujian/${examId}`, { token: adminToken });
  assert(afterLock.data.window_end === examBeforeLock.data.window_end, "jadwal tutup tidak berubah");
  const afterLockRows = d1(
    `SELECT id, ends_at, extra_time_sec, status FROM sesi_ujian WHERE ujian_id = ${examId}`,
  );
  for (const row of beforeLock) {
    const now = afterLockRows.find((item) => item.id === row.id);
    assert(now && now.ends_at === row.ends_at, `ends_at sesi ${row.id} tidak bergeser`);
    assert(now && now.extra_time_sec === row.extra_time_sec, "extra_time_sec tidak berubah");
  }

  log("Selesai otomatis dari deteksi/AUTO tidak berlaku; waktu habis selalu WAKTU_HABIS");
  const usernameD = `siswa${suffix.toLowerCase()}d`;
  const deviceD = deviceFp(`${usernameD}-device`);
  await api("/admin/siswa", {
    method: "POST",
    token: adminToken,
    body: {
      username: usernameD,
      password,
      nama_display: "Siswa Empat",
      kelas_id: kelas.id,
    },
  });
  const generatedD = await api(`/admin/ujian/${examId}/tokens/generate`, {
    method: "POST",
    token: adminToken,
    body: {},
  });
  // The generate endpoint fills every active student of the exam classes that has
  // no token yet, so the batch size is not always exactly one.
  assert(generatedD.data.dibuat >= 1, "token manual untuk siswa D dibuat");
  const tokenRowsD = await api(`/admin/ujian/${examId}/tokens`, { token: adminToken });
  const tokenD = tokenRowsD.data.find((row) => row.username === usernameD);
  assert(tokenD && tokenPattern.test(tokenD.token), "token siswa D valid");
  const manualTokenAudit = await api("/admin/events?type=ADMIN_ACTION&limit=20", {
    token: adminToken,
  });
  assert(
    manualTokenAudit.data.some((row) => {
      const detail = JSON.parse(row.detail);
      return detail.action === "BUAT_TOKEN_MANUAL" && detail.ujian_id === examId;
    }),
    "pembuatan token manual tercatat di audit",
  );
  const loginD = await api("/app/login", {
    method: "POST",
    body: { username: usernameD, password, device_fp: deviceD },
  });
  const studentTokenD = loginD.data.session_token;
  const preflightD = await api("/app/preflight", {
    method: "POST",
    token: studentTokenD,
    body: cleanPreflightBody(deviceD),
  });
  assert(preflightD.data.lolos === true, "preflight siswa D lolos");
  const clientD = await ecdhClient();
  const claimDAttestation = await attestationFor(
    studentTokenD,
    "CLAIM",
    tokenD.token,
    clientD.publicB64,
    deviceD,
  );
  const claimD = await api("/app/exam/claim", {
    method: "POST",
    token: studentTokenD,
    body: {
      token: tokenD.token,
      client_ecdh_pub: clientD.publicB64,
      device_fp: deviceD,
      ...claimDAttestation,
    },
  });
  const sesiD = claimD.data.sesi_id;
  assert(sesiD && sesiD !== sesiId && sesiD !== sesiB, "sesi siswa D dibuat");

  const autoRejected = await api("/app/exam/finish", {
    method: "POST",
    token: studentTokenD,
    expectOk: false,
    body: { sesi_id: sesiD, mode: "AUTO", submitted_detected: true },
  });
  assert(autoRejected.status === 409, "finish AUTO ditolak 409");
  assert(autoRejected.json.error.code === "VALIDASI_GAGAL", "kode finish AUTO ditolak");
  const beatD = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenD,
    body: {
      sesi_id: sesiD,
      events: [],
      client_time: new Date().toISOString(),
      submitted_detected: true,
    },
  });
  assert(beatD.data.status === "BERJALAN", "sinyal deteksi tidak mengakhiri sesi aktif");
  assert(beatD.data.submitted_detected === true, "field legacy tetap di-echo untuk APK v16");
  const stillRunningRows = d1(
    `SELECT status, submitted_detected, finish_mode FROM sesi_ujian WHERE id = '${sesiD}'`,
  );
  assert(stillRunningRows[0].status === "BERJALAN", "status DB tetap BERJALAN");
  assert(stillRunningRows[0].submitted_detected === 0, "sinyal deteksi tidak disimpan ke DB");

  const pastIso = new Date(Date.now() - 60_000).toISOString();
  d1(`UPDATE sesi_ujian SET ends_at = '${pastIso}' WHERE id = '${sesiD}'`);
  const expiredBeatD = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenD,
    body: {
      sesi_id: sesiD,
      events: [],
      client_time: new Date().toISOString(),
      submitted_detected: true,
    },
  });
  assert(expiredBeatD.data.status === "WAKTU_HABIS", "waktu habis mengalahkan sinyal terkirim");
  const expiredRowsD = d1(
    `SELECT status, finish_mode FROM sesi_ujian WHERE id = '${sesiD}'`,
  );
  assert(expiredRowsD[0].status === "WAKTU_HABIS", "status DB WAKTU_HABIS");
  assert(expiredRowsD[0].finish_mode === "EXPIRED", "mode DB EXPIRED");
  const expiredEventsD = d1(
    `SELECT type FROM event_log WHERE sesi_id = '${sesiD}' AND type IN ('WAKTU_HABIS','SELESAI_AUTO')`,
  );
  assert(expiredEventsD.some((row) => row.type === "WAKTU_HABIS"), "event WAKTU_HABIS tercatat");
  assert(!expiredEventsD.some((row) => row.type === "SELESAI_AUTO"), "SELESAI_AUTO tidak ditulis");
  const lateManualD = await api("/app/exam/finish", {
    method: "POST",
    token: studentTokenD,
    body: { sesi_id: sesiD, mode: "MANUAL", submitted_detected: true },
  });
  assert(lateManualD.data.status === "WAKTU_HABIS", "finish manual setelah waktu habis tidak mengubah status");
  assert(lateManualD.data.finish_mode === "EXPIRED", "finish terlambat tetap mode EXPIRED");

  log("Finish dengan window_state FLOATING ditolak 409 (c)");
  const floatingFinish = await api("/app/exam/finish", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: {
      sesi_id: sesiB,
      mode: "MANUAL",
      submitted_detected: false,
      window_state: "FLOATING",
    },
  });
  assert(floatingFinish.status === 409, "finish FLOATING 409");
  assert(floatingFinish.json.error.code === "VALIDASI_GAGAL", "kode finish FLOATING");
  const stillRunning = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenB,
    body: {
      sesi_id: sesiB,
      client_time: new Date().toISOString(),
      window_state: "SAFE",
    },
  });
  assert(stillRunning.data.status === "BERJALAN", "sesi B masih BERJALAN setelah finish ditolak");

  log("1x MULTI_WINDOW via SPLIT langsung TERKUNCI (a)");
  const splitEventBeat = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenB,
    body: {
      sesi_id: sesiB,
      client_time: new Date().toISOString(),
      events: [{ type: "MULTI_WINDOW", detail: { via: "SPLIT", duration_ms: 1000 } }],
    },
  });
  assert(splitEventBeat.data.status === "TERKUNCI", "SPLIT langsung TERKUNCI");
  assert(splitEventBeat.data.exit_forced_count === 0, "SPLIT tidak dihitung sebagai strike");
  const lockedFinish = await api("/app/exam/finish", {
    method: "POST",
    token: studentTokenB,
    expectOk: false,
    body: { sesi_id: sesiB, mode: "MANUAL", submitted_detected: false },
  });
  assert(lockedFinish.status === 423, "finish sesi terkunci 423");
  assert(lockedFinish.json.error.code === "TERKUNCI", "kode TERKUNCI pada finish");

  log("Heartbeat window_state SPLIT mengunci sesi (e)");
  const backupB1 = await api("/admin/backup-token", {
    method: "POST",
    token: adminToken,
    body: { sesi_id: sesiB },
  });
  await api("/app/exam/unlock", {
    method: "POST",
    token: studentTokenB,
    body: { sesi_id: sesiB, backup_token: backupB1.data.token, device_fp: deviceB },
  });
  const splitWindowBeat = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenB,
    body: {
      sesi_id: sesiB,
      client_time: new Date().toISOString(),
      window_state: "SPLIT",
    },
  });
  assert(splitWindowBeat.data.status === "TERKUNCI", "heartbeat window_state SPLIT terkunci");

  log("3x MULTI_WINDOW via FLOATING -> TERKUNCI (b)");
  const backupB2 = await api("/admin/backup-token", {
    method: "POST",
    token: adminToken,
    body: { sesi_id: sesiB },
  });
  await api("/app/exam/unlock", {
    method: "POST",
    token: studentTokenB,
    body: { sesi_id: sesiB, backup_token: backupB2.data.token, device_fp: deviceB },
  });
  for (let index = 1; index <= 3; index += 1) {
    const floatingBeat = await api("/app/heartbeat", {
      method: "POST",
      token: studentTokenB,
      body: {
        sesi_id: sesiB,
        client_time: new Date().toISOString(),
        events: [{ type: "MULTI_WINDOW", detail: { via: "FLOATING", duration_ms: 500 } }],
      },
    });
    assert(floatingBeat.data.exit_forced_count === index, `strike FLOATING ${index}`);
    if (index === 3) {
      assert(floatingBeat.data.status === "TERKUNCI", "3x FLOATING TERKUNCI");
    }
  }

  log("Monitor menampilkan flag MULTI_WINDOW pra-sesi (h)");
  const preSessionSplitRows = d1(
    `SELECT COUNT(*) AS n FROM event_log e JOIN siswa s ON s.id = e.siswa_id
     WHERE s.username = '${usernameB}' AND e.type = 'MULTI_WINDOW' AND e.sesi_id IS NULL`,
  );
  assert(
    preSessionSplitRows[0].n >= 1,
    "event MULTI_WINDOW pra-sesi tercatat tanpa sesi",
  );
  const monitorB = await api(`/admin/monitor?ujian_id=${examId}`, { token: adminToken });
  const rowB = monitorB.data.siswa.find((row) => row.username === usernameB);
  assert(rowB, "baris monitor siswa B ada");
  assert(rowB.flags.includes("MULTI_WINDOW"), "flag MULTI_WINDOW muncul di monitor");
  assert(rowB.status === "TERKUNCI", "status monitor siswa B TERKUNCI");
  assert(rowB.device_risk !== null, "monitor mengirim detail risiko perangkat");
  assert(rowB.device_risk.skor >= 20, "monitor mengirim skor risiko perangkat");
  assert(
    rowB.device_risk.flags.includes("source_dir_suspicious"),
    "monitor mengirim daftar flag risiko perangkat",
  );

  log("Preflight siswa B sebelum uji rate limit claim");
  const preflightB = await api("/app/preflight", {
    method: "POST",
    token: studentTokenB,
    body: cleanPreflightBody(deviceB),
  });
  assert(preflightB.data.lolos === true, "preflight siswa B lolos");

  log("Rate limit claim 5 kegagalan / (IP+siswa) + cap 30 / IP");
  const wrongClient = await ecdhClient();
  let rateLimited = false;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await api("/app/exam/claim", {
      method: "POST",
      token: studentTokenB,
      expectOk: false,
      body: {
        token: "AAAAAA",
        client_ecdh_pub: wrongClient.publicB64,
        device_fp: deviceB,
      },
    });
    if (response.status === 429 || response.json.error?.code === "RATE_LIMIT") {
      rateLimited = true;
    }
  }
  assert(rateLimited, "rate limit aktif setelah kegagalan berulang");

  log("Reset password & nonaktifkan siswa memutus sesinya (tanpa ujian aktif)");
  const resetSiswa = await api(`/admin/siswa/${siswaA.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { password: "passwordbaru123" },
  });
  assert(resetSiswa.data.id === siswaA.id, "password siswa direset");
  const studentSessionAfterReset = await api("/app/profile", {
    token: studentTokenA,
    expectOk: false,
  });
  assert(studentSessionAfterReset.status === 401, "sesi siswa diputus setelah reset password");
  const loginAfterReset = await api("/app/login", {
    method: "POST",
    body: { username: usernameA, password: "passwordbaru123", device_fp: deviceA },
  });
  assert(loginAfterReset.data.session_token.length > 40, "siswa bisa login dengan password baru");
  await api(`/admin/siswa/${siswaA.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "NONAKTIF" },
  });
  const loginAfterDeactivate = await api("/app/login", {
    method: "POST",
    expectOk: false,
    body: { username: usernameA, password: "passwordbaru123", device_fp: deviceA },
  });
  assert(loginAfterDeactivate.status === 401, "siswa nonaktif tidak bisa login");
  await api(`/admin/siswa/${siswaA.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "AKTIF" },
  });

  log("Logout admin memutus sesi (e)");
  const logoutLogin = await api("/admin/login", {
    method: "POST",
    body: { username: ownerUser, password: ownerPass },
  });
  const logoutToken = logoutLogin.data.session_token;
  const logout = await api("/admin/logout", { method: "POST", token: logoutToken });
  assert(logout.data.keluar === true, "logout mengembalikan keluar true");
  const afterLogout = await api("/admin/me", { token: logoutToken, expectOk: false });
  assert(afterLogout.status === 401, "sesi admin diputus setelah logout");
  assert(
    afterLogout.json.error.code === "SESI_KEDALUARSA",
    "logout memakai kode sesi berakhir, bukan perangkat lain",
  );

  log("Tutup otomatis menghormati ekstra waktu sesi terkunci dan mencatat WAKTU_HABIS (B-02)");
  // The logout test above rotated the owner's active session, so this last
  // scenario needs a fresh admin token.
  const closeAdminLogin = await api("/admin/login", {
    method: "POST",
    body: { username: ownerUser, password: ownerPass },
  });
  const closeAdminToken = closeAdminLogin.data.session_token;
  const beforeWindowClose = d1(
    `SELECT status, ends_at, extra_time_sec, finish_mode FROM sesi_ujian WHERE id = '${sesiB}'`,
  )[0];
  assert(beforeWindowClose.status === "TERKUNCI", "sesi B terkunci sebelum jendela ditutup");
  assert(beforeWindowClose.extra_time_sec === 60, "sesi B tetap memiliki ekstra waktu 60 detik");
  const examBeforeWindowClose = await api(`/admin/ujian/${examId}`, { token: closeAdminToken });
  assert(
    Date.parse(beforeWindowClose.ends_at) > Date.parse(examBeforeWindowClose.data.window_end),
    "ends_at B melewati window_end karena ekstra waktu",
  );
  const closedWindow = new Date(Date.now() - 60_000).toISOString();
  d1(`UPDATE ujian SET window_end = '${closedWindow}' WHERE id = ${examId}`);
  const monitorAfterWindow = await api(`/admin/monitor?ujian_id=${examId}`, {
    token: closeAdminToken,
  });
  assert(monitorAfterWindow.data.ujian.status === "SELESAI", "ujian ditutup otomatis di window_end");
  const afterWindow = d1(
    `SELECT status, finish_mode FROM sesi_ujian WHERE id = '${sesiB}'`,
  )[0];
  assert(afterWindow.status === "TERKUNCI", "sesi terkunci dengan ekstra waktu tidak ikut ditutup saat window_end");
  assert(afterWindow.finish_mode === null, "finish_mode sesi yang masih aktif tetap kosong");
  const earlyExpiry = d1(
    `SELECT COUNT(*) AS n FROM event_log WHERE sesi_id = '${sesiB}' AND type = 'WAKTU_HABIS'`,
  )[0];
  assert(earlyExpiry.n === 0, "belum ada WAKTU_HABIS saat ekstra waktu masih tersisa");
  const beatDuringExtra = await api("/app/heartbeat", {
    method: "POST",
    token: studentTokenB,
    body: {
      sesi_id: sesiB,
      events: [],
      client_time: new Date().toISOString(),
      window_state: "SAFE",
    },
  });
  assert(beatDuringExtra.data.status === "TERKUNCI", "heartbeat tetap diterima selama ekstra waktu");

  const pastExtra = new Date(Date.now() - 1_000).toISOString();
  d1(`UPDATE sesi_ujian SET ends_at = '${pastExtra}' WHERE id = '${sesiB}'`);
  const monitorAfterExtra = await api(`/admin/monitor?ujian_id=${examId}`, {
    token: closeAdminToken,
  });
  assert(monitorAfterExtra.data.ujian.status === "SELESAI", "ujian tetap SELESAI setelah ekstra waktu habis");
  const afterExtra = d1(
    `SELECT status, finish_mode FROM sesi_ujian WHERE id = '${sesiB}'`,
  )[0];
  assert(afterExtra.status === "WAKTU_HABIS", "sesi ditutup setelah ekstra waktu habis");
  assert(afterExtra.finish_mode === "LOCKED", "finish_mode LOCKED untuk sesi TERKUNCI yang habis");
  const expiryEvents = d1(
    `SELECT detail FROM event_log WHERE sesi_id = '${sesiB}' AND type = 'WAKTU_HABIS'`,
  );
  assert(expiryEvents.length === 1, "tepat satu event WAKTU_HABIS untuk sesi B");
  assert(
    JSON.parse(expiryEvents[0].detail).finish_mode === "LOCKED",
    "detail event WAKTU_HABIS memuat finish_mode LOCKED",
  );

  console.log("");
  console.log(`SMOKE OK — ujian #${examId}, sesi ${sesiId}`);
  console.log(`Siswa: ${usernameA}, ${usernameB}; kelas: ${kelasNama}`);
}

main().catch((error) => {
  console.error("");
  console.error(error instanceof Error ? error.stack : String(error));
  process.exit(1);
});
