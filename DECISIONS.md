# DECISIONS — UjianKu / AdminUjian

Catatan keputusan yang tidak diatur eksplisit di `docs/PLAN-UjianKu-AdminUjian.md` atau
yang perlu penjelasan tambahan. Format mengikuti AGENTS.md bagian 9.

> Ringkasan dokumentasi: `README.md` (untuk manusia), `AGENTS.md` (aturan AI),
> `PANDUAN-DEPLOY.md` (deploy + build APK), `DECISIONS.md` (file ini).
> Folder `docs/` berisi arsip: PLAN, DESIGN, LAPORAN-AUDIT, KEPUTUSAN-SEDERHANA.

## 2026-11-29 — Versi stack aktual

- Konteks: PLAN memvalidasi Expo SDK 55/RN 0.83, tetapi meminta "SDK stabil terbaru saat eksekusi". Eksekusi dilakukan 29 November 2026.
- Pilihan: Expo SDK 58.1, React Native 0.88, React 19.3.1, Vite 8, Hono 4, Wrangler 4, TypeScript 6.0.3, Node 26.
- Alternatif yang ditolak: Memaksa SDK 55 (paket sudah usang), TypeScript 5.9 (Expo Doctor menandai mismatch), atau React 19.3.0 (menyebabkan duplikasi dengan `expo-router` yang memakai 19.3.1).
- Alasan: Semua typecheck, Expo Doctor 20/20, bundle Metro, dan smoke test lulus dengan kombinasi ini.

## 2026-11-29 — React dan pengecualian validasi Expo

- Konteks: `expo-router@58.0.33` menarik React 19.3.1, sedangkan tabel versi Expo Doctor mengharapkan 19.3.0. Memaksa 19.3.0 menghasilkan dua salinan React (root 19.3.1 + mobile 19.3.0) dan peringatan native module duplikat.
- Pilihan: Memakai React 19.3.1 di admin dan mobile, serta menambahkan `expo.install.exclude: ["react"]` agar Expo Doctor tidak meminta downgrade patch yang bertentangan dengan `expo-router`.
- Alternatif yang ditolak: Dua versi React (build native rawan gagal) atau downgrade `expo-router` (menambah risiko versi lain).
- Alasan: Satu salinan React, Expo Doctor 20/20, dan bundle Metro tetap lulus.

## 2026-11-29 — npm workspaces

- Konteks: PLAN menyebut satu repository dengan `apps/mobile`, `apps/admin`, `worker`, dan `packages/shared`.
- Pilihan: npm workspaces di root, satu lockfile; Metro dikonfigurasi untuk monorepo (`watchFolders` + `nodeModulesPaths`).
- Alternatif yang ditolak: Memisahkan `node_modules` per aplikasi (duplikasi React/Expo dan sulit menjaga kontrak bersama).
- Alasan: Paling sederhana, mendukung `@ujianku/shared` sebagai sumber tipe/kontrak tunggal.

## 2026-11-29 — Kode error `INTERNAL`

- Konteks: Daftar kode error PLAN 6.1 tidak punya kode untuk kegagalan server tak terduga (500). 404 juga tidak punya kode khusus.
- Pilihan: Menambah `INTERNAL` (HTTP 500); 404 memakai `VALIDASI_GAGAL` dengan pesan spesifik.
- Alternatif yang ditolak: Mengembalikan 500 tanpa kode (klien tidak bisa membedakan bug server dari validasi) atau memakai `VALIDASI_GAGAL` untuk semua 500 (menyesatkan).
- Alasan: Envelope tetap konsisten dan klien bisa menampilkan pesan yang benar; tidak mengubah kode yang sudah ada.

## 2026-11-29 — Dua event type tambahan

- Konteks: PLAN 7.3 mewajibkan event saat APK signature ditolak, dan PLAN 11.7 mewajibkan log aksi admin (buat ujian, hapus siswa). Daftar event PLAN 5.2 tidak punya tipe untuk keduanya.
- Pilihan: Menambah `SIGNATURE_BLOKIR` dan `ADMIN_ACTION` (detail JSON memuat aksi/target). `SIGNATURE_BLOKIR` masuk daftar red flag.
- Alternatif yang ditolak: Memakai event yang mirip (`EMULATOR_BLOKIR`/`CLAIM_GAGAL`) sehingga audit menyesatkan, atau tidak mencatat sama sekali.
- Alasan: Menutup celah audit yang diminta PLAN tanpa mengubah nama event yang sudah ada.

## 2026-11-29 — Token reprint terenkripsi di D1

- Konteks: PLAN mewajibkan token disimpan sebagai HMAC dan plaintext hanya muncul sekali di response generate + kartu cetak. Namun B8 meminta daftar token untuk halaman cetak, yang tidak mungkin dibuat dari HMAC saja.
- Pilihan: Kolom tambahan `token.token_plain_enc` berisi token yang dienkripsi AES-256-GCM dengan `MASTER_KEY`. Lookup tetap hanya memakai `token_hmac`. Token cadangan tetap HMAC-only.
- Alternatif yang ditolak: Menyimpan plaintext (melanggar aturan rahasia DB) atau tidak bisa mencetak ulang kartu setelah halaman ditutup (melanggar W4/B8).
- Alasan: Kebocoran D1 tanpa `MASTER_KEY` tidak membocorkan token; admin tetap bisa mencetak ulang. HMAC tetap satu-satunya indeks pencarian.

## 2026-11-29 — Endpoint resume dan daftar ujian di profil

- Konteks: PLAN 8.1 menyatakan siswa yang HP-nya mati bisa login lagi dan langsung kembali ke S6 dengan sisa waktu server. Namun link form hanya ada di RAM dan token sudah terpakai; endpoint claim tidak bisa dipakai ulang.
- Pilihan: Menambah `POST /app/exam/resume` yang menerbitkan envelope ECDH/Ed25519 baru untuk sesi aktif milik siswa (device harus cocok), dan menambahkan `ujian` pada response `/app/profile`.
- Alternatif yang ditolak: Menyimpan link plaintext di HP (melanggar aturan link hanya di memori) atau membiarkan siswa tidak bisa melanjutkan setelah HP restart.
- Alasan: Server tetap sumber kebenaran; link tidak pernah tersimpan plaintext; alur 8.1 berfungsi.

## 2026-11-29 — Endpoint admin pelengkap W2/W10

- Konteks: W2 Dashboard dan W10 "kelola akun admin" ada di PLAN 11.1, tetapi daftar API B1–B16 tidak menyediakan endpoint-nya. W8 juga butuh filter siswa/tipe.
- Pilihan: Menambah `GET /admin/dashboard`, `GET/POST/PATCH/DELETE /admin/admins`, dan parameter opsional `siswa_id`, `type`, `limit`, `order` pada `/admin/events`. `GET /admin/monitor` menerima `since` dan ikut mengembalikan event baru.
- Alternatif yang ditolak: Menyusun dashboard dari banyak request (boros kuota) atau menghilangkan fitur W10 (melanggar peta layar).
- Alasan: Satu request agregat untuk dashboard/monitor, dan fitur yang diminta PLAN tetap ada.

## 2026-11-29 — Batas keras `window_end`

- Konteks: A3 mendefinisikan `ends_at = now + durasi`, sedangkan skema menyebut `window_end` sebagai "jadwal tutup keras".
- Pilihan: `ends_at = min(now + durasi, window_end)`. Waktu tambahan admin boleh melewati `window_end` karena merupakan keputusan eksplisit pengawas.
- Alternatif yang ditolak: Membiarkan sesi berjalan melewati jadwal tutup (melanggar arti "tutup keras").
- Alasan: Server tetap otoritatif dan jadwal sekolah tidak bisa dilanggar oleh siswa yang claim terlambat.

## 2026-11-29 — `TERPUTUS` dihitung, bukan selalu ditulis

- Konteks: Menulis status `TERPUTUS` ke D1 pada setiap polling monitor akan menambah tulisan D1 dan mengganggu kuota.
- Pilihan: Status `TERPUTUS` diturunkan dari `last_beat_at` + heartbeat saat monitor membaca. Monitor tetap menulis perubahan status saat sesi benar-benar melewati `ends_at` (sekali per sesi) agar event `WAKTU_HABIS`/`SELESAI_AUTO` tercatat.
- Alternatif yang ditolak: Cron tiap menit (menambah trigger) atau update status setiap 15 detik (boros tulisan).
- Alasan: Data monitor tetap akurat dan event akhir tetap tepat satu kali.

## 2026-11-29 — Konstruksi HMAC token

- Konteks: PLAN menulis `HMAC-SHA256(token + TOKEN_PEPPER)` tanpa menyebut mana yang menjadi key.
- Pilihan: `HMAC-SHA256(key=TOKEN_PEPPER, message=token)`, hasil base64url.
- Alternatif yang ditolak: Menggabungkan token+pepper menjadi message dengan key lain (ambigu dan rawan salah implementasi).
- Alasan: Konstruksi HMAC standar, pepper tetap rahasia server, dan lookup tidak pernah memakai plaintext.

## 2026-11-29 — Salt HKDF = IV AES-GCM

- Konteks: PLAN 10.2 memakai `salt=nonce`, tetapi response claim hanya membawa `iv`, `tag`, dan `ciphertext` (tidak ada field salt terpisah).
- Pilihan: IV acak 12 byte dari CSPRNG dipakai sebagai salt HKDF sekaligus IV AES-GCM; IV dikirim di response.
- Alternatif yang ditolak: Menambah field salt baru (mengubah kontrak) atau salt tetap (melemahkan pemisahan kunci).
- Alasan: Nonce tetap unik per claim, klien bisa menurunkan kunci yang sama, dan kontrak PLAN tidak berubah.

## 2026-11-29 — Format payload tanda tangan Ed25519

- Konteks: PLAN 10.2 menyebut `server_pub ‖ client_pub ‖ token_id ‖ iat` tetapi tidak menentukan encoding.
- Pilihan: String UTF-8 kanonik `server_pub_base64url + "." + client_pub_base64url + "." + token_id + "." + iat`. `token_id` dan `iat` dikirim di response claim agar klien bisa memverifikasi.
- Alternatif yang ditolak: Konkatenasi biner tanpa pemisah (rawan ambiguitas) atau JWT (menambah dependensi).
- Alasan: Deterministik, mudah diuji lintas bahasa, dan sudah diverifikasi di smoke test + tes envelope klien.

## 2026-11-29 — Rate limit hanya menghitung kegagalan

- Konteks: 300 siswa di sekolah bisa berbagi satu IP publik (NAT). Jika burst map menghitung semua request sukses, claim massal akan diblokir.
- Pilihan: Sumber cepat di memori hanya mencatat kegagalan LOGIN/CLAIM; sumber tahan lama `attempt_log` juga hanya kegagalan. Ambang 5 kegagalan per 10 menit dan burst 10 kegagalan per 1 menit.
- Alternatif yang ditolak: Menghitung semua request per IP (memblokir siswa sah di belakang NAT).
- Alasan: Melindungi dari brute force tanpa menghukum sekolah yang memakai satu IP.

## 2026-11-29 — Retensi log

- Konteks: PLAN mewajibkan purge `event_log` > 90 hari lewat cron mingguan, tetapi tidak menyebut `attempt_log`.
- Pilihan: Cron yang sama menghapus `event_log` > 90 hari dan `attempt_log` > 7 hari.
- Alternatif yang ditolak: Membiarkan `attempt_log` tumbuh selamanya (storage + query rate limit makin lambat).
- Alasan: `attempt_log` hanya untuk rate limit jangka pendek; audit utama ada di `event_log`.

## 2026-11-29 — Throttle event CLOCK_TAMPER

- Konteks: Heartbeat setiap 90 detik bisa menghasilkan event CLOCK_TAMPER berulang jika jam HP salah permanen.
- Pilihan: Server mencatat CLOCK_TAMPER maksimal sekali per 5 menit per sesi; klien juga hanya melapor sekali per sesi.
- Alternatif yang ditolak: Mencatat setiap heartbeat (membanjiri event log dan berita acara).
- Alasan: Anomali tetap terlihat tanpa memboroskan kuota tulis.

## 2026-11-29 — Penghapusan data dengan riwayat

- Konteks: Foreign key dan audit membuat hard delete siswa/ujian yang sudah punya sesi berisiko merusak riwayat.
- Pilihan: DELETE siswa/ujian ditolak bila sudah ada `sesi_ujian`; admin diarahkan menonaktifkan siswa atau membatalkan ujian. Ujian tanpa sesi boleh dihapus beserta tokennya.
- Alternatif yang ditolak: Cascade delete (menghapus bukti audit) atau membiarkan FK gagal dengan error mentah.
- Alasan: Berita acara tetap utuh dan pesan error ramah.

## 2026-11-29 — Pembatalan ujian setelah sesi berjalan

- Konteks: B6 menyatakan setelah ada sesi hanya window yang boleh diubah, tetapi state machine membutuhkan jalur ADMIN_CANCEL.
- Pilihan: `PATCH /admin/ujian/:id` dengan body hanya `{status:"DIBATALKAN"}` tetap diizinkan setelah sesi berjalan; semua sesi aktif dihentikan dengan `finish_mode=ADMIN_CANCEL` dan event `ADMIN_CANCEL`. Perubahan field lain tetap ditolak.
- Alternatif yang ditolak: Melarang pembatalan total setelah sesi dimulai (guru tidak punya jalan berhenti darurat).
- Alasan: Menutup kebutuhan operasional tanpa melonggarkan aturan edit lain.

## 2026-11-29 — Jurusan `UMUM` untuk SMA

- Konteks: Skema `kelas.jurusan_id` NOT NULL, tetapi PLAN mendukung SMA "tanpa jurusan" dan CSV jurusan opsional.
- Pilihan: Saat import/kelas tanpa jurusan, gunakan jurusan sentinel kode `UMUM` (nama "Umum") yang dibuat otomatis.
- Alternatif yang ditolak: Membuat `jurusan_id` nullable (mengubah skema PLAN) atau menolak import SMA.
- Alasan: Struktur D1 tetap setara PLAN dan SMA tetap bisa memakai aplikasi.

## 2026-11-29 — Penyimpanan settings dan validasi

- Konteks: Tabel `settings` berbentuk key/value JSON; PLAN tidak merinci tipe/rentang.
- Pilihan: Nilai disimpan sebagai JSON (number/boolean), divalidasi zod dengan rentang PLAN (heartbeat 60–180, toleransi 60–1800, grace 0–600, max exit 1–10, baterai 0–100, cadangan 1–10), fallback ke default bila data lama rusak.
- Alternatif yang ditolak: Kolom terpisah per setting (mengubah skema) atau menerima nilai bebas (bisa mematikan pengaman).
- Alasan: Fleksibel tanpa redeploy dan tetap aman.

## 2026-11-29 — Ekstra waktu dan batas window

- Konteks: B12 memperpanjang `ends_at`, tetapi tidak jelas apakah boleh melewati `window_end`.
- Pilihan: Ekstra waktu +1..3 menit, maksimal sekali per sesi, dan boleh melewati `window_end` karena diberikan eksplisit oleh pengawas; event `EXTRA_TIME_DIBERIKAN` mencatat menit dan admin.
- Alternatif yang ditolak: Membatasi ekstra waktu oleh window (membuat fitur tidak berguna saat ujian mepet jadwal).
- Alasan: Keputusan pengawas adalah otoritas tertinggi untuk pengecualian waktu.

## 2026-11-29 — Akun admin hanya dikelola OWNER

- Konteks: W10 menyebut kelola akun admin, tetapi tidak ada aturan otorisasi.
- Pilihan: Hanya `OWNER` yang bisa list/create/update/delete `/admin/admins`; minimal satu OWNER harus tersisa; admin tidak bisa menghapus dirinya sendiri. Password di-reset lewat endpoint yang sama.
- Alternatif yang ditolak: Semua admin bisa membuat OWNER baru (eskalasi hak akses).
- Alasan: Prinsip hak terkecil dan menjaga agar sekolah tidak kehilangan pemilik.

## 2026-11-29 — Fingerprint perangkat saat development

- Konteks: Modul native `ujianku-core` tidak tersedia di Expo Go; login tetap perlu `device_fp` untuk pengembangan S1–S3.
- Pilihan: Bila modul native tidak ada DAN `__DEV__`, fingerprint diturunkan dari model/OS + installation ID di SecureStore. Build release tetap wajib memakai fingerprint native.
- Alternatif yang ditolak: Mengizinkan `device_fp` bebas di release (melemahkan device binding).
- Alasan: Pengembangan UI tetap bisa dilakukan di Expo Go, sedangkan APK rilis memakai fingerprint Android ID + build fingerprint.

## 2026-11-29 — Hash tanda tangan APK lewat environment

- Konteks: Hash sertifikat APK baru diketahui setelah keystore EAS dibuat; nilai acak yang ditanam akan membuat semua build gagal.
- Pilihan: `EXPO_PUBLIC_APK_SIGNATURE_SHA256` diisi saat build rilis; modul native membandingkan hash sertifikat APK. Build debug (FLAG_DEBUGGABLE) melewati cek; build release dengan nilai kosong selalu diblokir.
- Alternatif yang ditolak: Menanam hash palsu (preflight selalu gagal) atau mematikan cek signature di release (melanggar PLAN 9.8).
- Alasan: Aman secara default; operator wajib menyiapkan nilai yang benar sebelum APK dibagikan.

## 2026-11-29 — Network Security Config

- Konteks: PLAN 9.7 mewajibkan aplikasi hanya mempercayai CA sistem, dan Android 9+ memblokir cleartext secara default.
- Pilihan: Config plugin menulis `network_security_config.xml` dengan trust anchor hanya `system`, `cleartextTrafficPermitted=false`, serta pengecualian cleartext untuk `localhost`, `127.0.0.1`, dan `10.0.2.2` (dev). `allowBackup=false`.
- Alternatif yang ditolak: Mempercayai CA pengguna (membuka MITM) atau mengizinkan cleartext global (melanggar hardening).
- Alasan: Trafik API produksi HTTPS dan hanya CA sistem; pengecualian lokal tidak membuka domain publik.

## 2026-11-29 — Link hanya di memori + envelope ulang

- Konteks: Link form tidak boleh disimpan plaintext, tetapi siswa harus bisa melanjutkan setelah HP restart.
- Pilihan: Link hasil dekripsi hanya ada di Zustand (RAM); setelah restart, `/app/exam/resume` mengirim envelope baru dan klien mendekripsi ulang. Tidak ada link di MMKV/SecureStore/log.
- Alternatif yang ditolak: Menyimpan link terenkripsi di HP (menambah permukaan serangan) atau memaksa claim ulang (token sudah terpakai).
- Alasan: Sesuai PLAN 10.4 dan tetap memenuhi alur pemulihan PLAN 8.1.

## 2026-11-29 — Dependensi UI/font tambahan

- Konteks: PLAN 13 tidak mencantumkan `@fontsource`, `expo-linear-gradient`, `expo-system-ui`, atau pemisahan router admin.
- Pilihan: Font Inter/JetBrains Mono di-self-host (bukan CDN), `expo-linear-gradient` untuk logo, `expo-system-ui` untuk tema terang, dan router SPA kecil buatan sendiri (tanpa react-router).
- Alternatif yang ditolak: CDN font eksternal (dilarang AGENTS), react-router (dependensi tambahan untuk 9 rute sederhana), atau logo tanpa gradasi (tidak sesuai PLAN 12.5).
- Alasan: Semua tambahan gratis, offline, dan menjaga aturan tanpa layanan pihak ketiga.

## 2026-11-29 — Versi native library klien

- Konteks: `react-native-mmkv` v4 memerlukan Nitro Modules, sedangkan Expo SDK 58 + Hermes lebih sederhana dengan v3. `@noble/*` v2 mengubah jalur ESM yang berisiko di Metro.
- Pilihan: `react-native-mmkv` 3.3.3 dan `@noble/curves` 1.9.7 / `@noble/hashes` 1.8.0 / `@noble/ciphers` 1.3.0.
- Alternatif yang ditolak: Memaksa versi terbaru dan menambah `react-native-nitro-modules` (dependensi native ekstra yang tidak diminta PLAN).
- Alasan: API yang dipakai PLAN 10 tersedia dan sudah diuji lewat bundle Metro + tes interop envelope.

## 2026-11-29 — Multi-window dihitung keluar paksa + sinyal submit

- Konteks: PLAN 9.4 menyatakan multi-window dihitung sebagai keluar paksa; PLAN 7.4 membutuhkan sinyal `submitted_detected` sebelum finish.
- Pilihan: Klien melaporkan `MULTI_WINDOW` sebagai event; server menambah `exit_forced_count` untuk `MULTI_WINDOW` sama seperti `EXIT_FORCED`. Klien mengirim `submitted_detected` lewat heartbeat/flush (field opsional) sebelum finish.
- Alternatif yang ditolak: Multi-window hanya dicatat tanpa counter (melanggar 9.4) atau submitted hanya dikirim saat finish (server tidak bisa auto-finish saat waktu habis).
- Alasan: Perilaku sesuai PLAN dan server tetap memutuskan status akhir.

## 2026-11-29 — Screen pinning tidak otomatis

- Konteks: PLAN 9.6 menyebut screen pinning sebagai opsi yang diajukan setelah konfirmasi pengguna.
- Pilihan: Modul native menyediakan `requestScreenPinning()` tetapi UI v1 tidak memanggilnya otomatis; imersif + FLAG_SECURE + counter AppState tetap aktif.
- Alternatif yang ditolak: Memanggil `startLockTask()` otomatis (prompt sistem mengganggu alur ujian dan bergantung setelan perangkat).
- Alasan: Menghindari drama perangkat tanpa mengurangi perlindungan utama.
- **STATUS 2026-11-30: DIGANTI.** Lihat "Kunci layar ujian (kiosk-lite) diaktifkan" di bawah. Alasan penggantian: gejala lapangan menunjukkan kunci layar tidak pernah aktif, sehingga perlindungan utama yang diasumsikan tidak ada.

## 2026-11-29 — Seed OWNER lewat skrip, bukan API

- Konteks: PLAN 11.7 mewajibkan akun OWNER pertama dibuat lewat seed interaktif, bukan endpoint publik.
- Pilihan: `worker/scripts/seed-owner.mjs` menghitung PBKDF2 dan menjalankan SQL lewat Wrangler D1 (`--local`/`--remote`), dengan argumen atau prompt.
- Alternatif yang ditolak: Endpoint bootstrap `/admin/setup` (bisa disalahgunakan siapa pun yang menemukannya).
- Alasan: Sesuai PLAN dan aman untuk deployment pertama.

## 2026-11-29 — Detail perilaku mobile dan target sentuh

- Konteks: PLAN menyebut `onMultiWindowChanged(cb)` di modul native, fullscreen immersive, dan timestamp event; tidak semua detail ini diatur untuk implementasi nyata.
- Pilihan: Multi-window dipantau dengan polling native 2 detik saat S6 (bukan callback native), status bar + navigation bar disembunyikan selama S6, event offline/grace memakai `ts` server saat diterima dan durasi nyata dari `detail.duration_sec`, serta semua tombol/input AdminUjian memakai target sentuh minimal 44px.
- Alternatif yang ditolak: Membuat listener native tambahan yang bergantung pada lifecycle Activity (lebih rapuh), menyimpan timestamp klien sebagai kebenaran (bisa dimanipulasi), atau mempertahankan tombol 36–40px (melanggar PLAN 11.6).
- Alasan: Perilaku sesuai tujuan PLAN, audit durasi offline tetap akurat, dan UI nyaman di HP 360px.

## 2026-11-29 — Alamat paket Android default

- Konteks: PLAN 12.6 meminta `id.smk.ujianku` dengan `smk` diganti inisial sekolah, tetapi inisial sekolah belum diberikan.
- Pilihan: Memakai `id.smk.ujianku` sebagai default dan mendokumentasikannya di komentar `app.config.ts`/DECISIONS agar diganti sebelum rilis.
- Alternatif yang ditolak: Menebak nama sekolah (tidak valid).
- Alasan: Build tetap bisa diuji; identitas paket final adalah keputusan pemilik sekolah.

## 2026-11-29 - compileSdk 37, targetSdk tetap 36

- Konteks: Build EAS pertama gagal di `:app:checkReleaseAarMetadata` karena seluruh AAR `expo.modules.*` 58.0.x menuntut `compileSdk` minimal 37, sedangkan `expo-build-properties` dipatok ke 36.
- Pilihan: `compileSdkVersion` dinaikkan ke 37 dan `targetSdkVersion` dipertahankan 36 (Android 16). `minSdkVersion` tetap 24.
- Alternatif yang ditolak: Menaikkan `targetSdk` ke 37 juga (mengubah perilaku runtime di perangkat yang belum diuji) atau menurunkan paket Expo (bertentangan dengan SDK 58 yang sudah dipilih).
- Alasan: Android mengizinkan `compileSdk` naik terpisah dari `targetSdk`; build lolos metadata AAR tanpa mengubah perilaku runtime yang sudah diuji di Android 10+.

## 2026-11-30 — Kunci layar ujian (kiosk-lite) diaktifkan

- Konteks: Gejala lapangan: saat ujian berjalan, layar HP siswa tidak terkunci — siswa masih bisa keluar aplikasi. Diagnosa: (a) `requestScreenPinning()` memang tersedia di modul native tetapi **tidak pernah dipanggil** dari JS (keputusan 2026-11-29 di atas), sehingga `startLockTask()` tidak pernah dieksekusi; (b) tidak ada `stopLockTask()` sehingga tidak ada pasangan siklus hidup; (c) tidak ada deteksi keluar berbasis `onUserLeaveHint`/lifecycle; (d) tidak ada mekanisme kembali ke aplikasi.
- Pilihan: Mengaktifkan screen pinning otomatis saat layar S6 aktif melalui `startExamKiosk()` (memanggil `Activity.startLockTask()`), melepasnya di cleanup via `stopExamKiosk()`, menambah listener native `onUserLeavesActivity` + `onActivityEntersBackground` (Expo `OnUserLeavesActivity`/`OnActivityEntersBackground`), mencoba `bringAppToFront()` saat siswa kembali, dan mencatat tiga event audit baru: `KIOSK_PINNED`, `KIOSK_NOT_SUPPORTED`, `KIOSK_EXIT_ATTEMPT`. Semua keputusan status tetap di server.
- Alternatif yang ditolak: (1) Device Owner/MDM — dilarang PLAN 14.3 #13 dan tidak realistis untuk HP pribadi; (2) memblokir tombol home secara paksa — tidak mungkin untuk aplikasi biasa; (3) tetap tanpa pinning — terbukti tidak melindungi apa pun.
- Batasan yang harus disosialisasikan: tanpa Device Owner, Android menampilkan dialog konfirmasi pinning, siswa **tetap bisa** melepas pin dengan gestur back+recents, dan Android 10+ memblokir aplikasi menarik dirinya ke depan dari background. Karena itu pinning adalah lapisan tambahan, bukan jaminan: yang tetap menjadi pengaman utama adalah deteksi keluar + counter server (3x ? TERKUNCI) + catatan audit di berita acara.

## 2026-11-30 — Pembatasan rate limit per jenis percobaan

- Konteks: `assertNotRateLimited` sebelumnya menghitung `kind IN ('LOGIN','CLAIM')` tanpa memakai parameter `kind`. Di satu sekolah semua siswa berbagi satu IP NAT, sehingga 5 salah password LOGIN dapat memblokir seluruh CLAIM (dan sebaliknya) selama 10 menit.
- Pilihan: Hitungan dibatasi ke `kind = ?` sesuai jenis percobaan; ambang tetap 5 kegagalan per 10 menit.
- Alternatif yang ditolak: Menaikkan ambang global (melemahkan proteksi brute force) atau menghapus rate limit claim (membuka enumerasi token).
- Alasan: Kesalahan ketik login tidak boleh menjatuhkan sesi ujian yang sedang berjalan, sementara proteksi brute force per jenis tetap utuh.

## 2026-11-30 — Claim token dibuat atomik (compare-and-swap)

- Konteks: `/app/exam/claim` memeriksa `token.used_at IS NULL` lalu menulis sesi dan menandai token dalam `batch` terpisah. Dua request paralel bisa lolos pemeriksaan dan menghasilkan error unique-constraint mentah (500 `INTERNAL`) alih-alih `TOKEN_SUDAH_DIPAKAI`.
- Pilihan: `UPDATE token SET used_at = ? WHERE id = ? AND used_at IS NULL` dijalankan lebih dulu; bila `meta.changes = 0` ? `TOKEN_SUDAH_DIPAKAI` (409). Bila INSERT sesi gagal, reservasi dibatalkan (`used_at = NULL`) supaya siswa bisa mencoba lagi.
- Alternatif yang ditolak: Membungkus keduanya dalam satu transaksi D1 (D1 tidak mendukung transaksi interaktif) atau membiarkan error 500.
- Alasan: Server tetap otoritatif, siswa mendapat kode error yang benar, dan token tidak "terbakar" tanpa sesi.

## 2026-11-30 — Relaksasi pemeriksaan tanda tangan APK pada build debug

- Konteks: `apkSignatureValid()` mengembalikan `true` bila APK `debuggable`, karena build debug ditandatangani sertifikat berbeda. Perilaku ini dipertahankan, tetapi komentar kode sebelumnya tidak menjelaskan konsekuensinya.
- Pilihan: Tetap `true` untuk build `debuggable` + komentar eksplisit + catatan bahwa APK debug TIDAK BOLEH dibagikan ke siswa. Build release selalu memverifikasi hash sungguhan.
- Alternatif yang ditolak: Mengembalikan `false` pada build debug (membuat dev client tidak bisa dipakai menguji alur preflight sama sekali).
- Alasan: Dev client harus bisa dipakai menguji alur; risiko diselesaikan lewat disiplin distribusi APK release.

## 2026-11-30 — Izin Android yang dipangkas

- Konteks: `app.config.ts` mendeklarasikan `WRITE_SETTINGS`, dan `READ_MEDIA_IMAGES` dideklarasikan ganda (app.config + AndroidManifest modul `ujianku-core`).
- Pilihan: `WRITE_SETTINGS` dihapus (slider memakai `setBrightnessAsync` yang hanya mengubah kecerahan window dan tidak butuh izin); panggilan `Brightness.requestPermissionsAsync()` dihapus karena membuka layar setelan sistem sehingga aplikasi terlempar ke background dan memicu `EXIT_FORCED` palsu; `READ_MEDIA_IMAGES` disisakan satu deklarasi di `app.config.ts` dan ditambahkan `ScreenCapture.requestPermissionsAsync()` agar listener screenshot benar-benar bekerja di Android 13 ke bawah.
- Alternatif yang ditolak: Mempertahankan `WRITE_SETTINGS` + `setSystemBrightnessAsync` (mengubah kecerahan sistem global, keluar dari aplikasi saat meminta izin).
- Alasan: Prinsip izin minimum; sekaligus memperbaiki bug event `SCREENSHOT_ATTEMPT` yang selama ini tidak pernah terkirim.

## 2026-11-30 — Kursor keyset untuk polling monitor

- Konteks: kursor polling memakai `since = ts` event terakhir dengan filter `e.ts > ?`. Event yang ditulis pada milidetik yang sama (umum karena event dibatch) bisa terlewat permanen, sehingga badge merah tidak muncul di monitor guru.
- Pilihan: Kursor opaque `"<ts>|<id>"` dengan kondisi `(e.ts > ? OR (e.ts = ? AND e.id > ?))`. Respons monitor mengembalikan `next_cursor`; parameter `since` lama tetap didukung untuk kompatibilitas.
- Alternatif yang ditolak: filter `>=` + dedupe klien (tetap bisa melewatkan event bila lebih dari 200 event berbagi timestamp), atau menaikkan limit (boros kuota).
- Alasan: Keyset pagination deterministik; dibuktikan dengan 3 event bertimestamp identik yang terkirim tepat satu kali.

## 2026-11-30 — Expire sesi massal di monitor (bukan per siswa)

- Konteks: endpoint monitor memanggil `expireSesiIfNeeded` di dalam loop siswa, sehingga satu polling bisa menjalankan puluhan query berurutan ke D1 setiap 15 detik.
- Pilihan: `expireSesiBatch()` mengelompokkan sesi kedaluwarsa menjadi satu UPDATE untuk `SELESAI` dan satu untuk `WAKTU_HABIS`, lalu menulis event audit dalam satu batch. `expireSesiIfNeeded` tetap ada untuk jalur per-sesi (heartbeat, finish, extra-time).
- Alternatif yang ditolak: membiarkan N+1 (berisiko menembus kuota D1), atau memindahkan expire ke cron (monitor jadi menampilkan status basi sampai cron jalan).
- Alasan: Hasil identik dengan biaya query tetap, berapa pun jumlah siswanya.

## 2026-11-30 — Sanitasi detail event dari klien

- Konteks: `detail` event klien divalidasi sebagai `z.record(z.unknown())` lalu disimpan apa adanya ke `event_log` yang append-only. Klien yang dimodifikasi bisa mengisi berita acara dengan data sampah atau menyisipkan informasi sensitif.
- Pilihan: Whitelist field per tipe event (mis. `EXIT_FORCED` hanya `duration_ms`), nilai numerik dibulatkan dan harus finite, string dipotong 64 karakter, total payload dibatasi 512 byte; field di luar daftar dibuang.
- Alternatif yang ditolak: menolak seluruh event bila ada field asing (bisa menghilangkan bukti pelanggaran yang sah dari build lama), atau membiarkannya (audit tidak bisa dipercaya).
- Alasan: Audit tetap menerima informasi yang dibutuhkan berita acara, tanpa mempercayai klien soal bentuk data.

## 2026-11-30 — Header keamanan untuk SPA dan API

- Konteks: worker menyajikan SPA admin tanpa CSP/X-Frame-Options. Token ada di header Authorization (bukan cookie) sehingga tidak ada permukaan CSRF, tetapi clickjacking dan MIME sniffing tetap terbuka.
- Pilihan: Middleware menambahkan `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, dan CSP untuk respons `text/html` saja. Karena header dari binding aset bersifat immutable, respons dibungkus ulang dengan `new Response(...)`.
- Alternatif yang ditolak: mengatur header di `_headers` file statis (tidak berlaku untuk fallback SPA yang digenerate worker), atau CSP ketat tanpa `'unsafe-inline'` untuk style (Tailwind/Vite menyuntik style inline).
- Alasan: Hardening murah tanpa menyentuh alur bisnis; dibuktikan SPA tetap memuat dan API tetap melayani.

## 2026-11-30 — Token warna turunan di palet PLAN 12.2

- Konteks: audit menemukan banyak kelas Tailwind di luar palet (`text-red-800`, `border-blue-200`, `bg-zinc-100`, dst.) di 11 file admin, sehingga warna tidak bisa diaudit terhadap PLAN 12.2.
- Pilihan: Menambahkan token turunan resmi ke blok `@theme`: `danger-text`, `danger-border`, `danger-strong-border`, `danger-hover`, `success-text/border`, `warning-text/border`, `primary-border`, `offline-bg/border`. Semua kelas acak diganti token ini.
- Alternatif yang ditolak: memaksa hanya 8 warna dasar PLAN 12.2 (teks merah di atas latar merah muda jadi tidak terbaca), atau membiarkan skala Tailwind (tidak konsisten).
- Alasan: Satu sumber kebenaran warna; PLAN 12.2 perlu ditambah 9 baris token turunan agar dokumen dan kode sinkron (menunggu keputusan pemilik).

## 2026-11-30 — Konsolidasi dokumentasi menjadi 3 file

- Konteks: root repo berisi 7 file .md besar (AGENTS, PLAN, DESIGN, DECISIONS, PANDUAN-BUILD-DAN-DEPLOY, LAPORAN-AUDIT, KEPUTUSAN-SEDERHANA) yang saling tumpang tindih dan menyulitkan pemilik proyek (bukan programmer) maupun agent AI.
- Pilihan: Dokumentasi harian di root = README.md (untuk manusia), AGENTS.md (aturan AI, dipangkas ±120 baris), PANDUAN-DEPLOY.md (gabungan setup + deploy + build APK), plus DECISIONS.md sebagai log keputusan. PLAN, DESIGN, LAPORAN-AUDIT, dan KEPUTUSAN-SEDERHANA dipindah ke docs/ sebagai arsip dengan header penanda.
- Alternatif yang ditolak: menghapus PLAN/DESIGN (menghilangkan rujukan nomor bagian yang dipakai AGENTS.md), atau membiarkan 7 file di root (masalah awal tidak selesai).
- Alasan: Satu pintu masuk untuk manusia dan satu untuk AI; arsip tetap ada agar nomor bagian PLAN (mis. PLAN 12.2, PLAN 14.2 #5) masih bisa dirujuk.

## 2026-11-30 � Konsolidasi dokumentasi (permintaan pemilik)

- Konteks: Pemilik (bukan programmer) menyatakan 7 file .md di root membingungkan dirinya dan agent. Ia meminta cukup `AGENTS.md`, `README.md`, dan satu panduan deploy.
- Pilihan: Root hanya berisi 4 file resmi: `README.md` (manusia), `AGENTS.md` (aturan AI), `PANDUAN-DEPLOY.md` (deploy + build), `DECISIONS.md` (log keputusan). Spesifikasi teknis lengkap (`PLAN`), referensi desain (`DESIGN`), dan arsip audit dipindah ke `docs/` tanpa menghapus isinya. AGENTS.md aturan 10 diperbarui: DILARANG membuat file dokumentasi baru di luar daftar itu.
- Alternatif yang ditolak: Menghapus PLAN (kehilangan spesifikasi kontrak API & kripto yang masih dirujuk), menyatukan PLAN ke AGENTS.md (AGENTS jadi 1200+ baris, makin berat dibaca agent), atau membiarkan seperti sekarang (masalah tetap).
- Alasan: Dokumen yang dipakai harian jadi sedikit dan berbahasa manusia; arsip tetap tersedia bila butuh detail.
