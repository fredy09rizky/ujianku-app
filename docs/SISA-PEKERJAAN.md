# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 19 Desember 2026** (Key Attestation + 426 + race fixes selesai di kode; build v17 gagal karena bug Kotlin lalu diperbaiki; kuota EAS habis—build ulang 1 Jan 2027; produksi sengaja belum dideploy ulang).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | Commit **`9257dce`** di `master` (sudah di-push 19 Des): Android Key Attestation hardware (pengganti Play Integrity), force-update 426, fallback fingerprint gagal tertutup, race S-06/S-07, plus seluruh perbaikan audit 18 Des. Typecheck 4 workspace, `test:logic` (termasuk verifikasi rantai nyata + fixture), `test:envelope`, `test:smoke`, `test:ui` lulus 19 Des di D1 lokal. |
| Worker produksi | **MASIH `94d770b7-e64d-4895-b970-8df811b93e4a`** (18 Des 2026 21.18 WIB, bundle `index-Bit7VJZw.js`). Perubahan 19 Des **belum dideploy**: `/app/*` versi baru mewajibkan `X-App-Build >= 17` + attestation; jika dideploy sekarang, APK v16 yang terpasang tidak bisa dipakai. Deploy menunggu APK v17 ada dan lolos verifikasi. |
| DB produksi | Tetap bersih hasil reset 18 Des: 1 OWNER `pemilik.ujianku`, siswa/ujian/kelas/jurusan/event/attempt/sesi/token 0, settings 7. Backup lama di `C:\Users\FREDY\Downloads\ujianku-backups\ujianku-prod-20261218-211741.sql`. |
| APK teruji HP | **v15 FINISHED & TERUJI HP** 16–17 Des 2026 (build `b939dbc1`, versionCode 15). v16 (`2197233d`, versionCode 16) FINISHED 18 Des 01.00 WIB; belum diuji HP. |
| Build v17 | **BELUM ADA APK FINISHED.** Build `492c2694-da74-418a-8552-329639689cbb` (commit `20b71fb`, versionCode 17) **ERRORED 19 Des 07.33 WIB**: `AsyncFunction<Map<...>>` di Kotlin tidak valid untuk fungsi berargumen; sudah diperbaiki menjadi `AsyncFunction("createKeyAttestation") { nonce, message -> ... }` di commit `9257dce`. Percobaan build ulang ditolak karena **kuota Android Free plan habis**. |
| Kuota EAS | Desember **0 tersisa** (15 build sukses + 1 build gagal); reset **Jumat, 1 Jan 2027** (12 hari dari 19 Des). Jangan coba build lagi sebelum tanggal itu/kecuali dashboard menunjukkan kuota. |
| Blocker | Tidak ada blocker kode. Build v17 harus diulang setelah 1 Jan 2027, diverifikasi, diuji HP; baru setelah itu Worker 19 Des boleh dideploy. |

---

## 1. Uji HP & regresi APK

| Item | Status |
|---|---|
| v15: keluar paksa, split-screen, floating, panggilan, volume, label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan di overlay | ✅ 16–17 Des (HP fisik) |
| v15: install di atas v14; Samsung M51 bersih `vendor_fingerprint_mismatch`; Redmi 13C ditandai karena VMOS+/Virtual Master | ✅ 17 Des |
| Emulator PC / U23 / U25 | ⏸ ditunda (PC pemilik); TalkBack & auto-clicker belum diuji |
| **v17** build ulang → unduh → SHA-256/sertifikat/manifest → uji HP | ⏳ menunggu kuota 1 Jan 2027 |
| v17 wajib diuji: Key Attestation lolos di HP fisik (Samsung M51 Android 12, Redmi 13C Android 15); HP tanpa hardware Google-rooted/emulator/root ditolak; tidak ada auto-submit; navigasi host tidak diblokir; Selesai online → SELESAI/MANUAL; waktu habis → WAKTU_HABIS; izin final tanpa `SYSTEM_ALERT_WINDOW`/`WRITE_SETTINGS`/`WRITE_EXTERNAL_STORAGE`; QR/kamera/screenshot listener tetap jalan; cleanup WebView; layar 426 pada APK lama | ⏳ belum |
| APK v16 | Akan menerima 426 setelah Worker baru dideploy dan memang harus diganti v17; jangan deploy lebih dulu |

Jangan menandai item lulus dari typecheck/Expo Go. Perubahan native/Kotlin hanya sah setelah build EAS sukses + uji HP.

---

## 2. Pekerjaan 19 Des 2026 (sudah dikomit di `9257dce`, belum di produksi)

| Area | Perubahan |
|---|---|
| Keputusan pemilik | Play Integrity dibatalkan (butuh Play Console; Google menjawab `App is not found` untuk project tanpa app terdaftar). Ganti **Android Key Attestation**. Force-update **blokir keras 426**. J: obfuscation/HBC dan v3 tetap seperti sekarang. Fingerprint dipertahankan + fallback gagal tertutup. Race S-06/S-07 diperbaiki. Request signing A, cookie A, MMKV A, App Links A, PBKDF2 30k, tidak berubah. |
| Shared | `MIN_APP_BUILD=17`, `ATTESTATION_PACKAGE_NAME`, `ATTESTATION_SIGNING_CERT_SHA256`, `ATTESTATION_NONCE_TTL_SEC=180`, `buildAttestationMessage`; error `VERSI_APLIKASI_KEDALUARSA`/`INTEGRITAS_PERANGKAT_GAGAL`/`INTEGRITAS_TIDAK_TERSEDIA`; event `INTEGRITAS_BLOKIR` (red flag); field claim/resume `attestation_chain`/`attestation_signature`/`attestation_nonce`; endpoint `POST /app/integrity/challenge`. |
| Worker | `lib/attestation.ts`: DER/X.509 parser + verifikasi rantai ke root Google RSA/ECDSA (fallback jika root tidak disertakan), KeyDescription (challenge, paket, SHA-256 cert signing, origin GENERATED=0, TEE/StrongBox, boot locked+verified), tanda tangan ECDSA bukti, nonce HMAC terikat siswa/tujuan, mode uji lokal `KEY_ATTESTATION_TEST_TOKEN` hanya bila `ENVIRONMENT != production`. Claim/resume wajib bukti; gagal → 403/503 + `INTEGRITAS_BLOKIR`. `index.ts`: middleware 426 untuk `/app/*`. |
| Mobile v17 | `UjiankuCoreModule.createKeyAttestation(nonce,message)`: kunci EC P-256 baru di AndroidKeyStore + challenge + cert chain + tanda tangan ECDSA. Klaim/resume meminta challenge + proof. `UpdateRequiredScreen` + handler 426 global. `X-App-Build` dari `extra.appBuild` (17). `device.ts` fail-closed bila SecureStore gagal. |
| Race | S-07: INSERT token cadangan atomik bersyarat count; tanpa delete kompensasi. S-06: cancel satu batch + `RETURNING`; edit jadwal satu UPDATE SQL per sesi aktif; edit penuh/delete bersyarat `NOT EXISTS` sesi; claim INSERT mencocokkan snapshot lengkap ujian yang dibaca (gagal → minta ulang). |
| Uji | Attestation diuji terhadap sampel nyata Android KeyAttestation (Akita SDK34 RSA/EC, Caiman SDK36 RKP) + fixture sintetis lengkap (valid, root hilang, device tidak aman, paket/cert/challenge salah, rantai diubah, signature salah) dan nonce. Smoke 19 Des mencakup 426 header kosong/16, claim tanpa attestation 403 + token tidak terpakai + event, claim/resume sukses mode uji lokal. UI check tetap lulus. |
| Build | `492c2694` ERRORED: hanya error `UjiankuCoreModule.kt:570` (generic `AsyncFunction`); sudah diperbaiki. Tidak ada APK yang bisa diunduh. |

**Batasan Key Attestation yang diterima**: hanya root RSA/ECDSA klasik Google yang di-pin (root PQC ML-DSA belum); CRL/revocation Google belum diperiksa; perlindungan hanya di claim/resume (bukan setiap request); HP tanpa hardware keystore ber-root Google ditolak tanpa override; emulator/ROM tidak resmi ditolak; bukan jaminan anti-cheat 100%. Play Integrity/service account Google Cloud tidak dipakai—file key di Downloads tidak diperlukan dan sebaiknya dihapus pemilik.

---

## 3. Verifikasi audit 18 Des 2026 (ringkas; detail di README §13)

- **Tidak akurat**: W-03 (CSV sudah aman; bukti berisi `'=1+1`), W-08 (idle 30 menit sudah ada di server+klien), T-03 (debuggable justru lolos), T-04 (atribusi izin salah; `expo-local-authentication` tidak ada), T-07 (rate limit server ada), T-10 (saran cache/files memutus kamera), T-14 (urutan wrapper terbalik), N-05, N-09, N-12.
- **Sudah diperbaiki 18 Des**: W-01/W-02/W-04/W-05/W-06/W-07/W-09; S-01/S-03/S-04/S-08; permintaan pemilik (selesai manual online, hapus auto-submit, hapus blokir navigasi, retensi 30 hari); test + docs.
- **Diperbaiki 19 Des (kode, belum deploy)**: T-02 diganti Key Attestation; T-06 force 426; T-14 fallback fail-closed; S-06/S-07 race.
- **Diterima/ditunda**: S-05 PBKDF2 30k; S-10 info `/health`; T-05/N-13 request signing/pinning (pemilik pilih A); T-09 cookie (pilih A; cache/riwayat/data form sudah dibersihkan); T-10 provider path; T-13 MMKV (pilih A); T-14 ganti fingerprint (pilih A: tetap); T-15 App Links (pilih A); T-16 verifikasi jawaban server; T-01 obfuscation/HBC & T-03 v3 (pilih A: tetap); N-02 timer monotonic; S-06/S-07 sudah selesai.

---

## 4. Antrean berikutnya (urut)

1. **1 Jan 2027**: cek dashboard/`eas build:list`, lalu dari `apps/mobile`: `npx eas-cli build --platform android --profile preview --non-interactive --wait` (atau `--no-wait` lalu pantau `build:view <id> --json`). Jangan pakai flag yang tidak ada; `build:view` tidak menerima `--non-interactive`. Build ulang dari `master` setelah commit `9257dce` (tidak ada perubahan kode lain yang diperlukan untuk error Kotlin).
2. Setelah FINISHED: unduh APK, verifikasi SHA-256, ukuran, `versionCode 17`, izin final (tanpa `SYSTEM_ALERT_WINDOW`/`WRITE_SETTINGS`/`WRITE_EXTERNAL_STORAGE`), sertifikat signing, dan string/aset baru; simpan sebagai `ujianku-v17-arm.apk` (di-ignore Git), catat build ID di README/PANDUAN/SISA.
3. Uji HP fisik: claim/resume dengan Key Attestation asli harus lolos di Samsung M51/Redmi 13C; root/emulator/VMOS harus ditolak; uji 426 dengan APK v16; uji regresi lain di §1. Jika Key Attestation asli gagal karena format rantai/fields perangkat, baca event `INTEGRITAS_BLOKIR` (alasan) dan sesuaikan verifier; jangan longgarkan menjadi allow-on-failure.
4. Setelah APK lolos verifikasi (ideally uji HP), baru deploy Worker + SPA 19 Des (`npm run deploy:worker`), catat Version ID, lalu verifikasi produksi: `/app/login` lama → 426, health 200, login owner, DB bersih. Karena produksi kosong, tidak ada sesi berjalan yang terdampak. Jangan reset DB lagi kecuali diminta.
5. Setelah v17 tersebar: pantau `INTEGRITAS_BLOKIR`, kelola HP siswa yang tidak mendukung (kebijakan: tolak, tanpa override). Pertimbangkan pensiun bertahap `grace_submit_sec`/`GRACE_SUBMIT_OFFLINE`/echo `submitted_detected` setelah v16 tidak dipakai.
6. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu, geladi, monitor kuota D1/Workers/cron 30 hari.
7. Keputusan lanjutan yang belum diambil: Play Integrity (jika kelak punya Play Console; tidak disarankan), request signing/pinning, enkripsi MMKV, App Links, PBKDF2 lebih tinggi, pecah file besar, pagination token massal. Emulator PC/TalkBack ditunda.

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **19 Des 2026** — Keputusan pemilik: Play Integrity → Android Key Attestation; force 426; J status quo; fingerprint fail-closed; race S-06/S-07. Implementasi + tes lokal lulus (attestation sampel nyata + fixture, smoke, UI). Build v17 `492c2694` ERRORED karena deklarasi `AsyncFunction` Kotlin; diperbaiki di commit `9257dce` (amend `20b71fb`). Build ulang ditolak: kuota EAS habis, reset 1 Jan 2027. Produksi sengaja belum dideploy ulang agar v16 tidak terkunci tanpa APK pengganti.
- **18 Des 2026** — Audit 18 Des diverifikasi 3 subagent: W-03/W-08 tidak akurat; W-01/W-02/W-04/W-05/W-06/W-07/W-09 + S-01/S-03/S-04/S-08 diperbaiki; keputusan pemilik (password admin, rate limit, impor, link, token, selesai manual online, hapus blokir navigasi & auto-submit, retensi 30 hari) diterapkan; commit `da7e772`. Worker `94d770b7` dideploy; DB direset + OWNER baru; lulus typecheck/logic/envelope/smoke/UI + uji purge.
- **18 Des 2026 (lanjutan)** — Sumber APK v17 disiapkan (audit 18 Des); belum dibangun karena kuota EAS 15/15. v16 `2197233d` FINISHED 18 Des 01.00 WIB, belum diuji HP.
- **17 Des 2026** — Audit 17 Des: 20 temuan aman diperbaiki; B-02 opsi B (`11390bd`), B-08 opsi A diterima; v15 teruji HP (Samsung M51 bersih, Redmi 13C ditandai sesuai fakta).
- **16 Des 2026** — Audit 16 Des: skoring vendor fingerprint, Aktivitas semua ujian + filter tanggal, berita acara/dashboard pra-sesi, audit aktor + CRUD master, UTF-8, dead native surface; Worker `f48fcad3`; APK v15 `b939dbc1` FINISHED/teruji.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas untuk siswa yang sedang ujian.
2. Mode latihan (ujian tanpa token & audit).
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi).
5. Multi-sekolah (`sekolah_id` di semua tabel).
6. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
7. OTA update JS APK (saat ini APK-only).
