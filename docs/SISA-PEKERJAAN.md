# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — ini satu-satunya daftar antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` (root) + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 5 Desember 2026** (uji ulang APK v5 lulus).

---

## 0. Status singkat per 5 Desember 2026

| Hal | Kondisi nyata (sudah diverifikasi) |
|---|---|
| Kode lokal | Bersih, `npm run typecheck` lulus 4 workspace, tanpa `any`/TODO. |
| Uji lokal | `test:smoke` (termasuk uji negatif N1), `test:ui` (termasuk pratinjau berita acara + CSP), `test:envelope` semuanya lulus 4 Des. |
| Produksi | **Ter-deploy 4 Des 20:31 WIB.** Worker versi `8a1e4506` (N1 + CSP `frame-src blob:`), SPA terbaru. `/health` OK, `server_time` ada. |
| D1 produksi | Migrasi `0003_preflight_pass.sql` ter-apply (lokal & remote); tabel `preflight_lulus` kosong. Data bisnis masih kosong sejak 1 Des (0 ujian/siswa); tersisa 1 akun OWNER dan 8 pengaturan. Cadangan sebelum pengosongan ada di luar repo. |
| APK | **`ujianku-v5-arm.apk` siap (4 Des 20:31 WIB)**: build `b6a3261b` dari commit `698bfbc`, 46,15 MB, SHA-256 `FB32D574…B4EF`. Diverifikasi: hash tanda tangan ada di `resources.arsc`, sertifikat = keystore proyek, 2 arsitektur, bundle memuat perbaikan sematan/token cadangan/tombol koneksi. **Uji ulang 5 Des dengan v5 (U2, U5, tombol koneksi, pratinjau berita acara) lulus.** APK v4 (`5e25a4e0`) dipakai untuk uji awal U1–U11 4 Des. APK v2/v3 jangan dipakai. |
| Kuota build | Anggaran internal 15 build/bulan. Terpakai 8 (4 pada 29–30 Nov, 2 pada 3 Des, 1 pada 4 Des… total: 4 + 1 + 2 + 1 = 8). |
| Blocker utama | Tidak ada untuk pemakaian normal: U1–U6, U8, U9, U11 lulus (4 Des) dan perbaikan 4 Des sudah diverifikasi ulang 5 Des (APK v5). Sisa opsional: U7 (perlu HP split-screen) dan U10 (perlu emulator). |

---

## 1. Prasyarat sebelum ujian nyata

**Hasil uji HP fisik 4 Desember 2026** (APK v4 `5e25a4e0`, HP Redmi, Android 10+). Tangkapan layar
belum diarsipkan; hasil di tabel ini yang menjadi catatan resmi (audit #113 belum sepenuhnya tertutup).

| # | Yang harus diuji | Cara | Status |
|---|---|---|---|
| U1 | Dialog sematan layar muncul, konfirmasi, HP terkunci di aplikasi | HP fisik Android 10+ | ✅ lulus (4 Des) |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | HP fisik | ✅ lulus (4 Des); perbaikan sematan **diverifikasi ulang 5 Des dengan APK v5** — popup muncul dan re-pin cepat tanpa perlu keluar-masuk aplikasi |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | HP fisik | ✅ lulus (4 Des) |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | HP fisik | ✅ lulus (4 Des) |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | HP fisik | ✅ lulus (4 Des); tombol "Lanjutkan dengan token cadangan" dari beranda **diverifikasi ulang 5 Des (APK v5)** — membuka layar input token |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | HP fisik | ✅ lulus (4 Des; Redmi menampilkan pesan sistem "tidak dapat mengambil screenshot di halaman ini") |
| U7 | Split-screen → event `MULTI_WINDOW` + counter | HP fisik | ◐ sementara — HP uji tidak mendukung split-screen; diuji nanti dengan HP lain |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | HP fisik | ✅ lulus (4 Des) |
| U9 | Token → preflight → "Saya Siap" → **langsung masuk layar ujian, form termuat** | HP fisik | ✅ lulus (4 Des) |
| U10 | Emulator ditolak, HP asli lolos | HP fisik + emulator | ◐ dianggap lulus — emulator tidak tersedia di PC penguji, belum diuji langsung |
| U11 | APK di-unpack/resign → preflight menolak | HP fisik | ✅ lulus (4 Des) |

**Catatan penting:** perubahan Kotlin 30 Nov + 4 Des (hasil sematan `REQUESTED`, deteksi lepas sematan
saat aplikasi di belakang) baru akan diperiksa compiler Android saat build EAS APK v5 (`b6a3261b`).
Build itulah verifikasi sebenarnya.

**APK uji:** `ujianku-v5-arm.apk` (build `b6a3261b`, commit `698bfbc`) adalah APK uji terkini dan
sudah dipakai untuk **uji ulang 5 Des** (U2, U5, tombol "Periksa koneksi", pratinjau berita acara) —
semuanya lulus. `ujianku-v4-arm.apk` (build `5e25a4e0`) adalah APK yang dipakai untuk uji awal
U1–U11 4 Des. APK v2 dan v3 **jangan dipakai** (cek tanda tangan selalu gagal).

---

## 2. Temuan yang masih terbuka

### 2.1 Perlu keputusan pemilik dulu

| # | Lokasi | Temuan | Tingkat | Usulan |
|---|---|---|---|---|
| 39 | `worker/src/routes/app.ts` `/app/preflight` | Preflight masih mempercayai laporan klien mentah (klien yang dimodifikasi bisa melapor "bersih"). N1 sekarang memaksa alur preflight, tetapi isi laporannya tetap dari klien. Verifikasi kriptografis penuh butuh native/Play Integrity | **K** | Terima sebagai batasan + pertahankan penanda kecurigaan |

**N1 sudah diimplementasikan 4 Des 2026** (diputuskan saat perbaikan bug APK): claim menolak bila
tidak ada pass preflight yang masih berlaku (60 menit). Lihat §3.2 dan DECISIONS.

### 2.2 Bisa dikerjakan tanpa keputusan (kode saja)

| # | Lokasi | Temuan | Tingkat | Catatan |
|---|---|---|---|---|
| 5 | `apps/mobile` (10 file) | 31 warna hex hardcoded di luar `theme.ts` | R | Murni refactor; selesai sah setelah uji HP |
| 34 | `apps/mobile/app/ujian.tsx` | Polling JNI `isInMultiWindowMode()` tiap 2 dtk (≤180 menit ≈ 5400 panggilan) | S | Lebih baik memakai event native/interval lebih besar |
| 89 | `apps/mobile/app/ujian.tsx` | Logout ganda: handler global di `client.ts` + catch lokal sama-sama logout | R | Satu jalur saja |
| 91 | `worker/src/routes/app.ts` `/app/event` | Event kiriman ulang tidak di-dedupe (tidak ada `id` klien/unik di `event_log`) | R | Butuh kontrak event klien + migrasi; jangan dikerjakan setengah |
| N5 | `apps/mobile/app/selesai.tsx` | S8 tidak menampilkan jam selesai (PLAN S8 meminta mulai, selesai, mode, terkirim) | R | Tambah baris "Selesai" |
| N6 | `apps/mobile/app/ujian.tsx` + `selesai.tsx` | Finish saat offline tidak diulang setelah reconnect; sesi bisa berakhir sebagai `EXPIRED` bukan `AUTO` | S | Antrekan finish dan kirim ulang saat online |
| N7 | `apps/mobile/app/index.tsx`, `beranda.tsx` | Setelah HP mati/restart, login tidak otomatis kembali ke S6; siswa harus menekan "Lanjutkan Ujian" | S | Panggil `/app/exam/resume` otomatis bila ada sesi aktif |

### 2.3 Temuan kecil yang perlu diketahui

- `GET /admin/<rute-tidak-ada>` mengembalikan 401 `SESI_KEDALUARSA` (middleware auth jalan sebelum pencocokan rute), bukan 404. Konsisten dengan konfigurasi, hanya membingungkan saat uji manual.
- Path non-API mengembalikan `index.html` (SPA fallback) — memang disengaja.
- Cron purge `event_log` (>90 hari) tidak bisa diuji lokal; hanya akan terbukti di produksi.

---

## 3. Keputusan pemilik 30 Nov 2026 — status eksekusi

| # | Keputusan | Status |
|---|---|---|
| 1 | Hapus kelas/jurusan yang masih berisi siswa → **DITOLAK** | ✅ trigger migrasi 0002 + cek aplikasi |
| 2 | HP dengan laporan mencurigakan → **TANDAI** "perlu dicek", jangan blokir | ✅ `suspectReasons()`, dan sejak 1 Des event blokir pra-sesi juga tampil di monitor |
| 3 | Berita acara **perlu** nomor halaman | ✅ diputuskan 1 Des (N3=A): penanda identitas tiap lembar + nomor dari opsi "Headers and footers" dialog cetak |
| 4 | Siswa terkunci 3× dicatat **`LOCKED`**, bukan "waktu habis" | ✅ `sesi.ts` |
| 5 | Hash tanda tangan APK pindah ke native | ✅ config plugin + resource native (belum diuji build) |
| 6 | Sidik jari HP dibuat tetap (install-id) | ✅ `device.ts` |
| 7 | Detail catatan kejadian dibatasi | ✅ `sanitizeEventDetail` |
| 8 | Tambah cek Magisk + perbaiki deteksi emulator salah tuduh | ✅ 9 nama paket root manager |
| 9 | Android lama → panduan teks saja | ✅ `openInternetPanel()` mengembalikan status |
| 10 | Hapus `.env.production` dari git | ✅ keluar dari index, tetap di disk |
| 11 | Hapus profil `development` yang tidak berfungsi | ✅ dihapus dari `eas.json` |
| 12 | Cek `expo-system-ui` sebelum hapus | ✅ dihapus dari manifest |
| 13 | Aktifkan pemeriksaan kode otomatis | ✅ diputuskan 1 Des (N9=B): flag `noUnusedLocals`/`noUnusedParameters` aktif, CI **tidak** dipasang |
| 14 | Buka berita acara lewat cara lebih aman | ✅ iframe sandbox tanpa `allow-scripts` |
| 15 | Samakan anggaran build ke 15 | ✅ PLAN 17 diperbaiki |

### 3.2 Keputusan pemilik 1 Desember 2026

| # | Keputusan | Status eksekusi |
|---|---|---|
| N1 | Claim belum menegakkan hasil preflight | ✅ **diimplementasikan 4 Des** (diputuskan bersamaan perbaikan bug): tabel `preflight_lulus` + gate claim, kode error `PEMERIKSAAN_PERANGKAT_DIPERLUKAN`, TTL 60 menit; smoke uji negatif lulus |
| N2 | Pembatas heartbeat/event di server | ✅ `appTrafficAllowed()` (8 request/menit, 100 event/menit) + beat tanpa data <20 dtk tidak menulis; diuji |
| N3 | Nomor halaman berita acara | ✅ diterima cara sekarang (penanda identitas + dialog cetak) |
| N4 | Ukuran APK 45,37 MB | ✅ diputuskan tetap satu APK dua arsitektur; target <30 MB tidak dikejar |
| N8 | Istilah "ulangan" vs "ujian" | ✅ diseragamkan ke "ujian" di `copy.ts`, berita acara, meta admin, PLAN; **perlu APK baru** untuk teks popup |
| N9 | CI otomatis | ✅ diputuskan tidak dipasang; pemeriksaan tetap manual |

---

## 4. Sudah dikerjakan — jangan dikerjakan dua kali

### 4.1 Sesi 4 Desember 2026 (uji HP + 4 perbaikan + N1)

| Item | Hasil | Bukti |
|---|---|---|
| U1–U11 di HP fisik | U1–U6, U8, U9, U11 **lulus**; U7 ditunda (HP uji tanpa split-screen); U10 dianggap lulus (tidak ada emulator) | tabel §1 |
| Bug sematan telat | (a) `startExamKiosk()` mengembalikan `NOT_SUPPORTED` saat dialog konfirmasi belum dikonfirmasi → cooldown 60 dtk; kini `REQUESTED` + backoff hanya bila pin tak pernah dikonfirmasi. (b) strike kedua tertelan dedupe 6 dtk → dedupe kini per-detektor. (c) lepas sematan saat aplikasi di belakang UI tidak dihitung → memakai sinyal native cuti-aktivitas | **Diverifikasi HP 5 Des (APK v5): lulus** — popup + re-pin cepat pada lepas sematan kedua |
| Bug tombol token cadangan | Sesi TERKUNCI lalu aplikasi ditutup: `/terkunci` membalik ke beranda karena `sesiId` hanya ada di memori. Kini `sesiId` diambil dari route param lalu profil tersimpan | **Diverifikasi HP 5 Des (APK v5): lulus** — layar input token cadangan terbuka dari beranda |
| Bug berita acara terblokir | CSP tidak punya `frame-src`, sehingga iframe `blob:` ditolak ("Konten ini diblokir"). Ditambah `frame-src 'self' blob:` | ui-check baru: pratinjau dimuat + isi "BERITA ACARA" tampil + header CSP memuat frame-src blob; pemilik juga memverifikasi pratinjau berfungsi di browser (5 Des) |
| Tombol "Periksa koneksi" | Sebelumnya tanpa umpan balik; kini loading + pesan bila masih offline. Teks panel jaringan menjelaskan layar disematkan ulang otomatis | **Diverifikasi HP 5 Des (APK v5): lulus** — memberi respons saat offline |
| N1 ditegakkan | Tabel `preflight_lulus` (migrasi 0003) + gate di claim (`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`); preflight lolos mencatat pass, blokir menghapusnya; resume/unlock tidak digerbangi; pass kedaluwarsa dibersihkan cron | smoke lulus (termasuk uji negatif); migrasi lokal & remote ter-apply |
| Deploy | Worker + SPA ke produksi | versi `8a1e4506`; CSP produksi memuat `frame-src 'self' blob:`; `/health` OK |
| Build APK v5 | EAS `b6a3261b` dari commit `698bfbc` selesai 4 Des 20:31 WIB | `ujianku-v5-arm.apk` 46,15 MB, SHA-256 `FB32D574…B4EF`; hash tanda tangan ada di `resources.arsc`, sertifikat proyek cocok, 2 arsitektur; bundle memuat "Masih belum tersambung", "menyematkan layar lagi", "sudah kedaluwarsa", `UNPIN_BACKGROUND` |
| Uji ulang APK v5 (5 Des) | U2 (sematan), U5 (tombol token cadangan), tombol "Periksa koneksi", pratinjau berita acara | **Lulus** oleh pemilik di HP fisik dan browser |

### 4.2 Sesi 3 Desember 2026 (perbaikan bug APK)

| Item | Hasil | Bukti |
|---|---|---|
| Bug: APK resmi ditolak cek tanda tangan | `enableShrinkResourcesInReleaseBuilds` membuang resource `ujianku_expected_apk_signature_sha256` karena hanya dirujuk lewat `getIdentifier` (dinamis). Akibatnya `expectedSignatureHash()` kosong dan `apkSignatureValid()` gagal-tertutup di semua HP | Isi `ujianku-v2-arm.apk`: nama & nilai resource **tidak ada** di `resources.arsc`, tetapi nama resource ada di `classes.dex`; prebuild lokal membuktikan plugin menulis berkasnya |
| Percobaan 1: `res/raw/keep.xml` (`tools:keep`) | Build `093c8e56` (commit `50dd479`) | **GAGAL** — nama & nilai resource tetap tidak ada di `resources.arsc`; rule keep tidak dihormati |
| Perbaikan final: `enableShrinkResourcesInReleaseBuilds: false` | Build `5e25a4e0` (commit `1ef005a`) | **BERHASIL** — nama `ujianku_expected_apk_signature_sha256` dan nilai `6490a63a…74b4` ditemukan di `resources.arsc`; sertifikat APK = keystore proyek; 2 arsitektur; ukuran 46,15 MB (+0,78 MB) |
| Build APK pengganti | `ujianku-v4-arm.apk` selesai 3 Des 22:34 WIB | Siap dipasang; menunggu uji HP fisik (U1–U11) |

### 4.3 Sesi 1 Desember 2026 (deploy + perbaikan)

| Item | Hasil | Bukti |
|---|---|---|
| Pesan error API | `WorkerError` memakai kalimat `ERROR_MESSAGES`, bukan kode mentah | `/admin/me` di produksi: `"Sesi kamu sudah berakhir. Silakan masuk kembali."` |
| Penanda pra-sesi | Event blokir perangkat kini tampil di monitor/berita acara (dipasangkan ke sesi ≤2 jam sebelum mulai) | Uji lokal: `EMULATOR_BLOKIR` muncul di `flags` baris siswa |
| Berita acara offline | Kolom Catatan berisi "Offline total N menit"; episode ≥ toleransi masuk "Anomali" sebagai "Offline panjang" | Uji lokal: 6 menit → dua baris muncul; rumus dipakai bersama ekspor rekap |
| QR kartu token | Dibuat bertahap per halaman (8), tabel dipaginasi, cetak menyiapkan QR dengan progres | `TokenCards.tsx`; ui-check tetap lulus |
| Skrip seed | `--password` ditolak; prompt interaktif atau `SEED_OWNER_PASSWORD` | Uji: argumen → exit 1; env var → sukses |
| Teks Dashboard | Tidak lagi mengklaim auto-refresh 15 dtk | `Dashboard.tsx` |
| Dead code/CSS | Cabang mati heartbeat dihapus; token CSS `--radius-lg`/`--shadow-modal` dihapus | typecheck lulus |
| Pembatas heartbeat/event (N2) | Maks 8 request/menit & 100 event/menit per sesi; kelebihan dijawab normal tanpa menulis. Beat tanpa data <20 dtk juga tidak menulis | Uji limiter: request ke-9 ditolak, event ke-101 ditolak; smoke/ui tetap lulus |
| Istilah "ujian" (N8) | `copy.ts` (semua popup), header berita acara, meta description admin, dan PLAN 18.1/18.3 memakai "ujian" | smoke memeriksa judul "BERITA ACARA UJIAN HARIAN"; production memuat meta baru |
| APK baru | Build EAS selesai 1 Des 04:22 WIB (34 menit, commit `b750478`, profil `preview`) | `ujianku-v2-arm.apk` 45,37 MB; sertifikat APK = keystore proyek (SHA-256 `6490a63a…`, sama dengan `eas.json`); bundle memuat "menutup ujian otomatis" dan "Lanjutkan Ujian", bukan "ulangan"; 2 arsitektur |
| Pembersihan data produksi | Semua data bisnis dihapus (ujian, kelas, jurusan, siswa, token, sesi, event, token cadangan, attempt log); akun OWNER + 8 pengaturan + migrasi dipertahankan; sequence id direset | Diverifikasi lewat API produksi: dashboard 0, daftar ujian 0, daftar siswa 0, login owner tetap OK. Cadangan SQL dibuat sebelum penghapusan |
| Deploy | Worker + SPA terbaru ke produksi | versi `eb18be2d`, aset `index-BrY9kaso.js` sama dengan build lokal |

### 4.4 Sesi 30 November 2026

- Perbaikan bug pemilik: nyangkut setelah "Saya Siap"; lepas sematan tidak terdeteksi; tombol Jaringan
  saat tersemat; teks meluber di Riwayat.
- Kiosk-lite dipertegas; panel jaringan jadi satu-satunya jalan resmi (batas 60 detik).
- Whitelist `detail` event; istilah UI diseragamkan; batas keluar paksa dikirim di payload monitor.
- Dead code dibersihkan; konstanta kuota dipakai di validasi settings.
- Audit #73, #76, #77, #79, #81, #82, #84, #13 selesai; `.env.production` keluar dari git;
  `esbuild` dideklarasikan; profil `development` dihapus; `expo-system-ui` dihapus.
- 35 item audit lain (dari §2.2 versi lama) selesai — lihat ringkasan commit `4de684c`, `d14f0d4`.

---

## 5. Kesesuaian dokumen vs kode

| # | Dokumen | Klaim | Kenyataan |
|---|---|---|---|
| 101 | PLAN 6.2 | A1–A8 | Ada A9 `POST /app/exam/resume` (tercatat di DECISIONS 29 Nov) |
| 102 | PLAN 6.3 | B1–B16 | Ada B17 `/admin/me`, B18 `/admin/dashboard`, B19 CRUD `/admin/admins` |
| 103 | PLAN 6.2 A3 | `ends_at = now + durasi` | Nyata `min(now + durasi, window_end)` (tercatat di DECISIONS) |
| 105 | PLAN 18.1 | 10 butir copy | `copy.ts` menambah 5 string tak terdokumentasi |
| 106 | PLAN 9.3 | `onMultiWindowChanged(cb)` | Tidak ada API-nya; memakai polling 2 dtk (item #34) |
| 107 | PLAN 9.8 | Keystore via EAS credentials | Nyata keystore lokal (`credentials.json` + `.p12`) |
| 110 | PLAN 13.3 | Worker memakai `@noble/hashes` | Worker memakai WebCrypto |
| 111 | PANDUAN §2 | Node 20/22 | ✅ Diperbaiki: README/PANDUAN menyebut Node 26 |
| 114 | PLAN 5.2 | 25 event type | 31 event type (termasuk `PREFLIGHT_TAK_LENGKAP`, ditambahkan 30 Nov) |
| 116 | PLAN 10.2 | Claim body `{token, client_ecdh_pub}` | Wajib `device_fp` juga |
| 118 | PLAN 18.3 | Berita acara bernomor halaman | ✅ diterima 1 Des (N3=A): penanda identitas tiap lembar + opsi "Headers and footers" dialog cetak |
| 119 | PLAN 7.1 S4 | Info ujian terkait token | Menampilkan semua ujian `bisa_claim` |
| 121 | PLAN 6.1 | 15 kode error | 16 kode: tambah `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` (N1, DECISIONS 4 Des) |
| 120 | PLAN 18.1/18.3 | Istilah "ulangan" | ✅ diseragamkan menjadi "ujian" 1 Des (N8=B), termasuk `copy.ts` dan PLAN |

**Catatan:** nomor tersebut merujuk PLAN asli. Bila PLAN disunting, nomor bisa bergeser — gunakan
pencarian teks, bukan hanya nomor. **Kode + `DECISIONS.md` menang** atas dokumen mana pun.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan)

Sesuai AGENTS.md §10 (dilarang scope creep). Dicatat agar tidak hilang:

1. Papan pengumuman pengawas (pesan massal ke siswa yang sedang ujian).
2. Mode latihan (ujian tanpa token & audit) untuk guru mencoba alur.
3. Notifikasi push ke guru saat 3 siswa sekaligus TERKUNCI.
4. Statistik pasca-ujian (grafik distribusi waktu keluar, durasi pengerjaan).
5. Multi-sekolah (butuh `sekolah_id` di semua tabel).
6. Deteksi halaman konfirmasi Microsoft Forms yang lebih kaya.
7. Pengingat otomatis H-1 sebelum window ujian dibuka.

---

## 7. Antrean berikutnya (urutan yang disarankan)

1. ~~Pasang `ujianku-v5-arm.apk` dan uji ulang U2/U5/tombol koneksi/pratinjau berita acara~~
   **selesai 5 Des — semua lulus.**
2. **U7** (split-screen) dengan HP yang mendukung; **U10** (emulator) bila ada PC dengan emulator.
3. Kerjakan item §2.2 (warna hex, polling JNI, logout ganda, dedupe event, S8 jam selesai, finish
   offline, auto-resume) — semuanya menyentuh mobile sehingga butuh APK berikutnya.
4. #39 tetap diterima sebagai batasan (preflight mempercayai laporan klien); pertahankan penanda
   kecurigaan.
5. Menuju ujian nyata: isi data produksi (jurusan, kelas, siswa, ujian) lalu lakukan geladi dengan
   beberapa siswa sebelum ujian sesungguhnya.
6. Perbarui berkas ini setiap item selesai; jangan hapus baris sebelum terbukti.

**Aturan pemakaian:**

1. Sebelum mulai, pilih item yang **tidak** memerlukan keputusan pemilik.
2. Untuk item §2.1, tanyakan dulu ke pemilik.
3. Item §1 hanya bisa dicentang oleh manusia yang memegang HP fisik.
4. Untuk perubahan `apps/mobile`, "selesai" belum sah tanpa uji HP fisik (AGENTS.md §7).
