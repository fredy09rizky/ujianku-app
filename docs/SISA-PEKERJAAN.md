# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 16 Desember 2026** (audit 2 subagent, perbaikan skoring & Aktivitas, deploy).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | `master` bersih dari TODO/`any`/placeholder; `typecheck` 4 workspace, `test:logic`, `test:envelope`, `test:smoke`, `test:ui` semuanya lulus (16 Des). |
| Worker produksi | Dideploy 16 Des 2026: Version ID **`8e4b286e-e161-4ee8-a8ed-8fe14ba99029`**. Tanpa migrasi baru. Verifikasi: `/health` OK, SPA 200, CSP + `X-Frame-Options: DENY`. |
| APK | **v14** (13 Des 2026, versionCode 14, build `ac06d708`): `ujianku-v14-arm.apk` 58.814.705 byte, SHA-256 `3071F066…D6DE`. Tidak ada APK baru pada sesi ini (perbaikan server/SPA saja). |
| Uji v14 | **13–16 Des 2026**: Virtual Master & VMOS+ (Android 7/9) sesuai harapan; HP fisik Redmi 13C (Android 15) & Samsung M51 (Android 12) menguji Muat ulang/Jaringan, keluar paksa, split-screen, layar mengambang, mode senyap. False positive `vendor_fingerprint_mismatch` sudah diperbaiki server. |
| Emulator PC | ⏸ **ditunda** sampai PC pemilik tersedia. |
| Kuota EAS | Desember: 13 build terpakai (batas 15/bulan); sisa ±2. |
| Data produksi | **Data uji**: 6 jurusan/24 kelas/240 siswa/24 guru, OWNER `pemilik.ujianku`. Password dummy `123456` di dokumen lama **tidak lagi bisa login** (dicek 16 Des 2026); konfirmasi kredensial ke pemilik. Wajib ganti sebelum ujian nyata. |
| Blocker kode | Tidak ada. Sisa = retest HP setelah deploy + emulator PC (ditunda) + data nyata. |

---

## 1. Uji HP fisik & regresi v14

| # | Item | Status |
|---|---|---|
| U4/U5 | Keluar paksa 3× → TERKUNCI; token cadangan → lanjut | ✅ 16 Des (HP fisik) |
| U7 | Split-screen → form tertutup + sesi TERKUNCI | ✅ 16 Des (HP fisik) |
| U12 | Aplikasi mengambang/PiP → strike bertahap | ✅ 16 Des (HP fisik) |
| U16 | Panggilan masuk bukan pelanggaran | ✅ 16 Des (HP fisik) |
| U17/U18 | Volume turun/pulih; tombol volume ditelan | ✅ 16 Des (HP fisik) |
| U19 | Label "Mode senyap (Opsional)"; tanpa izin ujian tetap jalan | ✅ 16 Des (HP fisik) |
| U22 | HP asli: preflight lolos tanpa pesan mencurigakan | ⏳ **retest setelah deploy**: Samsung M51 harus bersih; Redmi 13C tetap ditandai karena VMOS+/Virtual Master memang terpasang |
| U23 | Emulator (AVD/BlueStacks) ditolak | ⏳ belum diuji (PC) |
| U24 | Virtual Android/cloner | ✅ Virtual Master & VMOS+ (7/9) diblokir; Parallel Space aman; VPhoneOS/VMOS Pro varian lain belum |
| U25 | TalkBack tidak diblokir; auto-clicker hanya ditandai; mode Longgar/Seimbang/Ketat | ⏳ belum diuji |
| U10 | Emulator ditolak di PC pemilik | ⏸ ditunda (PC belum kuat) |
| — | Tombol "Muat ulang" (konfirmasi + jeda 10 dtk) | ✅ 16 Des (HP fisik) |
| — | Tombol "Jaringan" di bawah "Periksa koneksi" | ✅ 16 Des (HP fisik) |

Jangan menandai item lulus dari typecheck/Expo Go. Catat hasil (tanggal, alat, Android, skor/flags) di tabel ini.

---

## 2. Audit 16 Desember 2026 (2 subagent read-only + verifikasi manual)

| ID | Temuan | Perbaikan |
|---|---|---|
| B-01 | `vendor_fingerprint_mismatch` false-positive di HP asli: merek `Xiaomi` vs `Redmi`, codename `m51` vs `m51nsxx` | Bandingkan **brand family + codename** (alias Xiaomi/Redmi/Poco, akhiran region); flag hanya bila keduanya beda. Tes Redmi/Samsung ditambahkan. |
| B-02 | Aktivitas hanya satu ujian; event `ujian_id NULL` (login/preflight) tidak pernah tampil/ekspor | Opsi "Semua ujian", query event pra-ujian, kolom `ujian_judul`, ekspor tanpa `ujian_id`, scope guru aman. |
| B-03 | Berita acara tidak memuat anomali pra-sesi walau Catatan monitor memuatnya | Query pairing 2 jam yang sama dengan monitor; detail anomali memakai formatter Indonesia. |
| B-04 | Dashboard guru "Anomali 24 jam" undercount (INNER JOIN `ujian`) | `LEFT JOIN ujian` + `(u.id IS NULL OR examScope)` untuk event pra-sesi. |
| B-05 | `CLAIM_GAGAL` dari unlock tanpa `sesi_id`/`ujian_id` | Sertakan ID sesi/ujian bila token cadangan ditemukan. |
| B-06 | Ekspor "semua ujian" tanpa batas baris | Cap 5.000 baris + pesan menyempitkan filter (aman free tier). |
| F-01 | `loadMore` Aktivitas bisa memakai cursor filter lama; baris lama tetap tampil saat filter gagal | Reset baris saat filter berubah, button disabled saat loading, guard `loading` di `loadMore`. |
| F-02 | Tombol Muat ulang di banner error WebView melewati konfirmasi & jeda 10 dtk | Sekarang membuka popup konfirmasi yang sama (`setRefreshOpen`). |
| F-03 | `ujian_judul` wajib di response schema → SPA bisa pecah bila worker lama | `.nullable().optional()`. |
| F-04 | JSON mentah di CSV & berita acara | Formatter dipindah ke `packages/shared` (`event-format.ts`) dan dipakai Aktivitas + CSV + berita acara. |
| Q-01 | `UjiankuCoreModule.kt` & `kiosk.ts` bukan UTF-8 valid (byte `0xA7`) | Disimpan ulang sebagai UTF-8 (147 file sumber diperiksa). |
| Q-02 | Permukaan native mati: `isVolumeKeysBlocked`, event `onActivityEntersBackground` | Dihapus dari API JS/`Events(...)`; `activityResumed` tetap diperbarui. |
| Q-03 | Settings D1 console bisa keluar rentang; CSV impor 2 MB; `q` LIKE tanpa escape; smoke impor 3 baris | Clamp semua settings; CSV maks 64 KB; `ESCAPE` + batas 64 karakter; smoke dipecah 1 baris/request + asersi aktivitas semua ujian. |
| D-01 | README/AGENTS/PANDUAN usang (token, `client_event_id`, Node, rate limit) | Disinkronkan dengan kode/migrasi. |

**Diperbaiki juga**: label event fallback (`?? type`), warna logo `#0A0A0A`, target sentuh sidebar 44px.

**Ditunda / diterima (jangan dikerjakan tanpa permintaan baru)**: aktor `ADMIN_ACTION` + event CRUD jurusan/kelas, race claim vs geser jadwal,
indeks pairing pra-sesi, batas schema `detail` event klien, duplikasi helper scope/kripto, dependensi mobile ganda, file besar
(`ujian.tsx`, `Siswa.tsx`, `Monitor.tsx`, `preflight.tsx`), pagination `GET /ujian/:id/tokens`.

---

## 3. Antrean berikutnya (urut)

1. **Retest HP setelah deploy `8e4b286e`**: cek Samsung M51 tidak lagi `vendor_fingerprint_mismatch`; Redmi tetap ditandai karena VM terpasang (sesuai fakta); cek Aktivitas "Semua ujian" + ekspor.
2. **U23/U25**: emulator PC (ditunda), TalkBack/auto-clicker, varian VPhoneOS/VMOS Pro.
3. **Sebelum ujian nyata**: ganti data dummy, ganti password `123456`, buat ujian, cetak kartu token, geladi.
4. **Pantau pasca-deploy**: kuota D1/Workers, cron purge, rate limit CLAIM, ukur CPU ekspor/aktivasi ujian saat kelas penuh.
5. **Kandidat kecil (butuh persetujuan)**: menu "Lainnya" per baris tabel, indikator baterai S6, detail `via` SPLIT/FLOATING per baris, filter tanggal Aktivitas, domain WebView tambahan bila form memakai upload.

---

## 4. Keputusan pemilik

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | `vendor_fingerprint_mismatch` pada HP asli | ✅ longgarkan: hanya brand family + codename sama-sama beda; alias & akhiran region diterima. Flag tetap tidak memblokir. |
| 2 | Aktivitas hanya per ujian | ✅ tambah "Semua ujian" + event pra-ujian + ekspor tanpa ujian; detail JSON diterjemahkan. |
| 3 | APK baru untuk perbaikan ini | ✅ **tidak perlu**: skoring & Aktivitas adalah server/SPA; APK v14 tetap dipakai. |
| 4 | Ekspor semua event tanpa batas | ✅ cap 5.000 baris + minta filter lebih sempit. |
| 5 | Rate limit, `TIDAK_DIIZINKAN`, idle admin | ✅ sudah dikerjakan 13 Des (tidak berubah). |
| 6 | Nama paket `id.smk.ujianku` | ✅ tetap; ganti hanya bila rebranding. |

**Terbuka (minta keputusan bila mau dikerjakan)**: (a) tambah aktor + event audit untuk CRUD jurusan/kelas; (b) filter rentang tanggal di Aktivitas;
(c) pecah file besar; (d) pagination token massal. Belum dikerjakan karena bukan blocker dan menambah risiko menjelang ujian nyata.

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **16 Des 2026** — Audit 2 subagent (backend/shared/docs + admin/mobile): false positive vendor fingerprint, Aktivitas semua ujian/tipe,
  berita acara & dashboard pra-sesi, race Aktivitas, banner reload, ekspor cap, UTF-8, dead native surface diperbaiki; `typecheck`/logic/envelope/smoke/UI lulus;
  Worker **`8e4b286e-e161-4ee8-a8ed-8fe14ba99029`** dideploy; APK tetap v14.
- **13 Des 2026** — Audit menyeluruh 2 subagent: P1 sesi ganda ditutup (`0010` + insert atomik), race resume/claim/kiosk & bug admin
  diperbaiki, dead code dibuang, label "Mode senyap (Opsional)", "Muat ulang" 10 dtk, "Jaringan" pindah; docs jadi 4 file.
- **13 Des 2026** — Keputusan pemilik: rate limit CLAIM per (IP+siswa) + cap 30/IP, kode `TIDAK_DIIZINKAN`, idle admin 30 menit di
  server (`0011`); token bulk & file besar ditunda; nama paket tetap. Worker `e456e15c`; APK v14 `ac06d708`.
- **11–12 Des 2026** — APK v13 anti-container (properti sistem/`os.version`, hard-block spoof), server hard-block kernel vintage +
  sensor desync; retest VMOS+ Android 7/9 sesuai harapan.
- **9 Des 2026** — Audit menyeluruh + perbaikan P1/P2 (Monitor Catatan, scope guru, race claim/cancel, a11y), keputusan CA Longgar,
  satu sesi ujian, token `surface-2`, panel DND inline; deploy Worker + APK v12.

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
