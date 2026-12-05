# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — ini satu-satunya daftar antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` (root) + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 5 Desember 2026** (audit penuh + perbaikan kode; APK baru belum dibangun).

---

## 0. Status singkat per 5 Desember 2026

| Hal | Kondisi nyata (sudah diverifikasi) |
|---|---|
| Kode lokal | Bersih dari TODO/`any`; `npm run typecheck` lulus 4 workspace. Banyak perbaikan audit 5 Des **belum masuk APK**. |
| Uji lokal 5 Des | `test:smoke` (termasuk N1, sanitasi event terlambat, cursor monitor, cursor rusak), `test:ui` (8 halaman, 360/1024px, modal, pratinjau berita acara), `test:envelope` (termasuk uji negatif kunci/tag salah) semuanya lulus. |
| Produksi | **Ter-deploy 5 Des 2026 17:29 WIB**: worker versi **`b4513a25`** (versi akhir sesi), migrasi `0004`/`0005` ter-apply ke D1 remote, `/health` OK + `server_time` ada, CSP/headers aktif. Data bisnis tetap kosong. |
| D1 produksi | Migrasi `0001`–`0005` ter-apply (lokal & remote). Data bisnis masih kosong sejak 1 Des; tersisa 1 akun OWNER + 8 pengaturan + tabel `preflight_lulus` kosong. Cadangan sebelum pengosongan ada di luar repo. |
| APK | **`ujianku-v6-arm.apk` (build EAS `3b90ad62`, commit `81061c6`)** diunduh & diverifikasi 5 Des: 48.399.916 byte (46,16 MB), SHA-256 `30485C33…F2EB2`, `resources.arsc` memuat nama + nilai `6490a63a…74b4`, sertifikat APK = `credentials/cert.der`. **Pemilik menyatakan uji HP fisik APK v6 sudah aman (5 Des)**; rincian U1–U11 tetap di §1. |
| Kuota build | Anggaran 15 build/bulan. Desember terpakai **5** (1 Des 1, 3 Des 2, 4 Des 1, 5 Des 1). |
| Blocker utama | Tidak ada untuk deploy server. Untuk ujian nyata dengan APK: build APK baru + uji HP fisik (minimal U2/U5/U6/U8/U9 + item baru) lalu deploy worker+SPA. U7 (split-screen) dan U10 (emulator) tetap perlu HP/PC tambahan. |

---

## 1. Prasyarat sebelum ujian nyata

**Hasil uji HP fisik 4 Desember 2026** (APK v4 `5e25a4e0`, HP Redmi, Android 10+). Tangkapan layar
belum diarsipkan; hasil di tabel ini yang menjadi catatan resmi. **APK v6 (5 Des) sudah diuji pemilik
dan dinyatakan aman**; rincian per butir tidak dicatat ulang.

| # | Yang harus diuji | Cara | Status |
|---|---|---|---|
| U1 | Dialog sematan layar muncul, konfirmasi, HP terkunci di aplikasi | HP fisik Android 10+ | ✅ lulus (4 Des) |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | HP fisik | ✅ lulus (4 Des); perbaikan sematan **diverifikasi ulang 5 Des dengan APK v5** — popup muncul dan re-pin cepat tanpa perlu keluar-masuk aplikasi |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | HP fisik | ✅ lulus (4 Des) |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | HP fisik | ✅ lulus (4 Des) |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | HP fisik | ✅ lulus (4 Des); tombol "Lanjutkan dengan token cadangan" dari beranda **diverifikasi ulang 5 Des (APK v5)** — membuka layar input token |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | HP fisik | ✅ lulus (4 Des; Redmi menampilkan pesan sistem "tidak dapat mengambil screenshot di halaman ini") |
| U7 | Split-screen → event `MULTI_WINDOW` + counter | HP fisik | ◐ sementara — HP uji tidak mendukung split-screen; diuji nanti dengan HP lain |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | HP fisik | ✅ lulus (4 Des) |
| U9 | Token → preflight → "Saya Siap" → **langsung masuk layar ujian, form termuat** | HP fisik | ✅ lulus (4 Des) |
| U10 | Emulator ditolak, HP asli lolos | HP fisik + emulator | ◐ dianggap lulus — emulator tidak tersedia di PC penguji, belum diuji langsung |
| U11 | APK di-unpack/resign → preflight menolak | HP fisik | ✅ lulus (4 Des) |

**Catatan penting:** perubahan Kotlin 30 Nov + 4 Des (hasil sematan `REQUESTED`, deteksi lepas sematan
saat aplikasi di belakang) sudah diperiksa compiler Android dan diverifikasi lewat build EAS APK v5
(`b6a3261b`) serta uji HP 5 Des. Build berikutnya (`3b90ad62`) membawa perubahan JS mobile 5 Des.

**APK uji:** `ujianku-v5-arm.apk` (build `b6a3261b`, commit `698bfbc`) adalah APK uji terkini dan
sudah dipakai untuk **uji ulang 5 Des** (U2, U5, tombol "Periksa koneksi", pratinjau berita acara) —
semuanya lulus. `ujianku-v4-arm.apk` (build `5e25a4e0`) adalah APK yang dipakai untuk uji awal
U1–U11 4 Des. APK v2 dan v3 **jangan dipakai** (cek tanda tangan selalu gagal).

---

## 2. Temuan yang masih terbuka

### 2.1 Perlu keputusan pemilik dulu

| # | Lokasi | Temuan | Tingkat | Usulan |
|---|---|---|---|---|
| 39 | `worker/src/routes/app.ts` `/app/preflight` | Preflight masih mempercayai laporan klien mentah; N1 memaksa alurnya, tetapi isi laporan tetap dari klien. Verifikasi kriptografis penuh butuh native/Play Integrity. **Pemilik menerima batasan ini 5 Des** | K | Diterima; penanda kecurigaan dipertahankan |
| K1 | `apps/mobile/credentials.json`, `apps/mobile/credentials/` | Password keystore + file kunci tersimpan plaintext di folder proyek (gitignored). Pemilik setuju dipindah ke EAS credentials + cadangan terenkripsi; **upload EAS belum selesai** karena menu `eas credentials` menampilkan submenu Keystore tanpa opsi upload. Jalur yang benar: menu utama → **“credentials.json: Upload/Download credentials…”** → **“Upload credentials from credentials.json to EAS”** → pilih build credential **(Default)** → konfirmasi **Overwrite** (EAS mencadangkan keystore lama). Panduan lengkap: PANDUAN §6.10 | K | Ikuti PANDUAN §6.10; setelah “Keystore updated”, ubah `eas.json` ke `remote` dan hapus salinan lokal (cadangan §5.4a sudah ada) |
| K2 | `apps/mobile/app.config.ts` | **Pemilik 5 Des memutuskan membiarkan izin `READ_MEDIA_IMAGES` seperti sekarang** (belum mau diubah) | S | ✅ tidak ada perubahan; keputusan dicatat |
| K3 | `packages/shared`, `worker`, `apps/mobile` | ~~Dedupe event klien (#91)~~ **SELESAI 5 Des**: klien mengirim `id` per event, migrasi 0005 menambah unique parsial, server memakai `INSERT OR IGNORE` dan tidak menambah strike untuk duplikat. Berlaku sejak APK v6 + migrasi remote. | S | — |
| K4 | `worker/src/lib/rate-limit.ts` | Pembatas N2 membalas 200 tetapi membuang event; klien menghapus antreannya. Bisa kehilangan event saat badai | R | Tambah flag `dropped` di response + klien mempertahankan antrean |
| K5 | `apps/mobile`, `apps/admin` | **Pemilik 5 Des memutuskan tetap APK-only** (OTA belum diaktifkan); setiap perbaikan JS mobile tetap butuh APK baru | S | ✅ tidak ada perubahan; keputusan dicatat |
| K6 | `packages/shared/src/copy.ts` | ~~Popup menyebut "3 kali"~~ **SELESAI 5 Des**: copy menerima `{maks}` dari `max_exit_forced`; PLAN 18.1 diperbarui; ada di APK v6 | R | — |
| K7 | `apps/admin` Aktivitas | ~~Ekspor CSV mengabaikan filter~~ **SELESAI 5 Des**: `siswa_id`/`type` ikut dikirim & difilter server; nama file memuat filter | R | — |
| K8 | `apps/admin` UjianForm | ~~Wizard vs modal~~ **DIPUTUSKAN 5 Des**: modal tunggal diterima, dicatat di DECISIONS | R | — |
| K9 | `PANDUAN-DEPLOY.md` §5.4 | **Pemilik sudah membuat arsip cadangan terenkripsi 5 Des** (`ujianku-cadangan-20261205-1642.ujkenc`). Skrip resmi kini ada di repo: `worker/scripts/backup-encrypted.ps1` + `restore-encrypted.ps1`, panduan PANDUAN §5.4a | S | ✅ selesai; simpan file arsip + password di tempat aman |
| K10 | GitHub | **Default branch sudah diubah pemilik ke `master`** (diverifikasi `ref: refs/heads/master`); riwayat 96 MB diterima | S | ✅ selesai |
| K11 | `packages/shared`, `worker` | **Pemilik 5 Des memilih: reset password admin memutus sesi admin lama** (siswa tidak diubah agar ujian berjalan tidak ter-logout) | R | ✅ `PATCH /admin/admins` mengosongkan `active_session_id` saat password diganti; diuji smoke |
| K12 | `apps/mobile` | **Pemilik 5 Des memilih menambah tes ringan.** `npm run test:logic` menguji token/CSV/WIB/event/format mobile tanpa HP | R | ✅ ditambahkan 5 Des; regresi logika murni kini tertangkap tanpa build APK |

**N1 sudah diimplementasikan 4 Des 2026** (claim menolak bila tidak ada pass preflight yang masih berlaku, 60 menit). Beberapa temuan audit 5 Des sudah selesai di kode; lihat §4.0.

### 2.2 Bisa dikerjakan tanpa keputusan (kode saja)

| # | Lokasi | Temuan | Tingkat | Catatan |
|---|---|---|---|---|
| 34 | `apps/mobile/app/ujian.tsx` | Polling JNI `isKioskActive()` 1,5 dtk + `isInMultiWindowMode()` 2 dtk (≈12.600 panggilan per 180 menit) | S | Kurangi frekuensi / pakai event native; butuh uji HP |
| N8 | `apps/admin` Monitor | Kartu 300 siswa dirender ulang tiap detik untuk countdown | S | Pisahkan komponen countdown / memo |
| N9 | `apps/admin` halaman list | Tabel dan kartu mobile dirender bersamaan | S | ✅ semua halaman list (Siswa, Aktivitas, Ujian, Kelas, TokenCards) kini hanya merender satu representasi sesuai lebar layar |
| N10 | `apps/admin` Aktivitas | Hanya 200 event terbaru, tanpa paginasi UI | R | ✅ kini 100 terbaru + tombol "Muat lebih banyak" (cursor sebelum `ts|id`) |
| N15 | `apps/admin` Monitor | 300 kartu dirender ulang tiap detik untuk countdown | S | ✅ countdown dipindah ke komponen kecil dengan satu jam bersama; halaman tidak render ulang tiap detik |
| N16 | `apps/admin` | Validasi bentuk response API & error inline per field | R | ✅ `responseSchemas.ts` memvalidasi respons endpoint admin sebelum dipakai UI; Login/Ujian/Siswa/Reset password/Kelas memakai `Field error` + fokus ke field pertama yang salah |
| N11 | `apps/admin` | Respons API belum divalidasi zod di sisi klien | R | Validasi bentuk response di batas `api.ts` |
| N12 | `apps/mobile` | Teks beranda/hint masih ada yang memakai `colors.text3` untuk label penting? (sudah diganti caption; periksa ulang saat uji HP) | R | Audit visual akhir |
| N13 | `apps/admin` | `Field.error` belum dipakai; error form masih banner global | R | Terapkan `aria-describedby` + fokus field pertama |
| N14 | `apps/mobile` | `onActivityEntersBackground` belum disubscribe; event native hanya sebagian dipakai | R | Pakai untuk memicu cek kiosk (gabung dengan #34) |

### 2.3 Temuan kecil yang perlu diketahui

- `GET /admin/<rute-tidak-ada>` mengembalikan 401 `SESI_KEDALUARSA` (middleware auth jalan sebelum pencocokan rute), bukan 404. Konsisten dengan konfigurasi, hanya membingungkan saat uji manual.
- Path non-API mengembalikan `index.html` (SPA fallback) — memang disengaja.
- Migrasi `0004_query_indexes.sql` perlu di-apply ke D1 remote saat deploy berikutnya (`npm run db:migrate:remote`).
- `endpoint` B14 (rekap CSV) sekarang punya tombol di halaman Berita Acara.
- Cron purge sekarang chunked + terindeks, tetapi tetap tidak bisa dibuktikan penuh tanpa produksi (bisa diuji lokal lewat `/cdn-cgi/local/scheduled`).

---

## 3. Keputusan pemilik 30 Nov 2026 — status eksekusi

| # | Keputusan | Status |
|---|---|---|
| 1 | Hapus kelas/jurusan yang masih berisi siswa → **DITOLAK** | ✅ trigger migrasi 0002 + cek aplikasi |
| 2 | HP dengan laporan mencurigakan → **TANDAI** "perlu dicek", jangan blokir | ✅ `suspectReasons()`, dan sejak 1 Des event blokir pra-sesi juga tampil di monitor |
| 3 | Berita acara **perlu** nomor halaman | ✅ diputuskan 1 Des (N3=A): penanda identitas tiap lembar + nomor dari opsi "Headers and footers" dialog cetak |
| 4 | Siswa terkunci 3× dicatat **`LOCKED`**, bukan "waktu habis" | ✅ `sesi.ts` |
| 5 | Hash tanda tangan APK pindah ke native | ✅ config plugin + resource native; **terbukti** di build `5e25a4e0`/`b6a3261b` (nama & nilai ada di `resources.arsc`) |
| 6 | Sidik jari HP dibuat tetap (install-id) | ✅ `device.ts` |
| 7 | Detail catatan kejadian dibatasi | ✅ `sanitizeEventDetail` |
| 8 | Tambah cek Magisk + perbaiki deteksi emulator salah tuduh | ✅ 9 nama paket root manager |
| 9 | Android lama → panduan teks saja | ✅ `openInternetPanel()` mengembalikan status |
| 10 | Hapus `.env.production` dari git | ✅ keluar dari index, tetap di disk |
| 11 | Hapus profil `development` yang tidak berfungsi | ✅ dihapus dari `eas.json` |
| 12 | Cek `expo-system-ui` sebelum hapus | ✅ dihapus dari manifest |
| 13 | Aktifkan pemeriksaan kode otomatis | ✅ diputuskan 1 Des (N9=B): flag `noUnusedLocals`/`noUnusedParameters` aktif di keempat workspace (mobile ditambahkan 5 Des), CI **tidak** dipasang |
| 14 | Buka berita acara lewat cara lebih aman | ✅ iframe sandbox tanpa `allow-scripts` |
| 15 | Samakan anggaran build ke 15 | ✅ PLAN 17 diperbaiki |

### 3.2 Keputusan pemilik 1 Desember 2026

| # | Keputusan | Status eksekusi |
|---|---|---|
| N1 | Claim belum menegakkan hasil preflight | ✅ **diimplementasikan 4 Des** (diputuskan bersamaan perbaikan bug): tabel `preflight_lulus` + gate claim, kode error `PEMERIKSAAN_PERANGKAT_DIPERLUKAN`, TTL 60 menit; smoke uji negatif lulus |
| N2 | Pembatas heartbeat/event di server | ✅ `appTrafficAllowed()` (8 request/menit, 100 event/menit) + beat tanpa data <20 dtk tidak menulis; diuji |
| N3 | Nomor halaman berita acara | ✅ diterima cara sekarang (penanda identitas + dialog cetak) |
| N4 | Ukuran APK 45,37 MB | ✅ diputuskan tetap satu APK dua arsitektur; target <30 MB tidak dikejar |
| N8 | Istilah "ulangan" vs "ujian" | ✅ diseragamkan ke "ujian" di `copy.ts`, berita acara, meta admin, PLAN; **perlu APK baru** untuk teks popup |
| N9 | CI otomatis | ✅ diputuskan tidak dipasang; pemeriksaan tetap manual |

---

## 4. Sudah dikerjakan — jangan dikerjakan dua kali

### 4.0 Sesi 5 Desember 2026 (audit penuh + perbaikan; belum ada APK/deploy baru)

Audit menyeluruh backend, database, admin, mobile, shared, dan dokumentasi; lalu perbaikan yang
tidak membutuhkan keputusan pemilik. Semua diverifikasi dengan `typecheck`, `test:smoke`,
`test:ui`, `test:envelope`, dan `build:admin` pada 5 Des.

| Area | Hasil |
|---|---|
| Backend/kuota | Limiter N2 diperluas ke `/app/preflight`, `/app/resume`, dan login berhasil (login berulang memakai sesi yang sama, tanpa tulis tambahan). CSV import tidak lagi melebihi 50 query/CPU per request. Generate token tidak lagi 1 query per siswa. `expireSesiBatch` dipecah ≤90 id/UPDATE (batas 100 parameter D1). Index `token(siswa_id)`, `event_log(ts)`, `attempt_log(ts)` (migrasi 0004). Cron purge chunked + log kegagalan. |
| Keamanan/audit | Event telat kini melewati sanitasi whitelist (bukan mentah). `finish`/`heartbeat` menyimpan `submitted_detected` sebelum expiry dalam jendela grace → tidak lagi salah dicatat EXPIRED. Pre-session `LOGIN_GANTI_PERANGKAT`/`CLAIM_GAGAL` kini terpasang ke sesi (penanda `DEVICE_CHANGED`/`REPEATED_CLAIM_FAILURE` hidup). Cursor monitor rusak → 400, bukan replay 200 event lama. Unlock/extra-time pakai compare-and-swap. Hapus admin dengan riwayat → 409 ramah, bukan 500. CSV export menetralkan formula injection (tanpa merusak password impor). |
| Database | Migrasi 0004 (index) ditambahkan & di-apply lokal. Rate limit login admin vs siswa dipisah lewat scope hash (tanpa ubah CHECK). |
| Admin UI/UX | Warna status memakai token `*-text` (kontras AA), teks `text-3` untuk info diganti `text-2`, skala tipografi 12/13/15/17/20/24, focus ring input dipulihkan, select punya panah, modal focus tidak lagi dilempar ke tombol Tutup, skip-link + `main` focusable, tombol logo mobile 44px, toast error `role=alert`, tombol default `type=button`, fade/glass header dihapus. Monitor: race ganti ujian dijaga, ringkasan "Dibatalkan" terpisah, cursor pakai `since` saat poll pertama. CSV import per baris (sequensial, password tidak dikorupsi). Cetak kartu menunggu QR. Ekspor rekap B14 punya tombol; Aktivitas punya "Muat lebih banyak" + filter ekspor. Daftar Siswa/Aktivitas hanya merender satu representasi (tabel **atau** kartu). |
| Uji otomatis | `npm run test:logic` (5 Des) menguji normalisasi token, konversi WIB dua arah, parser/serializer CSV (termasuk password berawalan `-` dan formula), batas event heartbeat, serta format mobile. Smoke menambah uji dedupe event klien dan uji reset password admin memutus sesi lama. |
| Performa & kualitas admin | Countdown monitor dipindah ke komponen kecil (satu jam bersama) sehingga halaman tidak re-render 300 kartu tiap detik; Siswa/Aktivitas/Ujian/Kelas/TokenCards hanya merender tabel **atau** kartu; Aktivitas memakai cursor `before` + "Muat lebih banyak"; respons API divalidasi zod sebelum dipakai UI; error form tampil di bawah field dan fokus pindah ke field pertama yang salah. Deploy **`b4513a25`** (5 Des). |
| Cadangan & pemulihan | Skrip resmi di repo: `worker/scripts/backup-encrypted.ps1` dan `restore-encrypted.ps1` (AES-256-CBC + HMAC-SHA256, PBKDF2 200k, password diminta interaktif). Mem-backup `worker/.prod.secrets.json` + seluruh `apps/mobile/credentials/`. Sudah diuji pulihkan (hash file sama) dan pemilik sudah membuat arsip 5 Des. Dokumentasi: PANDUAN §5.4a. |
| Mobile | Token warna turunan ditambahkan ke `theme.ts`; 34 hex hardcoded diganti token (kecuali logo & config native). Queue event terikat `sesi_id` + dibersihkan saat login/logout (tidak bisa menyeret strike antar ujian). Finish offline disimpan & dikirim ulang saat online. Auto-resume sesi berjalan. `DIBATALKAN` menghentikan S6. S8 menampilkan jam selesai & status batal. Logout tunggal (pesan "akun dipakai di perangkat lain" tidak terhapus). Prompt izin screenshot tidak dihitung keluar paksa. Tombol token bisa paste. Kunci EAS gagal bila `SERVER_SIGN_PUB` kosong. Label aksesibilitas input & kecerahan. `noUnusedLocals` aktif. `NET_PANEL_TIMEOUT` disamakan 120 dtk dan panel dibuka setelah pin dilepas. |
| Dokumentasi | README/PANDUAN: Node yang benar, folder `cd worker`, sumber kunci produksi + cara mencadangkan, cron, rate limit, prasyarat uji, `versionCode`, dev di HP, langkah pindah keystore ke EAS. PLAN: DESIGN.md dihapus dari rujukan, B20–B22, A9, error/event baru, shrink off/ukuran bukan target, keystore lokal, dependensi. DECISIONS: entri 5 Des. SISA: status & antrean diperbarui. |
| Deploy/build 5 Des | Worker versi **`b4513a25`** (deploy terakhir sesi), migrasi `0004`/`0005` remote. APK `ujianku-v6-arm.apk` build `3b90ad62` (46,16 MB, SHA-256 `30485C33…F2EB2`, sertifikat proyek cocok, bundle perbaikan mobile); pemilik menyatakan uji HP v6 aman. |
| Dead code | Hapus `apps/mobile/scripts/generate-assets.py`, script `test` kosong di shared, konstanta/fungsi shared yang tak dipakai; `formatCsv` dipisah aman untuk impor vs ekspor. |

**Sudah dilakukan 5 Des:** deploy worker/SPA + migrasi remote (`b4513a25`), build APK `3b90ad62` + verifikasi artefak (`ujianku-v6-arm.apk`), uji HP v6 (pemilik: aman), cadangan terenkripsi, default branch `master`, reset password admin, tes logika, seluruh perbaikan admin. **Belum:** upload keystore ke EAS (langkah interaktif, §2.1 K1) lalu hapus salinan lokal; U7/U10 (perangkat tambahan); item mobile #34 menunggu APK berikutnya.

### 4.1 Sesi 4 Desember 2026 (uji HP + 4 perbaikan + N1)

| Item | Hasil | Bukti |
|---|---|---|
| U1–U11 di HP fisik | U1–U6, U8, U9, U11 **lulus**; U7 ditunda (HP uji tanpa split-screen); U10 dianggap lulus (tidak ada emulator) | tabel §1 |
| Bug sematan telat | (a) `startExamKiosk()` mengembalikan `NOT_SUPPORTED` saat dialog konfirmasi belum dikonfirmasi → cooldown 60 dtk; kini `REQUESTED` + backoff hanya bila pin tak pernah dikonfirmasi. (b) strike kedua tertelan dedupe 6 dtk → dedupe kini per-detektor. (c) lepas sematan saat aplikasi di belakang UI tidak dihitung → memakai sinyal native cuti-aktivitas | **Diverifikasi HP 5 Des (APK v5): lulus** — popup + re-pin cepat pada lepas sematan kedua |
| Bug tombol token cadangan | Sesi TERKUNCI lalu aplikasi ditutup: `/terkunci` membalik ke beranda karena `sesiId` hanya ada di memori. Kini `sesiId` diambil dari route param lalu profil tersimpan | **Diverifikasi HP 5 Des (APK v5): lulus** — layar input token cadangan terbuka dari beranda |
| Bug berita acara terblokir | CSP tidak punya `frame-src`, sehingga iframe `blob:` ditolak ("Konten ini diblokir"). Ditambah `frame-src 'self' blob:` | ui-check baru: pratinjau dimuat + isi "BERITA ACARA" tampil + header CSP memuat frame-src blob; pemilik juga memverifikasi pratinjau berfungsi di browser (5 Des) |
| Tombol "Periksa koneksi" | Sebelumnya tanpa umpan balik; kini loading + pesan bila masih offline. Teks panel jaringan menjelaskan layar disematkan ulang otomatis | **Diverifikasi HP 5 Des (APK v5): lulus** — memberi respons saat offline |
| N1 ditegakkan | Tabel `preflight_lulus` (migrasi 0003) + gate di claim (`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`); preflight lolos mencatat pass, blokir menghapusnya; resume/unlock tidak digerbangi; pass kedaluwarsa dibersihkan cron | smoke lulus (termasuk uji negatif); migrasi lokal & remote ter-apply |
| Deploy | Worker + SPA ke produksi | versi `8a1e4506`; CSP produksi memuat `frame-src 'self' blob:`; `/health` OK |
| Build APK v5 | EAS `b6a3261b` dari commit `698bfbc` selesai 4 Des 20:31 WIB | `ujianku-v5-arm.apk` 46,15 MB, SHA-256 `FB32D574…B4EF`; hash tanda tangan ada di `resources.arsc`, sertifikat proyek cocok, 2 arsitektur; bundle memuat "Masih belum tersambung", "menyematkan layar lagi", "sudah kedaluwarsa", `UNPIN_BACKGROUND` |
| Uji ulang APK v5 (5 Des) | U2 (sematan), U5 (tombol token cadangan), tombol "Periksa koneksi", pratinjau berita acara | **Lulus** oleh pemilik di HP fisik dan browser |

### 4.2 Sesi 3 Desember 2026 (perbaikan bug APK)

| Item | Hasil | Bukti |
|---|---|---|
| Bug: APK resmi ditolak cek tanda tangan | `enableShrinkResourcesInReleaseBuilds` membuang resource `ujianku_expected_apk_signature_sha256` karena hanya dirujuk lewat `getIdentifier` (dinamis). Akibatnya `expectedSignatureHash()` kosong dan `apkSignatureValid()` gagal-tertutup di semua HP | Isi `ujianku-v2-arm.apk`: nama & nilai resource **tidak ada** di `resources.arsc`, tetapi nama resource ada di `classes.dex`; prebuild lokal membuktikan plugin menulis berkasnya |
| Percobaan 1: `res/raw/keep.xml` (`tools:keep`) | Build `093c8e56` (commit `50dd479`) | **GAGAL** — nama & nilai resource tetap tidak ada di `resources.arsc`; rule keep tidak dihormati |
| Perbaikan final: `enableShrinkResourcesInReleaseBuilds: false` | Build `5e25a4e0` (commit `1ef005a`) | **BERHASIL** — nama `ujianku_expected_apk_signature_sha256` dan nilai `6490a63a…74b4` ditemukan di `resources.arsc`; sertifikat APK = keystore proyek; 2 arsitektur; ukuran 46,15 MB (+0,78 MB) |
| Build APK pengganti | `ujianku-v4-arm.apk` selesai 3 Des 22:34 WIB | Siap dipasang; menunggu uji HP fisik (U1–U11) |

### 4.3 Sesi 1 Desember 2026 (deploy + perbaikan)

| Item | Hasil | Bukti |
|---|---|---|
| Pesan error API | `WorkerError` memakai kalimat `ERROR_MESSAGES`, bukan kode mentah | `/admin/me` di produksi: `"Sesi kamu sudah berakhir. Silakan masuk kembali."` |
| Penanda pra-sesi | Event blokir perangkat kini tampil di monitor/berita acara (dipasangkan ke sesi ≤2 jam sebelum mulai) | Uji lokal: `EMULATOR_BLOKIR` muncul di `flags` baris siswa |
| Berita acara offline | Kolom Catatan berisi "Offline total N menit"; episode ≥ toleransi masuk "Anomali" sebagai "Offline panjang" | Uji lokal: 6 menit → dua baris muncul; rumus dipakai bersama ekspor rekap |
| QR kartu token | Dibuat bertahap per halaman (8), tabel dipaginasi, cetak menyiapkan QR dengan progres | `TokenCards.tsx`; ui-check tetap lulus |
| Skrip seed | `--password` ditolak; prompt interaktif atau `SEED_OWNER_PASSWORD` | Uji: argumen → exit 1; env var → sukses |
| Teks Dashboard | Tidak lagi mengklaim auto-refresh 15 dtk | `Dashboard.tsx` |
| Dead code/CSS | Cabang mati heartbeat dihapus; token CSS `--radius-lg`/`--shadow-modal` dihapus | typecheck lulus |
| Pembatas heartbeat/event (N2) | Maks 8 request/menit & 100 event/menit per sesi; kelebihan dijawab normal tanpa menulis. Beat tanpa data <20 dtk juga tidak menulis | Uji limiter: request ke-9 ditolak, event ke-101 ditolak; smoke/ui tetap lulus |
| Istilah "ujian" (N8) | `copy.ts` (semua popup), header berita acara, meta description admin, dan PLAN 18.1/18.3 memakai "ujian" | smoke memeriksa judul "BERITA ACARA UJIAN HARIAN"; production memuat meta baru |
| APK baru | Build EAS selesai 1 Des 04:22 WIB (34 menit, commit `b750478`, profil `preview`) | `ujianku-v2-arm.apk` 45,37 MB; sertifikat APK = keystore proyek (SHA-256 `6490a63a…`, sama dengan `eas.json`); bundle memuat "menutup ujian otomatis" dan "Lanjutkan Ujian", bukan "ulangan"; 2 arsitektur |
| Pembersihan data produksi | Semua data bisnis dihapus (ujian, kelas, jurusan, siswa, token, sesi, event, token cadangan, attempt log); akun OWNER + 8 pengaturan + migrasi dipertahankan; sequence id direset | Diverifikasi lewat API produksi: dashboard 0, daftar ujian 0, daftar siswa 0, login owner tetap OK. Cadangan SQL dibuat sebelum penghapusan |
| Deploy | Worker + SPA terbaru ke produksi | versi `eb18be2d`, aset `index-BrY9kaso.js` sama dengan build lokal |

### 4.4 Sesi 30 November 2026

- Perbaikan bug pemilik: nyangkut setelah "Saya Siap"; lepas sematan tidak terdeteksi; tombol Jaringan
  saat tersemat; teks meluber di Riwayat.
- Kiosk-lite dipertegas; panel jaringan jadi satu-satunya jalan resmi (batas 60 detik).
- Whitelist `detail` event; istilah UI diseragamkan; batas keluar paksa dikirim di payload monitor.
- Dead code dibersihkan; konstanta kuota dipakai di validasi settings.
- Audit #73, #76, #77, #79, #81, #82, #84, #13 selesai; `.env.production` keluar dari git;
  `esbuild` dideklarasikan; profil `development` dihapus; `expo-system-ui` dihapus.
- 35 item audit lain (dari §2.2 versi lama) selesai — lihat ringkasan commit `4de684c`, `d14f0d4`.

---

## 5. Kesesuaian dokumen vs kode

| # | Dokumen | Klaim | Kenyataan |
|---|---|---|---|
| 105 | PLAN 18.1 | 10 butir copy | `copy.ts` menambah 6 string tak terdokumentasi (module, multiWindow, battery, submittedDetected, backBlocked, keepInside) |
| 110 | PLAN 13.2/13.3 | `@noble/*` untuk mobile | `@noble/*` kini dipakai `packages/shared` (klien & cek envelope); worker memakai WebCrypto. PLAN sudah dicatat |
| 119 | PLAN 7.1 S4 | Info ujian terkait token | Menampilkan semua ujian `bisa_claim` |
| 124 | PLAN 9.3 | Multi-window | PLAN menyebut tidak ada callback native; kode masih polling 2 dtk (item #34) |
| 125 | PLAN 11.1 W3 | Wizard buat ujian | Satu modal panjang (K8, perlu keputusan) |
| 126 | AGENTS §3 / PLAN 14.4 #17 | Plaintext token hanya saat generate & kartu cetak | Nyata juga didekripsi dari `token.token_plain_enc` setiap `GET /admin/ujian/{id}/tokens`; DB + `MASTER_KEY` = token bisa dipulihkan (DECISIONS 29 Nov) |

**Catatan:** PLAN 6.2 (A9), 6.3 (B17–B22), 6.1 (16 kode error), 5.2 (31 event), 9.8/15 (shrink off,
ukuran bukan target), 13.4 (keystore lokal), dan rujukan `DESIGN.md` sudah diselaraskan 5 Des.
**Kode + `DECISIONS.md` menang** atas dokumen mana pun.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan)

Sesuai AGENTS.md §10 (dilarang scope creep). Dicatat agar tidak hilang:

1. Papan pengumuman pengawas (pesan massal ke siswa yang sedang ujian).
2. Mode latihan (ujian tanpa token & audit) untuk guru mencoba alur.
3. Notifikasi push ke guru saat 3 siswa sekaligus TERKUNCI.
4. Statistik pasca-ujian (grafik distribusi waktu keluar, durasi pengerjaan).
5. Multi-sekolah (butuh `sekolah_id` di semua tabel).
6. Deteksi halaman konfirmasi Microsoft Forms yang lebih kaya.
7. Pengingat otomatis H-1 sebelum window ujian dibuka.

---

## 7. Antrean berikutnya (urutan yang disarankan)

1. ~~**Deploy server + SPA**~~ **selesai 5 Des** (`b4513a25`; migrasi 0004/0005 remote). Verifikasi produksi dilakukan saat data ujian pertama diisi.
2. **Uji APK v6 di HP fisik** ✅ pemilik menyatakan sudah aman (5 Des). Jika ada temuan baru, catat di sini.
3. **U7** (split-screen) dan **U10** (emulator) dengan HP/PC yang mendukung.
4. **Selesaikan pindah keystore ke EAS** (§2.1 K1): jalankan PANDUAN §6.10, lalu beri tahu agent agar `eas.json` diubah ke `remote` dan salinan lokal dihapus. Item §2.2 (polling JNI mobile) menunggu APK berikutnya.
5. #39 tetap diterima sebagai batasan (preflight mempercayai laporan klien); pertahankan penanda
   kecurigaan.
6. Menuju ujian nyata: isi data produksi (jurusan, kelas, siswa, ujian) lalu geladi dengan beberapa
   siswa sebelum ujian sesungguhnya.
7. Perbarui berkas ini setiap item selesai; jangan hapus baris sebelum terbukti.

**Aturan pemakaian:**

1. Sebelum mulai, pilih item yang **tidak** memerlukan keputusan pemilik.
2. Untuk item §2.1, tanyakan dulu ke pemilik.
3. Item §1 hanya bisa dicentang oleh manusia yang memegang HP fisik.
4. Untuk perubahan `apps/mobile`, "selesai" belum sah tanpa uji HP fisik (AGENTS.md §7).
