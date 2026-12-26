# AGENTS.md — Aturan Operasional untuk AI Eksekutor

> **Wajib dibaca agent coding (Claude Code / Cursor / Codex / DeepSeek / lainnya) SEBELUM menulis kode.**
> Aturan di sini LEBIH KUAT daripada preferensi agent. Fakta proyek, kontrak API, dan daftar keputusan
> ada di `README.md`. Antrean kerja + catatan sesi terakhir ada di `docs/SISA-PEKERJAAN.md`.
> **Kalau ragu: kode yang berjalan menang; baca kode, lalu perbarui dokumen di commit yang sama.**

## 0. Hierarki sumber kebenaran

1. **Kode + perilaku produksi** — kenyataan yang benar-benar dipakai. Menang atas dokumen mana pun.
2. **AGENTS.md** (file ini) — aturan kerja, larangan, Definition of Done.
3. **`README.md`** — fakta proyek, stack, model data, kontrak API, kripto, desain, keputusan penting.
4. **`PANDUAN-DEPLOY.md`** — prosedur manusia (pasang, deploy, APK, backup, troubleshooting).
5. **`docs/SISA-PEKERJAAN.md`** — antrean kerja aktif + status sesi terakhir. Bukan arsip.

**Dokumentasi resmi HANYA 4 file di atas** (sejak 13 Des 2026). `docs/PLAN-UjianKu-AdminUjian.md`
dan `DECISIONS.md` sudah **dihapus**; riwayat lengkapnya tetap ada di git history. Komentar kode yang
masih menyebut `PLAN <bagian>` atau `DECISIONS <tanggal>` adalah **rujukan historis**; peta konversi
nomor PLAN → bagian README ada di README §12. Jangan membuat file `.md` baru.

## 1. Konteks proyek (30 detik)

| Hal | Nilai |
|---|---|
| Produk | **UjianKu** (APK Android, Expo SDK 58 / RN 0.88) + **AdminUjian** (Vite 8 + React 19 SPA) |
| Fungsi | Akun siswa + token unik per ujian → WebView membuka Google/Microsoft Form → server mencatat kehadiran, waktu, audit |
| Server | Cloudflare Workers **free tier** (Hono 4 + D1). Tanpa WebSocket, Durable Objects, KV untuk tulisan rutin, layanan berbayar |
| Build | EAS Build **free tier** = 15 build Android/bulan **per akun Expo**. Selalu cek `eas build:list` sebelum build. Akun aktif **`fredy09rizky`** (project `@fredy09rizky/ujianku`, ID `3a62b468-f189-4ff4-8094-a896db58ba02`); akun lama `fredyyusufrizky` kuota habis. APK FINISHED terakhir: **v21** (build `bc59ee54-6aae-4aa7-8de9-a82a211636bf`, versionCode 21, commit `452de23`, 26 Des 2026 17.49 WIB; artefak `ujianku-v21-arm.apk` 58.831.965 byte, SHA-256 `155A2773…36E46D`, sudah diunduh & checksum cocok; belum diuji HP) membawa D1/D2/D4. Sebelumnya **v20** (build `23f86567`, versionCode 20, commit `fd18b6a`, FINISHED 16.22 WIB, artefak 58.830.389 byte, SHA-256 `D24169CF…B6BC3`; belum diuji HP). Gate produksi `MIN_APP_BUILD=19`; Worker produksi `abf6ed3c-1ca7-44b3-a47a-2c7a7c599cfe` (26 Des, D1/D2 + perbaikan worker sebelumnya, migrasi `0014`). v15 teruji HP 16–17 Des; v17 teruji sebagian; v18–v21 belum; bagikan v21 setelah lolos uji HP |
| Node.js | **26** (batas `engines`: expo 58 `^22.13‖^24.3‖^26‖>=27`, vite 8 `^20.19‖>=22.12`, wrangler `>=22.12`) |
| Pengguna | 1 sekolah, ±300 siswa, 1 pemilik + beberapa guru (role `ADMIN`) |
| Akun | Tepat 1 `OWNER`; guru dibatasi kelas yang ditugaskan (`admin_kelas`) dan tidak boleh membuka Pengaturan/Akun |
| Distribusi | APK manual via guru, TIDAK masuk Play Store |
| Desain | Linear light product UI + standar "nuansa"; palet + token turunan hanya di `apps/admin/src/index.css` (`@theme`) dan `apps/mobile/src/theme.ts` |
| Bahasa | **SEMUA teks UI = Bahasa Indonesia**. Kode/komentar = Inggris. |
| Struktur repo | `apps/mobile/`, `apps/admin/`, `worker/`, `packages/shared/`, `docs/` (jangan diubah) |

## 2. Perintah penting

```bash
npm install && npm run typecheck          # pasang + cek tipe semua workspace
npm run dev:worker                        # worker + admin di http://127.0.0.1:8787
npm run dev:admin                         # Vite saja di :5173
npm run db:migrate:local                  # migrasi D1 lokal
npm run db:migrate:remote                 # migrasi D1 produksi
npm run deploy:worker                     # build admin + deploy worker
npm run test:logic                        # logika murni (token, CSV, WIB, event, skoring)
npm run test:envelope                     # kripto envelope (ECDH/HKDF/AES-GCM/Ed25519)
npm run test:smoke                        # butuh dev:worker + owner lokal
npm run test:ui                           # butuh dev:worker + data + Edge/Chrome
cd apps/mobile && npx expo start          # iterasi harian (Expo Go / dev client)
```

## 3. Aturan keras P0 (pelanggaran = gagal review)

**Arsitektur**
- [ ] **Server-authoritative.** Semua keputusan (valid token, mulai/habis waktu, kunci, counter keluar paksa, ekstra waktu, skor perangkat) dihitung di Worker. Client hanya melapor & menampilkan.
- [ ] **Nol rahasia di APK.** Konstanta tertanam hanya: public verify key Ed25519 + hash tanda tangan APK.
- [ ] **Jangan pernah log** plaintext token, password, link form, kunci kripto, atau IP mentah. IP disimpan sebagai HMAC.
- [ ] **Server = satu-satunya sumber waktu.** Simpan UTC, tampil WIB, `server_time` di SETIAP response JSON API (unduhan CSV/dokumen HTML adalah file, bukan envelope), timer client selalu re-sync.
- [ ] **Hemat kuota:** heartbeat 90 dtk ±10% jitter (60–180), event dibatch (maks 50), monitor 1 request agregat tiap 15 dtk. DILARANG WebSocket, Durable Objects, API berbayar.
- [ ] **Dependensi hanya yang tercatat di README §2 dan `package.json` workspace.** Tambahan butuh alasan kuat + gratis + dicatat di README §11.

**Batasan platform Android (jangan lawan OS)**
- [ ] DILARANG `WifiManager.setWifiEnabled` / toggle data → pakai `Settings.Panel.ACTION_INTERNET_CONNECTIVITY` (`openInternetPanel`, APK lama: Android <10 tidak punya panel → tampilkan instruksi, jangan lempar ke Settings).
- [ ] DILARANG memblokir tombol home paksa → pakai deteksi `AppState` + counter keluar paksa + screen pinning.
- [ ] DILARANG **Device Owner / MDM / kiosk penuh** yang tidak bisa dibatalkan siswa. YANG DIIZINKAN: `startLockTask()` untuk **screen pinning yang dikonfirmasi pengguna** — selalu didampingi deteksi keluar + audit (`KIOSK_PINNED` / `KIOSK_NOT_SUPPORTED` / `KIOSK_EXIT_ATTEMPT`). Implementasi: `UjiankuCoreModule.startExamKiosk()` via `apps/mobile/src/lib/kiosk.ts`, dipanggil layar S6.
- [ ] Screenshot/recording dicegah via FLAG_SECURE (`expo-screen-capture`). Di perangkat root, screen-record sistem tidak bisa diblokir total — terima batasan ini.
- [ ] Split-screen/aplikasi mengambang: pakai window guard native (`onWindowState`) + blokir form + event `MULTI_WINDOW`; SPLIT = server langsung TERKUNCI, FLOATING = strike bertahap. Jangan mengklaim overlay aplikasi lain terdeteksi 100%.
- [ ] Pemeriksaan perangkat (APK v11+; v13+ menambah properti sistem/`os.version`): APK hanya **mengumpulkan sinyal mentah tri-state**; **bobot/ambang skor HANYA di server** (`worker/src/lib/scoring.ts`), tidak boleh ada di APK. **`signals` WAJIB** di `/app/preflight`; APK lama tanpa sinyal ditolak. Jangan klaim deteksi VM/root 100%.
- [ ] `<queries>` eksplisit + `REQUIRE_SECURE_ENV` di manifest adalah bagian deteksi perangkat; jangan diganti `QUERY_ALL_PACKAGES` tanpa keputusan pemilik. DILARANG menambahkan HMAC/secret baru di APK.
- [ ] Volume/panggilan: saat S6 turunkan volume media/notifikasi/dering (best effort) lalu pulihkan; **panggilan masuk tidak boleh dihitung pelanggaran atau mengunci sesi**. Izin **Jangan Ganggu (DND) opsional/non-blocking** diminta di layar pemeriksaan; bila diberikan, filter `NONE` aktif selama S6 dan dipulihkan setelahnya; tombol volume fisik ditelan selama S6. Tetap DILARANG mengklaim bisa memblokir panggilan. **Label UI: "Mode senyap (Opsional)"** — mode ini tidak wajib.

**Layar ujian S6 (chrome aplikasi)**
- [ ] Panel bawah: **Kecerahan**, tombol **Muat ulang**, **Petunjuk**, **Selesai**. Tombol Jaringan **bukan** di panel bawah; letaknya di overlay offline, tepat **di bawah tombol "Periksa koneksi"**.
- [ ] **Muat ulang** memuat ulang halaman form (WebView) setelah konfirmasi karena jawaban yang belum dikirim bisa hilang, lalu **terkunci 10 detik** (label hitung mundur "Tunggu N dtk") agar tidak bisa dispam. Jangan menghapus jeda ini.
- [ ] **Selesai hanya manual saat online**: tombol Selesai → konfirmasi → `POST /app/exam/finish {mode:"MANUAL"}`. Tidak boleh ada deteksi otomatis submit (teks `formResponse`/pesan `SUBMITTED`), tidak ada `SELESAI_AUTO`, dan tidak ada antrean finish offline. Waktu habis selalu `WAKTU_HABIS`.
- [ ] **Navigasi form tidak diblokir berdasarkan host**: jangan kembalikan `KNOWN_FORM_HOSTS`/`onShouldStartLoadWithRequest` allowlist tanpa keputusan pemilik. WebView tetap hanya memuat HTTPS (`originWhitelist` HTTPS, NSC melarang cleartext); tautan HTTPS apa pun di dalam form boleh terbuka.
- [ ] **Android Key Attestation wajib untuk claim/resume**: APK membuat kunci EC P-256 baru di AndroidKeyStore dengan `attestationChallenge` = nonce dari `POST /app/integrity/challenge` (nonce sekali pakai, ±74 byte karena Android menolak >128 byte), menandatangani pesan kanonik `buildAttestationMessage`, dan mengirim `attestation_chain`/`attestation_signature`/`attestation_nonce`. Worker wajib memverifikasi rantai ke root Google RSA 4096 + ECDSA P-384 (RKP), KeyDescription (paket `id.smk.ujianku`, SHA-256 sertifikat signing, challenge, origin GENERATED, TEE/StrongBox, `deviceLocked`, `verifiedBootState` VERIFIED), tanda tangan bukti, dan serial terhadap **CRL Google** (`attestation_crl`, Cron 6 jam; fail-open last-known-good bila daftar belum ada). Masa berlaku sertifikat **hanya** dilewati untuk rantai root RSA pabrik pra-2021 (`serialNumber=f92009e853b6b045`); root PQC ML-DSA belum di-pin (Android 17/KeyMint 5+, ML-DSA-65/87). Jangan pernah melonggarkan menjadi “izinkan bila gagal”; HP tanpa hardware keystore Google-rooted ditolak. Play Integrity tidak dipakai (butuh Play Console).
- [ ] **Force update**: semua `/app/*` wajib `X-App-Build >= MIN_APP_BUILD` — nilai ada di `worker/wrangler.jsonc` (bukan konstanta kode) dan `npm run deploy:worker` menolak bila gate > `APP_BUILD_CODE` repo; build lama/tanpa header mendapat HTTP 426 `VERSI_APLIKASI_KEDALUARSA`; APK v17 mengganti seluruh layar dengan `UpdateRequiredScreen`.

**Akun, role, dan sesi**
- [ ] Tepat satu akun `OWNER` (indeks unik parsial `idx_admin_single_owner`); role tidak bisa diubah dari UI, akun pemilik tidak bisa dihapus, ubah password sendiri wajib password lama lalu logout.
- [ ] Guru (`ADMIN`) hanya mengelola kelas yang ditugaskan (`admin_kelas`), tanpa Pengaturan/Akun; **melihat/memantau ujian untuk kelasnya (termasuk buatan pemilik)**, tetapi **mengubah/menghapus/mengaktifkan/membuat token hanya ujian buatannya yang seluruh kelas sasarannya masih ditugaskan** (ada kelas dicabut → hanya OWNER; monitor/cetak tetap dibatasi kelas aktif); **data siswa (monitor, kartu token, ekspor, berita acara) dibatasi kelasnya**; pelanggaran cakupan → 403.
- [ ] Password pemilik/guru minimal **12 karakter**, tolak password umum dan yang memuat username; password siswa minimal 6. Reset/ubah password memutus sesi; ubah password sendiri wajib password lama, dibatasi 5 kegagalan/10 menit, dan diaudit.
- [ ] Impor CSV: jurusan/kelas baru hanya dibuat bila **OWNER** mengirim `buat_kelas_baru:true` (centang eksplisit di UI, default mati). Guru tidak pernah membuat master data lewat impor; baris dengan master tak dikenal ditolak.
- [ ] Satu akun = satu sesi aktif. Reset password/nonaktifkan akun memutus sesi. Siswa dengan sesi ujian aktif tidak boleh dihapus/dinonaktifkan/reset password/diubah nama/kelas (`AKUN_SEDANG_UJIAN`). Saat sesi ujian aktif: login dari perangkat berbeda ditolak 409 `SESIBERJALAN_DI_PERANGKAT_LAIN` tanpa merotasi sesi HP yang mengerjakan; login ulang dari perangkat yang sama memakai `active_session_id` yang ada (tanpa menulis/memutar sesi).
- [ ] **Satu siswa = satu sesi ujian aktif**: claim ujian lain saat masih ada sesi `BERJALAN/TERPUTUS/TERKUNCI` ditolak `SESIBERJALAN_DI_PERANGKAT_LAIN` (409) dan profil menampilkan `bisa_claim=false`.
- [ ] Token ujian dibuat otomatis saat ujian DRAF→AKTIF; tombol manual hanya untuk siswa baru.
- [ ] **Kebijakan token (keputusan pemilik 24 Des 2026)**: token ujian **hanya hangus** bila benar-benar membuat sesi, atau bila sesinya terkunci dan dibuka dengan token cadangan. Claim yang ditolak karena ujian tidak aktif, di luar jadwal, kelas tidak sesuai, perangkat berbeda, atau sertifikat HP gagal **tidak boleh menghanguskan token** — reservasi `token.used_at` baru diambil setelah semua pemeriksaan itu lolos; kegagalan setelah reservasi wajib melepasnya dengan guard `NOT EXISTS` (jangan menambah jalur yang meninggalkan token terpakai tanpa sesi). Token divalidasi **sebelum** pemeriksaan perangkat (`POST /app/exam/token/check`); klien wajib mengirim token sesi login pada panggilan ini; jalur penyelamat `POST /admin/ujian/:id/tokens/reissue` (+ penanda `tanpa_sesi`) wajib tetap ada.
- [ ] **Ujian hanya bisa diubah selama `DRAF`** (`examIsEditable` di `packages/shared/src/exam.ts`). Ujian yang sudah `AKTIF`/`SELESAI`/`DIBATALKAN` menolak `PATCH /admin/ujian/:id` dengan 409; satu-satunya `PATCH` yang diizinkan adalah pembatalan `{status:"DIBATALKAN"}`. Tombol "Ubah" dan field `UjianForm` mengikuti aturan yang sama — jangan menambah jalur ubah-ujian-aktif tanpa keputusan pemilik.

**Kripto (ikuti README §4 PERSIS)**
- [ ] Claim: ECDH P-256 ephemeral → HKDF-SHA256 (salt=nonce, info=`"ujianku-link-v1"`) → AES-256-GCM → tanda tangan Ed25519 atas string `server_pub_b64url + "." + client_pub_b64url + "." + token_id + "." + iat`.
- [ ] Nonce/IV selalu baru dari CSPRNG, tidak pernah dipakai 2x dengan key sama.
- [ ] `aes_key` hanya di memori, dinolkan setelah pakai; TIDAK PERNAH di response/log/error/persisten.
- [ ] Token & token cadangan disimpan `HMAC-SHA256(key=TOKEN_PEPPER, message=token)` base64url (bukan urutan sebaliknya). Plaintext token hanya muncul 1x di response generate + kartu token cetak.
- [ ] Server: `crypto.subtle` bawaan Workers. Aplikasi: `@noble/curves` + `@noble/hashes` + `@noble/ciphers` + `react-native-get-random-values`.

**Kualitas kode**
- [ ] TypeScript strict, **tanpa `any`**; validasi input server pakai zod; error konsisten (`packages/shared/src/errors.ts`).
- [ ] D1 migration terurut & idempotent; tabel/indeks setara README §3.
- [ ] UI ikut palet + token turunan resmi. Tanpa framework CSS lain, tanpa dark mode, tanpa gradient/glassmorphism/animasi berat.
- [ ] AdminUjian **mobile-first**: wajib teruji di 360px; tabel jadi kartu di <768px.
- [ ] **Tanpa placeholder, TODO tertinggal, atau stub palsu.** Fitur belum jadi TIDAK BOLEH muncul di UI.
- [ ] Password PBKDF2 (iterasi tetap 30.000, jangan diubah); link form di DB terenkripsi AES-256-GCM; `event_log` append-only; body JSON dibatasi 128 KiB sebelum di-parse.

## 4. Cheat sheet konstanta

| Konstanta | Nilai |
|---|---|
| Token ujian | 6 karakter, `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (tanpa 0,O,1,I) |
| Token cadangan | 8 karakter, alfabet sama |
| Penyimpanan token | `HMAC-SHA256(key=TOKEN_PEPPER, message=token)` → base64url |
| Keluar paksa | 3x (bawaan; settings **1–3**) → TERKUNCI → wajib token cadangan → counter reset |
| Heartbeat | 90 dtk ±10% jitter (settings 60–180) |
| Monitor guru | Polling 15 dtk, 1 request agregat |
| Popup T-60 | Tombol "Mengerti" nonaktif 5 dtk lalu aktif |
| Offline tolerance | 5 menit (settings 60–1800 dtk); event diantrekan; **tidak ada grace submit otomatis**; finish manual butuh koneksi |
| Ekstra waktu | +1..3 menit, maks 1x per sesi (boleh melewati jadwal tutup) |
| Deadline ujian | **`ends_at` = `window_end` ujian**; tidak ada input durasi. Sisa waktu siswa = selisih mulai ke jadwal tutup |
| Token ujian | Dibuat otomatis saat DRAF→AKTIF; tombol manual untuk siswa baru; batas token cadangan **1–3** (bawaan 3) |
| Rate limit | LOGIN: 5 kegagalan **per (username+IP)** per 10 menit + cap **50/IP** + **20/username** (bucket siswa/admin terpisah); 1 baris `login_fail`/kegagalan, anggaran **2.000 baris/hari**, burst habis → tidak menulis (sesi tersimpan dipakai ulang / 429). CLAIM/unlock: 5 kegagalan **per (IP+siswa)** + cap lebar **30/IP** per 10 menit → `RATE_LIMIT` (429) |
| Selesai ujian | Hanya `finish {mode:"MANUAL"}` saat online → `SELESAI/MANUAL` + `SELESAI_MANUAL`; `AUTO` ditolak 409; lewat `ends_at` → `WAKTU_HABIS` (`EXPIRED`/`LOCKED`); `submitted_detected` hanya echo legacy APK ≤ v16 |
| Retensi event | `event_log` (termasuk `ADMIN_ACTION`) dihapus > **30 hari** via cron mingguan; `attempt_log`/`login_fail` 7 hari; nonce attestation kedaluwarsa |
| Sesi | exp 12 jam (admin) / 8 jam (siswa); idle admin 30 menit ditegakkan **server + klien**; tanpa refresh token; satu sesi per akun |
| Pemeriksaan perangkat | APK v11+: sinyal mentah tri-state → skor risiko di server. Mode `device_check_mode` = Longgar/Seimbang (bawaan)/Ketat, diubah OWNER di Pengaturan. **`signals` WAJIB**; APK lama tanpa sinyal ditolak 409 (`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`) |
| Key Attestation | Claim/resume: nonce HMAC sekali pakai (±74 byte, TTL 180 dtk, `jti` di `attestation_nonce`) + rantai X.509 ke root Google RSA 4096/ECDSA P-384 (validitas dilewati hanya untuk root RSA pabrik pra-2021) + KeyDescription + signature ECDSA bukti + cek CRL (`attestation_crl`, Cron 6 jam, fail-open last-known-good); HP tanpa hardware keystore Google-rooted ditolak 403 `INTEGRITAS_PERANGKAT_GAGAL`; root PQC ML-DSA belum di-pin (Android 17/KeyMint 5+, ML-DSA-65/87); Play Integrity tidak dipakai |
| Force update | `/app/*` wajib `X-App-Build >= 19` (gate naik 24 Des setelah v19 FINISHED); selain itu HTTP 426 `VERSI_APLIKASI_KEDALUARSA`; layar update wajib memblokir aplikasi lama |
| Clock tamper | offset > 90 dtk → `CLOCK_TAMPER` (throttle 5 menit) |
| Batas baterai | mulai ujian minimal 20% (settings); <10% diblokir absolut |
| Refresh form | konfirmasi dulu, lalu terkunci **10 detik** per tap |
| Session states | BELUM_MULAI (turunan) → BERJALAN → SELESAI / WAKTU_HABIS / TERKUNCI |
| Auth header | `Authorization: Bearer <session-token>` (HMAC atas `{uid,sid,role,exp}`) |
| Response envelope | `{ok, data|error:{code,message}, server_time}` — `server_time` WAJIB |

**Kode error** (otoritatif: `packages/shared/src/errors.ts`): `VALIDASI_GAGAL`, `LOGIN_GAGAL`,
`SESI_KEDALUARSA`, `SESI_DIPAKAI_PERANGKAT_LAIN`, `SESI_UJIAN_TIDAK_DITEMUKAN`, `PASSWORD_LAMA_SALAH`, `TOKEN_SALAH`,
`TOKEN_SUDAH_DIPAKAI`, `DI_LUAR_JADWAL`, `SESIBERJALAN_DI_PERANGKAT_LAIN`, `TERKUNCI`,
`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`, `EMULATOR_DITOLAK`, `CA_USER_DITOLAK`, `ROOT_DITOLAK`,
`RATE_LIMIT`, `KUOTA_HARIAN`, `AKUN_SEDANG_UJIAN`, `TIDAK_DIIZINKAN`, `VERSI_APLIKASI_KEDALUARSA`,
`INTEGRITAS_PERANGKAT_GAGAL`, `INTEGRITAS_TIDAK_TERSEDIA`, `INTERNAL`. Jangan mengganti
nama kode. `TIDAK_DIIZINKAN` (403) = pelanggaran cakupan/hak akses, bukan input salah. `SESI_UJIAN_TIDAK_DITEMUKAN` (404) = sesi ujian tidak ada/bukan milik siswa; **bukan** sesi login habis — klien tidak boleh logout.

**Event log types** (append-only; otoritatif: `packages/shared/src/events.ts`): `LOGIN_SISWA`,
`LOGIN_GANTI_PERANGKAT`, `LOGIN_DITOLAK_SESI_AKTIF`, `CLAIM_SUCCESS`, `CLAIM_GAGAL`, `EXIT_FORCED`,
`RETURN_KE_APLIKASI`, `MULTI_WINDOW`, `SCREENSHOT_ATTEMPT`, `EMULATOR_BLOKIR`, `ROOT_BLOKIR`,
`USER_CA_BLOKIR`, `SIGNATURE_BLOKIR`, `PREFLIGHT_TAK_LENGKAP`, `PERANGKAT_MENCURIGAKAN`, `INTEGRITAS_BLOKIR`,
`CLOCK_TAMPER`, `OFFLINE_MULAI`, `OFFLINE_SELESAI`, `GRACE_SUBMIT_OFFLINE`, `KIOSK_PINNED`,
`KIOSK_NOT_SUPPORTED`, `KIOSK_EXIT_ATTEMPT`, `EXTRA_TIME_DIBERIKAN`, `BACKUP_DITERBITKAN`,
`BACKUP_DIGUNAKAN`, `SELESAI_MANUAL`, `SELESAI_AUTO`, `WAKTU_HABIS`, `TERKUNCI`, `ADMIN_CANCEL`,
`ADMIN_ACTION`, `HEARTBEAT_MISS`. `SELESAI_AUTO` dan `GRACE_SUBMIT_OFFLINE` hanya untuk data/flush
legacy; tidak ada alur baru yang menulis `SELESAI_AUTO`.

**Palet** (sumber: `apps/admin/src/index.css` `@theme` + `apps/mobile/src/theme.ts`):
bg `#FFFFFF`, surface `#FAFAFA`, surface-2 `#F4F4F5`, border `#E4E4E7`, text `#0A0A0A`,
primary `#2563EB` (hover `#1D4ED8`), success `#16A34A`, warning `#D97706`, danger `#DC2626`.
Token turunan resmi wajib dipakai (jangan kelas Tailwind acak): `primary-subtle`, `primary-border`,
`danger-text`, `danger-border`, `danger-strong-border`, `danger-hover`, `success-text`,
`success-border`, `warning-text`, `warning-border`, `offline-bg`, `offline-border`, `border-strong`,
`on-primary`, `overlay`, `focus-ring`, `surface-2`, `text-2`, `text-3`, `primary-hover`,
`success-bg`, `warning-bg`, `danger-bg`. Font Inter + JetBrains Mono, radius 8/12/16,
grid 4px, target sentuh 44px.

## 5. Alur kerja per fitur

1. Tentukan area: kontrak (`packages/shared`), server (`worker`), admin, mobile. Ubah kontrak dulu bila perlu.
2. Implement server dulu; client menyesuaikan.
3. `npm run typecheck` + tes yang relevan (`test:logic`/`test:envelope`/`test:smoke`/`test:ui`).
4. Cek Definition of Done (§7).
5. **Perbarui `docs/SISA-PEKERJAAN.md`** (lihat §6) dan `README.md` bila fakta/kontrak berubah.
6. Jangan commit sebelum diminta pemilik; bila diminta, satu commit = satu perubahan logis.

## 6. Protokol sesi & aturan dokumentasi (WAJIB)

Tujuan: sesi chat AI berikutnya bisa lanjut tanpa membaca ulang seluruh repo, **tanpa** file dokumentasi membengkak.

- **Setiap sesi kerja** memperbarui `docs/SISA-PEKERJAAN.md`:
  1. Perbarui tabel **Status sekarang** (tanggal, versi Worker, APK terbaru, kuota build, blocker).
  2. Pindahkan pekerjaan yang selesai ke **Log sesi** — maksimal **5 baris per sesi**, tulis tanggal + hasil + bukti singkat (commit/Worker ID/build ID). Hapus entri sesi yang lebih lama saat menambah yang baru; **riwayat lengkap ada di git log**, bukan di file.
  3. Perbarui **Antrean berikutnya** dan **Butuh keputusan pemilik** (hapus yang sudah dijawab).
- **Batas ukuran:** `docs/SISA-PEKERJAAN.md` **≤ 180 baris**, `README.md` **≤ 450 baris**, `AGENTS.md` **≤ 260 baris**. Bila lebih, ringkas — jangan menambah bagian tanpa membuang yang sudah usang.
- **Keputusan baru** dicatat **1 baris** di tabel "Keputusan penting" di README (tanggal, keputusan, alasan singkat). Tidak ada file log keputusan terpisah.
- **Fakta yang berubah** (stack, endpoint, konstanta, alamat) diperbarui di README bagian terkait pada commit yang sama.
- DILARANG membuat file dokumentasi baru, DILARANG menyalin log panjang/riwayat ke dokumen.

## 7. Definition of Done + pengujian minimal

Fitur selesai HANYA jika:

- [ ] Fungsi sesuai README/kontrak; checklist uji terkait lulus.
- [ ] Tidak ada error di log (worker console + device log).
- [ ] Semua teks UI Indonesia; popup sesuai `packages/shared/src/copy.ts`.
- [ ] Angka kuota sesuai (heartbeat 90 dtk, monitor agregat 15 dtk); `server_time` ada di setiap response baru.
- [ ] Event relevan tercatat di `event_log` dengan tipe benar.
- [ ] Typecheck lulus (strict, tanpa `any`) untuk 4 workspace; smoke/envelope/logic lulus.
- [ ] `grep -rni "TODO\|FIXME\|XXX\|placeholder" apps worker packages` → 0 hasil.
- [ ] `docs/SISA-PEKERJAAN.md` diperbarui (status + log sesi + antrean).
- [ ] Untuk `apps/mobile`: **belum sah tanpa uji HP fisik**. Jangan menyatakan fitur native lulus dari typecheck atau Expo Go.

| Area | Uji minimal |
|---|---|
| Worker | `wrangler dev` + curl per endpoint baru; validasi error code; `server_time` ada |
| Kripto | Payload diubah 1 byte → verifikasi Ed25519 gagal; token salah/replay → ditolak |
| Admin SPA | Render di 360px; login perangkat kedua memutus sesi pertama; guru tidak bisa membuka Pengaturan/Akun |
| Mobile | HP fisik Android 10+; emulator DITOLAK; jangan klaim fitur native lulus dari Expo Go |

## 8. D1 & build EAS

- Migration bernomor urut (`0001_init.sql`), idempotent bila memungkinkan, **TIDAK pernah mengedit yang sudah di-apply**. Tiga pengecualian terdokumentasi: `0005` dan `0011` (`ALTER TABLE ADD COLUMN`) serta `0007` (rebuild tabel `ujian`, wajib setelah data bisnis kosong). `0006` **tidak aman dijalankan ulang** (rebuild `preflight_lulus` menghilangkan `device_fp`/`consumed_at`) — jangan reapply; sejak `0014` reapply `0006` gagal di view guard `preflight_lulus_v2` sebelum DROP. `0014` = rebuild `preflight_lulus` (reset pass 10 menit) + guard view; migrasi berlaku. Tidak ada plaintext sensitif di DB.
- `event_log` append-only, purge > 30 hari via Cron mingguan (`0 3 * * SUN`); Cron `0 */6 * * *` menyegarkan CRL attestation Google ke tabel `attestation_crl` (1 baris; fail-open bila belum terisi). Kuota D1 = 100.000 tulisan/hari — hitung ulang bila menambah tulisan per heartbeat.
- **Iterasi UI harian: Expo Go / dev client.** DILARANG rebuild APK untuk perubahan JS murni. Build APK hanya saat milestone; cek `eas build:list` dulu (15 build/bulan).
- Langkah deploy & build: `PANDUAN-DEPLOY.md`. Catat Version ID Worker + build ID EAS di SISA.

## 9. Desain UI (ringkas)

Linear light product UI (hairline 1px, ritme 4px, tabel teknis padat, satu aksen biru, monospace untuk
token/waktu) + standar "nuansa" (sedikit teks, sejajar, hierarki jelas, state kosong/loading/error
lengkap, target 44px). **WARNA hanya dari palet + token turunan** (§4). Tanpa dark mode, animasi berat,
gradient/glassmorphism, atau dekorasi ekstra. Teks UI Indonesia; popup memakai `POPUP_COPY` apa adanya.

## 10. Ketika dokumen tidak mengatur

1. Pilih opsi **paling sederhana** yang tetap **server-authoritative**.
2. Catat **1 baris** di tabel "Keputusan penting" README: tanggal, keputusan, alasan. Jangan bertanya untuk hal kecil.

## 11. Dilarang keras

- DILARANG mengganti nama produk, endpoint, event type, error code, atau tabel karena "lebih rapi".
- DILARANG menambah layanan pihak ketiga (analytics, crash reporting, CDN eksternal).
- DILARANG menaikkan versi major dependensi tanpa alasan + catatan di README §11.
- DILARANG membuat file dokumentasi baru; DILARANG menambah arsip/log panjang ke `README`/`SISA`.
- DILARANG menyimpan kredensial di kode/commit — pakai `wrangler secret put` / EAS secrets.
- DILARANG menyimpan `ends_at` versi client sebagai kebenaran — server yang memutus.
- DILARANG membuat fitur "bonus" di luar permintaan pemilik (scope creep = bug gratis).
- DILARANG menghapus jeda 10 detik tombol "Muat ulang" atau memindahkan tombol Jaringan kembali ke panel bawah.
- DILARANG mengembalikan blokir navigasi berbasis daftar host atau deteksi submit otomatis tanpa keputusan pemilik.

---

**Intinya:** server-authoritative, waktu dari server, tanpa rahasia di APK, kripto sesuai README §4,
hemat kuota free tier, UI Indonesia palet resmi, TypeScript strict tanpa placeholder, build EAS hanya di
milestone, lulus DoD sebelum "selesai", keputusan baru 1 baris di README, antrean & handoff di
`docs/SISA-PEKERJAAN.md`. **Kalau ragu: kode menang.**
