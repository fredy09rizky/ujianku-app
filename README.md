# UjianKu — APK siswa + AdminUjian

Aplikasi ujian sekolah berbasis HP siswa. Guru menyiapkan ujian lewat **web admin**, siswa
mengerjakan lewat **APK Android**, dan server mencatat kehadiran, waktu, serta kejadian penting
selama ujian. Biaya operasional **Rp 0**: seluruhnya memakai paket gratis Cloudflare dan Expo.

- Web admin (produksi): **https://ujianku.fredy09rizky.workers.dev**
- Repo: `github.com/fredy09rizky/ujianku-app` (branch `master`)
- Pengguna: 1 sekolah, ±300 siswa, 1 pemilik (`OWNER`) + beberapa guru (`ADMIN`)
- Distribusi APK: manual oleh guru, **tidak** lewat Play Store

Dokumen ini adalah **sumber fakta proyek**. Aturan kerja AI ada di `AGENTS.md`, prosedur
deploy/instalasi di `PANDUAN-DEPLOY.md`, dan antrean kerja + catatan sesi terakhir di
`docs/SISA-PEKERJAAN.md`. Tidak ada file dokumentasi lain (lihat §12).

---

## 1. Cara kerja singkat

1. **Pemilik** login ke web admin: membuat akun guru, jurusan/kelas, dan data siswa
   (satu per satu atau impor CSV).
2. **Guru/pemilik** membuat ujian: judul, mapel, kelas sasaran, tautan Google/Microsoft Form,
   jadwal buka dan tutup. **Tidak ada input durasi**: semua siswa berhenti di jam tutup yang sama.
   Ujian hanya bisa **diubah selama masih DRAF**; setelah diaktifkan pengaturannya terkunci, dan
   bila salah setel gunakan **Batalkan** lalu buat ujian baru.
3. Saat ujian diaktifkan (`DRAF` → `AKTIF`), **token dibuat otomatis** untuk semua siswa di kelas
   sasaran. Pemilik/guru mencetak **kartu token** (token 6 karakter + QR).
   Ujian yang `window_end`-nya sudah lewat **otomatis menjadi `SELESAI`** saat daftar/detail/monitor/
   beranda admin dibuka atau pada Cron 6 jam (`TUTUP_OTOMATIS_UJIAN`), jadi tidak pernah ada ujian
   "AKTIF basi" setelah jadwalnya berakhir.
4. **Siswa** memasang APK, login, memasukkan token (bisa scan QR), lalu menjalani **pemeriksaan
   perangkat** dan menekan "Saya siap".
5. Server membuka formulir di dalam WebView. **Waktu dihitung server**, bukan HP; timer klien
   selalu disinkronkan ke `server_time`.
6. **Guru** memantau dari halaman Monitor (polling agregat 15 detik): siapa berjalan, terputus,
   terkunci, atau punya catatan risiko perangkat.
7. Setelah selesai: rekap CSV per ujian, ekspor aktivitas (**semua ujian atau satu ujian**, termasuk
   kejadian login/pemeriksaan sebelum ujian), dan **berita acara** siap cetak A4.

### Aturan yang tertanam

| Aturan | Nilai |
|---|---|
| Deadline ujian | **Jadwal tutup ujian** (`ends_at` = `window_end`), sama untuk semua siswa |
| Keluar aplikasi / kunci | Keluar dihitung; bawaan 3× (1–3) → TERKUNCI; buka dengan **token cadangan** 8 karakter (maks 1–3/sesi) |
| Peringatan waktu | Popup saat sisa 60 detik; tombol "Mengerti" nonaktif 5 detik |
| Ekstra waktu | +1..3 menit, maksimal 1× per sesi (boleh melewati jadwal tutup) |
| Akun & siswa | Satu sesi login aktif per akun: login di perangkat lain memutus sesi lama, **kecuali** saat sesi ujian aktif — perangkat berbeda ditolak 409 tanpa merotasi sesi HP yang mengerjakan, perangkat sama memakai sesi login yang sama; satu sesi ujian aktif per siswa (claim lain 409) |
| Internet putus | Toleransi 5 menit; waktu tetap berjalan; event diantrekan dan dikirim saat heartbeat berikutnya |
| Selesai ujian | Hanya tombol **Selesai** + konfirmasi saat online → `SELESAI/MANUAL`; waktu habis → `WAKTU_HABIS`; tidak ada deteksi submit otomatis |
| Navigasi form | Tidak diblokir berdasarkan daftar host; WebView hanya memuat `https://` (HTTPS) |
| Pemeriksaan perangkat | APK v11+ wajib mengirim `signals`; skor & ambang **hanya di server** (mode Longgar/Seimbang/Ketat) |
| Split-screen | Form ditutup & sesi langsung TERKUNCI; aplikasi mengambang = strike bertahap |
| Panggilan masuk | Tidak dihitung pelanggaran; volume diturunkan; izin "Jangan Ganggu" **opsional** |
| Screenshot | Dicegah FLAG_SECURE (perangkat root tidak bisa dijamin) |

Guru (`ADMIN`) hanya melihat/memantau ujian untuk **kelas yang ditugaskan** (termasuk ujian buatan
pemilik). Selain `OWNER`, hak **mengubah/menghapus/mengaktifkan/membuat token** hanya dimiliki
pembuat yang **seluruh kelas sasaran ujiannya masih ditugaskan**; jika ada kelas sasaran yang
dicabut, hak kelola beralih ke `OWNER`. Data siswa (monitor, kartu token, ekspor, berita acara)
dibatasi kelasnya. Guru tidak bisa membuka **Pengaturan** maupun **Akun**. Pelanggaran cakupan → 403.

---

## 2. Stack & dependensi

| Bagian | Teknologi |
|---|---|
| `apps/mobile` | Expo SDK **58.1**, React Native **0.88**, React **19.3**, expo-router, react-native-webview, zustand, react-native-mmkv, react-native-safe-area-context, react-native-screens, expo-camera (QR), expo-screen-capture, expo-brightness, expo-battery, expo-build-properties, expo-constants, expo-device, expo-font, expo-keep-awake, expo-navigation-bar, expo-screen-orientation, expo-secure-store, expo-splash-screen, expo-status-bar, `@expo-google-fonts/inter` + `@expo-google-fonts/jetbrains-mono`, `@react-native-community/netinfo`, `@noble/curves` + `@noble/hashes` + `@noble/ciphers`, `react-native-get-random-values` |
| `apps/admin` | Vite **8**, React **19.3**, Tailwind CSS **4** (`@theme` tokens), zod, `qrcode`, `@fontsource/inter` + `@fontsource/jetbrains-mono`, `@tailwindcss/vite`, `@vitejs/plugin-react` |
| `worker` | Cloudflare Workers (Hono **4**, zod **4**, D1), wrangler **4.177**, `@cloudflare/workers-types` |
| `packages/shared` | Tipe, skema zod, kode error, event type, copy popup, helper waktu/CSV/envelope |
| Native | `apps/mobile/modules/ujianku-core` (Kotlin): kiosk/pin, deteksi window, volume, DND, sinyal perangkat |
| Node.js | **26** disarankan (`.nvmrc`; `engines` `>=22.13`; Expo 58 menolak Node 20/22 lama) |
| Bahasa | Semua teks UI **Indonesia**; kode/komentar Inggris |

Aturan dependensi: daftar lengkap di `package.json` tiap workspace; tabel ini ringkasan. Tambahan wajib
gratis, punya alasan kuat, dan dicatat sebagai 1 baris keputusan (§11). Dilarang analytics/crash-reporting/CDN eksternal.

---

## 3. Model data D1

Database: Cloudflare D1 `ujianku-db` (binding `DB`, id `fd921915-b2e0-495e-a499-f23aab7656f6`).
Semua waktu disimpan **UTC ISO-8601**; ditampilkan WIB. Tidak ada plaintext sensitif di DB.

| Tabel | Isi |
|---|---|
| `jurusan`, `kelas`, `siswa` | Master data; `siswa.status` AKTIF/NONAKTIF, `last_device_fp`, `active_session_id` |
| `admin` | Akun guru/pemilik (`role` OWNER/ADMIN, `pw_hash`, `active_session_id`); tepat 1 OWNER via indeks parsial |
| `admin_kelas` | Penugasan kelas untuk guru |
| `ujian` | `kelas_ids` (JSON array), link form terenkripsi (`link_ciphertext`/`link_wrapped_dek`/`link_iv`/`link_tag`), `window_start`, `window_end`, status DRAF/AKTIF/SELESAI/DIBATALKAN |
| `token` | Token ujian per siswa: `token_hmac`, `token_plain_enc` (untuk cetak ulang), `used_at` |
| `sesi_ujian` | Sesi: status BERJALAN/TERPUTUS/TERKUNCI/SELESAI/WAKTU_HABIS/DIBATALKAN, `ends_at`, `exit_forced_count`, `extra_time_sec`, `last_beat_at`, `finish_mode`; `submitted_detected` hanya data historis/legacy dan tidak menentukan status |
| `token_cadangan` | Token cadangan per sesi (`token_hmac`, `issued_by`, `used_at`) |
| `event_log` | Audit append-only (`sesi_id`, `siswa_id`, `ujian_id`, `ts`, `type`, `detail`, `client_event_id` untuk dedupe event klien) |
| `attempt_log` | Rate limit claim/ubah-password (`ip_hash` = HMAC, `kind`, `ts`) |
| `login_fail` | Satu baris per login gagal memuat 3 hash bucket (subject/IP/akun) — hemat tulis D1 |
| `attestation_nonce` | `jti` nonce attestation sekali pakai (replay ditolak) |
| `attestation_crl` | Daftar serial attestation yang dicabut Google (diperbarui Cron 6 jam; dibaca claim/resume) |
| `settings` | `heartbeat_sec`, `offline_tolerance_sec`, `max_exit_forced`, `device_check_mode`, `min_battery_to_start`, `max_backup_token_per_sesi`; `grace_submit_sec` tersisa hanya untuk kompatibilitas APK ≤ v16 |
| `preflight_lulus` | Pass pemeriksaan perangkat sekali pakai, terikat device, TTL 10 menit |

Migrasi berurutan `0001`–`0014` (`worker/migrations/`). **Migrasi yang sudah di-apply tidak boleh diedit.**
Pengecualian idempotensi terdokumentasi: `0005` dan `0011` (`ALTER TABLE ADD COLUMN`) serta `0007`
(rebuild tabel `ujian`, wajib saat data bisnis kosong — lihat `PANDUAN-DEPLOY.md` §9 Lampiran B).
`0006` **tidak aman dijalankan ulang**: rebuild `preflight_lulus` hanya menyalin tiga kolom sehingga
`device_fp`/`consumed_at` hilang — jangan reapply. `0008` = indeks satu OWNER, `0009` = hapus saklar
perangkat lama, `0010` = indeks unik parsial "satu sesi aktif per siswa", `0012` = `login_fail` +
`attestation_nonce`, `0013` = `attestation_crl` (daftar pencabutan attestation), `0014` = bangun ulang
`preflight_lulus` (reset pass 10 menit) + view guard `preflight_lulus_v2` agar reapply `0006` gagal.

`event_log` (termasuk `ADMIN_ACTION`) dihapus otomatis setelah > **30 hari** lewat 1 Cron Trigger
mingguan (`0 3 * * SUN`), dibatasi 34 subrequest agar aman di free tier. Karena cron mingguan,
penghapusan efektif terjadi pada run Minggu berikutnya setelah umur 30 hari. Kuota D1 free =
100.000 tulisan/hari. `attempt_log`, `login_fail`, dan nonce kedaluwarsa dibersihkan pada cron yang
sama (retensi 7 hari untuk tabel rate limit; best-effort bila volume serangan melebihi kapasitas purge).

---

## 4. Kontrak API, sesi, dan kripto

Semua response JSON memakai envelope `{ok, data | error:{code,message}, server_time}`.
`server_time` (UTC ISO) ada di **setiap response JSON API**; unduhan CSV dan dokumen HTML berita
acara adalah file mentah, bukan envelope. Header auth: `Authorization: Bearer <session-token>`
(HMAC atas `{uid,sid,role,exp}`).

**Endpoint siswa** (`/app/*`): `POST /login`, `POST /preflight`, `GET /profile`,
`POST /exam/token/check` (validasi token **sebelum** pemeriksaan perangkat — tidak mengunci token; respons memuat `sudah_terpakai` + `ada_sesi`),
`POST /exam/claim`, `POST /exam/resume`, `POST /heartbeat`, `POST /event`,
`POST /exam/finish`, `POST /exam/unlock`, `POST /integrity/challenge`.

**Endpoint admin** (`/admin/*`, semua butuh sesi): `POST /login`; `GET /me`,
`POST /me/password`, `POST /logout`, `GET /dashboard`; akun guru `GET/POST /admins`,
`PATCH/DELETE /admins/:id`; master `GET/POST/PATCH/DELETE /jurusan`, `/kelas`, `/siswa`,
`POST /siswa/import`; ujian `GET/POST /ujian`, `GET/PATCH/DELETE /ujian/:id`,
`POST /ujian/:id/tokens/generate`, `GET /ujian/:id/tokens`,
`POST /ujian/:id/tokens/reissue` (terbitkan ulang token siswa yang terpakai tanpa sesi); monitor `GET /monitor`,
`GET /events`, `POST /backup-token`, `POST /extra-time`; `GET/PUT /settings`;
`GET /export/rekap`, `GET /export/aktivitas`; `GET /ujian/:id/berita-acara`.
`PATCH /ujian/:id` hanya boleh mengubah isi ujian berstatus **DRAF**; ujian yang sudah `AKTIF`
menolak perubahan apa pun dengan 409 (`examIsEditable`) kecuali pembatalan (`{status:"DIBATALKAN"}`).

**Kode error** (otoritatif `packages/shared/src/errors.ts`): `VALIDASI_GAGAL`, `LOGIN_GAGAL`,
`SESI_KEDALUARSA`, `SESI_DIPAKAI_PERANGKAT_LAIN`, `SESI_UJIAN_TIDAK_DITEMUKAN`, `PASSWORD_LAMA_SALAH`, `TOKEN_SALAH`,
`TOKEN_SUDAH_DIPAKAI`, `DI_LUAR_JADWAL`, `SESIBERJALAN_DI_PERANGKAT_LAIN`, `TERKUNCI`,
`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`, `EMULATOR_DITOLAK`, `CA_USER_DITOLAK`, `ROOT_DITOLAK`,
`RATE_LIMIT`, `KUOTA_HARIAN`, `AKUN_SEDANG_UJIAN`, `TIDAK_DIIZINKAN`, `INTERNAL`. Tiga kode lama yang
berakhiran `_DITOLAK` adalah kode cadangan/legacy; keputusan blokir perangkat sekarang memakai
`PEMERIKSAAN_PERANGKAT_DIPERLUKAN` + pesan dari server. `TIDAK_DIIZINKAN` (403) dipakai untuk
pelanggaran cakupan/hak akses (guru di luar kelasnya, bukan pemilik membuka Pengaturan/Akun).
Tambahan v17: `VERSI_APLIKASI_KEDALUARSA` (426, APK di bawah build minimum),
`INTEGRITAS_PERANGKAT_GAGAL` (403, key attestation tidak lolos), `INTEGRITAS_TIDAK_TERSEDIA`
(503, bukti perangkat tidak dapat diproses). Tambahan 26 Des: `SESI_UJIAN_TIDAK_DITEMUKAN` (404, sesi ujian tidak ada/bukan milik siswa; bukan sesi login habis, klien tidak logout).

**Event log** (otoritatif `packages/shared/src/events.ts`; daftar lengkap + arti di AGENTS §4): APK
hanya boleh mengirim tipe `CLIENT_EVENT_TYPES`; event audit lain (`HEARTBEAT_MISS`, `ADMIN_CANCEL`,
`KIOSK_*`, `ADMIN_ACTION`, dst.) ditulis server. `SELESAI_AUTO`/`GRACE_SUBMIT_OFFLINE` tipe historis.

**Sesi, password & rate limit**: sesi admin 12 jam dengan **idle timeout 30 menit** yang ditegakkan
di server (`admin.last_active_at`, disentuh maks 1×/menit) dan juga di klien; siswa 8 jam; tanpa
refresh token. Password pemilik/guru minimal **12 karakter**, tidak boleh password umum atau memuat
username; password siswa minimal 6 karakter. Mengubah password sendiri wajib password lama, dibatasi
5 kegagalan per 10 menit, memutus sesi, dan tercatat `ADMIN_ACTION`.
Token sesi admin disimpan di **`sessionStorage`** (`apps/admin/src/lib/api.ts`), jadi menutup tab lalu
membuka admin lagi **meminta login ulang**. Ini perilaku disengaja, bukan bug: `localStorage` tidak
dipakai agar token admin tidak tertinggal di komputer yang dipakai bergantian. Menutup tab bukan
logout — sesi di server (`admin.active_session_id`) tetap hidup dan baru berakhir karena **idle 30
menit**; satu akun tetap satu sesi, sehingga login di tab/perangkat baru memutus sesi lama.
Rate limit LOGIN: 5 kegagalan per **(username+IP)** per 10 menit, ditambah cap lebar **50 kegagalan
per IP** dan **20 kegagalan per username** per 10 menit (bucket siswa/admin terpisah; keputusan
18 Des agar typo satu siswa tidak mengunci satu sekolah di belakang NAT). CLAIM/unlock: 5 kegagalan
**per (IP+siswa)** + cap lebar **30 kegagalan per IP** per 10 menit. Limiter burst in-memory hanya
untuk CLAIM. Setiap login gagal menulis **satu** baris `login_fail` (sebelumnya 3 baris
`attempt_log`), dibatasi anggaran **2.000 baris/hari**; setelah anggaran habis kegagalan tidak ditulis
dan burst per-IP in-memory menahan tebakan. Saat kuota burst login per siswa habis, server tidak
menulis apa pun: sesi tersimpan dipakai ulang, atau 429 bila belum ada sesi. Body JSON dibatasi
**128 KiB** sebelum di-parse (Cloudflare mengizinkan body jauh lebih besar).

**Selesai & kompatibilitas**: `POST /app/exam/finish` hanya menerima `mode:"MANUAL"` saat online;
`finish_mode` selalu `MANUAL` + event `SELESAI_MANUAL`. `mode:"AUTO"` dari APK ≤ v16 ditolak 409;
melewati `ends_at` selalu `WAKTU_HABIS` (`EXPIRED`/`LOCKED`), bukan `SELESAI`. `submitted_detected`
hanya echo legacy dan `grace_submit_sec` dikirim untuk APK ≤ v16; `SELESAI_AUTO`/`GRACE_SUBMIT_OFFLINE`
tinggal tipe historis.

**Kebijakan token (24 Des 2026)**: token ujian **hanya hangus** bila benar-benar dipakai untuk
membuat sesi, atau bila sesinya terkunci (dibuka dengan **token cadangan** 8 karakter). Claim yang
ditolak karena ujian tidak aktif, di luar jadwal, kelas tidak sesuai, perangkat berbeda, atau
sertifikat HP gagal **tidak menghanguskan token** — reservasi `token.used_at` baru diambil setelah
semua pemeriksaan lolos; kegagalan pasca-reservasi melepasnya dengan guard `NOT EXISTS`. Validasi
token dilakukan **sebelum** pemeriksaan perangkat (`POST /app/exam/token/check`), jadi token salah
tidak memicu pemeriksaan/skor perangkat. Respons check membedakan `ada_sesi` (true = lanjut dari
Beranda atau token cadangan bila terkunci; false = minta guru menerbitkan token baru lewat
`POST /admin/ujian/:id/tokens/reissue`; baris `GET /ujian/:id/tokens` bertanda `tanpa_sesi`).
Audit pemeriksaan perangkat menulis `ujian_id` bila request preflight membawa token valid milik siswa
itu, sehingga Aktivitas tidak lagi menampilkan kolom ujian kosong.

**Force update & Android Key Attestation (v17)**: semua `/app/*` wajib header `X-App-Build`
minimal **19** (`MIN_APP_BUILD`, variabel Worker di `worker/wrangler.jsonc`, bukan konstanta kode;
gate tetap 19 sampai APK terverifikasi (v20/v21) dibagikan); build lebih lama/tanpa header mendapat HTTP **426**
`VERSI_APLIKASI_KEDALUARSA` dan APK v17+ menampilkan layar perbarui yang memblokir navigasi.
`npm run deploy:worker` menolak deploy
bila gate lebih tinggi dari `APP_BUILD_CODE` repo (`worker/scripts/predeploy-check.mjs`), jadi
menaikkan gate selalu keputusan sadar setelah APK barunya dibagikan.
Claim dan resume wajib membawa bukti key attestation hardware:
`POST /app/integrity/challenge` mengembalikan nonce bertanda HMAC yang **sekali pakai** (berlaku 180
detik, terikat siswa + tujuan `CLAIM`/`RESUME`; `jti` disimpan di `attestation_nonce`). Nonce
berbentuk biner ringkas ±74 karakter sehingga di bawah batas Android **128 byte** untuk
`attestationChallenge`; APK membuat kunci EC P-256 baru di AndroidKeyStore dengan
`attestationChallenge` = nonce, menandatangani pesan kanonik
`ujianku-attestation-v1|purpose|nonce|subject|clientPublicKey|deviceFp`, lalu mengirim rantai
sertifikat X.509 + tanda tangan ECDSA di field `attestation_chain`, `attestation_signature`,
`attestation_nonce`. Worker memverifikasi rantai sampai root Google (RSA/ECDSA) yang di-pin,
ekstensi KeyDescription (tantangan, paket `id.smk.ujianku`, SHA-256 sertifikat signing APK,
`origin` GENERATED, security level TEE/StrongBox, `deviceLocked`, `verifiedBootState` VERIFIED), dan
tanda tangan bukti memakai public key leaf. Trust store memuat root **RSA 4096** (legacy, termasuk
terbitan lama berkunci sama) dan root **ECDSA P-384 "Key Attestation CA1"** (RKP Android 14+), sesuai
daftar resmi Google; root **PQC ML-DSA** belum di-pin (native ML-DSA baru di Android 17/KeyMint 5+, variant ML-DSA-65/87; parser X.509 belum mendukung).
Daftar pencabutan (CRL) Google diunduh **Cron 6 jam** ke tabel `attestation_crl`; claim/resume menolak
serial `REVOKED`/`SUSPENDED` dari daftar itu. Bila daftar belum pernah terisi (mis. deploy baru), cek
dilewati sementara (fail-open) dan peringatan dicatat agar ujian tidak berhenti. Masa berlaku sertifikat
**tidak** dicek untuk rantai yang berakar di root RSA pabrik pra-2021
(`serialNumber=f92009e853b6b045`); rantai RKP tetap dicek ketat. Bukti hilang/kedaluwarsa/replay/dicabut/tidak cocok → 403
`INTEGRITAS_PERANGKAT_GAGAL` + `INTEGRITAS_BLOKIR`; HP tanpa hardware keystore ber-root Google
(mis. tanpa layanan Google/ROM tidak resmi) ditolak. Play Integrity tidak dipakai karena
membutuhkan Play Console; Google Cloud key tidak diperlukan runtime. `/health` hanya `{name,version}`.

**Kripto (WAJIB persis; jangan diubah tanpa alasan kuat)**

1. APK membuat pasangan **ECDH P-256 ephemeral** dan mengirim public key saat claim.
2. Server membuat pasangan ECDH ephemeral, menghitung shared secret, lalu
   **HKDF-SHA256** (salt = nonce/IV baru dari CSPRNG, info = `"ujianku-link-v1"`) → **AES-256-GCM**.
3. Server menandatangani payload kanonik berikut dengan **Ed25519**:
   `server_pub_b64url + "." + client_pub_b64url + "." + token_id + "." + iat`
   (string bertitik, bukan konkatenasi biner — sumber: `packages/shared/src/envelope-client.ts`).
4. APK memverifikasi tanda tangan dengan public verify key tertanam, baru mendekripsi link form.
5. `aes_key`, shared secret, dan DEK dinolkan setelah dipakai; tidak pernah masuk response/log.
6. Token & token cadangan disimpan **HMAC-SHA256** dengan **key = `TOKEN_PEPPER`** dan
   **message = token** (bukan urutan sebaliknya), hasil base64url; tidak ada token plaintext di log.
7. Link form di DB dienkripsi AES-256-GCM; DEK dibungkus `MASTER_KEY`. Token plaintext untuk
   cetak ulang disimpan terenkripsi (`token_plain_enc`).
8. Yang tertanam di APK hanya: **public verify key** + **hash sertifikat APK**. Tidak ada rahasia.

**Link form**: `link_form` wajib `https://` tanpa `user@host`; host bebas (Google, Microsoft, atau
domain sekolah sendiri). Tidak ada allowlist host di server maupun APK.

---

## 5. Layar & perilaku mobile (S1–S8)

| Layar | File | Inti |
|---|---|---|
| S1 Login | `app/login.tsx` | Username/password siswa; satu sesi aktif |
| S2 Beranda | `app/beranda.tsx` | Daftar ujian, badge fase, resume otomatis setelah HP restart |
| S3 Token | `app/token.tsx` | 6 kotak token + scan QR; catatan karakter yang tidak dipakai (0/O/1/I) |
| S4 Pemeriksaan | `app/preflight.tsx` | Checklist sinyal perangkat + **(opsional) izin Jangan Ganggu**; keputusan blokir dari server; error key attestation dapat dicoba ulang |
| S5 Siap | tombol "Saya siap" | Klaim token + bukti Android Key Attestation; kunci keypair dinolkan di `finally` |
| S6 Ujian | `app/ujian.tsx` | WebView form HTTPS tanpa blokir host, timer server, kiosk/pin, window guard, offline overlay, panel bawah |
| S7/S8 Terkunci/Selesai | `app/terkunci.tsx`, `app/selesai.tsx`, `app/riwayat.tsx` | Token cadangan 8 karakter; ringkasan status akhir + riwayat |

Panel bawah S6: **Kecerahan · Muat ulang · Petunjuk · Selesai**. Tombol **Muat ulang** memuat ulang
halaman form setelah konfirmasi (jawaban yang belum dikirim bisa hilang) dan **terkunci 10 detik**
dengan label "Tunggu N dtk" agar tidak bisa dispam. Tombol **Jaringan** ada di overlay offline tepat di
bawah "Periksa koneksi"; pemulihan: "Periksa koneksi" (heartbeat manual) → "Jaringan" (panel internet
sistem) → sambung lagi, layar otomatis di-pin ulang dan disinkronkan.

**Selesai hanya manual.** APK tidak lagi mendeteksi teks "jawaban terkirim" atau URL `formResponse`.
Siswa menekan **Selesai**, mengonfirmasi, dan aplikasi mengirim `finish` mode `MANUAL`; tombol ini
membutuhkan koneksi internet dan tidak mengantre finish offline. Saat waktu habis, server mencatat
`WAKTU_HABIS`; tidak ada status `SELESAI` otomatis dari form pihak ketiga. Tautan HTTPS di dalam form
tidak diblokir berdasarkan host; `originWhitelist` tetap membatasi WebView ke HTTPS. Saat selesai,
aplikasi membersihkan cache/riwayat/data form WebView (cookie tidak dapat dihapus; lihat §13).

**Update wajib.** Bila Worker menolak build dengan HTTP 426 (`VERSI_APLIKASI_KEDALUARSA`), APK v17
mengganti seluruh layar dengan halaman "Perbarui aplikasi UjianKu" (minta APK terbaru ke pengawas, pasang
ulang, buka lagi) dan tombol tutup aplikasi. Build di bawah `MIN_APP_BUILD` tidak bisa memanggil `/app/*`.

Kiosk: `startExamKiosk()` (screen pinning dengan konfirmasi pengguna) + deteksi keluar via AppState,
polling status pin, dan event audit. Bila HP tidak mendukung pin, ujian tetap berjalan. Izin
**Jangan Ganggu** bersifat opsional/non-blocking; label baris checklist: **"Mode senyap (Opsional)"**.
Tanpa izin, aplikasi tetap menurunkan volume (best effort) dan panggilan tidak dihitung pelanggaran.

---

## 6. Anti-curang: yang nyata dan batasnya

Dipakai pada sumber v17 (aktif setelah APK v17 dibangun/dideploy): Android Key Attestation hardware untuk claim/resume (rantai sertifikat Google, paket +
sertifikat signing APK, boot state terkunci/verified, tanda tangan bukti; lihat §4), FLAG_SECURE
(screenshot), pemeriksaan tanda tangan APK + `<queries>`/`REQUIRE_SECURE_ENV`,
deteksi emulator/VM/root/CA dari sinyal tri-state (skor di `worker/src/lib/scoring.ts`), window guard
(split = kunci langsung, floating = strike), clock tamper (>90 dtk), kiosk pin + audit keluar paksa,
token sekali pakai, pass preflight sekali pakai terikat device, dan satu sesi ujian per siswa
(pre-check + indeks unik parsial `0010`).

**Batas yang dipilih pemilik (18 Des 2026)**: pemblokiran navigasi berbasis daftar host dihapus agar
form di domain sekolah/penyedia lain tidak terblokir; form hanya boleh HTTPS dan admin dipercaya
memilih tautan. Deteksi otomatis jawaban terkirim dihapus; status selesai murni dari tombol manual.
Token tetap 6/8 karakter dengan rate limit server. Request signing/pinning, enkripsi MMKV,
penggantian fingerprint, App Links, dan obfuscation/v3 belum diterapkan (keputusan pemilik 19 Des:
tetap seperti sekarang untuk yang disebut terakhir). Play Integrity dibatalkan karena membutuhkan
Play Console (Google menjawab "App is not found" untuk project tanpa aplikasi terdaftar).

Batasan yang **diterima** (jangan diklaim lebih): deteksi VM/root tidak 100% (VMOS/VPhoneOS/Magisk
DenyList/cloud phone bisa lolos atau hanya ditandai); aplikasi biasa tidak bisa memblokir tombol Home
atau panggilan; overlay non-fokus (kalkulator mengambang) tidak terdeteksi; screen-record sistem di
perangkat root tidak bisa diblokir; laporan sinyal preflight berasal dari klien, sedangkan integritas
klaim/resume memakai Key Attestation hardware. Key Attestation bukan jaminan mutlak: hanya root
RSA/ECDSA klasik Google yang di-pin (root PQC ML-DSA belum), CRL dicek Cron 6 jam (fail-open bila
daftar belum ada), HP tanpa hardware Google-rooted ditolak, dan serangan runtime yang lolos verifikasi hardware tetap mungkin.

---

## 7. Desain UI

Linear light product UI + standar "nuansa": hairline 1px, ritme 4px, satu aksen biru, tabel teknis
padat, monospace untuk token/waktu, tanpa dark mode/gradient/glassmorphism/animasi berat. Sumber
warna **hanya** `apps/admin/src/index.css` (`@theme`) dan `apps/mobile/src/theme.ts`: bg `#FFFFFF`,
surface `#FAFAFA`, surface-2 `#F4F4F5`, border `#E4E4E7`, text `#0A0A0A`, primary `#2563EB`
(hover `#1D4ED8`), success `#16A34A`, warning `#D97706`, danger `#DC2626`. Token turunan resmi wajib
dipakai (`primary-subtle`, `primary-border`, `danger-text`, `danger-border`, `danger-strong-border`,
`danger-hover`, `success-text`, `success-border`, `warning-text`, `warning-border`, `offline-bg`,
`offline-border`, `border-strong`, `text-3`, `on-primary`, `overlay`, `focus-ring`, `surface-2`,
`primary-hover`, `success-bg`/`warning-bg`/`danger-bg`). Font Inter + JetBrains Mono, radius 8/12/16,
target sentuh 44px. Admin mobile-first (rapi di 360px; tabel jadi kartu <768px); semua teks UI
Indonesia; popup memakai `POPUP_COPY` di `packages/shared/src/copy.ts`.

---

## 8. Menjalankan di komputer

Butuh **Node.js 26**, Git, dan (opsional) JDK 17/21 untuk build native lokal.

```powershell
npm install
npm run gen:secrets            # membuat .dev.vars lokal
npm run db:migrate:local
npm run seed:owner -- --username owner --nama "Owner Sekolah"   # password ditanyakan
npm run dev:worker             # server + admin di http://127.0.0.1:8787
npm run dev:admin              # Vite saja di http://127.0.0.1:5173
cd apps/mobile; npx expo start # iterasi APK (Expo Go / dev client)
```

| Perintah | Gunanya |
|---|---|
| `npm run typecheck` | Cek tipe 4 workspace (strict, tanpa `any`) |
| `npm run build:admin` | Build web admin siap deploy |
| `npm run deploy:worker` | Build admin + deploy worker |
| `npm run db:migrate:remote` | Migrasi D1 produksi |
| `npm run test:logic` | Logika murni: token, CSV, WIB, event, skoring perangkat |
| `npm run test:envelope` | Kripto envelope cocok dengan WebCrypto server |
| `npm run test:smoke` | Uji API end-to-end (butuh `dev:worker` + owner lokal) |
| `npm run test:ui` | Uji admin di 360px & 1024px (butuh data + Edge/Chrome) |

Prasyarat `test:smoke`/`test:ui`: `npm run dev:worker` berjalan, `worker/.dev.vars` ada, owner lokal
sudah dibuat, password diberikan lewat environment `SEED_OWNER_PASSWORD` (bukan argumen); `test:ui` juga
butuh minimal satu ujian + token di DB lokal.

---

## 9. Deploy & APK

Langkah lengkap (termasuk backup, reset DB, keystore, troubleshooting): **`PANDUAN-DEPLOY.md`**.
Ringkas: `git pull` → `npm install` → `npm run typecheck` → (bila ada migrasi baru)
`npm run db:migrate:remote` → `npm run deploy:worker`. Deploy tidak menghapus data.

APK: **EAS Build free tier = 15 build/bulan**. Iterasi UI harian wajib lewat Expo Go/dev client;
build APK hanya pada milestone. Sebelum build: naikkan `android.versionCode` di
`apps/mobile/app.config.ts`, cek `eas build:list`, lalu
`npx eas-cli build --platform android --profile preview`. Catat build ID + SHA-256 + ukuran di
`docs/SISA-PEKERJAAN.md`. Keystore dikelola EAS (`credentialsSource: remote`).

---

## 10. Status rilis saat ini (26 Desember 2026)

| Hal | Kondisi |
|---|---|
| Kode | **`452de23`** (26 Des 2026, sumber APK v21) + dokumen ini: D1 `339a5ca`, D2 `1fb222a`, D3 `f445bd1`, D4 `89668bb`. `typecheck` 4 workspace, `test:logic`, `test:envelope`, `test:smoke` penuh, `test:ui` 360/1024, `build:admin` lulus; `npm audit` **0**. |
| Worker + DB produksi | Worker **`abf6ed3c-1ca7-44b3-a47a-2c7a7c599cfe`** (26 Des 2026, gate **19**): D1 (`ada_sesi`), D2 (`SESI_UJIAN_TIDAK_DITEMUKAN`), dan perbaikan worker 26 Des sebelumnya; migrasi **`0014`** diterapkan. Data bisnis tidak diubah/diperiksa sesi ini; pass `preflight_lulus` (TTL 10 menit) direset saat deploy. |
| APK FINISHED terakhir | **v20** — EAS `23f86567-5a28-4edb-8686-ebd1de0549a5`, versionCode 20, commit `fd18b6a`, FINISHED 26 Des 16.22 WIB; artefak `ujianku-v20-arm.apk` 58.830.389 byte, SHA-256 `D24169CF…B6BC3`, sudah diunduh; **belum diuji HP** |
| APK v21 | **Dipicu 26 Des 17.37 WIB** — EAS `bc59ee54-6aae-4aa7-8de9-a82a211636bf`, versionCode 21, commit `452de23`, profil `preview`, status **in progress**; belum FINISHED/diunduh/diuji HP. Log: `https://expo.dev/accounts/fredy09rizky/projects/ujianku/builds/bc59ee54-6aae-4aa7-8de9-a82a211636bf` |
| Uji HP & kuota | v15 teruji HP; v17 teruji sebagian; v18–v21 belum diuji HP. **Belum sah tanpa uji HP fisik.** EAS: v17–v20 selesai + v21 berjalan = **5 dari 15** build Des 2026; sisa 10. Akun lama `fredyyusufrizky` 0. |
| Blocker | v21 belum FINISHED/teruji HP; gate **19** tetap sampai APK terverifikasi (v20/v21) dibagikan; tidak ada keputusan pemilik tertunda (D1–D5 selesai) |

---

## 11. Keputusan penting (ringkas, 1 baris per keputusan)

| Tanggal | Keputusan | Alasan singkat |
|---|---|---|
| 29 Nov 2026 | Stack Expo 58/RN 0.88, Vite 8/React 19, Hono 4/D1, npm workspaces; envelope `{ok,data\|error,server_time}` + `INTERNAL` | Versi nyata yang dipakai; konsistensi klien & kegagalan server jujur |
| 29 Nov 2026 | Token 6/8 karakter tanpa 0,O,1,I; HMAC key=pepper, message=token; payload Ed25519 bertitik; reprint AES-GCM; batas keras `window_end`; `TERPUTUS` dihitung | Mudah dibaca, tidak bisa dibalik tanpa pepper, encoding eksplisit, deadline adil & hemat tulis D1 |
| 29–30 Nov 2026 | Rate limit hanya menghitung kegagalan; kiosk-lite (screen pinning, unpin = keluar paksa); kursor keyset + expire sesi per batch; token warna turunan (`surface-2`) | Free tier, tanpa MDM, hemat query, satu sumber warna |
| 1 Des 2026 | Event maks 50/batch, heartbeat 90 dtk, monitor 1 request agregat | Kuota free tier |
| 3–5 Des 2026 | Resource shrinking dimatikan; claim wajib pass preflight sekali pakai terikat device (TTL 10 menit); "Periksa koneksi" beri umpan balik; keystore pindah ke EAS (remote) | Hash tanda tangan tidak hilang; cegah replay; tombol tidak diam; build konsisten |
| 5–6 Des 2026 | Split-screen langsung TERKUNCI, floating = strike, CAS status sesi; panggilan masuk tidak dihukum; overlay non-fokus diterima sebagai batasan | Adil, jujur, tanpa race status |
| 7 Des 2026 | Token otomatis saat DRAF→AKTIF; deadline = jadwal tutup; guru dibatasi kelas; batas keluar & token cadangan 1–3; QR hanya di cetak + scan; APK v9 blokir volume + DND opsional | Permintaan pemilik, mengurangi salah pakai & gangguan |
| 8–9 Des 2026 | Guru melihat ujian kelasnya; data siswa dibatasi kelas; skor/risiko perangkat di Monitor (Longgar/Seimbang/Ketat); satu siswa satu sesi ujian; CA Longgar peringatan; satu sumber label event | Least privilege, kehadiran tidak ganda, copy jujur |
| 11–12 Des 2026 | APK v13 membaca properti sistem/`os.version`; hard-block spoof + VM prop; VMOS+ Android 7/9 sesuai harapan | Menutup celah container tanpa APK tambahan |
| 13 Des 2026 | Migrasi `0010` indeks unik parsial satu sesi aktif; rate limit CLAIM per (IP+siswa) 5/10 menit + cap 30/IP; error `TIDAK_DIIZINKAN` (403); idle admin 30 menit di server; label "Mode senyap (Opsional)", "Muat ulang" 10 dtk, "Jaringan" di overlay; dokumentasi 4 file | Backstop race, NAT sekolah tidak terkunci, otorisasi jelas, token admin dicuri tak berlaku lama, UI konsisten |
| 16 Des 2026 | `vendor_fingerprint_mismatch` hanya bila brand family + codename beda; Aktivitas semua ujian + event pra-ujian + filter tanggal WIB + formatter shared + `oleh_admin`; APK v15 dan lulus uji HP 16–17 Des | False positive berkurang, audit lengkap, satu bahasa Indonesia |
| 17 Des 2026 | Cakupan kelola guru mengikuti kelas aktif (kelas dicabut → hak kelola OWNER); advisory `minimatch` tooling Expo diterima & dipantau | Least privilege; tidak downgrade Expo/pin paksa |
| 18 Des 2026 | Password admin ≥12 karakter (tolak umum/username), siswa ≥6; LOGIN 5 gagal/(username+IP) + cap 50/IP + 20/username; impor CSV hanya buat master dengan centang OWNER | Keamanan akun tanpa mengunci sekolah di belakang NAT; master data bersih |
| 18 Des 2026 | Link form wajib HTTPS tanpa `user@host`, host bebas, tanpa allowlist host; selesai hanya manual online (`AUTO` ditolak), deteksi submit otomatis & antrean finish offline dihapus; retensi 90 → 30 hari | Form domain sekolah tetap jalan; tidak bergantung heuristik pihak ketiga; hemat data |
| 18 Des 2026 | HTTP → HTTPS 308, HSTS + CSP `upgrade-insecure-requests`, JSON `no-store`, logout memakai `SESI_KEDALUARSA` | Perbaikan aman W-01/W-07/W-09 |
| 19 Des 2026 | Play Integrity dibatalkan; **Android Key Attestation** hardware untuk claim/resume + force-update HTTP 426 (gate saat itu 17; kini 19); audit 19 Des: `login_fail` 1 baris + anggaran 2.000/hari, nonce ±74 byte sekali pakai, body 128 KiB, token batch 40, CRL Cron 6 jam (fail-open last-known-good), `MIN_APP_BUILD` variabel Worker + predeploy | Tanpa biaya/Play Console; menutup amplifikasi kuota & bug attestation; PBKDF2 tetap 30.000 |
| 19 Des 2026 | Obfuscation/HBC & Signature Scheme v3 tidak dikerjakan; root PQC ML-DSA ditunda (Android 17/KeyMint 5+); build v17 pindah ke akun `fredy09rizky` | Tidak ada rahasia di APK; integritas di server; kuota akun lama habis |
| 23 Des 2026 | Ujian hanya bisa diubah selama **DRAF**; `AKTIF` menolak `PATCH` 409 kecuali pembatalan; tombol "Ubah" disembunyikan | Perubahan saat ujian berjalan merepotkan siswa |
| 24 Des 2026 | Ujian `AKTIF` otomatis `SELESAI` saat `window_end`; login HP kedua saat ujian ditolak 409 tanpa merotasi sesi HP yang mengerjakan; Aktivitas guru dibatasi kelas; label "Beranda"/"Pemantauan"; `hono` 4.13.28; sesi admin tetap `sessionStorage` | Status jujur, HP ujian tidak terlempar, privasi kelas, UI konsisten |
| 24 Des 2026 | **Kebijakan token T1–T4**: token hanya hangus bila benar-benar dipakai atau sesi terkunci; validasi token sebelum preflight; audit perangkat membawa `ujian_id`; tombol "Terbitkan token baru" untuk token terpakai tanpa sesi | Token tidak hangus karena kesalahan HP/guru; guru tidak menebak ujian dari log kosong |
| 26 Des 2026 | Audit + perbaikan: token check mengirim sesi (APK v20), login ulang HP sama saat ujian memakai sesi yang sama, tutup otomatis menghormati ekstra waktu + audit `WAKTU_HABIS`, aksi T4 di kartu token mobile, error handling mobile, peringatan CRL kosong, reservasi token no-op dihapus | Menutup regresi v19 yang memblokir semua siswa; menjaga K1 dan ekstra waktu; guru di HP mendapat aksi pemulihan |
| 26 Des 2026 | **Keputusan pemilik D1–D5**: D1 `ada_sesi` + copy berbeda; D2 `SESI_UJIAN_TIDAK_DITEMUKAN` + klien tidak logout; D3 migrasi `0014` rebuild `preflight_lulus` + guard view; D4 wrangler 4.177 + expo 58.1.5 + minimatch 11.0.27 (`npm audit` 0); D5 deploy Worker `abf6ed3c` + migrasi `0014` | Arahan pemilik 26 Des: pesan token akurat, sesi ujian hilang tidak mengeluarkan login, migrasi aman, tooling bersih, perbaikan server aktif |

---

## 12. Dokumentasi & aturan anti-membengkak

Empat dokumen resmi: README (fakta/kontrak/keputusan, ≤450 baris), AGENTS (aturan+DoD, ≤260),
PANDUAN-DEPLOY (prosedur), docs/SISA-PEKERJAAN (antrean/handoff, ≤180). `PLAN`/`DECISIONS.md` dihapus
13 Des 2026; riwayat di git, dan komentar `PLAN n`/`DECISIONS tgl` yang tersisa adalah rujukan historis
(peta: PLAN 5→§3; 6.1–6.5→§4; 7/8/18.1→§1/§5/AGENTS; 9/14→AGENTS §3/§7; 10/11→§4; 12→§7; 16→SISA).

---

## 13. Batasan diterima & keputusan yang masih terbuka

**Diterima sebagai batasan**: deteksi VM/root berbasis sinyal bukan 100%; overlay non-fokus tidak
terdeteksi; panggilan tidak bisa diblokir; screen-record di perangkat root tidak bisa diblokir; rate
limiter in-memory per isolate + cap 20 gagal/username bisa menolak sementara satu akun (keputusan 18
Des); sinyal preflight berasal dari klien (integritas klaim/resume memakai Key Attestation); APK-only;
`idx_token_ujian` redundan; `admin.status` tanpa CHECK; `id` event klien opsional untuk dedupe.
**Tambahan 18–19 Des**: cookie WebView belum dibersihkan; izin `ACCESS_WIFI_STATE`/biometric sampai uji
HP; `grace_submit_sec` hanya untuk APK ≤ v16; Key Attestation: root RSA 4096 + ECDSA P-384 RKP sudah
di-pin, root PQC ML-DSA belum (Android 17/KeyMint 5+), CRL dicek Cron 6 jam dengan fail-open last-known-good, dan
hanya untuk claim/resume; request signing/SPKI pinning, enkripsi MMKV, `ANDROID_ID`, App Links,
obfuscation/HBC, Signature Scheme v3 belum dikerjakan.

**Diputuskan 13 Des 2026 (sudah dikerjakan)**: bucket rate limit CLAIM per (IP+siswa) + cap IP lebar;
kode error `TIDAK_DIIZINKAN` (403); idle-logout admin 30 menit di server. **Ditunda**: pagination
`GET /ujian/:id/tokens` (ukur CPU produksi) dan pemecahan file besar sampai ada kebutuhan nyata.
Nama paket Android **tetap** `id.smk.ujianku` untuk rilis nyata.

---

## 14. Hal yang wajib diingat

- **Jangan pernah commit** kunci/password/`.dev.vars`/`.prod.secrets.json`/`.env*`/file service account (sudah di `.gitignore`); isi data sekolah sebelum ujian nyata.
- **Keystore APK** dikelola EAS; cadangkan terenkripsi. Kalau hilang total, siswa harus uninstall dulu.
- **Kuota Expo** 15 build APK/bulan; build hanya saat milestone. **APK tidak bisa OTA**.
- **Uji lokal dulu** (`dev:worker`, `typecheck`, `test:logic`, `test:smoke`, `test:ui`) sebelum deploy. **Data event dihapus** setelah > 30 hari, dicek sekali seminggu.
