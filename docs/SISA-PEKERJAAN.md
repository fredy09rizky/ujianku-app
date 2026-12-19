# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 19 Desember 2026** (audit 19 Des diverifikasi + diperbaiki; Worker 19 Des sudah
> dideploy, DB produksi direset + OWNER baru; APK v17 dibangun lewat akun Expo baru karena kuota lama habis).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | Perbaikan audit 19 Des + CRL attestation (migrasi `0013`) di working tree, siap commit; lulus typecheck 4 workspace, `test:logic` (legacy-expired attestation, nonce ≤128 byte, CRL revoked/clean), `test:envelope`, `test:smoke`, `test:ui`. |
| Worker produksi | **`1d2b4697-674a-4347-97be-5025af98f05c`** (19 Des 2026): gate `MIN_APP_BUILD=17`, Key Attestation sekali pakai, **cek CRL Google** (Cron 6 jam + tabel `attestation_crl`, fail-open last-known-good), rate-limit hardening, body 128 KiB. Migrasi `0013` remote; CRL ter-seed 1.840 serial. `/health` 200; `/app/profile` tanpa header → 426, build 17 → 401. |
| DB produksi | Direset 19 Des: 1 OWNER `pemilik.ujianku` (password acak di `ujianku-credential/owner-password.txt`, tidak di Git), settings 7, 13 migrasi; semua tabel bisnis 0. Backup pra-reset: `ujianku-backups/ujianku-prod-preaudit-20261219-173416.sql`. |
| APK teruji HP | **v15** FINISHED & TERUJI HP 16–17 Des 2026 (build `b939dbc1`, versionCode 15). v16 (`2197233d`, versionCode 16) FINISHED 18 Des, belum diuji HP. Artefak APK lama sudah dihapus dari folder kerja. |
| APK v17 | **FINISHED 19 Des 2026** — build EAS `cab6a38f-5ed3-4758-9846-d8e8251ed9d7` (commit `78a59a7`, versionCode 17, profil `preview-localcreds`, akun `fredy09rizky`): `ujianku-v17-arm.apk` 58.828.069 byte, SHA-256 `d1071f96…594bf0`, 2 ABI, sertifikat `6490a63a…74b4`, resource signature hash terpasang. **Belum diuji HP fisik.** |
| Kuota EAS | Akun lama `fredyyusufrizky`: 0 (reset 1 Jan 2027). Akun baru `fredy09rizky` project `@fredy09rizky/ujianku` (`3a62b468-f189-4ff4-8094-a896db58ba02`); build credentials Android **`Default`** sudah berisi keystore lama (SHA-256 `6490a63a…74b4`) sehingga build berikutnya cukup profil `preview` remote. |
| Blocker | APK v17 sudah FINISHED + terverifikasi, tinggal **uji HP fisik** lalu bagikan. Worker sudah memblokir APK < 17; bila uji v17 gagal, turunkan gate sementara atau perbaiki APK dulu. Cron CRL 6 jam terverifikasi lokal (1.840 serial); produksi menunggu run cron berikutnya untuk menyegarkan. |

---

## 1. Uji HP & regresi APK

| Item | Status |
|---|---|
| v15: keluar paksa, split-screen, floating, panggilan, volume, label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan di overlay | ✅ 16–17 Des (HP fisik) |
| v15: install di atas v14; Samsung M51 bersih `vendor_fingerprint_mismatch`; Redmi 13C ditandai karena VMOS+/Virtual Master | ✅ 17 Des |
| Emulator PC / U23 / U25 | ⏸ ditunda (PC pemilik); TalkBack & auto-clicker belum diuji |
| **v17**: unduh → SHA-256/sertifikat/versi/izin → uji HP | ⏳ setelah build akun baru |
| v17 wajib diuji: Key Attestation lolos (nonce sekarang ±74 byte sehingga aman batas Android 128 byte) di Samsung M51/Redmi 13C; emulator/root/VMOS ditolak; claim/resume gagal → pesan Indonesia + event `INTEGRITAS_BLOKIR`; Selesai online → SELESAI/MANUAL; 426 pada APK v16; panel S6, kiosk, QR, cleanup WebView | ⏳ belum |
| APK v16 | Akan menerima 426 setelah Worker baru dideploy; jangan deploy sebelum v17 siap dibagikan |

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

1. Uji HP fisik v17 `ujianku-v17-arm.apk` (daftar di §1). Worker 19 Des sudah dideploy dengan gate 17; bila uji v17 gagal,
   turunkan `MIN_APP_BUILD` ke 16 sementara lewat `wrangler.jsonc` + deploy ulang, atau perbaiki APK
   sebelum dibagikan.
2. Pantau Cron CRL produksi: `SELECT jumlah, fetched_at FROM attestation_crl` (D1 remote) setelah run
   `0 */6 * * *` pertama; pastikan bertambah/berubah dan tidak ada error `Cron CRL attestation gagal`.
3. Setelah v17 terpasang di HP siswa: pantau `INTEGRITAS_BLOKIR`, `KUOTA_HARIAN`; pensiunkan bertahap sisa jalur
   legacy v16 (`finish AUTO`, `grace_submit_sec`, `submitted_detected`).
4. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu, geladi, monitor kuota.

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **19 Des 2026 (lanjutan)** — Audit 19 Des diverifikasi 3 subagent: seluruh temuan utama benar (dengan
  koreksi hitungan); O-01/W-01/W-02/O-02/A-01/W-03/W-04/W-06/W-07 diperbaiki + bug nonce >128 byte,
  late-flush, dan balance purge. Typecheck/logic/envelope/smoke/UI lulus; APK v15/v14 dihapus dari folder.
  Commit `78a59a7` di-push. Worker `609c2d37` dideploy + migrasi `0012` remote; DB direset + OWNER baru
  (`pemilik.ujianku`). Build v17 pindah ke akun Expo baru `fredy09rizky` (project `@fredy09rizky/ujianku`)
  karena kuota akun lama habis: `cab6a38f` **FINISHED**, artefak `ujianku-v17-arm.apk` terverifikasi
  (sertifikat/ABI/versionCode/resource hash); menunggu uji HP fisik. Keputusan pemilik: 2A (cap 20 tetap),
  3A (strike keluar dibiarkan), 1B+1D. Audit live root Google: RSA 4096 + ECDSA P-384 RKP sudah di-pin
  (cocok daftar resmi), PQC belum. CRL diterapkan: Cron `0 */6 * * *` + tabel `attestation_crl`, seed
  1.840 serial, fail-open last-known-good; worker `1d2b4697` dideploy + migrasi `0013`.
  Keystore lama juga sudah diunggah ke EAS akun baru sebagai build credentials `Default`
  (sertifikat SHA-256 cocok `6490a63a…74b4`) sehingga build berikutnya cukup profil `preview`.
  Verifikasi ulang PQC: Google Security Blog (25 Mar 2026) menyebut PQC/ML-DSA native mulai Android 17
  (ML-DSA-65/87 di Android Keystore); AOSP attestation schema (update 16 Des 2026) memakai
  `attestationVersion`/`keyMintVersion` 500 + tag `mlDsaVariant`. Jadi klaim Android 17 (bukan 16) = benar.
- **19 Des 2026** — Keputusan pemilik: Play Integrity → Android Key Attestation; force 426; J status quo;
  fingerprint fail-closed; race S-06/S-07. Implementasi + tes lokal lulus. Build v17 `492c2694` ERRORED
  karena deklarasi `AsyncFunction` Kotlin; diperbaiki (`9257dce`). Build ulang ditolak: kuota EAS habis.
- **18 Des 2026** — Audit 18 Des diverifikasi 3 subagent; W-03/W-08 tidak akurat; perbaikan W-01/W-02/
  W-04/W-05/W-06/W-07/W-09 + keputusan pemilik diterapkan (`da7e772`). Worker `94d770b7` dideploy; DB
  direset + OWNER baru; semua tes lulus.
- **17 Des 2026** — Audit 17 Des: 20 temuan aman diperbaiki; B-02 opsi B (`11390bd`), B-08 opsi A;
  v15 teruji HP.
- **16 Des 2026** — Audit 16 Des: skoring vendor fingerprint, Aktivitas semua ujian + filter tanggal,
  audit aktor, dead native surface; Worker `f48fcad3`; APK v15 `b939dbc1` FINISHED/teruji.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas untuk siswa yang sedang ujian.
2. Mode latihan (ujian tanpa token & audit).
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi).
5. Multi-sekolah (`sekolah_id` di semua tabel).
6. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
7. OTA update JS APK (saat ini APK-only).
