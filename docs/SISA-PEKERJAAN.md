# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 18 Desember 2026** (audit 18 Des diverifikasi; Worker `94d770b7` dideploy; DB direset + owner baru; sumber APK v17 disiapkan, belum dibangun karena kuota EAS habis).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | `master` berisi perbaikan audit 18 Des + permintaan pemilik; tanpa `any`/TODO; tanpa migrasi baru. Typecheck 4 workspace, `test:logic`, `test:envelope`, `test:smoke`, `test:ui` (360/1024px) lulus 18 Des di D1 lokal; purge 30 hari diuji fungsional (31/45 hari terhapus, 29 hari bertahan). |
| Worker produksi | **`94d770b7-e64d-4895-b970-8df811b93e4a`** (dideploy 18 Des 2026 21.18 WIB; bundle web `index-Bit7VJZw.js`). Redirect 308, HSTS, CSP `upgrade-insecure-requests`, `Cache-Control: no-store`, audit token manual, rate limit baru, dan penghapusan auto-submit sudah aktif. |
| DB produksi | **Direset 18 Des 2026** setelah backup ke `C:\Users\FREDY\Downloads\ujianku-backups\ujianku-prod-20261218-211741.sql` (di luar repo): admin 1 (OWNER), siswa/ujian/kelas/jurusan/event/attempt/sesi/token 0, settings 7. OWNER `pemilik.ujianku`, password acak baru diserahkan ke pemilik (tidak disimpan di repo/dokumen). |
| APK teruji HP | **v15 FINISHED & TERUJI HP** 16–17 Des 2026 (build `b939dbc1`, versionCode 15). v16 (`2197233d`, versionCode 16) FINISHED 18 Des 01.00 WIB; belum diuji HP. Sumber v17 `versionCode 17` **belum dibangun**. |
| Kuota EAS | Desember: **15/15 terpakai** (15 build Android dibuat bulan ini). Tidak ada build dipicu 18 Des. Build v17 menunggu kuota bulan berikutnya. |
| Blocker | Tidak ada blocker web. APK v17 menunggu kuota + wajib uji HP fisik; keputusan lanjutan ditunda (lihat §4). |
| Data uji lokal | Smoke/UI lokal memakai D1 lokal; bukan produksi. Jangan arahkan `test:smoke` ke produksi (skrip menolak base non-loopback). |

---

## 1. Uji HP & regresi APK

| Item | Status |
|---|---|
| v15: keluar paksa, split-screen, floating, panggilan, volume, label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan di overlay | ✅ 16–17 Des (HP fisik) |
| v15: install di atas v14; Samsung M51 bersih `vendor_fingerprint_mismatch`; Redmi 13C tetap ditandai karena VMOS+/Virtual Master | ✅ 17 Des |
| Emulator PC / U23 / U25 | ⏸ ditunda (PC pemilik); TalkBack & auto-clicker belum diuji |
| **v17 (saat kuota tersedia)**: build `--profile preview`, unduh, verifikasi SHA-256/sertifikat, lalu uji HP | ⏳ belum dibangun |
| v17 wajib diuji: hapus blokir navigasi (Google, Microsoft, domain kustom), tidak ada auto-submit saat form menampilkan teks terkirim, Selesai online → SELESAI/MANUAL, offline → toast & tidak antre, waktu habis → WAKTU_HABIS, izin final tanpa `SYSTEM_ALERT_WINDOW`/`WRITE_SETTINGS`/`WRITE_EXTERNAL_STORAGE`, kamera/QR & screenshot listener tetap jalan (Android 12 & 15), cleanup WebView | ⏳ belum |

Jangan menandai item lulus dari typecheck/Expo Go. Perubahan native/izin hanya sah setelah uji HP.

---

## 2. Verifikasi audit 18 Des 2026 (3 subagent read-only + verifikasi lead)

### 2.1 Klaim audit yang TIDAK akurat / perlu koreksi

| ID | Koreksi fakta |
|---|---|
| W-03 | **False positive.** `csvCell` sudah menetralkan `= + - @ tab CR` sejak 5 Des; `buildCsv` ekspor memakainya. File bukti audit sendiri berisi `'=1+1`, bukan `=1+1`; laporan salah menyalin. Tidak ada perbaikan CSV yang diperlukan. |
| W-08 | **Sudah ditangani.** Idle timeout 30 menit ada di server (`last_active_at`, sejak 13 Des) dan klien (`auth.tsx`), serta ada di bundle produksi yang diaudit. |
| T-03 | Self-check memang bisa di-patch, tetapi kode aktual `return true` saat `FLAG_DEBUGGABLE` (release tidak debuggable); klaim “debuggable ditolak” keliru. v2-only tidak bisa diverifikasi ulang tanpa APK v16. |
| T-04 | `expo-local-authentication` tidak terpasang. `WRITE_SETTINGS` aman diblokir (brightness hanya window-level); `READ_EXTERNAL_STORAGE`/`READ_MEDIA_IMAGES` dipakai listener screenshot Android ≤13 (jangan diblokir); `ACCESS_WIFI_STATE`/biometric dipertahankan sampai uji HP. |
| T-07 | Rate limit **ada di server** (claim/unlock per IP+siswa + cap IP, login per akun+IP); bukan “konstanta klien”. Entropi 30/40 bit benar; token tetap 6/8 atas keputusan pemilik. |
| T-10 | `<external-path>` nyata, tetapi menggantinya hanya dengan `cache-path`/`files-path` akan memutus unggah kamera WebView; butuh `external-files-path` + uji HP. Ditunda. |
| T-12/N-13 | Envelope terikat ECDH ephemeral + token sekali pakai; `device_fp` tidak dicek di semua endpoint (heartbeat/event/finish/profile hanya Bearer+sesi). Request signing tetap keputusan arsitektur. |
| T-14 | Urutan wrapper terbalik di laporan; aktual `sha256("v2:"+hardware+":"+installId)` dengan `installId` acak di SecureStore. Fallback hardware mentah saat SecureStore gagal tetap risiko; ditunda. |
| T-15 | Tidak semua route menerima path apa pun; celah nyata = `/selesai` tanpa auth bisa menampilkan ringkasan palsu. Guard token + tunggu restore ditambahkan di sumber v17. |
| N-02 | Timer UI memang wall-clock, tetapi server otoritatif dan sudah menulis `CLOCK_TAMPER`; bukan “tidak pernah di-emit”. Monotonic UI ditunda. |
| N-05 | Body `/app/event` aktual `{sesi_id, events[], submitted_detected?}`; `client_time`/`window_state` milik heartbeat. |
| N-09 | `data:`/`about:` praktis sudah ditolak `originWhitelist` library; pengecualian itu dead code dan hilang bersama allowlist. |
| N-12 | Nilai sesi benar, tetapi server sudah memegang expiry/idle; bukan hanya konstanta klien. |
| W-04 | Auto-create hanya untuk OWNER, sudah tertulis di UI, dan UNIQUE `jurusan.kode` + `(jurusan_id, tingkat, nama)` sudah ada sejak `0001`. Bukan “diam-diam” untuk guru. |
| W-06 | Benar untuk LOGIN; CLAIM/unlock sudah per (IP+siswa) + cap 30/IP sejak 13 Des. |
| W-07 | Header `no-store` memang belum ada (diperbaiki); klaim bfcache berlebihan karena SPA sudah redirect `/login` saat logout. |
| W-10/W-11 | Info/desain, bukan celah baru. Box HttpOnly butuh desain CSRF; bundle tanpa rahasia. |

### 2.2 Status perbaikan

| Area | Temuan benar / tambahan | Status |
|---|---|---|
| Web/Worker | W-01 redirect 308 + HSTS + CSP; W-02 password admin min 12 + tolak umum/username (siswa tetap 6); W-04 impor hanya dengan `buat_kelas_baru:true` dari OWNER (centang default mati); W-05 link wajib HTTPS tanpa `user@host`, host bebas; W-06 login per akun+IP 5/10m + cap 50/IP + 20/akun; W-07 `no-store`+`Pragma`; W-09 logout/reset/idle → `SESI_KEDALUARSA`, perangkat lain tetap `SESI_DIPAKAI_PERANGKAT_LAIN` | ✅ diterapkan + diuji |
| Tambahan server | S-01 throttle 5 gagal/10m + audit ganti password sendiri; S-03 audit `BUAT_TOKEN_MANUAL`; S-04 PBKDF2 dummy untuk username tak ada; login admin sukses dibatasi churn; S-08 `CLAIM_GAGAL` token cadangan milik orang lain tidak menempel ke sesi korban | ✅ diterapkan + diuji (S-08 via review kode) |
| Permintaan pemilik | Retensi `event_log` 30 hari (cron mingguan; dokumentasi efektif); hapus deteksi otomatis submit (`SELESAI_AUTO` tidak ditulis; `AUTO` ditolak 409; waktu habis selalu `WAKTU_HABIS`); Selesai hanya online; hapus blokir navigasi host; supaya `submitted_detected` hanya echo legacy v16 | ✅ server/SPA aktif; sisi mobile di sumber v17 |
| Mobile v17 (belum built) | Hapus `KNOWN_FORM_HOSTS`/`onShouldStartLoadWithRequest`, `DETECT_JS`, `onMessage`/`formResponse`, grace/auto, `pendingFinish` (file dihapus); Selesai hanya MANUAL online; guard `/selesai`; envelope hanya HTTPS; blokir 3 izin; cleanup cache/history/form; header `X-App-Version`/`X-App-Build` | ⏳ sumber + typecheck lulus; belum build/uji HP |
| Ditunda / diterima | S-05 PBKDF2 30k (risiko CPU free tier); S-06 race claim vs batal/edit; S-07 race batas token cadangan; S-10 info `/health`; T-02 Play Integrity/key attestation; T-05/N-13 pinning/request signing; T-06 force-update 426; T-09 cookie/incognito/domStorage; T-10 provider path; T-13 enkripsi MMKV (kunci maks 16 byte); T-14 ganti fingerprint; T-15 App Links; T-16 verifikasi jawaban server | ⏸ butuh keputusan/uji HP/akun layanan |

---

## 3. Keputusan pemilik 18 Des 2026

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Password pemilik/guru | ✅ min 12 + tolak password umum & memuat username; siswa tetap 6; tanpa HIBP |
| 2 | Rate limit login | ✅ per (username+IP) 5/10m + cap 50/IP + 20/username; tanpa Turnstile |
| 3 | Impor master via CSV | ✅ centang eksplisit OWNER, default mati; guru tidak bisa membuat |
| 4 | Link form | ✅ wajib HTTPS, host bebas, tolak `user@host` |
| 5 | Token | ✅ tetap 6/8; andalkan rate limit server |
| 6 | Selesai & APK lama | ✅ hanya online; `AUTO` dari APK v16 ditolak; tidak ada auto-selesai/deteksi form |
| 7 | Navigasi form | ✅ hapus blokir berbasis daftar host |
| 8 | Retensi aktivitas | ✅ 90 → 30 hari |

**Terbuka (butuh keputusan bila mau dikerjakan)**: Play Integrity vs Android Key Attestation; pinning/request signing; force-update; enkripsi MMKV; ganti fingerprint; App Links; PBKDF2 lebih tinggi; perbaikan race S-06/S-07; pecah file besar; pagination token massal.

---

## 4. Antrean berikutnya (urut)

1. **Build APK v17 + uji HP fisik** saat kuota EAS tersedia: cek `eas build:list`, `npx eas-cli build --platform android --profile preview` dari `apps/mobile`; unduh/verifikasi/uji daftar di §1; catat build ID + SHA-256. Sebelum build, tinjau ulang permintaan izin final.
2. Setelah v17 tersebar: verifikasi `submitted_detected` legacy tidak lagi dikirim APK baru; pertimbangkan pensiun bertahap `grace_submit_sec`/`GRACE_SUBMIT_OFFLINE`.
3. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu token, geladi; pantau kuota D1/Workers, cron purge 30 hari, rate limit login/CLAIM.
4. Keputusan lanjutan di §3 bila diinginkan (Play Integrity butuh Google Cloud project + service account; request signing butuh perubahan protokol + APK).
5. Emulator PC/TalkBack/auto-clicker (ditunda).

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **18 Des 2026** — Audit 18 Des diverifikasi 3 subagent: W-03/W-08 tidak akurat; W-01/W-02/W-04/W-05/W-06/W-07/W-09 + S-01/S-03/S-04/S-08 diperbaiki; keputusan pemilik (password admin, rate limit, impor, link, token, selesai manual online, hapus blokir navigasi & auto-submit, retensi 30 hari) diterapkan. Sumber APK v17 disiapkan (typecheck lulus; belum build—kuota EAS 15/15). Worker `94d770b7-e64d-4895-b970-8df811b93e4a` dideploy; DB produksi direset + OWNER baru; lulus typecheck/logic/envelope/smoke/UI + uji purge.
- **17 Des 2026** — Audit 17 Des: 20 temuan aman diperbaiki; B-02 opsi B (`11390bd`), B-08 opsi A diterima; APK v16 `2197233d` FINISHED (belum diuji); v15 teruji HP (Samsung M51 bersih, Redmi 13C ditandai sesuai fakta).
- **16 Des 2026** — Audit 16 Des: skoring vendor fingerprint, Aktivitas semua ujian + filter tanggal, berita acara/dashboard pra-sesi, audit aktor + CRUD master, UTF-8, dead native surface; Worker `f48fcad3`; APK v15 `b939dbc1` FINISHED/teruji.
- **13 Des 2026** — Audit menyeluruh: sesi ganda ditutup (`0010`), race resume/claim/kiosk, rate limit CLAIM per siswa, `TIDAK_DIIZINKAN`, idle admin 30 menit (`0011`), label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan pindah; docs jadi 4 file.
- **13 Des 2026** — Keputusan pemilik: rate limit CLAIM per (IP+siswa) + cap 30/IP; nama paket tetap; token bulk/file besar ditunda; Worker `e456e15c`; APK v14 `ac06d708`.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas untuk siswa yang sedang ujian.
2. Mode latihan (ujian tanpa token & audit).
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi).
5. Multi-sekolah (`sekolah_id` di semua tabel).
6. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
7. OTA update JS APK (saat ini APK-only).
