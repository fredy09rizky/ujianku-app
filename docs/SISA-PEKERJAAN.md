# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — ini satu-satunya daftar antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` (root) + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 1 Desember 2026** (verifikasi kode + deploy produksi).

---

## 0. Status singkat per 1 Desember 2026

| Hal | Kondisi nyata (sudah diverifikasi) |
|---|---|
| Kode lokal | Bersih, `npm run typecheck` lulus 4 workspace, tanpa `any`/TODO. |
| Uji lokal | `test:smoke` (22 langkah), `test:ui` (8 halaman 360px), `test:envelope` semuanya lulus 1 Des. |
| Produksi | **Ter-deploy 1 Des 03:33 WIB.** Worker versi `eb18be2d`, SPA `index-BrY9kaso.js` (identik dengan build lokal). `/health` OK, `server_time` ada. |
| D1 produksi | Tidak ada migrasi tertunda. **Data bisnis dikosongkan 1 Des 05:52 WIB** (0 ujian/siswa/kelas/token/sesi/event); tersisa 1 akun OWNER dan 8 pengaturan. Cadangan sebelum pengosongan disimpan di luar repo (`Downloads\ujianku-backup`, berkas SQL 37,7 KB). |
| APK | **APK pengganti `ujianku-v4-arm.apk` siap (3 Des 22:34 WIB)**: build `5e25a4e0` dari commit `1ef005a`, profil `preview`, versionCode 1, 46,15 MB, SHA-256 `D9FAC298…5A8B`. Diverifikasi: nama & nilai `ujianku_expected_apk_signature_sha256` ada di `resources.arsc` (bug v2/v3 hilang), sertifikat = keystore proyek, 2 arsitektur. **Menunggu uji HP fisik (U1–U11).** |
| Kuota build | Anggaran internal 15 build/bulan. Terpakai 7 (4 pada 29–30 Nov, 1 pada 1 Des, 2 pada 3 Des). |
| Blocker utama | Uji HP fisik (U1–U11 di §1) belum bisa dinyatakan lulus sampai ada APK baru. |

---

## 1. Prasyarat sebelum ujian nyata

Semua item di bawah ini **belum bisa dinyatakan lulus** sampai diuji di HP fisik Android.
Tidak ada artefak pengujian perangkat nyata di repo (audit #113).

| # | Yang harus diuji | Cara | Status |
|---|---|---|---|
| U1 | Dialog sematan layar muncul, konfirmasi, HP terkunci di aplikasi | HP fisik Android 10+ | ⬜ belum |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | HP fisik | ⬜ belum (kode diperbaiki 30 Nov) |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | HP fisik | ⬜ belum (kode diperbaiki 30 Nov, batas 60 dtk) |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | HP fisik | ⬜ belum |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | HP fisik | ⬜ belum |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | HP fisik | ⬜ belum |
| U7 | Split-screen → event `MULTI_WINDOW` + counter | HP fisik | ⬜ belum |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | HP fisik | ⬜ belum |
| U9 | Token → preflight → "Saya Siap" → **langsung masuk layar ujian, form termuat** | HP fisik | ⬜ belum (bug diperbaiki 30 Nov) |
| U10 | Emulator ditolak, HP asli lolos | HP fisik + emulator | ⬜ belum |
| U11 | APK di-unpack/resign → preflight menolak | HP fisik | ⬜ belum |

**Catatan penting:** perubahan Kotlin (`UjiankuCoreModule.kt`, hash tanda tangan native, cek Magisk,
panel jaringan API < 29) baru akan diperiksa compiler Android saat build EAS berikutnya.
Build itulah verifikasi sebenarnya.

**APK uji:** `ujianku-v4-arm.apk` (build `5e25a4e0`, commit `1ef005a`, 3 Des 22:34 WIB) — sudah
diverifikasi memuat resource hash tanda tangan. APK v2 dan v3 **jangan dipakai** (cek tanda tangan
selalu gagal). Setelah terpasang, jalankan U1–U11 dan catat hasilnya di tabel di atas.

---

## 2. Temuan yang masih terbuka

### 2.1 Perlu keputusan pemilik dulu

| # | Lokasi | Temuan | Tingkat | Usulan |
|---|---|---|---|---|
| 39 | `worker/src/routes/app.ts` `/app/preflight` | Preflight mempercayai laporan klien mentah. Mitigasi penanda kecurigaan server-side sudah ada, verifikasi kriptografis penuh butuh native baru | **K** | Terima sebagai batasan + pertahankan penanda kecurigaan |
| N1 | `worker/src/routes/app.ts` `/app/exam/claim` | **Claim tidak memeriksa hasil preflight.** Server sudah memutuskan `blokir` di A2, tetapi token tetap bisa di-claim; `EMULATOR_DITOLAK`/`ROOT_DITOLAK`/`CA_USER_DITOLAK` tidak pernah terkirim. Pemilik belum memutuskan (penjelasan lengkap sudah diberikan 1 Des) | S | Simpan hasil preflight per siswa+sidik jari (dengan masa berlaku), lalu tolak claim bila belum lulus — atau terima sebagai batasan |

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
| N1 | Claim belum menegakkan hasil preflight | ⬜ **belum diputuskan** (penjelasan lengkap sudah diberikan) |
| N2 | Pembatas heartbeat/event di server | ✅ `appTrafficAllowed()` (8 request/menit, 100 event/menit) + beat tanpa data <20 dtk tidak menulis; diuji |
| N3 | Nomor halaman berita acara | ✅ diterima cara sekarang (penanda identitas + dialog cetak) |
| N4 | Ukuran APK 45,37 MB | ✅ diputuskan tetap satu APK dua arsitektur; target <30 MB tidak dikejar |
| N8 | Istilah "ulangan" vs "ujian" | ✅ diseragamkan ke "ujian" di `copy.ts`, berita acara, meta admin, PLAN; **perlu APK baru** untuk teks popup |
| N9 | CI otomatis | ✅ diputuskan tidak dipasang; pemeriksaan tetap manual |

---

## 4. Sudah dikerjakan — jangan dikerjakan dua kali

### 4.1 Sesi 3 Desember 2026 (perbaikan bug APK)

| Item | Hasil | Bukti |
|---|---|---|
| Bug: APK resmi ditolak cek tanda tangan | `enableShrinkResourcesInReleaseBuilds` membuang resource `ujianku_expected_apk_signature_sha256` karena hanya dirujuk lewat `getIdentifier` (dinamis). Akibatnya `expectedSignatureHash()` kosong dan `apkSignatureValid()` gagal-tertutup di semua HP | Isi `ujianku-v2-arm.apk`: nama & nilai resource **tidak ada** di `resources.arsc`, tetapi nama resource ada di `classes.dex`; prebuild lokal membuktikan plugin menulis berkasnya |
| Percobaan 1: `res/raw/keep.xml` (`tools:keep`) | Build `093c8e56` (commit `50dd479`) | **GAGAL** — nama & nilai resource tetap tidak ada di `resources.arsc`; rule keep tidak dihormati |
| Perbaikan final: `enableShrinkResourcesInReleaseBuilds: false` | Build `5e25a4e0` (commit `1ef005a`) | **BERHASIL** — nama `ujianku_expected_apk_signature_sha256` dan nilai `6490a63a…74b4` ditemukan di `resources.arsc`; sertifikat APK = keystore proyek; 2 arsitektur; ukuran 46,15 MB (+0,78 MB) |
| Build APK pengganti | `ujianku-v4-arm.apk` selesai 3 Des 22:34 WIB | Siap dipasang; menunggu uji HP fisik (U1–U11) |

### 4.2 Sesi 1 Desember 2026 (deploy + perbaikan)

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

### 4.3 Sesi 30 November 2026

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

1. ~~Build APK baru~~ **selesai 1 Des 04:22 WIB** (`ujianku-v2-arm.apk`, commit `b750478`).
2. **Uji U1–U11 di HP fisik**, catat hasil di §1 — ini satu-satunya yang menahan status "selesai".
3. Putuskan **N1** (claim belum menegakkan preflight), lalu kerjakan item §2.2.
4. Perbarui berkas ini setiap item selesai; jangan hapus baris sebelum terbukti.

**Aturan pemakaian:**

1. Sebelum mulai, pilih item yang **tidak** memerlukan keputusan pemilik.
2. Untuk item §2.1, tanyakan dulu ke pemilik.
3. Item §1 hanya bisa dicentang oleh manusia yang memegang HP fisik.
4. Untuk perubahan `apps/mobile`, "selesai" belum sah tanpa uji HP fisik (AGENTS.md §7).
