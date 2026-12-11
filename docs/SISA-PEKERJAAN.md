# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — satu-satunya antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 12 Desember 2026 (pagi)** — APK v13 **FINISHED & terverifikasi**. Retest
> VMOS+ Android 7 dengan v13: **ditandai** (skor 30, `feature_sensor_desync` + `kernel_vintage_mismatch`,
> `PERANGKAT_MENCURIGAKAN`) tetapi masih **boleh masuk**; server kemudian menambah **hard-block kombinasi
> kernel vintage + sensor desync** (tanpa APK baru, sudah dideploy) → **retest wajib**. Hasil uji HP/VM
> belum boleh ditandai lulus sebelum ada hasil nyata.

---

## 0. Status singkat per 10 Desember 2026 (pagi)

| Hal | Kondisi nyata |
|---|---|
| Kode | Setelah audit 8 Des: bersih dari TODO/`any`/placeholder; typecheck 4 workspace lulus; `test:smoke` (termasuk dashboard guru, resume, geser deadline, cakupan guru multi-kelas), `test:logic`, `test:envelope`, `test:ui` (9 halaman 360px & 1024px) lulus. **8 Des (lanjutan):** deteksi perangkat APK v11 — APK mengirim sinyal mentah tri-state, server `scoring.ts` menghitung skor per keluarga; mode Pengaturan Longgar/Seimbang/Ketat; event `PERANGKAT_MENCURIGAKAN`; `REQUIRE_SECURE_ENV` + `<queries>`; typecheck 4 workspace, `test:logic`, `test:envelope`, `test:smoke` (termasuk 3 kasus APK v11), dan `test:ui` 360/1024px lulus. **9 Des:** server **mewajibkan `signals`** — APK lama tanpa sinyal ditolak 409, tidak ada lagi jalur boolean lama; smoke diperbarui + kasus "APK lama ditolak", semua tes lulus. **9 Des (lanjutan):** uji Virtual Master menunjukkan skor 19 hanya ditandai (mode KETAT, ambang blok 40) dan detail tidak terlihat di UI; diperbaiki — aturan kernel vs Android (bobot 40/12), detail `{skor, flags}` kini dikirim ke Monitor/Aktivitas dengan label Indonesia; retest masih lolos karena container tidak mengirim kernel, maka ditambah **hard-block triplet** (fingerprint tidak konsisten + desync + accel hilang, di luar Longgar), smoke case khusus, `test:logic` (3 kasus container/kernel), `test:smoke`, dan `test:ui` lulus. **Build APK v11 EAS `3bb2fe00-c9f9-4ef5-81d5-4eb67768a4b6` FINISHED (versionCode 11, commit `75f9dfc`); artefak sudah diunduh & diverifikasi strukturnya; U22–U25 belum diuji.** **9 Des (retest):** Virtual Master **diblokir** setelah hard-block triplet (preflight menampilkan pesan emulator/VM; baterai <10% juga memblokir, sesuai desain); U24 lain & U22/U23/U25 belum diuji. **9 Des (malam):** audit 2 subagent + perbaikan: **Monitor Catatan** kini ringkas + panel **Lihat detail** (semua kejadian/skor+alasan/perlu dicek, keyboard & 360px), scope kelas guru pada berita acara & dashboard ditutup, race repair token/claim & CAS pembatalan ujian, detail audit hapus siswa, `pw_hash` tidak lagi diambil tanpa perlu, copy CA Longgar jujur, APK tidak lagi memblokir emulator secara lokal (server yang memutus), a11y (status checklist, overlay offline, kontras heading), Aktivitas menampilkan detail Indonesia di kartu & tanpa tooltip native. Typecheck 4 workspace, `test:logic`, `test:envelope`, `test:smoke` (termasuk aturan satu-sesi-ujian), `test:ui` (termasuk panel Catatan + keyboard) lulus. **10 Des (pagi):** build APK v12 **FINISHED** (9 Des 23.07 WIB) dan artefaknya diverifikasi: SHA-256, sertifikat `6490A63A…74B4` cocok, 2 ABI, `resources.arsc` memuat nama resource + hash; uji HP v12 belum lengkap. **11 Des:** uji VMOS+ menemukan **Android 7.1.2 lolos** & Android 9 diblokir; APK v13 menambah sinyal properti sistem (`getprop`), `os.version`, `vm_prop_hits`, aturan server (hard-block spoof properti/VM props, flag kernel vintage/vendor fingerprint), nilai negatif perangkat jujur tidak menutupi bukti spoof, dan checklist preflight mengikuti keputusan server; typecheck, `test:logic` (4 kasus baru), `test:envelope`, `test:smoke` (3 kasus preflight v13), `test:ui` lulus. **12 Des:** APK v13 FINISHED & diverifikasi (artefak/SHA/sertifikat/ABI); retest VMOS+ Android 7 memakai v13 → **ditandai** (skor 30: `feature_sensor_desync` + `kernel_vintage_mismatch`) tetapi belum diblokir; server ditambah **hard-block kombinasi `kernel_vintage_mismatch` + salah satu `feature_sensor_desync`/`accel_constant`/`fingerprint_incoherent`** di luar LONGGAR (tanpa APK baru), logic-check +1 kasus +1 kasus HP Android 7 asli tidak diblokir, lalu dideploy. |
| Kontrak | `ujian.durasi_menit` dihapus (deadline = jadwal tutup); `UjianSiswa.fase` + `token_siap`; monitor memakai `backup_token_terpakai`; role guru/`admin_kelas`; settings 1–3; error code `AKUN_SEDANG_UJIAN`, `PASSWORD_LAMA_SALAH`. Sejak 8 Des: guru melihat/memantau ujian kelasnya tetapi **data siswa dibatasi kelasnya**; hanya pembuat/pemilik boleh mengubah/menghapus/generate token; perubahan jadwal menggeser `ends_at` sesi aktif. Sejak 9 Des (malam): **satu siswa hanya boleh punya satu sesi ujian aktif** (`claim` ujian lain → `SESIBERJALAN_DI_PERANGKAT_LAIN` 409, `bisa_claim=false` di profil); detail risiko perangkat dikirim **lengkap sampai 32 flag**; Monitor memakai panel detail Catatan. Tidak ada endpoint/event/error code yang diganti namanya. |
| Migrasi | `0007_roles_and_window.sql` (status admin, `admin_kelas`, buang kolom durasi) + `0008_single_owner.sql` + `0009_remove_legacy_device_switches.sql` (hapus baris `strict_ca_block`/`strict_root_block`; sudah ter-apply lokal & remote 9 Des). **0007 wajib dijalankan setelah data bisnis dikosongkan** (PANDUAN §5.5a). |
| Data lokal | Sudah dimigrasi + owner lokal; berisi data dummy (6 jurusan/24 kelas/240 siswa/24 guru) untuk uji. |
| Produksi | **Ter-deploy 11 Des 2026 (pagi)**: Worker versi **`53813aa2-466c-4bda-9fb1-8946da2d5f9d`** dari commit `fb326b8` (sebelumnya `9ec63072`/`ec0a539`, `63157834`/`208c8f9`, dst.). Verifikasi produksi: `/health` OK (`environment: production`, `server_time` UTC), `/admin/me` tanpa token 401, SPA `/` 200. Tidak ada migrasi baru. Database produksi tetap **data dummy testing**: 6 jurusan, 24 kelas, 240 siswa, 24 akun guru (password dummy `123456`), 1 OWNER `pemilik.ujianku`. |
| APK | **APK v13 = FINISHED & terverifikasi** — build EAS **`a04e97c2-ce2b-4ddf-8e02-e1c4eeaa06d7`** (profil `preview`, versionCode **13**, commit **`fb326b8`**, selesai **11 Des 2026 08.11 WIB**). Artefak `ujianku-v13-arm.apk` (root repo, git-ignored): **58.812.833 byte**, SHA-256 **`CDBCE3D14E654EDBD2B5E5B098A12A3270D29D6F52459F367FBC49EF5D2BABFB`**; ZIP **1312 entri**, 2 ABI (`arm64-v8a` + `armeabi-v7a`), `resources.arsc` memuat nama resource + hash, sertifikat v2 `64:90:A6:3A:…:74:B4` cocok EAS. **Retest VMOS+ Android 7: ditandai (skor 30) tetapi masih boleh masuk** → server hard-block kombinasi dideploy, retest menyusul. **APK v12 = FINISHED & terverifikasi** — build EAS **`a01fb216-1b75-4ab2-b93b-305cd4d8069d`** (profil `preview`, `appBuildVersion` **12**, version `1.0.0`, commit **`ec0a539`**, selesai **9 Des 2026 23.07 WIB**). Artefak diunduh sebagai `ujianku-v12-arm.apk` (root repo, git-ignored): **58.811.293 byte**, SHA-256 **`73A662E1F0E0BAB9761F32519C2D74B9BD879F9B6142E20B27E084FBA822A7DA`**; ZIP 1312 entri, 2 ABI (`arm64-v8a` + `armeabi-v7a`), `resources.arsc` memuat nama resource `ujianku_expected_apk_signature_sha256` **dan** nilai hash; sertifikat v2 diekstrak dari APK Signing Block = `64:90:A6:3A:58:E7:E2:71:BB:8A:EA:CF:BC:AC:69:E1:8D:10:3A:59:A2:30:79:1D:19:BB:89:2B:D7:EE:74:B4` (**sama** dengan hash tertanam/EAS). **Uji HP v12 belum dilakukan.** Riwayat: APK v11 build `3bb2fe00`, versionCode 11, 58.809.449 byte, SHA-256 `E375B262…C385`; v10 build `6c594ab8`, 58.786.281 byte, SHA-256 `29BD2180…60A126`. **APK v10/v9 TIDAK didukung server sejak 9 Des 2026** (preflight tanpa `signals` ditolak). |
| Kuota build | Desember: **13 build terpakai** (v1–v13; v13 FINISHED); sisa **±2** dari 15. Cek `eas build:list` sebelum build berikutnya. |
| Blocker | Tidak ada blocker kode. Sisa **uji manusia**: **retest VMOS+ Android 7/9 dengan APK v13 + server hard-block kombinasi** (Android 7 sebelumnya ditandai skor 30 tapi masih masuk), regresi U4/U5/U7/U12/U16–U19, **U22/U23/U25**, U24 lanjutan (VMOS Pro/VPhoneOS/Parallel Space), **U10** ditunda. APK v9/v10 tidak didukung server; v11–v13 kompatibel, v13 artefak uji terbaru. |

---

## 1. Uji HP fisik (riwayat v9–v12; target berikutnya **APK v13**)

APK v9 sudah diuji pemilik di HP fisik Android 10+. Hasil: **U1–U9 aman, U10 ditunda, U11–U21 aman**,
dengan satu catatan U12. Pada **APK v10**, pemilik menguji ulang **U12 dan menyatakan aman (8 Des 2026)**.
**APK v11 belum menjalani regresi penuh** dan **APK v12 belum diuji sama sekali** — build v12 **FINISHED
9 Des 2026 23.07 WIB** dan artefaknya sudah diverifikasi struktur/sertifikat, tetapi itu bukan uji HP.
Jangan menandai item mana pun "lulus v11/v12" tanpa uji di HP fisik.

### 1a. Instruksi uji APK v12 (untuk pemilik)

> Prasyarat: APK v12 sudah **FINISHED** dan diunduh (`ujianku-v12-arm.apk`), HP Android 10+ tanpa root,
> akun siswa + satu ujian AKTIF yang punya token, dan pemilik sudah login di AdminUjian (produksi).
> Jangan lanjut bila build masih antre/gagal.

**A. Regresi wajib (perkiraan 20–30 menit)**

1. **U4/U5 (keluar paksa + kunci):** masuk ujian (token → preflight → "Saya Siap"). Tekan Home
   >5 detik lalu kembali → popup "Keluar paksa tercatat" dengan angka bertambah. Ulangi sampai batas
   (Pengaturan: 3) → layar "Ujian terkunci"; minta token cadangan dari monitor guru, masukkan → bisa
   lanjut dan counter kembali 0.
2. **U7 (split-screen):** setelah "Saya Siap", buka split-screen → form tertutup dan monitor
   menampilkan sesi TERKUNCI. Ulangi split **sebelum** "Saya Siap" → claim ditolak.
3. **U12 (popup setiap strike, termasuk aplikasi mengambang):** buka aplikasi mengambang/PiP di atas
   ujian; setelah ±10 detik kembali → popup peringatan muncul (bukan hanya badge di monitor). Bila
   strike itu mengunci, siswa melihat penjelasan "Ujian terkunci" dulu, baru diarahkan ke token cadangan.
4. **U16 (panggilan):** kirim panggilan/WhatsApp masuk saat ujian → tidak dihitung keluar paksa dan
   sesi tidak terkunci; kembali ke aplikasi tidak menambah strike.
5. **U17/U18 (suara + tombol volume):** volume turun saat ujian dan pulih setelah selesai (juga setelah
   aplikasi dibuka ulang); tombol naik/turun/bisukan **tidak** memunculkan panel dan tidak mengubah volume.
6. **U19 (Jangan Ganggu):** beri izin DND di layar pemeriksaan; panggilan/notifikasi tidak berdering/
   bergetar; setelah selesai setelan DND kembali seperti semula. Tanpa izin: ujian tetap jalan.
7. **Baru — satu ujian per siswa:** saat sesi ujian masih BERJALAN, buka ujian lain di daftar → tombol
   mulai tidak aktif; bila dipaksakan lewat API/klik, pesan "masih punya ujian lain yang sedang berjalan".
8. **Baru — preflight tidak lagi memblokir lokal:** di perangkat yang heuristiknya "aneh" tetapi server
   mode Longgar/Seimbang mengizinkan, layar pemeriksaan menampilkan status **perhatian** (bukan gagal)
   dan tombol lanjut tetap mengikuti keputusan server. Jangan uji ini di emulator (lihat U10/U23).

**B. U22–U25 (deteksi perangkat; catat hasil per alat)**

- **U22 HP asli:** preflight lolos tanpa pesan mencurigakan; waktu pemeriksaan ±4 detik (probe sensor);
  di Monitor tidak ada `Risiko perangkat`. Buka Monitor → Catatan baris biasa "-".
- **U23 emulator:** AVD/BlueStacks → ditolak dengan pesan emulator; Monitor/Aktivitas memuat
  `skor` + alasan. (Dijadwalkan terpisah; U10 masih ditunda karena PC pemilik.)
- **U24 virtual Android/cloner** (uji satu per satu, catat: nama alat, lolos/ditolak, skor+flags):
  - **VMOS Pro**: pasang APK di dalam VMOS → preflight harus **ditolak** atau minimal muncul peringatan
    "hasil pemeriksaan perangkat tidak wajar" sesuai mode. Catat skor/flags di Monitor.
  - **VPhoneOS**: sama seperti VMOS Pro.
  - **Virtual Master**: **sudah diblokir 9 Des** (hard-block triplet); cukup retest singkat: preflight
    harus menolak, bukan sekadar menandai.
  - **Parallel Space** (cloner): preflight harus menolak atau menandai; cek `Risiko perangkat` di Monitor.
- **U25 aksesibilitas & mode:** aktifkan TalkBack → tidak diblokir (hanya status "perhatian" bila ada
  sinyal); aktifkan auto-clicker berbasis aksesibilitas → hanya ditandai, tidak diblokir. Uji juga
  pengaruh mode Pengaturan (Longgar/Seimbang/Ketat) pada satu perangkat yang sama.

**C. Web admin yang perlu dicek mata (tanpa HP):**

1. Buka **Monitor** ujian yang punya siswa ber-flag → kolom Catatan menampilkan ringkasan; klik
   **Lihat detail** → panel berisi SEMUA kejadian, skor + seluruh alasan risiko, dan tanda perlu dicek;
   tekan **Esc** menutup dan fokus kembali ke tombol. Cek di laptop dan HP (360px).
2. Buka **Aktivitas** → kolom Detail membungkus teks (tidak terpotong), dan di HP detail perangkat
   tampil dalam bahasa Indonesia (bukan JSON mentah).


| # | Yang harus diuji | Status terakhir (v9/v10; v11–v12 belum diregresi penuh) |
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
| U24 | **APK v11+ — virtual Android/cloner**: VMOS Pro, VPhoneOS, Virtual Master, Parallel Space (satu per satu bila tersedia) → ditolak atau minimal `PERANGKAT_MENCURIGAKAN` sesuai mode; catat hasil per alat untuk setel bobot | ⚠️ **Virtual Master: ✅ diblokir (9 Des)**. **VMOS+ 11 Des: Android 9 ✅ diblokir** (`EMULATOR_BLOKIR` + `ROOT_BLOKIR`, skor 19). **Android 7.1.2: v12 LOLOS; v13 (retest 11/12 Des) DITANDAI** — `device_risk {skor:30, flags:[feature_sensor_desync, kernel_vintage_mismatch]}`, event `PERANGKAT_MENCURIGAKAN`, tetapi sesi masih bisa mulai → server menambah **hard-block kombinasi kernel vintage + sensor desync** (tanpa APK baru) dan sudah dideploy; **retest v13 + server baru wajib** (lihat §1b). Parallel Space: aplikasi UjianKu **tidak bisa di-clone** (hasil bagus, bukan masalah). VPhoneOS/VMOS Pro versi lain belum diuji |
| U25 | **APK v11+ — aksesibilitas & mode**: auto-clicker aksesibilitas hanya ditandai; TalkBack tidak diblokir; mode Longgar/Seimbang/Ketat mengubah keputusan sesuai tabel | ⏳ belum diuji (TalkBack di VMOS+ terlihat aktif; uji di HP fisik) |

**Catatan:** jangan menyatakan fitur native lulus dari typecheck atau Expo Go. U10/U12 butuh HP yang
mendukung split-screen/PiP; U19 butuh izin Jangan Ganggu benar-benar diberikan.

### Cara uji cepat U18/U19/U20

1. **U18**: masuk ujian, tekan Volume Naik/Turun/Bisukan → tidak ada panel volume, volume tidak berubah,
   monitor tidak mencatat aplikasi mengambang.
2. **U19**: di layar Pemeriksaan Perangkat tekan "Buka izin Jangan Ganggu" → beri izin; masuk ujian;
   kirim panggilan/WhatsApp → HP tidak berdering/bergetar; setelah "Selesai", cek pengaturan DND kembali
   seperti semula.
3. **U20**: cetak satu kartu token, buka layar token di APK, tekan "Scan QR token", arahkan kamera.

### 1b. Retest VMOS+ dengan APK v13 (wajib)

Latar: uji 10–11 Des 2026 di **VMOS+** menemukan Android 9 **diblokir** (root + sensor desync) tetapi
Android 7.1.2 **lolos** (Build disamarkan, root disembunyikan, sensor/baterai/WiFi dibagikan). APK v13
menambah sinyal properti sistem + `os.version`; retest 11/12 Des menunjukkan Android 7 **ditandai**
(skor 30: `feature_sensor_desync` + `kernel_vintage_mismatch`) tetapi belum diblokir, sehingga server
menambah **hard-block kombinasi kernel vintage + sensor desync** (tanpa APK baru). Langkah uji:

1. Pasang **APK v13** di **guest Android 7.1.2 VMOS+**, dengan server produksi terbaru. Buka token →
   preflight. **Harapan: DITOLAK** (`Tidak bisa memulai ujian`, pesan emulator/VM); bukan hanya
   peringatan. Catat pesan + skor/flags di Monitor.
2. Ulangi di **guest Android 9 VMOS+**. **Harapan**: tetap ditolak (root); baris **Perangkat asli**
   tidak lagi hijau — harus menunjukkan keputusan server (VM/root) agar tidak kontradiktif.
3. Uji **HP fisik asli** (bukan VM) di mode KETAT: preflight harus **lolos** (tidak ada false positive
   dari properti sistem). Jika HP asli ikut diblokir, laporkan merek/model/Android + pesan yang muncul.
4. Uji **parallel space/VPhoneOS/VMOS Pro lain** bila tersedia; catat hasil per alat.
5. Catat hasil (tanggal, alat, Android, lolos/ditolak, pesan, skor/flags) di tabel §1 U24 dan
   `DECISIONS.md`. Jangan menandai lulus sebelum ada hasil HP/VM nyata.

---

## 2. Temuan terbuka / batasan yang diterima

| # | Lokasi | Temuan | Tingkat | Status |
|---|---|---|---|---|
| — | `apps/mobile` + `worker/src/lib/scoring.ts` | **VMOS+ Android 7.1.2** menyamarkan `Build.*`, root, dan bahkan `getprop`-nya; sinyal v12 tidak melihat apa pun. Pada **v13** terdeteksi sebagian: `device_risk {skor:30, flags:[feature_sensor_desync, kernel_vintage_mismatch]}` + event `PERANGKAT_MENCURIGAKAN`, **tetapi masih boleh masuk** (ambang blok KETAT 40). | **P1** | ✅ v13 menutup sebagian; **12 Des** server menambah **hard-block kombinasi `kernel_vintage_mismatch` + `feature_sensor_desync`/`accel_constant`/`fingerprint_incoherent` di luar LONGGAR** (tanpa APK baru, sudah dideploy). **Retest §1b wajib** sebelum dinyatakan selesai. |
| — | `apps/mobile/app/preflight.tsx` | VMOS+ Android 9: baris **Perangkat asli** hijau (heuristik lokal) padahal server memblokir sebagai VM+root, sehingga siswa melihat dua pesan yang tampak kontradiktif. | P2 | ✅ diperbaiki di v13: baris checklist mengikuti `server.blokir` (device/root/CA/signature/window/battery/config); dua pesan tetap karena VM dan root memang dua fakta. |
| — | `apps/admin/src/pages/Monitor.tsx` + `worker/src/lib/monitor.ts` | Kolom **Catatan** desktop terpotong: hanya 2 badge + tooltip native, daftar "perlu dicek" tidak tampil, alasan risiko dipotong 10 oleh server. | P1 | ✅ **diperbaiki 9 Des**: ringkasan + panel **Lihat detail** (SEMUA kejadian/risiko/perlu dicek), keyboard/Esc/fokus, aman 360px; batas baca/tulis alasan dinaikkan ke 32; `test:ui` menambah asersi panel. |
| — | `worker/src/routes/admin/berita-acara.ts` | Query episode offline tanpa filter kelas → guru melihat baris "Offline panjang" milik kelas lain. | P2 | ✅ diperbaiki 9 Des: join `siswa` + filter `admin_kelas`. |
| — | `worker/src/routes/admin/auth.ts` (dashboard) | `sesi_aktif`/`anomali_24jam` guru hanya dibatasi cakupan ujian, bukan kelas. | P2 | ✅ diperbaiki 9 Des: join siswa + filter kelas (0 bila guru tanpa kelas). |
| — | `worker/src/routes/app.ts` (claim) | Race repair reservasi token dapat mengosongkan `used_at` milik claim paralel → sesi ada tetapi token BELUM. | P2 | ✅ diperbaiki 9 Des: repair hanya reservasi basi (>60 dtk) + `NOT EXISTS` sesi; pembersihan reservasi juga ber-`NOT EXISTS`. |
| — | `worker/src/routes/admin/exams.ts` (`cancelUjian`) | Tanpa CAS status (bisa menimpa SELESAI) dan tidak menulis event bila tak ada sesi aktif. | P2 | ✅ diperbaiki 9 Des: CAS status + `ADMIN_CANCEL` hanya baris berubah + `ADMIN_ACTION BATALKAN_UJIAN`. |
| — | `worker/src/routes/admin/master.ts`, `auth.ts` | Detail audit `HAPUS_SISWA` memakai key `username` padahal isinya nama; query akun/`/me` mengambil `pw_hash` tanpa perlu. | P2 | ✅ diperbaiki 9 Des. |
| — | `packages/shared/src/constants.ts`, `copy.ts`, `worker/src/routes/app.ts` | Mode Longgar: hint/copy CA menjanjikan "dicatat" padahal hanya peringatan (tidak ada event). | P2 | ✅ diperbaiki 9 Des: copy/hint jujur (`caWarning`); keputusan pemilik: **tidak dicatat** (cukup peringatan). |
| — | `apps/mobile/app/preflight.tsx` | APK memblokir emulator secara lokal (heuristik), sehingga mode Longgar tidak bisa meloloskannya — melanggar server-authoritative. | P1 | ✅ diperbaiki 9 Des: status hanya "perhatian", blokir berasal dari `server.blokir`; masuk APK v12. |
| — | `apps/mobile` aksesibilitas | Status checklist preflight tanpa label pembaca layar; overlay offline/grace tanpa `accessibilityRole="alert"`. | R | ✅ diperbaiki 9 Des; masuk APK v12. |
| — | `apps/admin` Aktivitas | Detail event terpotong + tooltip native di desktop; kartu HP menampilkan JSON mentah. | P1 | ✅ diperbaiki 9 Des: teks membungkus penuh; kartu memakai formatter Indonesia. |
| — | `apps/admin` Layout | Heading grup sidebar `text-text-3` (kontras 2,56:1) gagal WCAG AA. | P1 | ✅ diperbaiki 9 Des: `text-text-2` (7,73:1). |
| — | `apps/mobile` Toast/Badge/Banner + timer/scrim | Token teks dipakai sebagai latar toast (kontras aman), timer S6 24 regular vs PLAN 20 semibold, scrim putih hardcoded, spacing badge/banner di luar grid 4px. | R | Spacing diperbaiki 9 Des (Badge/Banner); timer/scrim **ditunda** (kandidat desain, lihat §5 butir 6). |
| — | `apps/mobile/src/lib/native` | Permukaan native `isVolumeKeysBlocked()`/event `onActivityEntersBackground` tidak dipakai JS. | R | ✅ diterima: dibiarkan (tidak mengubah Kotlin menjelang build tanpa uji); kandidat bersih-bersih. |
| — | `packages/shared` error codes | `EMULATOR_DITOLAK`/`CA_USER_DITOLAK`/`ROOT_DITOLAK` tidak pernah dikembalikan worker. | R | ✅ diterima sebagai kode cadangan (PLAN 6.1); jangan dihapus tanpa keputusan. |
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
| — | deteksi perangkat v11 | Uji Virtual Master 9 Des: skor 19 (`fingerprint_incoherent`, `feature_sensor_desync`, `missing_accel`) hanya **ditandai** karena mode KETAT ambang blok 40 dan aturan kernel lama tidak mencakup Android 9 + kernel `android15`; detail tidak tampil di Monitor. Retest setelah perbaikan kernel masih lolos karena container **tidak mengirim `kernel_version`** (skor tetap 19). | S | ✅ diperbaiki 9 Des: kernel mismatch bobot 40/12 + **hard-block triplet** (fingerprint tidak konsisten + desync + accel hilang, di luar Longgar); detail `{skor, flags}` tampil di Monitor/Aktivitas; **retest Virtual Master 9 Des: DIBLOKIR** (selesai). Sisa U24: VMOS Pro/VPhoneOS/Parallel Space belum diuji. |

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

### Keputusan pemilik 9 Desember 2026 (malam)

| # | Keputusan |
|---|---|
| 11 | **Sertifikat CA di mode Longgar**: cukup peringatan, **tidak dicatat** sebagai event (copy/hint diperbaiki agar jujur). |
| 12 | **Satu siswa satu sesi ujian**: claim ujian kedua saat sesi lain masih berjalan **diblokir** (`SESIBERJALAN_DI_PERANGKAT_LAIN`) dan tombol mulai di profil nonaktif. |
| 13 | Token warna **`surface-2` (#F4F4F5)** disahkan sebagai token turunan resmi (masuk PLAN 12.2/AGENTS). |
| 14 | Panel izin Jangan Ganggu tetap **inline & opsional/non-blocking**; PLAN 18.1 #12 diperbarui (tanpa tombol "Lewati"). |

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

## 4c. Sudah dikerjakan 9 Desember 2026 (malam — audit menyeluruh + perbaikan)

| Area | Hasil |
|---|---|
| Audit | Dua subagent read-only: (a) worker/D1/shared/migrasi/dokumen/dead code, (b) UI/UX admin & APK memakai skill nuansa + PLAN 12. Temuan diverifikasi manual terhadap kode; yang perlu keputusan pemilik ditanyakan (CA Longgar, satu sesi ujian, token `surface-2`, panel DND) dan dijawab. Tidak ditemukan P0 baru. |
| Backend/DB | Scope kelas guru ditutup pada episode offline berita acara dan hitungan dashboard; race repair reservasi token diperbaiki (basi + `NOT EXISTS`), pembersihan reservasi aman; `cancelUjian` memakai CAS status + audit `ADMIN_ACTION`; detail audit `HAPUS_SISWA` diperbaiki; `pw_hash` tidak diambil di query yang tidak perlu; detail risiko perangkat disimpan/dibaca sampai 32 alasan; **aturan satu sesi ujian per siswa** (`SESIBERJALAN_DI_PERANGKAT_LAIN`, `bisa_claim=false`); copy/hint CA Longgar jujur (keputusan: tidak dicatat). Tidak ada migrasi baru. |
| Admin web | **Monitor Catatan**: ringkasan tetap ringkas + tombol **Lihat detail** → panel semua kejadian/skor+alasan/perlu dicek (judul netral "Kejadian tercatat", status ikut tampil, bisa keyboard/Esc, fokus kembali, aman 360px). Aktivitas: detail membungkus penuh (tanpa `title` native) dan kartu HP memakai formatter Indonesia. Heading grup sidebar kini kontras AA. Dead ternary `isOwner` di Kelas dibersihkan. `test:ui` memverifikasi panel + keyboard + jumlah tombol. |
| APK | Preflight **tidak lagi memblokir emulator secara lokal** (status "perhatian", keputusan dari `server.blokir`) sesuai server-authoritative; status checklist diberi label pembaca layar; overlay offline/grace memakai `accessibilityRole="alert"`; spacing Badge/Banner kembali ke grid 4px. Tidak ada perubahan Kotlin. Perubahan berlaku setelah APK v12. |
| Uji | `typecheck` 4 workspace; `test:logic`; `test:envelope`; `test:smoke` (termasuk skenario "claim ujian kedua saat sesi lain berjalan ditolak" dan tokennya tetap BELUM); `test:ui` (termasuk panel Catatan: semua flag/risiko/perlu dicek, Escape, fokus, 360px). |
| Dokumen | PLAN 12.2 (`surface-2`), 18.1 #12 (panel inline), 10.3 (tidak ada TTL ciphertext terpisah), 5 (settings fallback), W7/W10, 14.5 #19 (pengecualian idempotensi), 16.1 #33–34 (checklist baru); AGENTS (satu sesi ujian, token `surface-2`, pengecualian migrasi); README (mode perangkat & sesi ujian); PANDUAN-DEPLOY (v12); DECISIONS (entri 9 Des malam). |
| Push/deploy/APK v12 | Commit **`ec0a539`** di-push ke `origin/master` (repo `fredy09rizky/ujianku-app`). `npm run deploy:worker` → Worker versi **`9ec63072-f5fe-4ea9-addf-b8c94748c89b`**; verifikasi produksi: `/health` OK (`environment: production`), bundle admin baru `index-BCeMxO17.js` + CSS `index-qri2-c8G.css` 200, CSP/`X-Frame-Options: DENY`, `/admin/me` tanpa token 401, SPA fallback `/monitor` 200. **APK v12** diantrekan `eas build --platform android --profile preview --non-interactive --no-wait`: build **`a01fb216-1b75-4ab2-b93b-305cd4d8069d`** (versionCode 12, commit `ec0a539`) — **FINISHED 9 Des 2026 23.07 WIB**; artefak `ujianku-v12-arm.apk` **58.811.293 byte**, SHA-256 **`73A662E1F0E0BAB9761F32519C2D74B9BD879F9B6142E20B27E084FBA822A7DA`**, 2 ABI, sertifikat v2 + `resources.arsc` terverifikasi (rincian di §0 baris APK). **Uji HP v12 belum dilakukan.** |

---

## 4d. Sudah dikerjakan 11 Desember 2026 (APK v13 — anti-container VMOS+)

| Area | Hasil |
|---|---|
| Sinyal APK v13 | `collectSignals` membaca **`getprop`** (dibatasi) + **`os.version`**: nilai `ro.product.*`, `ro.build.fingerprint/version.*`, `ro.boot.*`, `ro.hardware`, `ro.board.platform`, fingerprint sistem/vendor/odm, dan `vm_prop_hits` (nama properti khas `vmos/vphone/redroid/waydroid/celadon/genymotion/virtualapp/virtualxposed`). Tidak ada izin baru, tanpa root, hanya baca; nilai mentah tidak dikirim ke web (selain subset pendek untuk perbandingan server). |
| Kontrak | `DeviceSignals.platform`, `vm_prop_hits`, `os_version` ditambahkan (opsional; APK lama tetap valid) + zod `preflightSchema`; label Indonesia `DEVICE_FLAG_LABELS` untuk flag baru. |
| Server scoring | Hard-block di semua mode: `platform_prop_mismatch` (nilai properti sistem ≠ `Build.*`; pada HP asli keduanya bersumber sama) dan `vm_prop_hit`. Flag saja: `kernel_vintage_mismatch` (Android ≤7 di kernel 4.9+), `vendor_fingerprint_mismatch` (GSI/custom ROM bisa sah). Kernel rule memakai `kernel_version` **dan** `os.version`. Nilai negatif perangkat jujur tidak dikurangkan saat bukti spoof/kernel ada. |
| APK UX | Baris checklist preflight mengikuti `server.blokir` (device/root/CA/signature/window/battery/config) sehingga tidak lagi hijau saat server memblokir; dua pesan VM+root tetap karena dua fakta. |
| Uji | `typecheck` 4 workspace; `test:logic` +5 kasus (VMOS+ Android 7 spoof, vm_prop_hit, properti cocok tidak diblokir, kernel vintage hanya flag, vendor fingerprint hanya flag); `test:smoke` +3 preflight (spoof properti, prop khas VM, preflight bersih tetap lolos); `test:envelope`; `test:ui`. |
| Server follow-up | Retest v13 Android 7 hanya **ditandai** (skor 30) → **hard-block kombinasi** `kernel_vintage_mismatch` + (`feature_sensor_desync`/`accel_constant`/`fingerprint_incoherent`) di luar LONGGAR, ditambah logic-check (VMOS+ v13 diblokir; Android 7 + kernel 3.18 asli tidak) dan **dideploy** (lihat baris Produksi). Tidak perlu APK baru. |
| Build/Deploy | Commit **`fb326b8`** di-push; Worker versi terbaru dideploy (lihat §0). APK v13 build **`a04e97c2-ce2b-4ddf-8e02-e1c4eeaa06d7`** **FINISHED 11 Des 08.11 WIB**, artefak `ujianku-v13-arm.apk` **58.812.833 byte**, SHA-256 `CDBCE3D1…ABFB`, 2 ABI, sertifikat & `resources.arsc` terverifikasi. Kuota EAS 13/15. |

---

## 5. Antrean berikutnya

1. **Retest VMOS+ dengan APK v13** (lihat §1b) — Android 7.1.2 harus ditolak/ditandai, Android 9 tetap ditolak dengan checklist konsisten, HP asli tetap lolos. Catat hasil di §1 U24.
2. **Uji HP APK v13/v12**: regresi **U4/U5/U7/U12/U16–U19**, aturan satu sesi ujian, cek web (panel Catatan + Aktivitas). Catat hasil per item di §1.
3. **U22–U25** (deteksi perangkat): HP asli, emulator/AVD, **VMOS Pro/VPhoneOS/Parallel Space** (Virtual Master & VMOS+ Android 9 sudah diblokir; VMOS+ Android 7 target v13), TalkBack + auto-clicker. Setel bobot `worker/src/lib/scoring.ts` bila hasil lapangan menunjukkan perlu.
4. **U10** (emulator) saat PC pemilik sudah kuat.
5. Sebelum ujian nyata: ganti data dummy dengan data sekolah nyata, ganti semua password dummy `123456`, buat ujian, cetak kartu token, geladi. Putuskan penggantian nama paket `id.smk.ujianku` (pemilik memilih **tetap** untuk v10–v13; ganti hanya sebelum rilis pertama ke siswa nyata karena memaksa uninstall).
6. Setelah deploy baru: pantau kuota D1/Workers + jalankan purge cron pertama; saat ujian nyata pertama, pastikan jalur expiry massal (`RETURNING`) berjalan di D1 produksi.
7. Setelah v13 dinyatakan aman: jadikan APK final; APK v9/v10 lama boleh dihapus setelah tidak dibutuhkan.
8. Kandidat kecil yang **sengaja ditunda** dari audit (butuh keputusan/risiko): menu "Lainnya" per baris tabel, indikator ikon baterai di S6, font timer mono semibold (24 regular vs PLAN), scrim putih sebagai token resmi, detail `via` SPLIT/FLOATING per baris, pembersihan permukaan native (`isVolumeKeysBlocked`/`onActivityEntersBackground`), ambang tabel→kartu 768 vs sidebar 1024, filter di URL, cek versi aplikasi, zebra tabel, domain tambahan WebView (mis. `drive.google.com`) bila form memakai upload. Jangan dikerjakan tanpa persetujuan.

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
