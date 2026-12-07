# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — satu-satunya antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 8 Desember 2026** (uji HP APK v9, perbaikan cakupan ujian guru, perbaikan notifikasi keluar paksa U12, data dummy produksi, deploy web).

---

## 0. Status singkat per 8 Desember 2026

| Hal | Kondisi nyata |
|---|---|
| Kode | Bersih dari TODO/`any`/placeholder; typecheck 4 workspace lulus; `test:smoke`, `test:logic`, `test:envelope`, `test:ui` lulus (9 halaman, 360px & 1024px; smoke memuat skenario cakupan ujian guru). |
| Kontrak | `ujian.durasi_menit` dihapus (deadline = jadwal tutup); `UjianSiswa.fase` + `token_siap`; monitor memakai `backup_token_terpakai`; role guru/`admin_kelas`; settings 1–3; error code `AKUN_SEDANG_UJIAN`, `PASSWORD_LAMA_SALAH`. Sejak 8 Des: guru melihat/memantau ujian untuk kelasnya (termasuk buatan pemilik), tetapi hanya pembuat/pemilik yang bisa mengubah/menghapus. |
| Migrasi | `0007_roles_and_window.sql` (status admin, `admin_kelas`, buang kolom durasi) + `0008_single_owner.sql`. **0007 wajib dijalankan setelah data bisnis dikosongkan** (PANDUAN §5.5a). |
| Data lokal | Sudah dimigrasi + owner lokal; berisi data dummy (6 jurusan/24 kelas/240 siswa/24 guru) untuk uji. |
| Produksi | **Ter-deploy 8 Des 2026**: Worker versi **`2d98cce0-a39f-4b5b-8c04-0df1a5820b8f`**. Database produksi berisi **data dummy testing**: 6 jurusan, 24 kelas, 240 siswa, 24 akun guru (1 guru per kelas); **password semua siswa & guru `123456`**. 1 akun OWNER `pemilik.ujianku` (password pemilik tidak berubah). 0 ujian/sesi/token. |
| APK | **`ujianku-v9-arm.apk`** = build EAS `ac927439-56f3-427a-8e46-2408169aa7c5`, versionCode **9**, commit `7c7d9c0`, **58.802.229 byte**, SHA-256 `95F131DFADD112ACE04FC120150F1D8672CD37E70B1FC8633C4D70D336690E0E`, sertifikat `6490A63A…74B4`, 2 ABI. **Sudah diuji HP fisik (8 Des): U1–U9 aman, U10 ditunda, U11–U21 aman** dengan satu catatan U12 (lihat §1). |
| Kuota build | Desember: **9 build terpakai** (v1–v9); sisa ±6. APK v10 (perbaikan U12) **belum dibangun** — menunggu permintaan pemilik. |
| Blocker | Perbaikan notifikasi keluar paksa U12 sudah ada di kode tetapi **belum masuk APK**; perlu build APK v10 dan uji ulang U12/U4/U5. U10 (emulator) masih ditunda karena PC pemilik belum kuat. |

---

## 1. Uji HP fisik APK v9 (hasil 8 Desember 2026)

APK v9 sudah diuji pemilik di HP fisik Android 10+. Hasil: **U1–U9 aman, U10 ditunda, U11–U21 aman**,
dengan satu catatan U12 yang sudah diperbaiki di kode (belum masuk APK; butuh APK v10).

| # | Yang harus diuji | Status v9 |
|---|---|---|
| U1 | Dialog sematan muncul, konfirmasi, HP terkunci di aplikasi | ✅ lulus (8 Des) |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | ✅ lulus (8 Des) |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | ✅ lulus (8 Des) |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | ✅ lulus (8 Des) |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | ✅ lulus (8 Des) |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | ✅ lulus (8 Des) |
| U7 | Split-screen setelah "Saya Siap" → form tertutup + sesi langsung TERKUNCI; split sebelum "Saya Siap" → claim ditolak | ✅ lulus (8 Des) |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | ✅ lulus (8 Des) |
| U9 | Token → preflight → "Saya Siap" → layar ujian, form termuat | ✅ lulus (8 Des) |
| U10 | Emulator ditolak, HP asli lolos | ⏸ ditunda (PC belum kuat emulator) |
| U11 | APK di-unpack/resign → preflight menolak | ✅ lulus (8 Des) |
| U12 | Aplikasi mengambang/PiP → form tertutup; >10 dtk = 1 pelanggaran; 3× → TERKUNCI | ⚠️ **lulus sebagian (8 Des)**: penguncian & hitungan server benar, tetapi setelah ±10 dtk **popup peringatan keluar paksa tidak muncul** (siswa langsung melihat layar terkunci). **Sudah diperbaiki di kode 8 Des**: setiap kenaikan `exit_forced_count` memunculkan popup (termasuk jalur FLOATING); bila strike itu mengunci, siswa diberi penjelasan "Ujian terkunci" lebih dulu lalu diarahkan ke token cadangan. **Wajib diuji ulang di APK v10.** |
| U13 | Tombol Selesai saat layar tidak aman ditolak; waktu habis tetap selesai otomatis | ✅ lulus (8 Des) |
| U14 | Pemeriksaan perangkat kedaluwarsa (>10 menit) → diperiksa ulang otomatis, tombol bisa ditekan lagi | ✅ lulus (8 Des) |
| U15 | HP tanpa sematan layar / siswa menolak: ujian tetap jalan, deteksi split/floating tetap aktif | ✅ lulus (8 Des) |
| U16 | Panggilan masuk tidak dihitung keluar paksa dan sesi tidak terkunci | ✅ lulus (8 Des) |
| U17 | Volume otomatis turun saat ujian dan pulih setelah selesai (termasuk setelah aplikasi dibuka lagi) | ✅ lulus (8 Des) |
| U18 | **Tombol volume diblokir**: naik/turun/bisukan tidak mengubah volume, panel tidak muncul, tidak memicu deteksi mengambang | ✅ lulus (8 Des) |
| U19 | **Panggilan senyap (DND)**: dengan izin Jangan Ganggu, panggilan/notifikasi tidak berdering/bergetar selama ujian; filter dipulihkan setelah selesai. Tanpa izin: perilaku v8, ujian tetap jalan | ✅ lulus (8 Des) |
| U20 | **Scan QR token**: QR kartu cetak memindai → 6 kotak terisi; QR asing → pesan jelas; izin kamera ditolak → panduan | ✅ lulus (8 Des) |
| U21 | **Badge "Ujian kelasmu"**: cek satu ujian pada fase Belum dimulai/Berlangsung (token belum siap & siap)/Berakhir/Selesai; tombol aksi sesuai | ✅ lulus (8 Des) |

**Catatan:** jangan menyatakan fitur native lulus dari typecheck atau Expo Go. U10/U12 butuh HP yang
mendukung split-screen/PiP; U19 butuh izin Jangan Ganggu benar-benar diberikan.

### Cara uji cepat U18/U19/U20

1. **U18**: masuk ujian, tekan Volume Naik/Turun/Bisukan → tidak ada panel volume, volume tidak berubah,
   monitor tidak mencatat aplikasi mengambang.
2. **U19**: di layar Pemeriksaan Perangkat tekan "Buka izin Jangan Ganggu" → beri izin; masuk ujian;
   kirim panggilan/WhatsApp → HP tidak berdering/bergetar; setelah "Selesai", cek pengaturan DND kembali
   seperti semula.
3. **U20**: cetak satu kartu token, buka layar token di APK, tekan "Scan QR token", arahkan kamera.

---

## 2. Temuan terbuka / batasan yang diterima

| # | Lokasi | Temuan | Tingkat | Status |
|---|---|---|---|---|
| 39 | `worker/src/routes/app.ts` `/app/preflight` | Laporan preflight berasal dari klien; tanpa attestation perangkat tidak bisa diverifikasi kriptografis. | K | ✅ diterima (5 Des) |
| — | deteksi aplikasi mengambang | Android tidak punya API overlay aplikasi lain; overlay non-fokus tidak terdeteksi. | S | ✅ best-effort, didokumentasikan |
| — | `rate-limit.ts` | Pembatas per-isolate, bukan terdistribusi. | R | ✅ diterima; `dropped_events` mencegah kehilangan senyap |
| — | `apps/mobile` | APK-only (OTA belum aktif): perubahan JS mobile butuh APK baru. | S | ✅ diterima (K5) |
| — | mesin pengembang | Tidak ada JDK/`adb`; verifikasi APK memakai SHA-256 + isi `resources.arsc` + parsing APK Signing Block. | S | ✅ prosedur di PANDUAN §6.7 |
| — | `apps/mobile` crop/volume | Blokir tombol volume & DND hanya berlaku saat S6 dan bergantung ROM; bila izin DND ditolak, panggilan bisa tetap berbunyi. | S | ✅ sesuai Opsi A; U19 menguji |
| — | `apps/mobile` QR | Pemindai memakai kamera; di perangkat dengan kamera rusak/izin ditolak, siswa tetap bisa mengetik token. | R | ✅ fallback manual |
| — | `worker/migrations/0007` | Rebuild tabel `ujian` hanya bisa dijalankan saat tabel bisnis kosong. | S | ✅ wajib urut reset → migrasi (PANDUAN §5.5a) |
| — | `monitor` | Detail `via` (SPLIT/FLOATING) per baris belum ditampilkan; flag tetap ada. | R | kandidat kecil |

---

## 3. Keputusan pemilik 7 Desember 2026

| # | Keputusan |
|---|---|
| 1 | Token ujian dibuat **otomatis saat ujian DRAF→AKTIF**; tombol manual untuk siswa baru. |
| 2 | **Input durasi dihapus**; deadline siswa = jadwal tutup ujian. |
| 3 | **Akun guru** hanya kelas yang ditugaskan, tanpa Pengaturan/Akun; melihat/memantau ujian untuk kelasnya (termasuk buatan pemilik), tetapi **mengubah/menghapus hanya ujian buatannya**; pemilik tunggal. |
| 4 | Reset password/nonaktifkan akun langsung logout; siswa yang sedang ujian dilindungi (`AKUN_SEDANG_UJIAN`). |
| 5 | Pemilik ubah password sendiri wajib password lama lalu logout. |
| 6 | Monitor: hapus status token utama, tampilkan **jumlah token cadangan terpakai**. |
| 7 | Batas keluar paksa & token cadangan **1–3** (bawaan 3). |
| 8 | QR token hanya di lembar cetak; APK punya **scan QR** untuk input token. |
| 9 | APK v9 **Opsi A**: izin Jangan Ganggu saat pemeriksaan + blokir tombol volume. |
| 10 | Refactor UI/UX web & APK mengikuti Linear light + nuansa, palet tetap. |

---

## 4. Sudah dikerjakan 7 Desember 2026

| Area | Hasil |
|---|---|
| Shared | Tipe/skema/kontrak baru (`fase`, `token_siap`, `backup_token_terpakai`, role+kelas, settings 1–3, error code baru), helper `examPhase`, copy Jangan Ganggu, `keepInside(max)`. |
| Worker | Cakupan guru (`admin_kelas`, 403), akun guru (status, reset, nonaktif, hapus, owner tunggal, ubah password sendiri), proteksi siswa saat ujian, token otomatis saat aktivasi, deadline = `window_end`, monitor token cadangan, settings di-clamp, scoping monitor/ekspor/berita acara/dashboard/events. |
| DB | Migrasi `0007` (status admin, `admin_kelas`, rebuild `ujian` tanpa durasi) + `0008` (indeks satu OWNER). |
| Admin web | Refactor UI/UX 9 halaman + komponen bersama; halaman **Akun** (kelola guru); gating menu guru; form ujian tanpa durasi; badge fase; token otomatis; monitor token cadangan; Pengaturan 1–3 segmented; QR hanya di cetak; wording dirapikan. |
| APK | Refactor UI/UX semua layar + komponen; badge "Ujian kelasmu" (Belum dimulai/Berlangsung/Token belum siap/Siap dimulai/Sudah dikerjakan/Berakhir/Selesai/Dibatalkan); satu pintu input token di bawah kartu identitas; scan QR (`expo-camera`); checklist Jangan Ganggu di preflight; lockdown S6 (audio + blokir tombol volume + DND); wording dirapikan. |
| Native | `UjiankuCoreModule`: `setVolumeKeysBlocked` (Window.Callback), `hasDndAccess`, `openDndAccessSettings`, `startDndSilence`/`stopDndSilence` + restore pasca-crash; izin `ACCESS_NOTIFICATION_POLICY`; app.config versionCode 9 + plugin expo-camera. |
| Uji | Typecheck 4 workspace; smoke (termasuk guru scope, proteksi akun, logout paksa, token otomatis, settings 1–3, monitor token cadangan); logic; envelope; UI 9 halaman 360px/1024px; bundel Metro Android. |
| Dokumen | PLAN (kontrak, role, durasi, desain, checklist), AGENTS (cheat sheet, P0 akun/sesi), DECISIONS (10 entri 7 Des), PANDUAN (urutan reset→migrasi, owner), README. |
| Deploy | Worker `1047ab58-322e-4942-8ed1-3ce540133525` + web admin baru; DB produksi bersih + owner `pemilik.ujianku`; backup pra-reset di `ujianku-backups\ujianku-produksi-20261207-060615.sql`. |
| APK v9 | Build EAS `ac927439-56f3-427a-8e46-2408169aa7c5` (versionCode 9, commit `7c7d9c0`) selesai 06.16 WIB, artefak `ujianku-v9-arm.apk` 58.802.229 byte, SHA-256 `95F131DF…690E0E`, sertifikat & isi native terverifikasi (lihat §0). |

---

## 4a. Sudah dikerjakan 8 Desember 2026

| Area | Hasil |
|---|---|
| Cakupan ujian guru (bug web) | Guru kini **melihat & memantau ujian yang menargetkan kelasnya**, termasuk ujian buatan pemilik (sebelumnya hanya ujian buatannya sehingga ujian pemilik tidak tampil). Daftar ujian, detail, dashboard, monitor, aktivitas, ekspor, berita acara, token, dan token cadangan memakai cakupan `admin_kelas`; **ubah/aktifkan/batalkan/hapus tetap hanya pembuat ujian atau pemilik**. UI AdminUjian menyembunyikan tombol ubah/aktifkan/batalkan/hapus untuk ujian milik guru lain. Smoke test menambah skenario "guru melihat ujian kelasnya" + "tidak melihat ujian kelas lain" + "tidak bisa mengubah ujian pemilik". |
| U12 (notifikasi keluar paksa) | Setiap kenaikan `exit_forced_count` dari server sekarang memunculkan popup peringatan keluar paksa (termasuk jalur FLOATING setelah 10 dtk). Bila strike itu mengunci sesi, siswa diberi penjelasan "Ujian terkunci" lebih dulu lalu diarahkan ke token cadangan, bukan langsung dilempar ke layar terkunci tanpa penjelasan. Heartbeat yang sedang sibuk diulang 2 dtk kemudian agar peringatan tidak tertunda sampai heartbeat berikutnya. **Belum masuk APK** — perlu build v10. |
| Data dummy produksi | Data kelas/jurusan/siswa/guru lama dikosongkan (backup dulu), lalu diinjeksi data testing: **6 jurusan × 4 kelas × 10 siswa = 240 siswa, 24 akun guru (1 per kelas)**, password semua akun **`123456`**; owner `pemilik.ujianku` dipertahankan. SQL: `ujianku-backups\seed-dummy-jurusan-kelas-siswa-guru-2026-12-07T22-15-06-093Z.sql`; backup sebelum reset: `ujianku-backups\ujianku-produksi-sebelum-dummy-20261208-051434.sql`. |
| Uji & deploy | Typecheck 4 workspace; smoke (termasuk cakupan guru baru), logic, envelope, UI 9 halaman 360/1024px, bundel Metro Android lulus; deploy Worker **`2d98cce0-a39f-4b5b-8c04-0df1a5820b8f`** + web baru; verifikasi produksi: login owner/guru/siswa, guru melihat ujian kelasnya, guru lain tidak, patch ditolak 403, data dummy 6/24/240/24. |

---

## 5. Antrean berikutnya

1. **Build APK v10** (saat diminta pemilik) untuk membawa perbaikan U12; setelah itu uji ulang **U12** + regresi **U4/U5/U7**.
2. **U10** (emulator) saat PC pemilik sudah kuat.
3. Sebelum ujian nyata: ganti data dummy dengan data sekolah nyata (atau minta pemilik), buat ujian, cetak kartu token, geladi.
4. Pantau kuota D1/Workers setelah ujian nyata pertama (heartbeat 90 dtk, monitor agregat).
5. Setelah v10 dinyatakan aman: jadikan APK final; APK lama boleh dihapus setelah tidak dibutuhkan.

**Aturan pemakaian:** item yang butuh keputusan pemilik ditanyakan dulu; butir uji HP hanya bisa
dicentang manusia yang memegang HP fisik.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan)

1. Papan pengumuman pengawas (pesan massal ke siswa yang sedang ujian).
2. Mode latihan (ujian tanpa token & audit) untuk guru mencoba alur.
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi pengerjaan).
5. Multi-sekolah (butuh `sekolah_id` di semua tabel).
6. Deteksi halaman konfirmasi Microsoft Forms yang lebih kaya.
7. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
8. OTA update JS APK (saat ini APK-only).
