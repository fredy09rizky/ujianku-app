# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — satu-satunya antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 8 Desember 2026** (deteksi perangkat APK v11: skor risiko server + sinyal native; build v11 & uji HP/VM belum dilakukan).

---

## 0. Status singkat per 8 Desember 2026

| Hal | Kondisi nyata |
|---|---|
| Kode | Setelah audit 8 Des: bersih dari TODO/`any`/placeholder; typecheck 4 workspace lulus; `test:smoke` (termasuk dashboard guru, resume, geser deadline, cakupan guru multi-kelas), `test:logic`, `test:envelope`, `test:ui` (9 halaman 360px & 1024px) lulus. **8 Des (lanjutan):** deteksi perangkat APK v11 — APK mengirim sinyal mentah tri-state, server `scoring.ts` menghitung skor per keluarga; mode Pengaturan Longgar/Seimbang/Ketat; event `PERANGKAT_MENCURIGAKAN`; `REQUIRE_SECURE_ENV` + `<queries>`; typecheck 4 workspace, `test:logic`, `test:envelope`, `test:smoke` (termasuk 3 kasus APK v11), dan `test:ui` 360/1024px lulus. **9 Des:** server **mewajibkan `signals`** — APK lama tanpa sinyal ditolak 409, tidak ada lagi jalur boolean lama; smoke diperbarui + kasus "APK lama ditolak", semua tes lulus. **9 Des (lanjutan):** uji Virtual Master menunjukkan skor 19 hanya ditandai (mode KETAT, ambang blok 40) dan detail tidak terlihat di UI; diperbaiki — aturan kernel vs Android (bobot 40/12), detail `{skor, flags}` kini dikirim ke Monitor/Aktivitas dengan label Indonesia; retest masih lolos karena container tidak mengirim kernel, maka ditambah **hard-block triplet** (fingerprint tidak konsisten + desync + accel hilang, di luar Longgar), smoke case khusus, `test:logic` (3 kasus container/kernel), `test:smoke`, dan `test:ui` lulus. **Build APK v11 EAS `3bb2fe00-c9f9-4ef5-81d5-4eb67768a4b6` FINISHED (versionCode 11, commit `75f9dfc`); artefak sudah diunduh & diverifikasi strukturnya; U22–U25 belum diuji.** **9 Des (retest):** Virtual Master **diblokir** setelah hard-block triplet (preflight menampilkan pesan emulator/VM; baterai <10% juga memblokir, sesuai desain); U24 lain & U22/U23/U25 belum diuji. |
| Kontrak | `ujian.durasi_menit` dihapus (deadline = jadwal tutup); `UjianSiswa.fase` + `token_siap`; monitor memakai `backup_token_terpakai`; role guru/`admin_kelas`; settings 1–3; error code `AKUN_SEDANG_UJIAN`, `PASSWORD_LAMA_SALAH`. Sejak 8 Des: guru melihat/memantau ujian kelasnya tetapi **data siswa dibatasi kelasnya**; hanya pembuat/pemilik boleh mengubah/menghapus/generate token; perubahan jadwal menggeser `ends_at` sesi aktif. Tidak ada endpoint/event/error code yang diganti namanya. |
| Migrasi | `0007_roles_and_window.sql` (status admin, `admin_kelas`, buang kolom durasi) + `0008_single_owner.sql` + `0009_remove_legacy_device_switches.sql` (hapus baris `strict_ca_block`/`strict_root_block`; sudah ter-apply lokal & remote 9 Des). **0007 wajib dijalankan setelah data bisnis dikosongkan** (PANDUAN §5.5a). |
| Data lokal | Sudah dimigrasi + owner lokal; berisi data dummy (6 jurusan/24 kelas/240 siswa/24 guru) untuk uji. |
| Produksi | **Ter-deploy 9 Des 2026 (hard-block container + detail risiko)**: Worker versi **`63157834-00c3-4a72-bce8-5a1b036d0353`** dari commit `208c8f9` (sebelumnya `456d325a`/`922b739`, `d47fd390`/`ec39309`, `cb585e22`/`7a638fb`). Verifikasi produksi: `/health` OK (`environment: production`), bundle admin memuat label detail perangkat, migrasi `0009` ter-apply, `settings` produksi 7 key (tanpa `strict_*`). Database produksi tetap berisi **data dummy testing**: 6 jurusan, 24 kelas, 240 siswa, 24 akun guru (1 guru per kelas); **password semua siswa & guru `123456`**. 1 akun OWNER `pemilik.ujianku`. 0 ujian/sesi/token. |
| APK | **APK v11** = build EAS **`3bb2fe00-c9f9-4ef5-81d5-4eb67768a4b6`** (profil `preview`, versionCode **11**, commit `75f9dfc`, **FINISHED**). Artefak `ujianku-v11-arm.apk` sudah diunduh: **58.809.449 byte**, SHA-256 **`E375B262C2E74F660CCF62C5447739E1CDF97AACF19B49899BEFC52A5837C385`**; ZIP sehat, 2 ABI, `resources.arsc` memuat nama resource + hash sertifikat `6490A63A…74B4`; verifikasi sertifikat dengan `apksigner` menyusul di mesin ber-JDK. **APK v10/v9 TIDAK didukung lagi oleh server sejak 9 Des 2026** (preflight tanpa `signals` ditolak). Riwayat v10: build `6c594ab8`, versionCode 10, 58.786.281 byte, SHA-256 `29BD2180…60A126`. |
| Kuota build | Desember: **11 build terpakai** (v1–v11; v11 FINISHED); sisa ±4 dari 15. Cek `eas build:list` sebelum build berikutnya. |
| Blocker | APK v10 & v9 **tidak didukung server lagi** (harus pakai APK v11+). Sisa: **retest Virtual Master setelah deploy** (preflight baru harus BLOCK, bukan hanya ditandai), uji **U22–U25** di HP fisik + emulator/VM, **U10** (emulator) ditunda, dan regresi U4/U5/U7/U12/U16–U19 di v11 belum dicatat. |

---

## 1. Uji HP fisik APK v9 (hasil 8 Desember 2026)

APK v9 sudah diuji pemilik di HP fisik Android 10+. Hasil: **U1–U9 aman, U10 ditunda, U11–U21 aman**,
dengan satu catatan U12. Pada **APK v10**, pemilik menguji ulang **U12 dan menyatakan aman (8 Des 2026)**;
regresi U4/U5/U7/U16–U19 di v10 tetap dicatat di §5.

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
| U12 | Aplikasi mengambang/PiP → form tertutup; >10 dtk = 1 pelanggaran; 3× → TERKUNCI | ✅ **lulus (APK v10, 8 Des 2026)**: setiap kenaikan `exit_forced_count` memunculkan popup (termasuk jalur FLOATING); bila strike itu mengunci, siswa diberi penjelasan "Ujian terkunci" lebih dulu lalu diarahkan ke token cadangan. |
| U13 | Tombol Selesai saat layar tidak aman ditolak; waktu habis tetap selesai otomatis | ✅ lulus (8 Des) |
| U14 | Pemeriksaan perangkat kedaluwarsa (>10 menit) → diperiksa ulang otomatis, tombol bisa ditekan lagi | ✅ lulus (8 Des) |
| U15 | HP tanpa sematan layar / siswa menolak: ujian tetap jalan, deteksi split/floating tetap aktif | ✅ lulus (8 Des) |
| U16 | Panggilan masuk tidak dihitung keluar paksa dan sesi tidak terkunci | ✅ lulus (8 Des) |
| U17 | Volume otomatis turun saat ujian dan pulih setelah selesai (termasuk setelah aplikasi dibuka lagi) | ✅ lulus (8 Des) |
| U18 | **Tombol volume diblokir**: naik/turun/bisukan tidak mengubah volume, panel tidak muncul, tidak memicu deteksi mengambang | ✅ lulus (8 Des) |
| U19 | **Panggilan senyap (DND)**: dengan izin Jangan Ganggu, panggilan/notifikasi tidak berdering/bergetar selama ujian; filter dipulihkan setelah selesai. Tanpa izin: perilaku v8, ujian tetap jalan | ✅ lulus (8 Des) |
| U20 | **Scan QR token**: QR kartu cetak memindai → 6 kotak terisi; QR asing → pesan jelas; izin kamera ditolak → panduan | ✅ lulus (8 Des) |
| U21 | **Badge "Ujian kelasmu"**: cek satu ujian pada fase Belum dimulai/Berlangsung (token belum siap & siap)/Berakhir/Selesai; tombol aksi sesuai | ✅ lulus (8 Des) |
| U22 | **APK v11 — sinyal perangkat**: HP asli normal → preflight lolos, tanpa pesan mencurigakan, event perangkat tidak ada; waktu pemeriksaan ±4 dtk (probe sensor) | ⏳ belum diuji (butuh APK v11) |
| U23 | **APK v11 — emulator**: AVD/BlueStacks ditolak; event `EMULATOR_BLOKIR` memuat skor/flags; HP asli tetap lolos | ⏳ belum diuji |
| U24 | **APK v11 — virtual Android/cloner**: VMOS Pro, VPhoneOS, Virtual Master, Parallel Space (satu per satu bila tersedia) → ditolak atau minimal `PERANGKAT_MENCURIGAKAN` sesuai mode; catat hasil per alat untuk setel bobot | ⚠️ **Virtual Master: ✅ diblokir (9 Des)** setelah hard-block triplet (pesan emulator/VM muncul, tidak bisa lanjut); baterai <10% juga memblokir sesuai desain. VMOS Pro/VPhoneOS/Parallel Space belum diuji |
| U25 | **APK v11 — aksesibilitas & mode**: auto-clicker aksesibilitas hanya ditandai; TalkBack tidak diblokir; mode Longgar/Seimbang/Ketat mengubah keputusan sesuai tabel | ⏳ belum diuji |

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
| — | `worker/migrations` | `idx_token_ujian` redundan (sudah tercakup prefix `idx_token_ujian_siswa`); `admin.status` tanpa CHECK; `sesi_ujian.created_at` write-only; komentar TTL 60 menit di 0003 usang. | R | ✅ diterima (8 Des): perbaikan butuh rebuild tabel/migrasi baru; migrasi ter-apply tidak diedit |
| — | `worker/migrations/0005,0007` | `ALTER TABLE ADD COLUMN` / rebuild tabel tidak idempotent bila file dijalankan ulang. | S | ✅ dokumentasi 8 Des (migrasi ter-apply tidak diedit) |
| — | `index.ts` cron purge | Anggaran dibatasi 30 subrequest/minggu (20 event + 9 attempt + 1 preflight) → kapasitas ±14.500 baris lama/minggu; cukup untuk 1 sekolah, dipantau setelah ujian nyata. | S | ✅ diterima + dipantau |
| — | aktivasi ujian | Pembuatan token massal (240–300 siswa) memakai HMAC + AES per siswa dalam satu request; belum diukur CPU-nya di produksi. | R | kandidat ukur saat ujian nyata |
| — | deteksi perangkat v11 | Sinyal berasal dari klien (tanpa attestation); VMOS/Magisk DenyList/cloud phone bisa lolos. | S | ✅ diterima (8 Des), tertulis PLAN 9.3/17 |
| — | deteksi perangkat v11 | Paket VM/root yang di-rename tidak terlihat (`<queries>` eksplisit, tanpa `QUERY_ALL_PACKAGES`); path cloner bisa disimulasikan VirtualApp modern. | S | ✅ diterima; skor + korelasi, bukan hard-block tunggal |
| — | deteksi perangkat v11 | `device_check_mode` menggantikan `strict_root_block`/`strict_ca_block`; kedua key lama **dihapus total** dari tipe/API/UI dan baris DB-nya dibersihkan lewat migrasi `0009` (9 Des). | R | ✅ selesai, DECISIONS 9 Des |
| — | deteksi perangkat v11 | Uji Virtual Master 9 Des: skor 19 (`fingerprint_incoherent`, `feature_sensor_desync`, `missing_accel`) hanya **ditandai** karena mode KETAT ambang blok 40 dan aturan kernel lama tidak mencakup Android 9 + kernel `android15`; detail tidak tampil di Monitor. Retest setelah perbaikan kernel masih lolos karena container **tidak mengirim `kernel_version`** (skor tetap 19). | S | ✅ diperbaiki 9 Des: kernel mismatch bobot 40/12 + **hard-block triplet** (fingerprint tidak konsisten + desync + accel hilang, di luar Longgar); detail `{skor, flags}` tampil di Monitor/Aktivitas; **retest Virtual Master setelah deploy** (harus BLOCK) |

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

## 4b. Sudah dikerjakan 8 Desember 2026 (sesi audit menyeluruh)

| Area | Hasil |
|---|---|
| Audit | Dua subagent read-only: (a) backend/D1/shared/scripts + drift dokumen + dead code, (b) UI/UX admin & APK memakai skill nuansa + dead code. Temuan diperiksa manual lalu diperbaiki; yang butuh keputusan pemilik ditanyakan (jadwal vs deadline, cakupan data guru) dan dijawab. |
| Backend (P0/P1) | Dashboard guru 500 diperbaiki (alias `u`); deadline sesi aktif ikut bergeser saat `window_end` diubah; expiry massal jadi CAS + `RETURNING id` (event hanya untuk baris berubah); login burst tidak lagi menandatangani sid tak persisten; race waktu tambahan & token cadangan ditutup; cakupan data siswa guru dibatasi kelasnya di monitor/kartu token/ekspor/berita acara/feed event/aksi per siswa; `tokens/generate` hanya pembuat/OWNER; cron purge dibatasi 30 subrequest; N+1 daftar akun guru dihapus; audit `ADMIN_ACTION` untuk settings/akun guru/import; label event jadi bahasa Indonesia awam (event type tetap); dead export dihapus; `.tmp` bundel tes tidak lagi ditulis ke repo; skrip backup/restore tidak mewajibkan `credentials.json` (keystore EAS remote). |
| DB | Tidak ada migrasi baru (perubahan perilaku memakai skema yang ada). Temuan skema yang butuh rebuild tabel dicatat sebagai diterima (§2). |
| Admin web | Copy izin kamera QR di APK diseragamkan dengan PLAN 18.1; impor CSV tersedia untuk guru (server sudah membatasi kelas); empty vs filter Siswa; retry metadata Aktivitas; `noValidate` + validasi inline + fokus field yang benar; satu jalur aktivasi/batal (Select status di form dihapus); `aria-invalid`/`aria-describedby`, fokus segmented, backdrop modal, live region; skala tipografi/radius/kontrol/spasi via komponen; token `on-primary`/`overlay`/`focus-ring`; toast maks 3; reduced motion; input 16px <768px; kolom angka rata kanan; paginasi/loading/error diberi tombol kembali; grup sidebar desktop; `qrcode` dimuat dinamis (chunk terpisah); `expo-linear-gradient` dihapus; dead code dibersihkan. **Pencarian token** di halaman Kartu Token (nama/username/kelas/token, filter lokal; cetak mengikuti hasil pencarian) + uji `test:ui`. **Virtualisasi lembar cetak**: 30 halaman + QR hanya dipasang saat tombol Cetak ditekan, encoding QR per batch dengan jeda frame (progress tetap terlihat), lembar dilepas lagi setelah `afterprint` (timer pengaman 60 dtk). |
| APK | Copy pemindai QR persis PLAN 18.1; popup konfirmasi ditutup sebelum toast error finish; pesan WebView Indonesia (tanpa detail native); ringkasan `submitted` dari state (bukan `"0"`); label field 12px sentence case; token warna baru; spacing panel S6 ke ritme 4px; aksesibilitas toast/banner; dead export dihapus; versionCode dinaikkan ke **10** (APK v10 menyusul di §5). |
| Uji | `typecheck` 4 workspace lulus; `test:logic`, `test:envelope` lulus; `test:smoke` lulus dengan skenario baru: dashboard guru 200, resume setelah HP mati (PLAN 8.1), geser `ends_at` saat jadwal diubah, guru tidak bisa generate token ujian orang lain, ujian multi-kelas guru hanya melihat kelasnya, logout admin memutus sesi. `test:ui` lulus: login + 9 halaman + monitor + kartu token + modal, kini **360px dan 1024px untuk semua 9 halaman**. |
| Dokumen | `PANDUAN-DEPLOY.md` ditulis ulang: urut, folder kerja jelas per langkah, dua alur (web vs APK) di depan, lampiran untuk backup/reset/keystore, troubleshooting lengkap. `PLAN` (keystore EAS, token baru, durasi), `README` (batas 1–3, prasyarat tes), `AGENTS` tidak berubah, `DECISIONS` +4 entri. |
| Push & deploy | Commit **`4040606`** di-push ke `origin/master` (GitHub `fredy09rizky/ujianku-app`). `npm run deploy:worker` → Worker versi **`a7d33834-fccb-4d0c-94fc-362af34c9c31`**; verifikasi produksi: `/health` ok, HTML SPA baru termuat, CSP + `X-Frame-Options: DENY`, endpoint admin tanpa token → 401, SPA fallback `/monitor` → 200. Setelah pencarian token: commit **`e1e5494`** di-push + deploy ulang → Worker **`69493ff1-f713-4c4e-b61c-bf8fc6f2f9d7`** (bundle `index-BridwnH9.js` termuat di produksi, aset 200, admin tanpa token 401). Setelah virtualisasi cetak: commit **`08c4671`** → Worker **`13edca25-7a76-4a3f-a696-b008086d19d8`** (bundle `index-KTGbvhxe.js` termuat, aset 200). |
| APK v10 | `eas build --platform android --profile preview` → build **`6c594ab8-aa15-4c2b-b6bc-58f275b94a6d`** (commit `4040606`, versionCode 10, selesai 06.39 WIB). Artefak `ujianku-v10-arm.apk` 58.786.281 byte, SHA-256 `29BD2180…60A126`; verifikasi: ZIP sehat, 2 ABI, `resources.arsc` memuat nama resource + hash tanda tangan, sertifikat v2 `64:90:A6:3A:…:74:B4` cocok EAS. **U12 sudah diuji pemilik di HP fisik: aman (8 Des).** |

---

## 5. Antrean berikutnya

1. **Uji HP APK v11** (APK v10/v9 tidak didukung server lagi): artefak `ujianku-v11-arm.apk` sudah diunduh (SHA-256 `E375B262…C385`), tinggal verifikasi sertifikat + regresi **U4/U5/U7/U12/U16–U19** di v11.
1b. **Uji U22–U25** (deteksi perangkat baru): HP asli + emulator + VMOS/VPhoneOS/Virtual Master/Parallel Space + Talkback/auto-clicker. Setel bobot di `worker/src/lib/scoring.ts` berdasarkan hasil nyata. Catat hasil di §1.
2. **U10** (emulator) saat PC pemilik sudah kuat.
3. Sebelum ujian nyata: ganti data dummy dengan data sekolah nyata, ganti semua password dummy `123456`, buat ujian, cetak kartu token, geladi. Putuskan juga penggantian nama paket `id.smk.ujianku` (pemilik memilih **tetap** untuk v10/v11; ganti hanya sebelum rilis pertama ke siswa nyata karena memaksa uninstall).
4. Setelah deploy baru: pantau kuota D1/Workers + jalankan purge cron pertama; saat ujian nyata pertama, pastikan jalur expiry massal (`RETURNING`) berjalan di D1 produksi.
5. Setelah v11 dinyatakan aman: jadikan APK final; APK v9/v10 lama boleh dihapus setelah tidak dibutuhkan.
6. Kandidat kecil yang **sengaja ditunda** dari audit (butuh keputusan/risiko): menu "Lainnya" per baris tabel, indikator ikon baterai di S6, font timer mono semibold, filter di URL, cek versi aplikasi, zebra tabel. Jangan dikerjakan tanpa persetujuan. (Pencarian token dan virtualisasi lembar cetak QR sudah dikerjakan 8 Des.)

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
