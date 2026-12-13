# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 13 Desember 2026** (audit menyeluruh + perbaikan + konsolidasi dokumentasi).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | `master` bersih dari TODO/`any`/placeholder; typecheck 4 workspace, `test:logic`, `test:envelope` lulus. Audit 13 Des (2 subagent read-only) → semua temuan P1/P2 diperbaiki; 3 keputusan pemilik sudah dikerjakan, 2 diputuskan ditunda (§4). |
| Worker produksi | Dideploy ulang 13 Des 2026: Version ID **`e456e15c-0186-430f-82fb-305d569c9449`** (commit `372d92b`). Migrasi `0010` & `0011` sudah diterapkan ke D1 produksi. Verifikasi: `/health` OK, `/admin/me` tanpa token 401, SPA 200 dengan bundle baru, CSP + `X-Frame-Options: DENY`. |
| APK | **v14 FINISHED & terverifikasi (13 Des 2026)** — build EAS `ac06d708-f975-4ee7-b5fa-5ada3c5469c2`, versionCode 14, commit `e37abbe`. Artefak `ujianku-v14-arm.apk`: **58.814.705 byte**, SHA-256 `3071F066A728EA2467E66EBC74DB3B7B59023F23F0E21BE32BFD618A773CD6DE`; 1312 entri, 2 ABI, `resources.arsc` memuat nama resource + hash sertifikat. **APK v13 & v7–v12 sudah dihapus dari disk** (hanya v14 tersisa). |
| Retest VMOS+ | ✅ **selesai 12 Des 2026**: guest **Android 7.1.2** dan **Android 9** keduanya sesuai harapan (ditolak); kejadian tercatat di `event_log` produksi tanggal 12 Des. |
| Kuota EAS | Desember: 13 build terpakai setelah v14 (batas 15/bulan); sisa ±2. |
| Data produksi | **Masih dummy testing**: 6 jurusan/24 kelas/240 siswa/24 guru, password `123456`, OWNER `pemilik.ujianku`. Wajib diganti sebelum ujian nyata. |
| Blocker kode | Tidak ada. Sisa = uji HP fisik v14 + keputusan pemilik (§4). |

---

## 1. Uji HP fisik yang masih terbuka (target: APK v14)

Regresi wajib setelah v14 terpasang (HP fisik Android 10+):

1. **U4/U5** keluar paksa → counter naik + popup; 3× → TERKUNCI; token cadangan → lanjut, counter 0.
2. **U7** split-screen setelah "Saya siap" → form tertutup + sesi TERKUNCI; split sebelum siap → claim ditolak.
3. **U12** aplikasi mengambang/PiP → form tertutup, popup tiap strike, strike ke-3 memberi penjelasan kunci.
4. **U16** panggilan masuk → bukan pelanggaran, sesi tidak terkunci.
5. **U17/U18** volume turun & pulih; tombol volume tidak berfungsi selama S6.
6. **U19** izin Jangan Ganggu: baris checklist kini **"Mode senyap (Opsional)"** dan keterangannya pendek; dengan izin → panggilan/notifikasi senyap; tanpa izin → ujian tetap jalan.
7. **Baru — tombol "Muat ulang" (S6)**: tap → popup konfirmasi; setelah konfirmasi halaman form dimuat ulang; tombol terkunci **10 detik** dengan label "Tunggu N dtk" (tidak bisa dispam).
8. **Baru — tombol "Jaringan"**: hanya ada di overlay offline, tepat di bawah "Periksa koneksi"; tidak ada lagi di panel bawah.
9. **Satu sesi ujian**: saat sesi berjalan, mulai ujian lain ditolak dengan pesan jelas; tombol nonaktif di beranda.

Uji deteksi perangkat:

| # | Item | Status |
|---|---|---|
| U22 | HP asli: preflight lolos tanpa pesan mencurigakan, ±4 dtk (probe sensor) | ⏳ belum diuji |
| U23 | Emulator (AVD/BlueStacks) ditolak; Monitor memuat skor + alasan | ⏳ belum diuji |
| U24 | Virtual Android/cloner: Virtual Master ✅ diblokir (9 Des); VMOS+ Android 9 ✅ diblokir; VMOS+ Android 7.1.2 ✅ sesuai harapan (12 Des); Parallel Space tidak bisa clone (aman); VPhoneOS/VMOS Pro varian lain belum diuji | ⚠️ sebagian |
| U25 | TalkBack tidak diblokir; auto-clicker aksesibilitas hanya ditandai; mode Longgar/Seimbang/Ketat mengubah keputusan | ⏳ belum diuji |
| U10 | Emulator ditolak di PC pemilik | ⏸ ditunda (PC belum kuat) |

Jangan menandai item lulus dari typecheck/Expo Go. Catat hasil (tanggal, alat, Android, skor/flags)
di tabel ini + baris log sesi.

---

## 2. Hasil audit 13 Desember 2026

Dua subagent read-only memeriksa (a) worker/D1/shared/scripts/dokumen, (b) admin + mobile/UI.
Temuan diverifikasi manual terhadap kode sebelum diperbaiki.

**Diperbaiki pada sesi ini**

| ID | Temuan | Perbaikan |
|---|---|---|
| F1 (P1) | "Satu siswa satu sesi ujian" hanya dijaga pre-check non-atomik; dua claim paralel beda ujian bisa membuat dua sesi aktif | Migrasi `0010` indeks unik parsial `idx_sesi_siswa_aktif` + `INSERT … SELECT … WHERE NOT EXISTS` (ujian masih AKTIF & tidak ada sesi aktif) + pemetaan unique-error ke `SESIBERJALAN_DI_PERANGKAT_LAIN` |
| F2 (P2) | Claim vs pembatalan ujian bisa membuat sesi BERJALAN pada ujian DIBATALKAN | Insert atomik mensyaratkan `ujian.status='AKTIF'` |
| F3 (P2) | Impor CSV menerima 5 baris/request padahal 1 hash PBKDF2 ≈ 10 ms CPU | Batas diturunkan ke **1 baris/request** (sesuai perilaku SPA) |
| F6 (P3) | `extra-time` selalu bilang "hanya sekali" walau sesi sudah berakhir | Re-read sesi → pesan sesuai penyebab |
| F9 (P3) | Data terenkripsi korup dipetakan ke 400 "Body JSON tidak valid" | Parse DB → `Error` biasa → `INTERNAL` 500 + log |
| F11 (P3) | Sisa waktu dibulatkan ke atas | `Math.floor` |
| F12 (P3) | `getStudentExams` memuat semua ujian lalu filter kelas di JS | Filter `json_each(kelas_ids)` di SQL |
| M-01 (P1) | Resume ganda (auto + tombol) bisa menumpuk dua layar `/ujian` → FLAG_SECURE & pin dilepas instance kedua | Guard `resumeInFlightRef` + `router.replace` |
| M-02/M-03 (P2) | Claim & token cadangan bisa terkirim dua kali (guard hanya state React) | Ref guard in-flight di preflight & terkunci |
| M-04 (P2) | Exception JNI `isKioskActive()` dibaca "unpinned" → strike palsu | Tri-state (`null` = lewati tick) |
| M-05 (P3) | Retry heartbeat setelah strike floating tidak dibersihkan | Timer disimpan & di-clear |
| A-01/A-02/A-04/A-05/A-06/A-08/A-09/A-12/A-13/A-14 | Bug retry Siswa, cabang mati, helper duplikat, toast event >4 hilang, pesan salah saat daftar ujian gagal, logout 401 tanpa pesan, format jam ≥1 jam, heuristik "muat lebih banyak", pilihan berita acara basi, `AbortSignal.timeout` Safari <16 | Semua diperbaiki (rincian di commit) |
| F5 (P2) | Rate limit CLAIM per-IP: 5 salah ketik dari siswa berbeda memblokir satu kelas di belakang NAT | **Diputuskan pemilik:** bucket 5 kegagalan per (IP+siswa) + cap lebar 30/IP per 10 menit; `attempt_log` mencatat kedua bucket |
| F7 (P3) | Pelanggaran otorisasi memakai `VALIDASI_GAGAL` + 403 (tidak bisa dibedakan dari input salah) | **Diputuskan pemilik:** kode baru `TIDAK_DIIZINKAN` (403) dipakai `assertOwner`/scope/exam view/manage; smoke diperbarui |
| F15 (P3) | Idle-logout admin 30 menit hanya di klien; token curian berlaku sampai 12 jam | **Diputuskan pemilik:** ditegakkan di server via migrasi `0011` (`admin.last_active_at`), disentuh maks 1×/menit |
| Dead code | `csv.ts` shim, dep `expo-linking` tak terpakai, `notificationSilence.title/skipped`, scrim & copy hardcoded | Dihapus / dipusatkan di `copy.ts` & `theme.ts` |

**Diputuskan ditunda / diterima (jangan dikerjakan tanpa permintaan baru)**: pagination
`GET /ujian/:id/tokens` (ukur CPU produksi dulu), pemecahan file besar (`ujian.tsx` 1990 baris,
`Siswa.tsx`, `Monitor.tsx`, `preflight.tsx`), pembersihan permukaan native (`isVolumeKeysBlocked`,
`onActivityEntersBackground`), `idx_token_ujian` redundan, `admin.status` tanpa CHECK, dan field
`emulator/root` legacy di schema preflight.

---

## 3. Antrean berikutnya (urut)

1. **Uji HP v14** (§1) + regresi di atas; catat hasil per item (termasuk tombol Muat ulang 10 dtk dan
   label "Mode senyap (Opsional)").
2. **U22–U25** lanjutan (HP asli, emulator, VPhoneOS/VMOS Pro lain, TalkBack/auto-clicker).
3. **Sebelum ujian nyata**: ganti data dummy dengan data sekolah, ganti password `123456`, buat ujian,
   cetak kartu token, geladi. Nama paket **tetap** `id.smk.ujianku` (keputusan 13 Des 2026).
4. **Pantau pasca-deploy**: rate limit CLAIM baru (per siswa + cap IP), idle admin 30 menit, kuota
   D1/Workers, cron purge; ukur CPU aktivasi ujian & `GET /ujian/:id/tokens` saat kelas penuh.
5. **Kandidat kecil yang ditunda** (jangan dikerjakan tanpa persetujuan): menu "Lainnya" per baris
   tabel, indikator ikon baterai di S6, font timer mono semibold, detail `via` SPLIT/FLOATING per
   baris, ambang tabel→kartu 768 vs sidebar 1024, filter di URL, cek versi aplikasi, domain WebView
   tambahan (`drive.google.com`) bila form memakai upload.

---

## 4. Keputusan pemilik (13 Des 2026) — sudah dijawab, tidak ada yang terbuka

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Rate limit CLAIM memblokir satu kelas di belakang NAT | ✅ bucket **per (IP+siswa)** 5/10 menit + cap lebar **30/IP**; sudah dikerjakan |
| 2 | Kode error untuk pelanggaran otorisasi | ✅ tambah **`TIDAK_DIIZINKAN`** (403); sudah dikerjakan |
| 3 | Idle-logout admin hanya di klien | ✅ tegakkan **di server** (migrasi `0011` + `last_active_at`); sudah dikerjakan |
| 4 | `GET /ujian/:id/tokens` mendekripsi semua token sekaligus | ⏸ **ditunda**: ukur CPU produksi dulu saat kelas penuh |
| 5 | File besar (`ujian.tsx`, `Siswa.tsx`, `Monitor.tsx`, `preflight.tsx`) | ⏸ **ditunda**: pecah hanya bila ada kebutuhan nyata |
| 6 | Nama paket `id.smk.ujianku` untuk rilis nyata | ✅ **tetap** (ganti hanya bila ada rebranding; mengganti memaksa uninstall massal) |

---

## 5. Log sesi (terbaru di atas — maksimal 5 baris/sesi; riwayat lengkap di git log)

- **13 Des 2026** — Audit menyeluruh 2 subagent (backend/DB/shared + admin/mobile): P1 sesi ganda
  ditutup (`0010` + insert atomik), race resume/claim/kiosk & bug admin diperbaiki, dead code dibuang.
- **13 Des 2026** — Permintaan pemilik: label "Mode senyap (Opsional)", "Muat ulang" (konfirmasi +
  jeda 10 dtk) menggantikan "Jaringan", "Jaringan" pindah ke bawah "Periksa Koneksi"; dokumentasi
  jadi 4 file (`PLAN`/`DECISIONS`/blueprint dihapus, riwayat di git); retest VMOS+ 7.1.2 & 9
  dikonfirmasi pemilik (12 Des, tercatat di `event_log`).
- **13 Des 2026** — Keputusan pemilik lanjutan: rate limit CLAIM per (IP+siswa) + cap 30/IP, kode
  `TIDAK_DIIZINKAN`, idle admin 30 menit di server (`0011`); token bulk & file besar ditunda; nama
  paket tetap `id.smk.ujianku`. Commit `e37abbe` + `372d92b` di-push; Worker
  **`e456e15c-0186-430f-82fb-305d569c9449`**; APK v14 **`ac06d708`** FINISHED (58.814.705 byte,
  SHA-256 `3071F066…D6DE`); APK v7–v13 dihapus dari disk.
- **11–12 Des 2026** — APK v13 anti-container (properti sistem/`os.version`, hard-block spoof),
  server hard-block kombinasi kernel vintage + sensor desync; v13 FINISHED & terverifikasi; retest
  VMOS+ Android 7 ditandai (skor 30) lalu Android 7/9 sesuai harapan setelah server baru.
- **9 Des 2026 (malam)** — Audit menyeluruh + perbaikan P1/P2 (Monitor Catatan, scope guru,
  race claim/cancel, a11y), keputusan CA Longgar, satu sesi ujian, token `surface-2`, panel DND
  inline; deploy Worker + APK v12.
- **8 Des 2026** — Cakupan guru kelas, U12 (popup tiap strike), data dummy produksi, deploy +
  APK v10; audit menyeluruh pertama (backend/DB/UI/UX/dokumen).

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas (pesan massal ke siswa yang sedang ujian).
2. Mode latihan (ujian tanpa token & audit) untuk guru mencoba alur.
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi pengerjaan).
5. Multi-sekolah (butuh `sekolah_id` di semua tabel).
6. Deteksi halaman konfirmasi Microsoft Forms yang lebih kaya.
7. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
8. OTA update JS APK (saat ini APK-only).
