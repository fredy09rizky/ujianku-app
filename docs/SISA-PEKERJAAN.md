# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 26 Desember 2026** (audit penuh + perbaikan aman; bug token `65V8DD`
> terdiagnosis dan diperbaiki di APK v20; build v20 FINISHED 16.22 WIB, artefak terunduh; belum diuji HP).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | 26 Des 2026: `8e57f5f` (token check mengirim sesi), `7ba9ad3` (error handling mobile), `e67e304` (aksi token mobile admin), `e466869` (bahasa UI), `4174738` (header build smoke), `2a8fc56` (login ulang HP sama saat ujian), `c2c35e7` (tutup otomatis menghormati ekstra waktu + audit `WAKTU_HABIS`), `4fb60fd` (reservasi token no-op), `71e73c4` (peringatan CRL), `fd18b6a` (versionCode 20), `2e4cd26` (ekspektasi label `test:ui`). Lulus `typecheck` 4 workspace, `test:logic`, `test:envelope`, `test:smoke` penuh (termasuk tes regresi baru), `test:ui` (10 halaman 360px & 1024px), `build:admin`. |
| Worker produksi | **`e4e82021-e76a-4dba-896a-00a1a663d8db`** (24 Des 2026): gate **19**, ujian AKTIF tutup otomatis, login HP kedua tidak merotasi sesi, Aktivitas dibatasi kelas, T1–T4, CRL Cron 6 jam, migrasi `0013`. **Perubahan worker 26 Des belum dideploy**; bug token check murni di klien sehingga perbaikan APK v20 tidak membutuhkan deploy Worker. |
| DB produksi | Catatan 24 Des 2026 (tidak diakses sesi ini): dibersihkan atas permintaan pemilik tanpa backup baru — `ujian`/`token`/`token_cadangan`/`sesi_ujian`/`event_log`/`preflight_lulus`/`attestation_nonce` = 0. Tersisa 1 OWNER `pemilik.ujianku`, 2 siswa (`fredy`, `fredy2`), master kelas/jurusan, 13 migrasi. Backup pra-reset 19 Des: `ujianku-backups/ujianku-prod-preaudit-20261219-173416.sql`. |
| APK FINISHED sebelumnya | **v19** — EAS `902dbbfa-89b9-412e-b253-10a30a28f0a1`, versionCode 19, commit `ff4fea5`, 24 Des 2026 (artefak 58.830.061 byte, SHA-256 `E21E789E…90FDD0`); belum diuji HP. **v18** `842a0b31`, commit `4d81929`; belum diuji HP. **v17** `cab6a38f`, commit `78a59a7`; terpasang & teruji sebagian (claim TEE 19 Des, resume app dibunuh 23 Des, VMOS+/Virtual Master diblokir 21 Des). **v15** teruji HP 16–17 Des. |
| APK v20 | **FINISHED 26 Des 2026 16.22 WIB** — EAS `23f86567-5a28-4edb-8686-ebd1de0549a5`, versionCode 20, commit `fd18b6a`, profil `preview`, akun `fredy09rizky`. Artefak `ujianku-v20-arm.apk` **58.830.389 byte**, SHA-256 `D24169CF7A2749B411835FB4E19F69AFD8AFC9046D3514F2B02901E3054B6BC3`, sudah diunduh ke folder kerja (ignored) & checksum cocok; belum diverifikasi sertifikat/ABI dan belum diuji HP. Log: `https://expo.dev/accounts/fredy09rizky/projects/ujianku/builds/23f86567-5a28-4edb-8686-ebd1de0549a5`. |
| Kuota EAS | Akun lama `fredyyusufrizky`: 0 (reset 1 Jan 2027). Akun aktif `fredy09rizky` project `@fredy09rizky/ujianku` (`3a62b468-f189-4ff4-8094-a896db58ba02`): v17, v18, v19, v20 selesai = **4 dari 15** build Des 2026; sisa 11. Keystore remote `Default` (sertifikat lama `6490a63a…74b4`). |
| Blocker | v20 sudah FINISHED dan artefak sudah diunduh/checksum cocok, tetapi **belum diverifikasi sertifikat/ABI dan belum diuji HP**. Gate tetap **19** sampai v20 terverifikasi + dibagikan. Perubahan worker 26 Des menunggu persetujuan/deploy. Empat keputusan pemilik menunggu di §6. |

---

## 1. Uji HP & regresi APK

| Item | Status |
|---|---|
| v15: keluar paksa, split-screen, floating, panggilan, volume, label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan di overlay | ✅ 16–17 Des (HP fisik) |
| v17: claim `integrity:TEE`, kiosk, `SELESAI_MANUAL`; resume setelah app dibunuh OS (`RETURN_KE_APLIKASI` `via:"RESUME"`); VMOS+/Virtual Master ditolak preflight | ✅ 19–23 Des (bukti di log git/DB sebelumnya) |
| v17 sisa: resume setelah HP restart, QR/kamera, split-screen/floating, panggilan/volume, panel S6, cleanup WebView | ⏳ belum |
| **v20 artefak**: unduh dari EAS, catat ukuran + SHA-256 | ✅ 26 Des — `ujianku-v20-arm.apk`, 58.830.389 byte, SHA-256 `D24169CF…B6BC3`, cocok; file di folder kerja (ignored) |
| **v20 pasang**: verifikasi sertifikat `6490a63a…74b4`, `versionCode 20`, 2 ABI → pasang di atas v19 | ⏳ belum |
| **v20**: login siswa → input token valid (termasuk token yang dilaporkan, bila masih berlaku) → preflight → claim → kiosk → selesai manual; tidak ada pesan "Sesi kamu sudah berakhir" saat sesi login sah | ⏳ wajib HP fisik |
| **v20** setelah worker 26 Des dideploy: login ulang di HP yang sama saat ujian berjalan → masuk kembali ke sesi yang sama; ekstra waktu tetap berjalan melewati `window_end`; sesi terkunci habis → `WAKTU_HABIS/LOCKED` + event; kartu token admin 360px menampilkan tombol "Terbitkan token baru" | ⏳ wajib HP fisik + deploy |
| `test:smoke` lokal | ✅ 26 Des — termasuk K1 perangkat sama, tutup otomatis + ekstra waktu, T1–T4 |

Prosedur singkat uji resume/HP: siapkan ujian AKTIF + token belum terpakai; login → preflight → "Saya siap"
sampai S6 dan tunggu ≥90 dtk; simulasikan gangguan involunter (restart HP atau `adb shell am force-stop
id.smk.ujianku`, bukan Settings → Force stop); buka lagi → harus kembali ke sesi yang sama.
Jangan menandai lulus dari typecheck/Expo Go. Perubahan native/Kotlin hanya sah setelah build EAS + HP.

---

## 2. Audit 26 Des 2026 — verifikasi & perbaikan

Dua subagent read-only (frontend/UI/docs + backend/DB/security) + verifikasi langsung; semua temuan di
bawah terbukti dari kode dan/atau reproduksi lokal. **Akar bug token `65V8DD`:** `token.tsx` memanggil
`POST /app/exam/token/check` tanpa token sesi; Worker membalas 401 `SESI_KEDALUARSA`, handler logout
tidak terpicu (karena `options.token` kosong), pesan hanya tampil di layar token. Akun tetap login;
logout/login ulang mengulang kesalahan yang sama. Server tidak salah menolak token.

| Temuan | Tingkat | Status |
|---|---|---|
| Token check tanpa `Authorization` → semua siswa gagal di layar token | BLOCKER | ✅ `8e57f5f` — kirim `token`; overload TypeScript mewajibkan token untuk `/app/*` selain login; handler `SESI_*` selalu jalan |
| `closeExpiredExams` menutup sesi berdasarkan `window_end`, memotong ekstra waktu | MAJOR | ✅ `c2c35e7` — sesi kedaluwarsa hanya bila `sesi_ujian.ends_at <= now`; ujian tetap tutup di `window_end` |
| Sesi yang ditutup jalur otomatis tanpa `finish_mode` + tanpa event `WAKTU_HABIS` | MAJOR | ✅ `c2c35e7` — `EXPIRED`/`LOCKED` eksplisit + event per sesi yang berubah |
| Login ulang di HP yang sama saat ujian berjalan ditolak 409 | MAJOR | ✅ `2a8fc56` — pakai `active_session_id` yang ada tanpa rotasi; HP kedua tetap 409 |
| `SecurityError` envelope tidak pernah tampil; hanya error generik "Coba lagi" | MAJOR | ✅ `7ba9ad3` — `describeError` meneruskan pesan; layar terkunci tidak menimpanya |
| Kartu token admin <768px tidak punya badge `tanpa_sesi` + tombol T4 | MAJOR | ✅ `e67e304` — aksi yang sama dipakai tabel desktop & kartu mobile |
| `smoke.mjs` hardcode `X-App-Build: 17`; suite gagal 426 setelah gate 19 | MAJOR | ✅ `4174738` — baca `APP_BUILD_CODE` + `MIN_APP_BUILD`; uji gate-1 dinamis |
| `ui-check.mjs` masih menunggu label lama "Dashboard"/"Monitor" setelah K5 mengganti ke "Beranda"/"Pemantauan" → timeout setelah login | MINOR | ✅ `2e4cd26` — lima ekspektasi teks disesuaikan; `test:ui` lulus 360px & 1024px |
| "Periksa koneksi" menyalahkan Wi-Fi saat heartbeat sibuk/error server | MINOR | ✅ `7ba9ad3` — bedakan sibuk, error server, sesi berakhir, dan offline |
| "kembali ke beranda" huruf kecil; istilah "cloning/clone" di UI Indonesia | MINOR | ✅ `e466869` — "Kembali ke beranda"; "kloning" di Pengaturan + label flag |
| `releaseTokenClaim` dipanggil sebelum reservasi (no-op, potensi race) | MINOR | ✅ `4fb60fd` — helper + 5 panggilan no-op dihapus; pelepasan pasca-reservasi tetap ber-guard |
| CRL kosong tanpa peringatan + di-cache sebagai kosong | MINOR | ✅ `71e73c4` — log sekali, tidak cache kosong, tetap fail-open/last-known-good |
| Gate/rilis/dokumen usang (17 vs 19, v17 vs v19, commit lama, status saling bertentangan) | MAJOR | ✅ dokumen ini — README/AGENTS/PANDUAN/SISA disinkronkan ke kode & build v20 |
| Batas ukuran dokumen (README 477, SISA 206), 6 entri log, rujukan/nama event salah, pengecualian migrasi tidak konsisten | MINOR | ✅ README ≤450, SISA ≤180, log 5 entri, `RETURN_KE_APLIKASI`, 0011 & 0006 dijelaskan |

Sisa temuan yang **belum dikerjakan** (menunggu keputusan pemilik): salinan token terpakai tanpa sesi
(F-05), semantik `SESI_KEDALUARSA` untuk sesi ujian hilang (S-02), migrasi `0006` tidak aman di-reapply
(C-02), advisory dependensi tooling (CVE-01). Rincian opsi di §6.

---

## 3. Antrean berikutnya (urut)

1. **v20 sudah FINISHED & artefak terunduh/checksum cocok** (`ujianku-v20-arm.apk`, 58.830.389 byte,
   SHA-256 `D24169CF…B6BC3`): verifikasi sertifikat/versionCode/2 ABI, pasang di atas v19, lalu uji HP §1.
2. **Putuskan deploy Worker 26 Des** (belum dilakukan): `npm run deploy:worker` membawa `2a8fc56`,
   `c2c35e7`, `4fb60fd`, `71e73c4`. Tanpa deploy, perbaikan token check v20 sudah berfungsi (server
   sudah benar), tetapi login ulang HP sama, ekstra waktu lewat `window_end`, dan peringatan CRL belum
   aktif di produksi. `predeploy-check` lulus (gate 19 ≤ build 20).
3. Setelah v20 terverifikasi + dibagikan: naikkan `MIN_APP_BUILD` ke 20 (deploy), catat bukti, lalu
   bagikan tautan APK ke guru. Jangan menaikkan gate sebelum v20 terpasang.
4. Sisa checklist HP v17/v20: resume setelah HP restart, QR/kamera, split-screen/floating,
   panggilan/volume, panel S6, cleanup WebView.
5. Pantau Cron CRL produksi: `SELECT jumlah, fetched_at FROM attestation_crl`; pastikan ada peringatan
   `CRL attestation belum tersedia` bila baris belum terisi.
6. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu, geladi, monitor kuota.

---

## 4. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **26 Des 2026 (audit + rilis v20)** — Audit 2 subagent + verifikasi bukti: bug token `65V8DD` = API
  token check tanpa header sesi; diperbaiki `8e57f5f` + guard tipe. Perbaikan lain: `7ba9ad3`, `e67e304`,
  `e466869`, `4174738`, `2a8fc56`, `c2c35e7`, `4fb60fd`, `71e73c4`, `2e4cd26` (test UI). Verifikasi:
  `typecheck` 4 workspace, `test:logic`, `test:envelope`, `test:smoke` penuh, `test:ui` 360/1024, `build:admin`.
  `fd18b6a` versionCode 20; EAS `23f86567` FINISHED 16.22 WIB; `ujianku-v20-arm.apk` 58.830.389 byte, SHA-256 `D24169CF…B6BC3`. Worker belum dideploy.
- **24 Des 2026 (delivery)** — Build **v19 FINISHED** (EAS `902dbbfa`); `MIN_APP_BUILD` 17 → 19 dideploy
  (Worker `e4e82021`); diverifikasi produksi: build 17/18 → 426, build 19 lolos. DB produksi dibersihkan
  atas permintaan pemilik tanpa backup: ujian/token/sesi/`event_log`/preflight/nonce = 0.
- **24 Des 2026 (lanjutan)** — Keputusan T1–T4: `7d8a7a0` validasi token sebelum preflight + pelepasan
  token pada penolakan, `20bad8e` preflight membawa token, `80a94fa` tombol "Terbitkan token baru"
  (`reissue` + `tanpa_sesi`), `bf1cef0` smoke T1–T4. `test:smoke` lulus penuh; APK v19 dibangun.
- **24 Des 2026** — Keputusan audit 23 Des: `fb11ad4` ujian tutup otomatis (`TUTUP_OTOMATIS_UJIAN`),
  `ec6bf29` login HP kedua saat ujian 409 tanpa rotasi, K4 Aktivitas dibatasi kelas, K5 label
  "Beranda"/"Pemantauan", K6 `hono` 4.13.28; K3 ditunda lalu dikerjakan T3; K7 tetap.
- **23 Des 2026** — Audit penuh: `c3a6630` ubah ujian hanya DRAF (server 409 + UI terkunci), `252d96c`
  perbaikan admin UI (toast ubah password, timer popup, a11y), `2ca9111` dokumen. Uji resume setelah app
  dibunuh OS lulus (`RETURN_KE_APLIKASI`, `via:"RESUME"`, `integrity:"TEE"`).

---

## 5. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas untuk siswa yang sedang ujian.
2. Mode latihan (ujian tanpa token & audit).
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi).
5. Multi-sekolah (`sekolah_id` di semua tabel).
6. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
7. OTA update JS APK (saat ini APK-only).

---

## 6. Butuh keputusan pemilik (audit 26 Des 2026)

**D1 — Salinan "token sudah terpakai" untuk kasus tanpa sesi (F-05, MINOR).**
Konteks: `TokenCheckData` hanya membawa `sudah_terpakai`; layar token mengarahkan ke token cadangan,
padahal T4 menyediakan terbit-ulang untuk token terpakai tanpa sesi. Dampak bila dibiarkan: siswa salah
meminta token cadangan yang tidak berlaku tanpa sesi terkunci.
- Opsi A: tambah field `ada_sesi` di respons token check + pesan berbeda (butuh APK baru + smoke).
- Opsi B: ubah copy agar menyebut kedua kemungkinan tanpa mengubah kontrak (APK baru).
- Opsi C: biarkan; guru tetap bisa menerbitkan token baru dari kartu token.
Rekomendasi: **B** (kontrak tetap; pesan lebih akurat), dikerjakan bersama rilis berikutnya.

**D2 — `SESI_KEDALUARSA` untuk sesi ujian tidak ditemukan (S-02, MINOR).**
Konteks: `loadOwnedSesi` memakai kode sesi login habis; klien menghapus token login globally.
Dampak: `sesi_id` basi mengeluarkan siswa padahal login sah.
- Opsi A: kode error baru untuk sesi ujian hilang + klien tidak logout (mengubah kontrak API; butuh APK
  + smoke + deploy).
- Opsi B: tanpa kontrak baru, klien tidak menghapus token login saat `SESI_KEDALUARSA` datang dari
  endpoint sesi ujian; tampilkan sesi ujian berakhir lalu sinkronkan ulang profil untuk memastikan
  apakah sesi login masih sah (perubahan klien + APK).
- Opsi C: biarkan; jarang terjadi dan user bisa login ulang.
Rekomendasi: **A** untuk rilis setelah v20; jangan dicampur ke perbaikan darurat.

**D3 — Migrasi `0006` tidak aman dijalankan ulang (C-02, MINOR).**
Konteks: reapply rebuild `preflight_lulus` menghilangkan `device_fp`/`consumed_at`; file mengklaim aman
di-reapply, tetapi migrasi sudah diterapkan dan dilarang diedit.
Dampak: bila operator reapply, pass menjadi tidak terikat perangkat/dapat dipakai ulang.
- Opsi A: dokumentasikan larangan reapply (sudah ditambahkan di README/AGENTS) + audit operator.
- Opsi B: migrasi korektif `0014` dengan guard/backfill untuk mengembalikan kebenaran definisi.
- Opsi C: edit komentar `0006` (melanggar aturan jangan edit migrasi terapan; tidak disarankan).
Rekomendasi: **A** sekarang; **B** hanya bila ada bukti reapply terjadi.

**D4 — Advisory dependensi tooling (CVE-01, MINOR/tooling).**
Konteks: `npm audit` = 3 high + 3 moderate; `ws` via `wrangler@4.169.1 → miniflare beta`, `minimatch`
via `expo@58.1.0 → @expo/fingerprint`. Tidak masuk Worker produksi/APK (dev/build tooling).
Dampak: risiko DoS pada server dev lokal/CLI build, bukan pada siswa.
- Opsi A: update patch/minor: `wrangler@^4.177.0` (menarik `miniflare` dengan `ws` 8.23.1) dan
  `expo@~58.1.5` + override `minimatch@11.0.27`; uji typecheck/build/smoke lalu build APK baru.
- Opsi B: update `wrangler` saja (menutup 3 high); terima 3 moderate `minimatch` sampai Expo merilis fix.
- Opsi C: terima semua sebagai risiko tooling, pantau advisory.
Rekomendasi: **B** segera (patch/minor, risiko rendah); evaluasi override `minimatch` terpisah.
