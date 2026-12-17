# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 17 Desember 2026** (audit 17 Des; B-02 opsi B diterapkan; B-08 opsi A diterima; build v16 FINISHED, belum diuji).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | `master` bersih dari TODO/`any`/placeholder. Audit 17 Des: **20 perbaikan aman + B-02 opsi B diterapkan** (helper shared, server, UI, logic-check, smoke); B-08 opsi A diterima/dipantau tanpa ubah dependensi. Lulus `typecheck` 4 workspace, `test:logic`, `test:envelope`, `build:admin`, smoke E2E + UI 360/1024px pada D1 lokal terisolasi. |
| Worker produksi | Masih versi 16 Des 2026: **`f48fcad3-51a1-4b9c-ae43-c3f79f9e1562`**. Perbaikan audit 17 Des dan B-02 **belum dideploy**; tanpa migrasi baru. |
| APK | **v15 FINISHED & TERUJI HP** 16–17 Des 2026 (build `b939dbc1-cfcd-4f71-91c6-6480f8594d53`, versionCode 15): `ujianku-v15-arm.apk` 58.822.973 byte, SHA-256 `4C56361F…D472B6`, 1312 entri, 2 ABI. v14 (`ac06d708`) tetap di disk. |
| Build v16 | **FINISHED 17 Des 2026 21.51 WIB**: build EAS `2197233d-1890-4c37-8d92-341d2ca62256`, versionCode 16, profil `preview`, commit `e60b5a3`; artefak `https://expo.dev/artifacts/eas/Csny113dSpMG4MJgHGSL4Hu3R5GpbBlxcKytquXPd_s.apk`. B-02 setelahnya hanya Worker/SPA, tidak mengubah APK. Belum diunduh/diverifikasi/diuji HP. |
| Uji v14/v15 | **13–17 Des 2026**: Virtual Master & VMOS+ (Android 7/9) sesuai harapan; HP fisik Redmi 13C (Android 15) & Samsung M51 (Android 12) menguji Muat ulang/Jaringan, keluar paksa, split-screen, layar mengambang, mode senyap. **17 Des: v15 terpasang di atas v14 — Samsung M51 bersih dari `vendor_fingerprint_mismatch`; Redmi tetap ditandai karena VMOS+/Virtual Master; Aktivitas + filter tanggal + audit `ADMIN_ACTION` normal.** |
| Emulator PC | ⏸ **ditunda** sampai PC pemilik tersedia. |
| Kuota EAS | Desember: 15 build terpakai setelah pemicuan v16 (batas 15/bulan); tidak ada sisa build bulan ini. |
| Data produksi | **Data uji**: 6 jurusan/24 kelas/240 siswa/24 guru, OWNER `pemilik.ujianku`. Kredensial dikonfirmasi pemilik (16 Des 2026); password **tidak disimpan di repo/dokumen**. Wajib ganti sebelum ujian nyata. |
| Blocker kode | Tidak ada. B-08 advisory moderate tooling Expo diterima/dipantau. Sisa operasional = deploy, uji HP v16, data uji/password nyata, geladi. |

---

## 1. Uji HP fisik & regresi v14/v15

| # | Item | Status |
|---|---|---|
| U4/U5 | Keluar paksa 3× → TERKUNCI; token cadangan → lanjut | ✅ 16 Des (HP fisik) |
| U7 | Split-screen → form tertutup + sesi TERKUNCI | ✅ 16 Des (HP fisik) |
| U12 | Aplikasi mengambang/PiP → strike bertahap | ✅ 16 Des (HP fisik) |
| U16 | Panggilan masuk bukan pelanggaran | ✅ 16 Des (HP fisik) |
| U17/U18 | Volume turun/pulih; tombol volume ditelan | ✅ 16 Des (HP fisik) |
| U19 | Label "Mode senyap (Opsional)"; tanpa izin ujian tetap jalan | ✅ 16 Des (HP fisik) |
| U22 | HP asli: preflight lolos tanpa pesan mencurigakan | ✅ 17 Des: Samsung M51 bersih; Redmi 13C tetap ditandai karena VMOS+/Virtual Master memang terpasang (sesuai fakta) |
| U23 | Emulator (AVD/BlueStacks) ditolak | ⏳ belum diuji (PC) |
| U24 | Virtual Android/cloner | ✅ Virtual Master & VMOS+ (7/9) diblokir; Parallel Space aman; VPhoneOS/VMOS Pro varian lain belum |
| U25 | TalkBack tidak diblokir; auto-clicker hanya ditandai; mode Longgar/Seimbang/Ketat | ⏳ belum diuji |
| U10 | Emulator ditolak di PC pemilik | ⏸ ditunda (PC belum kuat) |
| — | Tombol "Muat ulang" (konfirmasi + jeda 10 dtk) | ✅ 16 Des (HP fisik) |
| — | Tombol "Jaringan" di bawah "Periksa koneksi" | ✅ 16 Des (HP fisik) |
| — | APK v15 install di atas v14 (tanpa uninstall) | ✅ 17 Des (Redmi 13C & Samsung M51) |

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
| D-02 | `ADMIN_ACTION` tidak mencatat aktor; CRUD jurusan/kelas tidak menulis audit | Semua `ADMIN_ACTION` baru memuat `oleh_admin`; 6 aksi CRUD jurusan/kelas menulis event + label Indonesia. |
| D-03 | Aktivitas belum punya filter tanggal; ekspor 90 hari bisa mentok cap 5.000 | Filter "Dari/Sampai" (WIB → UTC) di layar + API + CSV; validasi tanggal awal > akhir. |
| D-04 | Verifikasi produksi dengan kredensial pemilik | 233 event terbaca, 76 di antaranya `ujian_id NULL` (login/preflight) kini tampil; ekspor ber-header `ujian`; filter tanggal 200. Password tidak disimpan. |

**Diperbaiki juga**: label event fallback (`?? type`), warna logo `#0A0A0A`, target sentuh sidebar 44px.

**Ditunda / diterima (jangan dikerjakan tanpa permintaan baru)**: race claim vs geser jadwal, indeks pairing pra-sesi,
batas schema `detail` event klien, duplikasi helper scope/kripto, dependensi mobile ganda, file besar
(`ujian.tsx`, `Siswa.tsx`, `Monitor.tsx`, `preflight.tsx`), pagination `GET /ujian/:id/tokens`.

---

## 2.1 Audit 17 Desember 2026 (2 subagent + verifikasi)

- **Admin/mobile:** error kelas/berita acara/timeout, modal terkunci saat sibuk, tombol buat token sesuai hak,
  hasil impor responsif, countdown beranda, batas keluar paksa layar terkunci.
- **Worker/DB:** audit buat/ubah siswa, normalisasi tanggal UTC, CAS expiry lebih ketat, batch atomik jadwal dan
  akun guru, backup token menolak sesi kedaluwarsa. **Dokumentasi:** status v15, rujukan, dependensi, nama paket.
- **Bukti:** 20 perbaikan + B-02 opsi B dikomit terpisah (lihat `git log`); smoke + UI lulus di D1 lokal terisolasi.
  **Diputuskan pemilik 17 Des:** B-02 opsi B diterapkan (`11390bd`); B-08 opsi A diterima/dipantau tanpa perubahan dependensi.

---

## 3. Antrean berikutnya (urut)

1. **Deploy Worker/SPA** setelah review: perubahan audit 17 Des + B-02 belum aktif di produksi; tidak ada migrasi baru.
2. **APK v16**: build sudah FINISHED; unduh/verifikasi artefak lalu uji HP fisik. v16 belum boleh disebut lulus.
3. **U23/U25**: emulator PC (ditunda), TalkBack/auto-clicker, varian VPhoneOS/VMOS Pro.
4. **Sebelum ujian nyata**: ganti data uji/password, buat ujian, cetak kartu token, geladi; pantau kuota D1/Workers, cron purge, rate limit CLAIM.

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
| 7 | Audit aktor + CRUD master | ✅ **D1.A**: `oleh_admin` di semua `ADMIN_ACTION` baru + event BUAT/UBAH/HAPUS jurusan & kelas. |
| 8 | Filter tanggal Aktivitas | ✅ **D2.A**: "Dari/Sampai" (WIB) di layar, API `from`/`until`, CSV, validasi rentang. |
| 9 | APK v15 | ✅ **D3.B**: build `b939dbc1` (versionCode 15) dijalankan di background; tidak ditunggu. |
| 10 | Verifikasi Aktivitas produksi | ✅ **D4.B**: 233 event, 76 tanpa `ujian_id`, ekspor + filter tanggal 200; kredensial tidak disimpan. |
| 11 | Uji APK v15 di HP | ✅ **17 Des**: install di atas v14; Samsung M51 bersih, Redmi tetap ditandai sesuai fakta, Aktivitas/filter tanggal/audit normal. Siap sesi baru. |
| 12 | B-02 cakupan guru pencabut kelas | ✅ **B (17 Des)**: selain OWNER, hak kelola hanya untuk pembuat yang seluruh kelas sasaran ujiannya masih ditugaskan; kelas dicabut → hak kelola ke OWNER. Monitor/cetak tetap dibatasi kelas aktif. |
| 13 | B-08 advisory `minimatch` tooling Expo | ✅ **A (17 Des)**: diterima dan dipantau; tidak downgrade Expo/pin paksa, tanpa perubahan dependensi. |

**Terbuka (minta keputusan bila mau dikerjakan)**: (a) pecah file besar; (b) pagination token massal. Belum dikerjakan karena bukan blocker.

---

## 5. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **17 Des 2026** — Audit 17 Des (2 subagent + verifikasi): 20 temuan aman diperbaiki; B-02 opsi B diterapkan (`11390bd`), B-08 opsi A diterima/dipantau.
  Admin: error & modal sibuk, tombol token sesuai hak, hasil impor responsif; mobile: countdown & batas keluar terkunci.
  Worker: audit siswa, UTC, CAS expiry, transaksi jadwal/akun guru, backup token, hak kelola ikut kelas aktif. `typecheck`/logic/envelope/build/smoke/UI lulus.
  Bukti: D1 lokal terisolasi; Worker produksi tetap `f48fcad3`; build v16 `2197233d` FINISHED 17 Des 21.51 WIB (belum diunduh/diuji), v15 tetap versi terakhir yang teruji HP.
- **17 Des 2026** — APK v15 (`b939dbc1`, versionCode 15) diuji HP fisik dengan install di atas v14: Samsung M51 bersih dari
  `vendor_fingerprint_mismatch`; Redmi 13C tetap ditandai karena VMOS+/Virtual Master; Aktivitas semua ujian + filter tanggal +
  audit `ADMIN_ACTION` normal. Tidak ada perubahan kode; sesi ditutup, siap sesi baru.
- **16 Des 2026** — Audit 2 subagent + keputusan pemilik: skoring vendor fingerprint, Aktivitas semua ujian + filter tanggal,
  berita acara & dashboard pra-sesi, race Aktivitas, banner reload, ekspor cap, audit aktor + CRUD master, UTF-8, dead native surface;
  `typecheck`/logic/envelope/smoke/UI lulus; Worker **`f48fcad3-51a1-4b9c-ae43-c3f79f9e1562`** dideploy; APK v15
  **`b939dbc1-cfcd-4f71-91c6-6480f8594d53`** (versionCode 15, 58.822.973 byte, SHA-256 `4C56361F…D472B6`) FINISHED;
  produksi diverifikasi dengan kredensial pemilik.
- **13 Des 2026** — Audit menyeluruh 2 subagent: P1 sesi ganda ditutup (`0010` + insert atomik), race resume/claim/kiosk & bug admin
  diperbaiki, dead code dibuang, label "Mode senyap (Opsional)", "Muat ulang" 10 dtk, "Jaringan" pindah; docs jadi 4 file.
- **13 Des 2026** — Keputusan pemilik: rate limit CLAIM per (IP+siswa) + cap 30/IP, kode `TIDAK_DIIZINKAN`, idle admin 30 menit di
  server (`0011`); token bulk & file besar ditunda; nama paket tetap. Worker `e456e15c`; APK v14 `ac06d708`.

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
