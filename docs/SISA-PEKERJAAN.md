# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 19 Desember 2026** (audit 19 Des diverifikasi + diperbaiki di kode; build APK v17
> disiapkan lewat akun Expo baru karena kuota akun lama habis; produksi belum dideploy ulang).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | Perbaikan audit 19 Des 2026 di working tree (lihat §2), **lulus** typecheck 4 workspace, `test:logic` (termasuk legacy-expired attestation + nonce ≤128 byte), `test:envelope`, `test:smoke` (68+ pemeriksaan, termasuk batch token, replay nonce, W-02), `test:ui`. Migrasi baru `0012_security_hardening.sql`. |
| Worker produksi | **MASIH `94d770b7-e64d-4895-b970-8df811b93e4a`** (18 Des 2026 21.18 WIB, bundle `index-Bit7VJZw.js`). Kode baru mewajibkan attestation; deploy hanya boleh setelah **APK v17 ada** dan migrasi `0012` sudah remote. |
| DB produksi | Bersih hasil reset 18 Des: 1 OWNER `pemilik.ujianku`, data lain 0, settings 7. Akan direset + OWNER baru dibuat ulang setelah deploy 19 Des. Backup lama: `C:\Users\FREDY\Downloads\ujianku-backups\ujianku-prod-20261218-211741.sql`. |
| APK teruji HP | **v15** FINISHED & TERUJI HP 16–17 Des 2026 (build `b939dbc1`, versionCode 15). v16 (`2197233d`, versionCode 16) FINISHED 18 Des 01.00 WIB, belum diuji HP. Artefak APK lama sudah dihapus dari folder kerja. |
| Build v17 | Sumber siap (versionCode 17, commit audit 19 Des). Build `492c2694` ERRORED 19 Des 07.33 WIB karena deklarasi `AsyncFunction` Kotlin — sudah diperbaiki. **Kuota akun Expo lama habis**, build ulang dipindah ke akun Expo baru (keystore lama diunggah ulang agar APK bisa menimpa v16). |
| Kuota EAS | Akun lama `fredyyusufrizky`: 0 tersisa (reset 1 Jan 2027). Akun baru memberi kuota terpisah; build v17 dilakukan dari akun baru setelah project + keystore disiapkan. |
| Blocker | Menunggu akses akun Expo baru (Access Token) → buat project EAS baru + upload keystore → build v17 → verifikasi artefak → uji HP → **baru** deploy Worker 19 Des + reset DB + OWNER baru. |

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
| A-01 sertifikat kedaluwarsa menolak HP pra-2021 | **Diperbaiki**: anchor root disimpan + `legacyFactoryKey`; validitas dilewati hanya untuk rantai root RSA `f92009e853b6b045`, rantai RKP tetap ketat; validitas tak terbaca ditolak. Uji logic: rantai legacy kedaluwarsa lolos, RKP kedaluwarsa ditolak. **CRL tetap belum dicek** (batasan diterima, lihat README §13). |
| A-02 root PQC ML-DSA tidak di-pin | **Diterima/didokumentasikan**: verifikasi ML-DSA tidak tersedia di WebCrypto; perangkat rantai PQC ditolak 403 (batasan README §13). |
| W-03 nonce attestation bisa diputar ulang | **Diperbaiki**: `jti` disimpan di tabel `attestation_nonce` (`INSERT ... ON CONFLICT DO NOTHING`); replay → 403. Smoke menguji resume dengan bukti yang sama ditolak. |
| W-04 body JSON tanpa batas | **Diperbaiki**: `parseBody` membaca stream maks 128 KiB (`VALIDASI_GAGAL` 413). |
| W-05 PBKDF2 30.000 | **Tidak diubah** sesuai keputusan pemilik (jangan memperlambat web); tetap didokumentasikan. |
| W-06 jalur legacy preflight | **Diperbaiki sebagian**: `emulator`/`root` dihapus dari skema, `device_fp` wajib (klien fail-closed); `signals` tetap opsional di skema agar balasan 409 Indonesia, wajib di handler. Cabang pass NULL di `preflight.ts` dihapus. |
| W-07 `/health` mengungkap environment | **Diperbaiki**: hanya `{name,version}`. |
| Temuan tambahan | **Bug nonce >128 byte** (fixed: nonce biner ringkas ±74 byte, sekali pakai). **Late offline flush** dibatasi `offline_tolerance_sec + 60 dtk` setelah sesi selesai (sisanya `dropped_events`). **Race token** melaporkan `sisa` lebih akurat. Balance purge cron diperbarui (34 subrequest). |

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

1. **Build v17** dari akun Expo baru: siapkan project EAS baru, unggah keystore dari
   `ujianku-credential/apps/mobile/` (sertifikat harus tetap `6490a63a…74b4`), build profil `preview`.
2. Unduh APK, verifikasi SHA-256/ukuran/`versionCode 17`/izin final/sertifikat, simpan sebagai
   `ujianku-v17-arm.apk` (git-ignored), catat build ID di README/PANDUAN/SISA.
3. Uji HP fisik v17 (daftar di §1) — **jangan** deploy sebelum ini.
4. `npm run db:migrate:remote` (migrasi `0012`), lalu `npm run deploy:worker`; catat Version ID.
5. Reset DB produksi + buat OWNER baru (Lampiran B `PANDUAN-DEPLOY.md`), verifikasi `/health`, login owner.
6. Setelah v17 tersebar: pantau `INTEGRITAS_BLOKIR`, `KUOTA_HARIAN`; pensiunkan bertahap sisa jalur
   legacy v16 (`finish AUTO`, `grace_submit_sec`, `submitted_detected`).
7. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu, geladi, monitor kuota.

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **19 Des 2026 (lanjutan)** — Audit 19 Des diverifikasi 3 subagent: seluruh temuan utama benar (dengan
  koreksi hitungan); O-01/W-01/W-02/O-02/A-01/W-03/W-04/W-06/W-07 diperbaiki + bug nonce >128 byte,
  late-flush, dan balance purge. Typecheck/logic/envelope/smoke/UI lulus; APK v15/v14 dihapus dari folder.
  Build v17 dipindah ke akun Expo baru (kuota akun lama habis); deploy produksi menunggu APK v17.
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
