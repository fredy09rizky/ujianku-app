# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 23 Desember 2026** (audit + kunci ubah ujian DRAF; resume setelah app dibunuh OS
> lulus di HP fisik; sisa: resume setelah HP restart, 426 v16, regresi S6, build v18 untuk perubahan mobile).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | 24 Des 2026: `fb11ad4` (ujian tutup otomatis), `ec6bf29` (login HP kedua), `85eca3d` (label UI), `32e2783` (`hono`), `7d8a7a0`/`20bad8e`/`80a94fa` (T1–T4 token), `bf1cef0` (smoke). Lulus typecheck 4 workspace + `test:logic` + `test:envelope` + **`test:smoke` penuh** + build admin. `test:ui` tidak dijalankan. |
| Worker produksi | **`e4e82021-e76a-4dba-896a-00a1a663d8db`** (24 Des 2026): **gate `MIN_APP_BUILD=19`** (build 17/18 ditolak 426, build 19 lolos — diverifikasi di produksi), ujian AKTIF tutup otomatis, login HP kedua tidak merotasi sesi, Aktivitas dibatasi kelas, `hono` 4.13.28, T1–T4 token. `/health` 200. |
| DB produksi | **Dibersihkan 24 Des 2026 atas permintaan pemilik (tanpa backup baru)**: `ujian` 0, `token` 0, `token_cadangan` 0, `sesi_ujian` 0, `event_log` 0, `preflight_lulus` 0, `attestation_nonce` 0. Tetap ada: 1 OWNER `pemilik.ujianku`, 2 siswa (`fredy`, `fredy2`), master kelas/jurusan, 13 migrasi. Backup pra-reset 19 Des: `ujianku-backups/ujianku-prod-preaudit-20261219-173416.sql`. |
| APK teruji HP | **v15** FINISHED & TERUJI HP 16–17 Des 2026 (build `b939dbc1`, versionCode 15). v16 (`2197233d`, versionCode 16) FINISHED 18 Des, belum diuji HP. Artefak APK lama sudah dihapus dari folder kerja. |
| APK v17 | **FINISHED 19 Des 2026** — build EAS `cab6a38f-5ed3-4758-9846-d8e8251ed9d7` (commit `78a59a7`, versionCode 17, profil `preview-localcreds`, akun `fredy09rizky`): `ujianku-v17-arm.apk` 58.828.069 byte, SHA-256 `d1071f96…594bf0`, 2 ABI, sertifikat `6490a63a…74b4`. **Terpasang & teruji sebagian di HP fisik**: 19 Des login → preflight → claim `integrity:TEE` → kiosk → `SELESAI_MANUAL`; 21 Des VMOS+/Virtual Master diblokir preflight (token tidak terpakai). Resume setelah restart & regresi lain belum. |
| Kuota EAS | Akun lama `fredyyusufrizky`: 0 (reset 1 Jan 2027). Akun baru `fredy09rizky` project `@fredy09rizky/ujianku` (`3a62b468-f189-4ff4-8094-a896db58ba02`); build credentials Android **`Default`** sudah berisi keystore lama (SHA-256 `6490a63a…74b4`) sehingga build berikutnya cukup profil `preview` remote. |
| Blocker | Sisa checklist HP v17: resume setelah **HP restart** (varian app dibunuh OS sudah lulus 23 Des), 426 di APK v16, QR/kamera, split-screen/floating, panggilan/volume, cleanup WebView. Setelah lulus → bagikan. Worker sudah memblokir APK < 17. |
| APK v18 | **FINISHED 24 Des 00:04 WIB** — build EAS `842a0b31-ecbd-4244-b172-da1f5ed62e7a` (commit `4d81929`, `versionCode 18`, profil `preview`, akun `fredy09rizky`). Belum diunduh/diverifikasi/diuji HP; gate `MIN_APP_BUILD` **tetap 17** sampai v18 dibagikan (naikkan gate hanya setelah APK baru terpasang) |
| APK v19 | **FINISHED 24 Des 2026 05.51 WIB** — build EAS `902dbbfa-89b9-412e-b253-10a30a28f0a1` (commit `ff4fea5`, `versionCode 19`, profil `preview`): artefak 58.830.061 byte, SHA-256 `E21E789E…90FDD0`, bundel memuat `/app/exam/token/check` + `Memeriksa token`; commit sumber memuat token di preflight. **Gate `MIN_APP_BUILD` sudah 19.** Belum diuji di HP fisik |

---

## 1. Uji HP & regresi APK

| Item | Status |
|---|---|
| v15: keluar paksa, split-screen, floating, panggilan, volume, label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan di overlay | ✅ 16–17 Des (HP fisik) |
| v15: install di atas v14; Samsung M51 bersih `vendor_fingerprint_mismatch`; Redmi 13C ditandai karena VMOS+/Virtual Master | ✅ 17 Des |
| Emulator PC / U23 / U25 | ⏸ ditunda (PC pemilik); TalkBack & auto-clicker belum diuji |
| **v17**: unduh → verifikasi SHA-256/sertifikat/versionCode/izin → pasang | ✅ 19 Des (claim `integrity:TEE`, kiosk, selesai manual) |
| v17: VMOS+ & Virtual Master ditolak preflight | ✅ 21 Des (skor 98/59, token tidak terpakai, tidak ada sesi/claim) |
| v17: **resume setelah app dibunuh OS** (`adb shell am force-stop id.smk.ujianku`) | ✅ 23 Des — bukti DB di §2.2 |
| v17: **resume setelah HP restart** | ⏳ prosedur §1.1 varian (a) |
| v17 sisa regresi: 426 pada APK v16, QR/kamera, split-screen/floating, panggilan/volume, panel S6, cleanup WebView | ⏳ belum |
| APK v16 | Menerima 426 di Worker baru; sudah tidak dipakai setelah v17 dibagikan |

### 1.1 Prosedur uji resume (HP fisik)

1. Pastikan ujian AKTIF, siswa punya token belum terpakai, dan sedang login di HP fisik yang sama.
2. Login → pemeriksaan perangkat → **Saya siap** (claim) sampai layar ujian S6 terbuka; tunggu ±90 dtk
   supaya ada heartbeat.
3. Simulasikan gangguan **involunter** (alasan fitur resume ada), bukan keluar sendiri:
   **(a) HP restart** (power off/on) — realistis untuk baterai habis/HP mati; atau
   **(b) lab:** `adb shell am force-stop id.smk.ujianku` dari komputer (membunuh proses tanpa
   navigasi UI; USB debugging hanya untuk uji, matikan lagi setelahnya).
   **Jangan** memakai Settings → Apps → Force stop: untuk ke sana siswa harus keluar aplikasi,
   sehingga tercatat `EXIT_FORCED` (1 strike) dan bukan skenario organik.
4. Nyalakan/buka lagi aplikasi → sesi SecureStore masih ada → beranda menampilkan **Lanjutkan ujian**
   (atau auto-resume) → tekan, aplikasi meminta challenge baru + attestation lalu `POST /app/exam/resume`.
5. **Harapan:** kembali ke S6, `sesi_id` sama, `ends_at` sama, timer melanjutkan; tidak ada pesan integritas.
6. Cek DB (dari folder `worker/`): `npx wrangler d1 execute ujianku-db --remote --json --command "SELECT type, ts, detail FROM event_log WHERE siswa_id=1 ORDER BY id DESC LIMIT 10"`.
   **Lulus** bila ada `RETURN_KE_APLIKASI` (`via:"RESUME"`, `integrity:"TEE"`), **tidak ada** `INTEGRITAS_BLOKIR`,
   dan sesi tetap `BERJALAN` dengan `last_beat_at` baru. Jika ada `INTEGRITAS_BLOKIR`, catat `reason` di
   detailnya — itu bug attestation yang harus diperbaiki, jangan dilonggarkan.

Jangan menandai item lulus dari typecheck/Expo Go. Perubahan native/Kotlin hanya sah setelah build EAS sukses + uji HP.

---

## 2. Audit 19 Des 2026 — verifikasi & perbaikan

Verifikasi ulang terhadap kode (3 subagent + pemeriksaan langsung) mengonfirmasi seluruh temuan utama,
dengan beberapa koreksi: angka W-01 lebih buruk (dua scope bucket → ±3 IP), bukti CPU O-02 hanya
wall-clock bukan CPU time, dan W-06 saran "wajibkan `signals`" justru menurunkan pesan error (tetap
opsional di skema, wajib di handler). Satu bug **baru dan kritis** ditemukan di luar audit: nonce
attestation 156–162 byte melebihi batas Android **128 byte**, sehingga claim/resume v17 bisa gagal total.

| Temuan | Status |
|---|---|
| O-01 `MIN_APP_BUILD=17` di source | **Diperbaiki**: nilai pindah ke `worker/wrangler.jsonc` (`vars.MIN_APP_BUILD`, fallback fail-closed 17) + `worker/scripts/predeploy-check.mjs` menolak deploy bila gate > `APP_BUILD_CODE`. |
| W-01 login gagal 3 baris `attempt_log` | **Diperbaiki**: tabel `login_fail` 1 baris/kegagalan (migrasi `0012`), anggaran 2.000 baris/hari (cache 1 menit), purge cron; burst fallback in-memory saat anggaran habis. |
| W-02 rotasi `device_fp` melewati limiter | **Diperbaiki**: saat kuota burst habis tidak ada tulisan (pakai `existingSid` atau 429); event `LOGIN_DITOLAK_SESI_AKTIF` juga dibatasi. Smoke menguji rotasi 10× tidak menambah baris. |
| O-02 aktivasi membuat semua token | **Diperbaiki**: maksimum 40 token/permintaan (`EXAM_TOKEN_BATCH_MAX`) + respons `{dibuat,sisa}`; SPA membuat token berulang **saat DRAF** sebelum aktivasi (gagal di tengah → ujian tetap DRAF); respons generate tidak lagi mendekripsi semua token. |
| A-01 + CRL | **Diperbaiki**: anchor root disimpan + `legacyFactoryKey` (validitas dilewati hanya untuk rantai root RSA pabrik pra-2021; RKP tetap ketat, validitas tak terbaca ditolak); root RSA 4096 + ECDSA P-384 RKP sudah di-pin (audit live 19 Des = cocok daftar resmi Google); **CRL Google dicek** via Cron `0 */6 * * *` + tabel `attestation_crl` (hanya serial REVOKED/SUSPENDED; fail-open last-known-good; tanpa KV/binding baru). Uji logic: rantai legacy kedaluwarsa lolos, RKP kedaluwarsa ditolak, serial dicabut ditolak (`INTEGRITY_SERTIFIKAT_DICABUT`). |
| A-02 root PQC ML-DSA tidak di-pin | **Ditunda (keputusan pemilik 1D)**: terverifikasi 19 Des 2026 — Google Security Blog (25 Mar 2026) menyatakan PQC/ML-DSA native mulai **Android 17** (bukan 16), Android Keystore mendukung **ML-DSA-65/87**, dan AOSP attestation schema memakai `attestationVersion`/`keyMintVersion` 500 (KeyMint 5) + tag `mlDsaVariant`. Cloudflare sudah punya flag `webcrypto_modern_algorithms` (1 Okt 2026) untuk nanti, tetapi parser X.509 belum mengenali ML-DSA. Perangkat rantai PQC saat ini ditolak 403 (batasan README §13). |
| W-03 nonce attestation bisa diputar ulang | **Diperbaiki**: `jti` disimpan di tabel `attestation_nonce` (`INSERT ... ON CONFLICT DO NOTHING`); replay → 403. Smoke menguji resume dengan bukti yang sama ditolak. |
| W-04 body JSON tanpa batas | **Diperbaiki**: `parseBody` membaca stream maks 128 KiB (`VALIDASI_GAGAL` 413). |
| W-05 PBKDF2 30.000 | **Tidak diubah** sesuai keputusan pemilik (jangan memperlambat web); tetap didokumentasikan. |
| W-06 jalur legacy preflight | **Diperbaiki sebagian**: `emulator`/`root` dihapus dari skema, `device_fp` wajib (klien fail-closed); `signals` tetap opsional di skema agar balasan 409 Indonesia, wajib di handler. Cabang pass NULL di `preflight.ts` dihapus. |
| W-07 `/health` mengungkap environment | **Diperbaiki**: hanya `{name,version}`. |
| Temuan tambahan | **Bug nonce >128 byte** (fixed: nonce biner ringkas ±74 byte, sekali pakai). **Late offline flush** dibatasi `offline_tolerance_sec + 60 dtk` setelah sesi selesai (sisanya `dropped_events`). **Race token** melaporkan `sisa` lebih akurat. Balance purge cron diperbarui (34 subrequest). |

**Keputusan pemilik 19 Des (lanjutan)**: 2A — cap login 20 gagal/username tetap; 3A — penulisan strike
keluar dibiarkan (risiko DB hiccup sangat kecil); 1B+1D — CRL dikerjakan, PQC ditunda ke Android 17.

### 2.1 Uji lapangan 19–21 Des 2026 (bukti DB produksi)

| Tanggal (WIB) | Uji | Bukti |
|---|---|---|
| 19 Des 19:59 | HP fisik: preflight → claim ujian #1 | `CLAIM_SUCCESS` detail `{"token_id":1,"integrity":"TEE"}`; lalu `KIOSK_PINNED` dan `SELESAI_MANUAL`; sesi `8fb71b74…` status `SELESAI` |
| 21 Des 18:44 | Virtual Master: 2× preflight | `EMULATOR_BLOKIR` skor **59** (`fingerprint_incoherent`, `feature_sensor_desync`, `missing_accel`, `kernel_mismatch`); token ujian #2 tetap **belum terpakai**, tidak ada sesi |
| 21 Des 18:48 | VMOS+: preflight | `EMULATOR_BLOKIR` + `ROOT_BLOKIR` skor **98** (`vm_prop_hit`, `su_binary`, `rooted`, dll.); token tetap belum terpakai, tidak ada sesi |

Attestation tidak dieksekusi pada uji VM karena preflight memblokir lebih dulu (urutan desain).
Bukti attestation hardware asli adalah event claim 19 Des dengan `integrity: "TEE"`.

### 2.2 Uji resume 23 Des 2026 (app dibunuh OS, HP fisik + adb)

Ujian #3 (TEST UJIAN 3) diaktifkan 15:23 WIB, token dibuat manual, siswa claim 15:27:16, lalu
`adb shell am force-stop id.smk.ujianku` dijalankan setelah sesi berjalan. Aplikasi dibuka lagi dan
langsung masuk kembali ke sesi ujian yang sama.

| Waktu (UTC) | Event | Detail | Arti |
|---|---|---|---|
| 15:27:16 | `CLAIM_SUCCESS` | `{"token_id":3,"integrity":"TEE"}` | sesi `7864ddc2…` dibuat, TEE asli |
| 15:28:42 | `RETURN_KE_APLIKASI` | `{"via":"RESUME","integrity":"TEE"}` | resume otomatis + attestation baru lulus |
| 15:30:12 | `KIOSK_PINNED` | `{"via":"CONFIRM"}` | layar S6 dipin ulang |
| 15:31:26 | `SELESAI_MANUAL` | `{"submitted_detected":false}` | selesai lewat tombol Selesai |

**Hasil: LULUS.** `sesi_id` sama, `ends_at` tetap `16:00:00Z` (= `window_end`), `exit_forced_count` **0**
(force-stop tidak dihitung keluar paksa), **tidak ada** `INTEGRITAS_BLOKIR`, `finish_mode` `MANUAL`.
Catatan: `PERANGKAT_MENCURIGAKAN` skor 25 muncul saat preflight karena laptop terhubung via adb
(`adb_enabled`, `dev_options`, `vm_package`) — itu konsekuensi USB debugging untuk uji, bukan regresi.
Matikan USB debugging setelah uji.

---

## 3. Verifikasi audit 18 Des 2026 (ringkas; detail di README §13)

- **Tidak akurat**: W-03 (CSV sudah aman), W-08 (idle 30 menit sudah ada di server+klien), T-03, T-04,
  T-07, T-10, T-14 (urutan wrapper terbalik), N-05, N-09, N-12.
- **Sudah diperbaiki 18 Des**: W-01/W-02/W-04/W-05/W-06/W-07/W-09; S-01/S-03/S-04/S-08; permintaan pemilik
  (selesai manual online, hapus auto-submit, hapus blokir navigasi, retensi 30 hari).
- **Diterima/ditunda**: request signing/pinning, cookie WebView, MMKV, App Links, PBKDF2 30k,
  obfuscation/HBC & v3, pagination token massal.

---

## 4. Antrean berikutnya (urut)

1. **Uji resume varian HP restart** (§1.1a) — varian app dibunuh OS **lulus 23 Des** (§2.2). Lulus bila
   ada `RETURN_KE_APLIKASI` (`via:"RESUME"`, `integrity:"TEE"`) dan **tidak ada** `INTEGRITAS_BLOKIR`;
   bila gagal, catat `reason` dan perbaiki verifier (jangan dilonggarkan).
2. Sisa regresi HP v17: 426 di APK v16, QR/kamera, split-screen/floating, panggilan/volume, panel S6,
   cleanup WebView. Gate sudah **19**: APK lama kini diblokir, jadi v19 wajib dibagikan lebih dulu.
2a. **Siapkan build v18** (`versionCode 18`): login EAS lokal saat ini akun `fredyyusufrizky` (kuota 0),
   build harus dijalankan setelah `eas login` ke akun `fredy09rizky`. Perubahan 23 Des (kunci ubah ujian)
   tidak mengubah native, jadi v18 opsional sampai ada perubahan mobile berikutnya.
3. Pantau Cron CRL produksi: `SELECT jumlah, fetched_at FROM attestation_crl` (D1 remote) setelah run
   `0 */6 * * *` pertama; pastikan bertambah/berubah dan tidak ada error `Cron CRL attestation gagal`.
4. Setelah v17 terpasang di HP siswa: pantau `INTEGRITAS_BLOKIR`, `KUOTA_HARIAN`; pensiunkan bertahap sisa jalur
   legacy v16 (`finish AUTO`, `grace_submit_sec`, `submitted_detected`).
5. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu, geladi, monitor kuota.

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **24 Des 2026 (delivery)** — Build **v19 FINISHED** (EAS `902dbbfa`); `MIN_APP_BUILD` dinaikkan
  **17 → 19** dan di-deploy (Worker `e4e82021`); diverifikasi di produksi: build 17/18 → 426, build 19
  lolos. DB produksi **dibersihkan** atas permintaan pemilik tanpa backup: ujian/token/token
  cadangan/sesi/`event_log`/preflight/nonce = 0 (akun + master data tetap).
- **24 Des 2026 (lanjutan)** — Keputusan **T1–T4** dikerjakan: `7d8a7a0` validasi token sebelum
  preflight (`POST /app/exam/token/check`), `20bad8e` preflight mengirim token, token tidak hangus
  pada 5 jalur penolakan (`releaseTokenClaim`, ikut di `7d8a7a0`), `80a94fa` tombol **Terbitkan token
  baru** (`POST /admin/ujian/:id/tokens/reissue` + penanda `tanpa_sesi`), `bf1cef0` uji smoke T1–T4.
  `test:smoke` **lulus penuh** (T1–T4 + suite lama). APK v19 dibangun; gate dinaikkan setelah v19 terpasang.
- **24 Des 2026** — Keputusan pemilik diterapkan: Opsi A (`fb11ad4`) ujian **tutup otomatis**
  (`TUTUP_OTOMATIS_UJIAN`) saat `window_end` lewat via GET `/ujian`, `/ujian/:id`, `/monitor`,
  `/dashboard` + Cron 6 jam; K1 (`ec6bf29`) login HP kedua saat ujian 409 tanpa merotasi sesi;
  K4 (Aktivitas dibatasi kelas guru); K5 (label "Beranda"/"Pemantauan"); K6 (`hono` 4.13.28).
  `test:smoke` lulus penuh termasuk asersi K1 + ujian AKTIF terkunci. **K3 ditunda**, K7 tetap.
- **23 Des 2026** — Audit penuh (2 subagent read-only + verifikasi ulang bukti). Perbaikan: `c3a6630`
  ubah ujian **hanya DRAF** (server 409 + tombol/form terkunci + `examIsEditable` + test), `252d96c`
  perbaikan admin UI (toast ubah password, timer popup, a11y), `2ca9111` dokumen. Uji resume app dibunuh
  OS **lulus** (`RETURN_KE_APK` §2.2). Ditemukan: akun EAS lokal masih `fredyyusufrizky` (kuota 0) →
  build v18 diblokir sampai `eas login` akun benar. Temuan lain menunggu keputusan pemilik (§7).
- **21 Des 2026** — Cek DB produksi: APK v17 sudah dipasang & claim 19 Des sukses dengan
  `integrity:"TEE"` (attestation hardware asli), sesi selesai manual. Uji VMOS+/Virtual Master 21 Des
  diblokir preflight (skor 98 dan 59; token tidak terpakai, tidak ada sesi); attestation tidak dieksekusi
  karena preflight memblokir lebih dulu. Dokumentasi status/uji HP diperbarui; sisa uji: resume setelah restart.
- **19 Des 2026** — Audit 19 Des (3 subagent) verifikasi + perbaikan O-01/W-01/W-02/O-02/A-01/W-03/W-04/
  W-06/W-07, bug nonce >128 byte, late-flush; CRL Cron 6 jam (`attestation_crl`, 1.840 serial). Keputusan
  pemilik: Play Integrity → **Android Key Attestation** + force 426, 2A/3A/1B+1D. Build v17 `492c2694`
  ERRORED (`AsyncFunction`) → `9257dce` → `cab6a38f` FINISHED di akun `fredy09rizky` (keystore lama
  `Default`). Worker `1d2b4697`, migrasi `0013`. PQC ML-DSA resmi mulai Android 17 (bukan 16).

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas untuk siswa yang sedang ujian.
2. Mode latihan (ujian tanpa token & audit).
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi).
5. Multi-sekolah (`sekolah_id` di semua tabel).
6. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
7. OTA update JS APK (saat ini APK-only).

---

## 7. Keputusan audit 23–24 Des (status)

| # | Temuan | Keputusan pemilik |
|---|---|---|
| A | Ujian tetap `AKTIF` setelah `window_end` lewat | **Opsi A** — tutup otomatis (`fb11ad4`) |
| K1 | Login HP kedua merotasi sesi HP yang sedang ujian | **B** — tolak 409 tanpa menyentuh sesi (`ec6bf29`) |
| K2 | Guru pengawas boleh menerbitkan token cadangan | **B** — biarkan (respons cepat di lapangan) |
| K3 | Token hangus saat claim ditolak bukan karena token salah | **Dikabulkan (T3, `7d8a7a0`)** — token hanya hangus bila benar-benar dipakai atau sesinya terkunci; T1/T2/T4 menyertai |
| K4 | Aktivitas guru menyentuh siswa di luar kelasnya | **A** — dibatasi kelas guru (`fb11ad4`) |
| K5 | Label "Dashboard"/"Monitor" | **B** — "Beranda"/"Pemantauan" (`85eca3d`) |
| K6 | Advisory low `hono` | **A** — `hono` 4.13.28 (`32e2783`) |
| K7 | Token admin di `sessionStorage` | **A** — tetap (tutup tab = login ulang) |
