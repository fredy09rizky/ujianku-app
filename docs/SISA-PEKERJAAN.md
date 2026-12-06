# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — satu-satunya antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 7 Desember 2026** (refactor UI/UX, audit backend/DB/dokumen, akun guru, token otomatis, APK v9).

---

## 0. Status singkat per 7 Desember 2026

| Hal | Kondisi nyata |
|---|---|
| Kode | Bersih dari TODO/`any`/placeholder; typecheck 4 workspace lulus; `test:smoke`, `test:logic`, `test:envelope`, `test:ui` lulus (9 halaman, 360px & 1024px). |
| Kontrak | `ujian.durasi_menit` dihapus (deadline = jadwal tutup); `UjianSiswa.fase` + `token_siap`; monitor memakai `backup_token_terpakai`; role guru/`admin_kelas`; settings 1–3; error code `AKUN_SEDANG_UJIAN`, `PASSWORD_LAMA_SALAH`. |
| Migrasi | `0007_roles_and_window.sql` (status admin, `admin_kelas`, buang kolom durasi) + `0008_single_owner.sql`. **0007 wajib dijalankan setelah data bisnis dikosongkan** (PANDUAN §5.5a). |
| Data lokal | Sudah dimigrasi + owner lokal; data uji smoke ada (boleh dihapus kapan saja). |
| Produksi | **Ter-deploy 7 Des 2026**: Worker versi **`1047ab58-322e-4942-8ed1-3ce540133525`**; database produksi dikosongkan + migrasi `0007`/`0008` + owner baru `pemilik.ujianku`; 0 ujian/siswa, pengaturan bawaan (3/3). `/health`, login owner, dashboard, settings, dan halaman web terverifikasi. |
| APK | **`ujianku-v9-arm.apk`** = build EAS `ac927439-56f3-427a-8e46-2408169aa7c5`, versionCode **9**, commit `7c7d9c0`, **58.802.229 byte**, SHA-256 `95F131DFADD112ACE04FC120150F1D8672CD37E70B1FC8633C4D70D336690E0E`, sertifikat `6490A63A…74B4`, 2 ABI (arm64-v8a/armeabi-v7a). Terverifikasi: izin CAMERA + ACCESS_NOTIFICATION_POLICY (tanpa RECORD_AUDIO), `resources.arsc` memuat hash tanda tangan, dex memuat `setVolumeKeysBlocked`/`startDndSilence`/`openDndAccessSettings` + `ExpoCamera`. **Belum diuji HP fisik** → lihat §1. |
| Kuota build | Desember: **9 build terpakai** (v1–v9); sisa ±6. Cek `eas build:list` bila ragu. |
| Blocker | Verifikasi APK v9 dan seluruh butir U1–U21 butuh HP fisik (manusia). U10 (emulator) masih ditunda karena PC pemilik belum kuat. |

---

## 1. Uji HP fisik APK v9 (wajib sebelum ujian nyata)

APK v9 mengubah native (blokir tombol volume + izin Jangan Ganggu) dan UI/UX besar, jadi seluruh butir
perlu diuji ulang di HP fisik Android 10+.

| # | Yang harus diuji | Status v9 |
|---|---|---|
| U1 | Dialog sematan muncul, konfirmasi, HP terkunci di aplikasi | ⬜ belum |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | ⬜ belum |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | ⬜ belum |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | ⬜ belum |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | ⬜ belum |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | ⬜ belum |
| U7 | Split-screen setelah "Saya Siap" → form tertutup + sesi langsung TERKUNCI; split sebelum "Saya Siap" → claim ditolak | ⬜ belum |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | ⬜ belum |
| U9 | Token → preflight → "Saya Siap" → layar ujian, form termuat | ⬜ belum |
| U10 | Emulator ditolak, HP asli lolos | ⏸ ditunda (PC belum kuat emulator) |
| U11 | APK di-unpack/resign → preflight menolak | ⬜ belum |
| U12 | Aplikasi mengambang/PiP → form tertutup; >10 dtk = 1 pelanggaran; 3× → TERKUNCI | ⬜ belum |
| U13 | Tombol Selesai saat layar tidak aman ditolak; waktu habis tetap selesai otomatis | ⬜ belum |
| U14 | Pemeriksaan perangkat kedaluwarsa (>10 menit) → diperiksa ulang otomatis, tombol bisa ditekan lagi | ⬜ belum |
| U15 | HP tanpa sematan layar / siswa menolak: ujian tetap jalan, deteksi split/floating tetap aktif | ⬜ belum |
| U16 | Panggilan masuk tidak dihitung keluar paksa dan sesi tidak terkunci | ⬜ belum |
| U17 | Volume otomatis turun saat ujian dan pulih setelah selesai (termasuk setelah aplikasi dibuka lagi) | ⬜ belum |
| U18 | **Tombol volume diblokir**: naik/turun/bisukan tidak mengubah volume, panel tidak muncul, tidak memicu deteksi mengambang | ⬜ belum |
| U19 | **Panggilan senyap (DND)**: dengan izin Jangan Ganggu, panggilan/notifikasi tidak berdering/bergetar selama ujian; filter dipulihkan setelah selesai. Tanpa izin: perilaku v8, ujian tetap jalan | ⬜ belum |
| U20 | **Scan QR token**: QR kartu cetak memindai → 6 kotak terisi; QR asing → pesan jelas; izin kamera ditolak → panduan | ⬜ belum |
| U21 | **Badge "Ujian kelasmu"**: cek satu ujian pada fase Belum dimulai/Berlangsung (token belum siap & siap)/Berakhir/Selesai; tombol aksi sesuai | ⬜ belum |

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
| 3 | **Akun guru** hanya kelas yang ditugaskan, hanya ujian buatannya, tanpa Pengaturan/Akun; pemilik tunggal. |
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

## 5. Antrean berikutnya

1. **Uji HP v9**: U18, U19, U20, U16, U21 lalu regresi cepat U1/U2/U4/U5/U7/U12. Catat hasil di §1.
2. **U10** (emulator) saat PC pemilik sudah kuat.
3. Sebelum ujian nyata: isi data sekolah, buat akun guru + tugaskan kelas, cetak kartu token, geladi.
4. Pantau kuota D1/Workers setelah ujian nyata pertama (heartbeat 90 dtk, monitor agregat).
5. Setelah v9 dinyatakan aman: jadikan APK final; v7/v8 boleh dihapus setelah tidak dibutuhkan.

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
