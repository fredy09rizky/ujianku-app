# DECISIONS — UjianKu / AdminUjian

Catatan keputusan yang tidak diatur eksplisit di `docs/PLAN-UjianKu-AdminUjian.md` atau
yang perlu penjelasan tambahan. Format mengikuti AGENTS.md bagian 9.

> Ringkasan dokumentasi: `README.md` (untuk manusia), `AGENTS.md` (aturan AI),
> `PANDUAN-DEPLOY.md` (deploy + build APK), `DECISIONS.md` (file ini).
> Folder `docs/` berisi dua berkas: `PLAN-UjianKu-AdminUjian.md` (spesifikasi) dan
> `SISA-PEKERJAAN.md` (antrean kerja aktif).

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

## 2026-11-30 — Token warna turunan di palet PLAN 12.2 (DISETUJUI PEMILIK)

- Konteks: audit menemukan banyak kelas Tailwind di luar palet (`text-red-800`, `border-blue-200`, `bg-zinc-100`, dst.) di 11 file admin, sehingga warna tidak bisa diaudit terhadap PLAN 12.2.
- Pilihan: Menambahkan token turunan resmi ke blok `@theme`: `danger-text`, `danger-border`, `danger-strong-border`, `danger-hover`, `success-text/border`, `warning-text/border`, `primary-border`, `offline-bg/border`. Semua kelas acak diganti token ini. Pemilik menyetujui 30 Nov 2026; 11 baris token turunan kini tercantum di PLAN 12.2 sehingga dokumen dan kode sinkron.
- Alternatif yang ditolak: memaksa hanya 8 warna dasar PLAN 12.2 (teks merah di atas latar merah muda jadi tidak terbaca), atau membiarkan skala Tailwind (tidak konsisten).
- Alasan: Satu sumber kebenaran warna; PLAN 12.2 sudah diperbarui, tidak ada lagi status menggantung.

## 2026-11-30 — Kunci layar: melepas sematan dihitung keluar paksa

- Konteks: uji lapangan pemilik menemukan siswa bisa melepas sematan layar (unpin) lalu keluar-masuk aplikasi tanpa hukuman. Deteksi lama hanya memakai `AppState` dengan ambang 5 detik, sehingga melepas sematan tanpa keluar aplikasi tidak terdeteksi sama sekali, dan aplikasi tidak menyematkan ulang.
- Pilihan: (1) memantau `isKioskActive()` tiap ±1,5 detik saat aplikasi di depan; (2) saat status berubah tersemat→tidak tersemat, kirim `KIOSK_EXIT_ATTEMPT` (detail `via: "UNPIN"`) **dan** `EXIT_FORCED` sehingga counter server bertambah, lalu sematkan ulang otomatis; (3) melepas sematan lewat alur panel jaringan yang disengaja TIDAK dihitung.
- Alternatif yang ditolak: menurunkan ambang `AppState` 5 detik menjadi 0 (menghukum gangguan nyata seperti panggilan masuk dan tidak menangkap unpin tanpa background); atau memakai Device Owner/MDM (dilarang PLAN 14.3 #13 dan tidak realistis untuk HP pribadi siswa).
- Alasan: Pemilik memutuskan melepas sematan adalah tindakan sengaja keluar dari mode ujian. Server tetap satu-satunya yang menghitung (client hanya melapor), dan sematan dipulihkan otomatis tanpa campur tangan siswa.

## 2026-11-30 — Tombol Jaringan hanya aktif saat offline

- Konteks: dalam mode lock task (tersemat), Android memblokir pembukaan aktivitas lain sehingga `Settings.Panel.ACTION_INTERNET_CONNECTIVITY` tidak pernah muncul. Tombol Jaringan jadi mati total padahal justru dibutuhkan saat koneksi putus.
- Pilihan: tombol Jaringan **hanya aktif ketika perangkat offline**. Saat ditekan: tandai alur panel jaringan (agar tidak dihitung keluar paksa), lepas sematan sementara, buka panel, tutup WebView dengan penutup "memperbaiki jaringan", pantau `NetInfo`, lalu sematkan ulang dan kirim heartbeat begitu online. Batas tunggu 120 detik, setelah itu sematkan ulang dengan pesan jujur bahwa waktu ujian tetap berjalan.
- Alternatif yang ditolak: menampilkan panduan teks saja (siswa tidak bisa memperbaiki jaringan sendiri saat tersemat); atau membiarkan tombol selalu aktif (membuka celah keluar aplikasi tanpa alasan).
- Alasan: Menyelesaikan masalah nyata tanpa melonggarkan aturan: keluar dari alur ini tetap tercatat lewat `KIOSK_EXIT_ATTEMPT` untuk audit, tetapi tidak dihukum karena memang disengaja oleh aplikasi.

## 2026-11-30 — Hash tanda tangan APK dipindah ke resource native

- Konteks: audit #73 (Kritis). `apkSignatureValid(expectedSha256)` menerima nilai pembanding dari JavaScript. Siapa pun yang mem-patch bytecode Hermes di dalam APK dapat mengganti nilai itu sehingga pemeriksaan tanda tangan selalu lolos — lapisan "APK resmi" jadi hiasan.
- Pilihan: Nilai pembanding dipindah ke resource Android yang dikompilasi. Config plugin baru `apps/mobile/plugins/with-apk-signature-hash.js` menulis `res/values/ujianku_security.xml` saat build dari `EXPO_PUBLIC_APK_SIGNATURE_SHA256`. Fungsi Kotlin `apkSignatureValid()` kini **tanpa argumen**: membaca resource `ujianku_expected_apk_signature_sha256` lewat `getIdentifier`, dan **gagal tertutup** (return false) bila resource kosong pada build rilis. Nilai juga tidak lagi disalin ke `extra` di `app.config.ts`, sehingga tidak ikut ke bundle JS.
- Alternatif yang ditolak: menyimpan hash di `strings.xml` statis yang di-commit (harus diedit manual tiap ganti sertifikat, rawan lupa), atau menaruhnya di native code sebagai konstanta Kotlin (tetap bisa di-patch, hanya lebih repot).
- Alasan: Mengubah resource terkompilasi memaksa re-sign APK, dan sertifikat baru itulah yang terdeteksi. Nilai bukan rahasia (ini fingerprint publik sertifikat rilis kita sendiri), jadi tidak ada masalah menyimpannya di APK.

## 2026-11-30 — Pemeriksaan CA yang gagal dibedakan dari "tidak ada CA"

- Konteks: audit #76. `hasUserCa()` menelan semua exception menjadi `false`, sehingga keystore yang tidak terbaca terlihat persis seperti perangkat bersih — deteksi CA bisa mati diam-diam tanpa ada yang tahu.
- Pilihan: Fungsi native melempar `IllegalStateException("CA_USER_CHECK_UNAVAILABLE")` bila store tidak bisa diakses. Lapisan JS menangkapnya menjadi `userCaCheckFailed`, mengirim `ca_check_failed: true` (field opsional di `preflightSchema`, agar APK lama tetap kompatibel), dan UI menampilkan status "warn" dengan teks jujur. Server mencatat event baru **`PREFLIGHT_TAK_LENGKAP`** dengan `detail: { bagian: "CA" }` dan memberi peringatan, tetapi **tidak memblokir** ujian.
- Alternatif yang ditolak: memakai `USER_CA_BLOKIR` untuk kasus ini (menyesatkan guru — tidak ada yang diblokir), atau memblokir ujian saat pemeriksaan gagal (menghukum siswa atas bug perangkat kita).
- Alasan: Server-authoritative tetap terjaga, guru tetap melihat sinyal (gelombang kegagalan jadi terlihat), dan siswa tak bersalah tidak kehilangan hak ujian.

## 2026-11-30 — Deteksi Magisk lewat nama paket + panel jaringan API < 29

- Konteks: audit #77 dan #79. (a) Deteksi root hanya memeriksa path `/data/adb/*` yang memang tidak terbaca aplikasi biasa, sehingga Magisk lolos. (b) Untuk Android < 10, `openInternetPanel()` membuka Settings penuh yang membuat aplikasi ke background dan memicu `EXIT_FORCED` palsu.
- Pilihan: (a) Menambahkan pemeriksaan 9 nama paket root manager (termasuk `com.topjohnwu.magisk`) sebagai sinyal tambahan. (b) `openInternetPanel()` kini mengembalikan `Boolean`; pada API < 29 mengembalikan `false` tanpa membuka Settings, lalu lapisan JS menampilkan panduan teks ("nyalakan Wi-Fi lewat panel notifikasi") dan tidak melepas sematan.
- Alternatif yang ditolak: (a) memeriksa mount flags `/proc/mounts` (butuh parsing rapuh dan bisa false positive pada ROM tertentu). (b) membuka Settings tetap seperti sebelumnya (menghukum siswa yang hanya ingin memperbaiki internet).
- Alasan: Keduanya menutup celah nyata dengan perubahan kecil, tanpa Device Owner/MDM dan tanpa melanggar PLAN 14.3.

## 2026-11-30 — Cleartext localhost hanya untuk build pengembangan

- Konteks: audit #81. Network Security Config mengizinkan cleartext untuk `localhost`/`127.0.0.1`/`10.0.2.2` di **semua** build, termasuk produksi.
- Pilihan: Config plugin memilih isi `network_security_config.xml` berdasarkan `EXPO_PUBLIC_DEV_API === "1"`. Pada build rilis, blok `domain-config` tidak ditulis sama sekali sehingga hanya HTTPS yang diizinkan; `base-config` tetap `cleartextTrafficPermitted="false"`.
- Alternatif yang ditolak: menghapus pengecualian sepenuhnya (pengembangan lokal di HP fisik via `10.0.2.2`/LAN jadi tidak mungkin), atau menambahkan alamat LAN tertentu (harus diubah tiap kali IP berganti).
- Alasan: Produksi tidak boleh punya pengecualian cleartext sama sekali, sedangkan alur kerja pengembangan tetap utuh. Dibuktikan dengan menjalankan kedua cabang plugin dan membandingkan XML yang dihasilkan.

## 2026-11-30 — Berita acara dibuka sebagai iframe sandbox, bukan document.write

- Konteks: audit #82. `openHtmlDocument()` menulis HTML berita acara ke jendela baru dengan `popup.document.write(html)`. Aman hari ini karena server meng-escape semua field, tetapi rapuh: satu field tak ter-escape di masa depan berarti eksekusi skrip di origin sesi admin.
- Pilihan: HTML diambil lewat `fetchBlob`, dibungkus `Blob` `text/html`, lalu dimuat sebagai `src` sebuah `<iframe sandbox="allow-same-origin allow-modals">` di halaman pembungkus. Skrip di dalam dokumen **dilarang** (`allow-scripts` tidak diberikan), tetapi CSS `@media print` tetap berlaku. Tombol "Cetak" berada di halaman pembungkus (kode induk, bukan skrip dokumen) dan memanggil `iframe.contentWindow.print()`.
- Alternatif yang ditolak: membuka blob URL langsung di tab baru (tidak bisa menyediakan tombol cetak terpadu dan kehilangan konteks UI), atau tetap `document.write` (rapuh terhadap perubahan server).
- Alasan: Skrip dari dokumen tidak pernah dieksekusi, sementara guru tetap bisa mencetak/menyimpan PDF. Konsekuensi yang diterima: dialog cetak tidak lagi muncul otomatis, guru menekan tombol "Cetak" (Ctrl+P tetap berfungsi sebagai cadangan).

## 2026-11-30 — Batas keluar paksa dikirim di payload monitor

- Konteks: kartu monitor guru menampilkan hitungan "Keluar paksa: 2/3" dengan pembagi **hardcoded 3**, padahal batas sebenarnya berasal dari setting `max_exit_forced` (1–10). Guru bisa salah membaca apakah siswa hampir terkunci. Memuat `/admin/settings` terpisah akan menambah satu request per polling 15 detik dan melanggar aturan "monitor 1 request agregat" (PLAN 14.2 #8).
- Pilihan: Menambahkan field `batas: { max_exit_forced, max_backup_token_per_sesi }` pada payload `B9` (`GET /admin/monitor`). Nilainya diambil dari `settings` yang **sudah** dimuat route itu, jadi tidak ada query atau request tambahan. SPA memakai `data.batas` untuk pembagi kartu dan kalimat batas token cadangan.
- Alternatif yang ditolak: request `/admin/settings` terpisah dari monitor (melanggar aturan kuota agregat), atau mengirim `max_exit_forced` per baris siswa (duplikasi 300x per poll).
- Alasan: Guru melihat batas yang benar tanpa biaya kuota tambahan; sumber kebenaran tetap server.

## 2026-11-30 — Konsolidasi dokumentasi tahap 2 (keputusan pemilik)

- Konteks: setelah konsolidasi tahap 1 (root 4 berkas), pemilik masih merasa dokumentasi membingungkan: 4 berkas di `docs/` saling bertentangan, dan `AGENTS.md` menyebut `docs/` sebagai "arsip" padahal satu-satunya daftar sisa pekerjaan justru ada di sana.
- Pilihan: `docs/` menyusut dari 4 menjadi 2 berkas. `docs/DESIGN.md` dihapus (isinya salinan Vercel dengan palet hitam yang menyesatkan; prinsip layout dipindah ke PLAN 12.3). `docs/LAPORAN-AUDIT.md` dan `docs/KEPUTUSAN-SEDERHANA.md` dilebur menjadi `docs/SISA-PEKERJAAN.md` yang berstatus **antrean kerja aktif**: temuan terbuka, 15 keputusan pemilik + status eksekusinya, prasyarat uji HP fisik, dan daftar fitur yang ditunda. `PLAN` dipertahankan utuh karena nomor bagiannya masih dirujuk di seluruh kode dan aturan.
- Alternatif yang ditolak: menghapus seluruh `docs/` (spesifikasi kontrak API/kripto hilang); atau mempertahankan struktur lama dan hanya memperbaiki yang bertentangan (keluhan "terlalu banyak berkas" tidak selesai).
- Alasan: Berkas harian tetap sedikit, tapi tidak ada informasi yang hilang. Riwayat lengkap 124 temuan tetap tersedia lewat `git log -- docs/LAPORAN-AUDIT.md`.

## 2026-11-30 — Hierarki dokumen dibalik: kode menang

- Konteks: `AGENTS.md` menyatakan "PLAN SELALU MENANG", tetapi PLAN bertanggal 29 Nov sudah beberapa kali digantikan keputusan 30 Nov (salt HKDF = IV, `finish_mode = LOCKED`, kiosk-lite, token warna turunan, resume endpoint). Membiarkan PLAN di puncak membuat agent mengikuti aturan yang sudah usang.
- Pilihan: hierarki baru — (1) kode + `DECISIONS.md`, (2) `AGENTS.md`, (3) `PLAN` untuk detail yang belum digantikan, (4) `docs/SISA-PEKERJAAN.md`, (5) `README`/`PANDUAN` untuk manusia.
- Alternatif yang ditolak: menyunting PLAN agar mutakhir setiap kali ada keputusan (rawan melupakan, dan nomor bagian bergeser sehingga rujukan "PLAN 12.2" di kode jadi salah).
- Alasan: Keputusan bertanggal selalu lebih baru daripada spesifikasi; kode adalah satu-satunya yang benar-benar berjalan. PLAN tetap berguna sebagai rujukan detail yang stabil.

## 2026-11-30 — Konsolidasi dokumentasi (permintaan pemilik)

- Konteks: Pemilik (bukan programmer) menyatakan 7 file .md di root membingungkan dirinya dan agent. Ia meminta cukup `AGENTS.md`, `README.md`, dan satu panduan deploy.
- Pilihan: Root hanya berisi 4 file resmi: `README.md` (manusia), `AGENTS.md` (aturan AI), `PANDUAN-DEPLOY.md` (deploy + build), `DECISIONS.md` (log keputusan). Spesifikasi teknis lengkap (`PLAN`), referensi desain (`DESIGN`), dan arsip audit dipindah ke `docs/` tanpa menghapus isinya. AGENTS.md aturan 10 diperbarui: DILARANG membuat file dokumentasi baru di luar daftar itu.
- Alternatif yang ditolak: Menghapus PLAN (kehilangan spesifikasi kontrak API & kripto yang masih dirujuk), menyatukan PLAN ke AGENTS.md (AGENTS jadi 1200+ baris, makin berat dibaca agent), atau membiarkan seperti sekarang (masalah tetap).
- Alasan: Dokumen yang dipakai harian jadi sedikit dan berbahasa manusia; arsip tetap tersedia bila butuh detail.

## 2026-12-01 — Pesan error API memakai kalimat Indonesia dari ERROR_MESSAGES

- Konteks: verifikasi 1 Des 2026 menemukan `WorkerError` memakai `super(message ?? code)`. Sekitar 15 pemanggilan seperti `new WorkerError("SESI_KEDALUARSA", undefined, 401)` mengirim kode mentah sebagai `error.message`, sehingga fallback `ERROR_MESSAGES` di `response.ts` tidak pernah terpakai. Ini bertentangan dengan contoh envelope PLAN 6.1 yang menampilkan kalimat.
- Pilihan: konstruktor `WorkerError` mengisi pesan dengan `ERROR_MESSAGES[code]` bila pemanggil tidak memberi pesan. `fail()` tetap memakai fallback yang sama.
- Alternatif ditolak: menambahkan pesan ke seluruh ±80 pemanggilan (memakan banyak baris tanpa manfaat), atau membiarkan kode mentah dan berharap klien memetakannya (ditolak: layar mobile menampilkan `message` apa adanya).
- Alasan: dua baris perubahan membuat semua pemanggil benar sekaligus; kode error tidak berubah sehingga tidak ada klien yang rusak.

## 2026-12-01 — Event pemeriksaan perangkat pra-sesi dikaitkan ke sesi di monitor

- Konteks: `EMULATOR_BLOKIR`, `ROOT_BLOKIR`, `USER_CA_BLOKIR`, `SIGNATURE_BLOKIR`, dan `PREFLIGHT_TAK_LENGKAP` ditulis sebelum token di-claim, jadi tidak punya `ujian_id`/`sesi_id`. `flagsForExam` mengelompokkan per `sesi_id`, sehingga guru tidak pernah melihat blokir perangkat dan penanda `DEVICE_CHANGED`/`REPEATED_CLAIM_FAILURE` (keputusan pemilik 30 Nov) tidak pernah menyala.
- Pilihan: `flagsForExam` menambah kueri kedua yang memasangkan event pra-sesi ke sesi siswa yang sama bila event terjadi maksimal 2 jam sebelum `started_at`. Tidak ada kolom/migrasi baru dan tidak ada event yang digandakan.
- Alternatif ditolak: menambah `token`/`ujian_id` pada body A2 (butuh APK baru; APK lama tidak mengirimnya), atau menyalin ulang event saat claim (menggandakan `event_log` yang append-only).
- Alasan: server tetap sumber keputusan, guru langsung melihat blokir perangkat pada kartu monitor dan kolom Catatan berita acara, dan batas 2 jam mencegah event ujian lain ikut terbawa.

## 2026-12-01 — Offline total dan offline panjang masuk berita acara

- Konteks: PLAN 18.3 meminta kolom Catatan memuat offline total dan bagian anomali memuat "offline panjang"; kenyataannya berita acara hanya memuat counter keluar paksa + flag. Perhitungan offline sudah ada di ekspor rekap (B14) tetapi ditulis lokal di `exports.ts`.
- Pilihan: perhitungan dipindah ke `worker/src/lib/offline.ts` (`offlineEpisodes`, `offlineTotals`, `detailDuration`) dan dipakai B14 + B15. Berita acara menambah "Offline total N menit" di Catatan dan baris "Offline panjang" untuk episode ≥ `offline_tolerance_sec`.
- Alternatif ditolak: menduplikasi rumus di berita acara (dua dokumen resmi bisa memberi angka berbeda).
- Alasan: dua dokumen resmi memakai satu sumber hitungan; ambang mengikuti setting, bukan angka hardcoded.

## 2026-12-01 — QR kartu token dibuat per halaman dan tabel token dipaginasi

- Konteks: audit #11. W4 membuat QR untuk semua token sekaligus saat halaman dibuka; 300 siswa berarti 300 data-URL PNG dan UI membeku. Halaman cetak memang butuh semua QR, tetapi tidak perlu saat halaman baru dibuka.
- Pilihan: tabel token dipaginasi 8 baris (sama dengan 1 halaman cetak) dan QR hanya dibuat untuk baris pada halaman aktif. Saat guru menekan "Cetak kartu", QR yang belum ada dibuat bertahap per 8 dengan progres, lalu dialog print dibuka setelah satu frame render.
- Alternatif ditolak: membuat QR saat idle di latar belakang (tetap 300 data-URL di memori tanpa perlu), atau hanya mengecilkan ukuran QR (tidak menyelesaikan jumlahnya).
- Alasan: beban awal konstan 8 QR; hasil cetak tetap lengkap dan identik.

## 2026-12-01 — `seed-owner` menolak password lewat argumen

- Konteks: audit #41. Password lewat `--password` terlihat di daftar proses dan riwayat shell; versi sebelumnya hanya memberi peringatan.
- Pilihan: argumen `--password` ditolak (exit 1) dengan pesan yang mengarahkan ke prompt interaktif atau variabel lingkungan `SEED_OWNER_PASSWORD`. Prompt tetap tersedia untuk manusia; jalur non-interaktif memakai variabel lingkungan.
- Alternatif ditolak: tetap menerima argumen dengan peringatan (kebiasaan buruk berlanjut), atau hanya mendukung prompt (skrip otomasi tidak bisa dipakai).
- Alasan: menutup kebocoran tanpa menghilangkan kemampuan seeding otomatis; README dan PANDUAN-DEPLOY diperbarui.

## 2026-12-01 — Teks Dashboard tidak lagi mengklaim auto-refresh

- Konteks: kotak info Dashboard menulis "Data diperbarui otomatis tiap 15 detik", padahal halaman hanya memuat saat dibuka dan lewat tombol "Muat ulang". Polling 15 detik hanya ada di Monitor (PLAN 11.3); menambah polling Dashboard akan menambah request yang tidak diminta PLAN.
- Pilihan: teks diganti menjadi "Dashboard dimuat saat halaman dibuka. Tekan Muat ulang untuk memperbarui angkanya."
- Alternatif ditolak: menambahkan interval 15 detik di Dashboard (melanggar semangat penghematan kuota dan tidak ada di PLAN).
- Alasan: PLAN 14.5 #22 melarang menampilkan fitur yang belum ada; teks harus jujur.

## 2026-12-01 — Pembatas heartbeat/event di server (jaga kuota D1)

- Konteks: temuan N2. Tidak ada batas server untuk `/app/heartbeat` dan `/app/event`. Klien normal mengirim 1 heartbeat per 90 detik dan paling banyak 50 event per flush, tetapi klien yang dimodifikasi bisa membanjiri endpoint ini (1 UPDATE per heartbeat, ≤50 insert per flush) sampai kuota 100.000 tulis/hari habis dan seluruh ujian di sekolah gagal dengan `KUOTA_HARIAN`.
- Pilihan (pemilik: N2=A): `appTrafficAllowed()` di `worker/src/lib/rate-limit.ts` membatasi **8 request/menit** dan **100 event/menit** per sesi di memori isolate. Kelebihan dijawab dengan payload normal tetapi semua penulisan dilewati. Lapis kedua di route heartbeat: beat tanpa event dan tanpa sinyal submit yang datang <20 detik setelah beat terakhir tidak menulis apa pun.
- Alternatif ditolak: pembatas berbasis tabel D1 (setiap pengecekan justru menambah tulisan sehingga memperburuk masalah), atau membalas `429` (klien akan mengulang dan menambah beban; siswa normal dengan jaringan buruk bisa ikut terhukum). Pembatas in-memory tidak sempurna lintas isolate, tetapi tetap memotong biaya abuse secara drastis.
- Alasan: ambang jauh di atas pemakaian nyata, tidak ada perubahan APK, dan biaya abuse berubah dari tak terbatas menjadi terbatas.

## 2026-12-01 — Nomor halaman berita acara: diterima cara browser

- Konteks: keputusan pemilik #3. Browser (Chrome/Edge) tidak menyediakan "Halaman n dari m" lewat CSS print. Dokumen sekarang memiliki penanda identitas di setiap lembar (nomor ujian, judul, kelas, waktu cetak) tetapi tanpa nomor halaman.
- Pilihan (pemilik: N3=A): diterima. Guru memakai opsi "Headers and footers" pada dialog cetak (nomor halaman otomatis) atau menulis nomor tangan.
- Alternatif ditolak: menyusun ulang dokumen menjadi lembar tetap agar nomor bisa dicetak (menambah waktu pengembangan dan berisiko berbeda antar browser), atau menghapus penanda identitas.
- Alasan: penanda identitas sudah cukup untuk mengurutkan lembar; penomoran otomatis dinilai tidak sebanding dengan biayanya. Dapat ditinjau ulang bila berita acara perlu diarsipkan formal.

## 2026-12-01 — Ukuran APK: tetap satu APK dua arsitektur

- Konteks: temuan N4. APK 45,37 MB terdiri dari library 64-bit ±22 MB + 32-bit ±15 MB + kode/aset ±11 MB, sedangkan target PLAN 15 adalah <30 MB.
- Pilihan (pemilik: N4=C): tetap satu APK untuk dua arsitektur agar semua HP, termasuk Android lama/32-bit, bisa memasang. Target ukuran <30 MB tidak dikejar.
- Alternatif ditolak: APK 64-bit saja (±30 MB, HP 32-bit tidak bisa memasang), atau dua APK terpisah (guru harus memilih file yang benar).
- Alasan: kemudahan distribusi dan jaminan semua HP bisa memasang dinilai lebih penting daripada ukuran unduhan.

## 2026-12-01 — Istilah resmi diseragamkan menjadi "ujian"

- Konteks: popup resmi (PLAN 18.1) dan judul berita acara (PLAN 18.3) memakai "ulangan", sedangkan teks UI lain sejak 30 Nov memakai "ujian". Pemilik memilih satu istilah untuk semuanya.
- Pilihan (pemilik: N8=B): semua teks diubah ke "ujian" — `packages/shared/src/copy.ts`, header berita acara, meta description web admin, dan PLAN 18.1/18.3 ikut disunting agar tetap menjadi acuan yang konsisten.
- Alternatif ditolak: membiarkan campuran (membingungkan siswa dan guru), atau mempertahankan "ulangan" hanya di dokumen cetak.
- Alasan: satu istilah untuk satu hal. Perubahan pada `copy.ts` baru terlihat di perangkat setelah APK baru dibangun, jadi masuk ke siklus build berikutnya.

## 2026-12-01 — CI otomatis tidak dipasang

- Konteks: temuan N9. Pemeriksaan kode (typecheck, smoke, ui) dijalankan manual sebelum commit/deploy; belum ada `.github/`.
- Pilihan (pemilik: N9=B): tidak memasang CI untuk sekarang; pemeriksaan tetap manual.
- Alternatif ditolak: CI minimal (typecheck + build admin + cek placeholder) yang gratis dan tidak membutuhkan rahasia.
- Alasan: keputusan pemilik. Jika nanti diinginkan, penambahannya murah (±30 menit) dan tidak mengubah kode aplikasi.

## 2026-12-03 — Resource hash tanda tangan APK dipertahankan dari resource shrinking

- Konteks: bug ditemukan pemilik saat menguji APK resmi di HP (3 Des 2026). Pemeriksaan perangkat menampilkan silang pada "APK resmi dan tidak dimodifikasi" dengan pesan "APK terdeteksi tidak asli", padahal APK berasal dari build EAS resmi. Investigasi: plugin memang menulis `res/values/ujianku_security.xml` (dibuktikan dengan `expo prebuild` lokal), tetapi di APK hasil build resource itu **tidak ada** — baik nama maupun nilainya tidak ditemukan di `resources.arsc`, sementara nama resource masih ada di `classes.dex`. Penyebabnya `enableShrinkResourcesInReleaseBuilds: true`: resource shrinker membuang string yang hanya dirujuk secara dinamis lewat `getIdentifier`, sehingga `expectedSignatureHash()` kosong dan `apkSignatureValid()` gagal-tertutup (semua perangkat ditolak).
- Pilihan: plugin `with-apk-signature-hash` kini juga menulis `res/raw/keep.xml` berisi `tools:keep="@string/ujianku_expected_apk_signature_sha256"` agar resource dipertahankan. Sebagai lapis kedua, plugin **melempar error saat EAS build** bila `EXPO_PUBLIC_APK_SIGNATURE_SHA256` kosong, sehingga APK yang tidak bisa lolos cek tanda tangan tidak pernah terkirim.
- Alternatif ditolak: mematikan `enableShrinkResourcesInReleaseBuilds` (menambah ukuran APK untuk semua resource), memindahkan hash ke konstanta Kotlin (masih bisa di-patch dan tidak menyelesaikan masalah shrinker), atau menambah argumen hash dari JavaScript (ditolak audit #73 karena bytecode Hermes bisa dipatch).
- Alasan: `res/raw/keep.xml` adalah cara resmi Android mempertahankan resource yang dirujuk secara dinamis; perbaikan hanya menyentuh plugin build (tanpa mengubah kode Kotlin), dan kegagalan build lebih baik daripada APK yang tidak bisa dipakai.

## 2026-12-03 — Resource shrinking dimatikan untuk build rilis (lanjutan bug APK)

- Konteks: percobaan pertama (`res/raw/keep.xml` + `tools:keep`, build `093c8e56`/commit `50dd479`) **tetap gagal**: di `resources.arsc` nama maupun nilai `ujianku_expected_apk_signature_sha256` tidak ditemukan, sementara plugin lain terbukti berjalan (manifest memuat `android:networkSecurityConfig`). Artinya rule keep tidak dihormati untuk resource ini pada konfigurasi AGP yang dipakai.
- Pilihan: `enableShrinkResourcesInReleaseBuilds: false` di `apps/mobile/app.config.ts`; code shrinking (R8) tetap aktif. Build final `5e25a4e0` (commit `1ef005a`) diperiksa: nama resource **dan** nilai `6490a63a…74b4` ada di `resources.arsc`, sertifikat APK sama dengan keystore proyek, 2 arsitektur. Ukuran APK 46,15 MB (+0,78 MB dari 45,37 MB).
- Alternatif ditolak: terus mengandalkan `keep.xml` (sudah terbukti gagal), menaruh hash di AndroidManifest `meta-data` + mengubah Kotlin (butuh build tambahan; disimpan sebagai cadangan bila masalah serupa muncul lagi), atau mengirim hash dari JavaScript (ditolak audit #73).
- Alasan: APK yang benar lebih penting daripada 0,78 MB, dan APK memang didominasi native library (keputusan N4=C) sehingga tidak ada target ukuran yang dilanggar.

## 2026-12-04 — N1 ditegakkan: claim wajib preflight yang masih berlaku

- Konteks: pemilik meminta N1 diimplementasikan saat sesi perbaikan bug APK 4 Des. Sebelumnya `/app/preflight` hanya mencatat hasil, sedangkan `/app/exam/claim` tidak memeriksanya, sehingga klien yang melewati layar pemeriksaan tetap bisa memulai ujian.
- Pilihan: tabel `preflight_lulus (siswa_id PK)` + `worker/src/lib/preflight.ts` (TTL 3600 detik). Preflight yang lolos menulis/memperbarui pass; preflight yang menemukan blokir menghapusnya. Claim menolak dengan kode baru `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` (409) bila pass tidak ada atau kedaluwarsa. Kunci hanya `siswa_id` (bukan `device_fp`) agar APK lama tetap kompatibel — body A2 lama tidak mengirim `device_fp`. Resume/unlock/heartbeat tidak digerbangi. Pass kedaluwarsa dibersihkan cron mingguan; menghapus siswa ikut membersihkan pass (FK D1).
- Alternatif ditolak: mengikat pass ke `device_fp` (memutus APK v4 yang sudah terpasang), menyimpan pass di memori isolate (hilang antar request), atau menolak claim dengan `VALIDASI_GAGAL` (pesan tidak jelas untuk siswa).
- Alasan: menutup jalur "lompati pemeriksaan" tanpa mengubah kontrak API lama; 60 menit cukup untuk jeda jaringan/administrasi tetapi tetap memaksa pemeriksaan baru di kesempatan berikutnya. Batas yang tetap ada: isi laporan preflight berasal dari klien (#39).

## 2026-12-04 — Sematan layar: hasil `REQUESTED`, dedupe per-detektor, unpin saat aplikasi di belakang

- Konteks: uji HP 4 Des menemukan (a) lepas sematan kedua kadang baru terdeteksi setelah keluar-masuk aplikasi, (b) popup keluar paksa untuk strike kedua tidak muncul, (c) sematan ulang terasa lambat. Penyebab: `startExamKiosk()` memanggil `startLockTask()` lalu langsung memeriksa `isKioskActive()`; dialog konfirmasi Android asinkron sehingga hasilnya `NOT_SUPPORTED` → JS memberi cooldown 60 detik. Selain itu dedupe 6 detik menelan strike kedua, dan polling berhenti saat aplikasi di belakang sistem UI sehingga unpin tidak terhitung.
- Pilihan: Kotlin mengembalikan `REQUESTED` bila permintaan dikirim tanpa exception (dialog masih menunggu konfirmasi); JS memakai cooldown pendek dan backoff hanya bila pin tidak pernah dikonfirmasi. Dedupe dua detektor kini sadar sumber: hanya absence yang sudah ditagih jalur AppState yang dilewati watchdog. Lepas sematan saat aplikasi di belakang UI dihitung `EXIT_FORCED {via:"UNPIN_BACKGROUND"}` bila pin sebelumnya aktif dan sinyal native cuti-aktivitas muncul; transisi unpin di latar depan memicu dialog re-pin segera (cooldown di-reset).
- Alternatif ditolak: memanggil `startLockTask()` berulang tanpa jeda (loop dialog), menghapus dedupe sepenuhnya (satu absence dihitung dua kali), atau menaikkan ambang aturan 5 detik (tidak menyelesaikan unpin singkat).
- Alasan: setiap lepas sematan terdeteksi cepat, dihitung tepat satu kali, dan layar langsung disematkan kembali; diuji ulang dengan APK v5.

## 2026-12-04 — Pratinjau berita acara: izinkan iframe blob lewat CSP

- Konteks: di web admin, membuka berita acara menampilkan "Konten ini diblokir". Pratinjau memakai `<iframe src="blob:...">` di popup yang mewarisi CSP SPA; CSP tidak punya `frame-src` sehingga jatuh ke `default-src 'self'` dan blob diblokir.
- Pilihan: tambah `frame-src 'self' blob:` pada CSP worker. Sandbox iframe tetap tanpa `allow-scripts`.
- Alternatif ditolak: mematikan CSP (melemahkan seluruh SPA), membuka blob langsung di tab baru (kehilangan tombol Cetak terpadu), atau memakai `data:` URI (juga diblokir `default-src` dan ukurannya membengkak).
- Alasan: satu direktif sempit membuka kembali fitur cetak tanpa melonggarkan skrip; ui-check sekarang memverifikasi iframe termuat dan isinya tampil.

## 2026-12-04 — Tombol "Periksa koneksi" memberi umpan balik

- Konteks: di layar offline, tombol "Periksa koneksi" hanya memanggil heartbeat tanpa perubahan UI; siswa tidak tahu apakah tombol bekerja. Teks panel jaringan juga belum menjelaskan bahwa layar akan disematkan ulang otomatis.
- Pilihan: tombol menampilkan loading, lalu toast "Masih belum tersambung..." bila heartbeat gagal; teks panel jaringan menegaskan layar akan disematkan ulang otomatis.
- Alternatif ditolak: membiarkan tanpa umpan balik (membingungkan), atau menutup overlay seolah berhasil (menyesatkan).
- Alasan: instruksi offline harus bisa dipahami siswa; alur tombol Jaringan (lepas sematan → panel sistem → kembali → re-pin otomatis) memang desain yang disetujui 30 Nov dan kini dijelaskan di layar.

## 2026-12-05 — Impor CSV dikirim per baris dengan serializer khusus

- Konteks: audit 5 Des menemukan impor satu kelas dalam satu request melewati batas query Workers Free (50/invocation) dan CPU 10 ms (PBKDF2 30k per baris). Serializer ekspor juga menetralkan awalan `= + - @` dengan apostrof, sehingga password seperti `-rahasia123` tersimpan rusak bila dipakai ulang untuk impor.
- Pilihan: SPA mem-parse CSV (`parseCsv` di shared), mengirim satu baris per request secara berurutan, dan memakai `buildCsv(..., {escapeFormulas:false})`. Server menolak >5 baris per request sebagai pengaman klien lama. Server tetap memvalidasi kode jurusan/nama kelas dengan schema yang sama dan menangani balapan unique saat dua request membuat jurusan/kelas bersamaan.
- Alternatif ditolak: satu request besar (melewati batas Workers), hash password di klien (mengubah kontrak keamanan), atau menghapus netralisasi formula dari ekspor (membuka CSV injection).
- Alasan: impor 36/300 siswa kini selesai bertahap tanpa error kuota, password tersimpan persis seperti di file, dan ekspor tetap aman dibuka di Excel.

## 2026-12-05 — Limiter tulis diperluas dan login berulang memakai sesi yang sama

- Konteks: N2 hanya membatasi `/app/heartbeat` dan `/app/event`; `/app/preflight`, `/app/resume`, dan login sukses tetap bisa menulis tanpa batas sehingga kuota 100k tulisan/hari bisa habis.
- Pilihan: `appTrafficAllowed` dipakai juga untuk preflight/resume (kunci `preflight:<siswa>` / `resume:<siswa>`, 8 request/menit, balasan `RATE_LIMIT`). Login sukses yang berulang dalam jendela 60 detik memakai `active_session_id` yang sama dan melewati UPDATE/event (tetap mengembalikan token sah); bila belum ada sesi, sesi baru dibuat. Bucket rate limit login admin dan siswa dipisah lewat prefix scope pada `ip_hash` (tanpa mengubah CHECK `attempt_log`).
- Alternatif ditolak: menolak login berulang dengan 429 (mengganggu skenario NAT/uji), atau membiarkan login menulis tanpa batas.
- Alasan: biaya abuse turun tanpa memutus alur sah; lima salah password siswa tidak lagi mengunci login guru di IP sekolah yang sama.

## 2026-12-05 — Sanitasi event terlambat dan urutan submitted vs expiry

- Konteks: flush event setelah sesi berakhir menulis `detail` mentah (melewati whitelist), dan `expireSesiIfNeeded` berjalan sebelum `submitted_detected` disimpan sehingga finish/grace yang datang beberapa detik setelah `ends_at` dicatat EXPIRED.
- Pilihan: event terlambat melewati `sanitizeEventDetail` yang sama; `finish`/`heartbeat`/`event` menyimpan `submitted_detected` lebih dulu bila masih dalam `grace_submit_sec` (default 120 dtk), baru mengevaluasi expiry. Laporan setelah grace tetap disimpan sebagai informasi tetapi status tetap EXPIRED.
- Alternatif ditolak: menerima detail mentah (audit bisa diisi sampah), atau mengubah status sesi setelah EXPIRED (menyesatkan dokumen).
- Alasan: sesuai PLAN 8.4 dan definisi `expiryOutcome`; berita acara tidak lagi menulis mode selesai yang salah.

## 2026-12-05 — Migrasi 0004: index query panas dan purge

- Konteks: `token` hanya punya index berawalan `ujian_id`, sehingga login/profil memindai seluruh tabel; purge cron memindai `event_log`/`attempt_log` tanpa index `ts`; admin delete memeriksa `token_cadangan.issued_by`.
- Pilihan: migrasi `0004_query_indexes.sql` menambah `idx_token_siswa`, `idx_event_ts`, `idx_attempt_ts`, `idx_token_cadangan_issued_by`.
- Alternatif ditolak: membiarkan scan penuh (biaya baris D1 naik seiring data), atau menambah kolom baru.
- Alasan: query berubah dari SCAN ke SEARCH tanpa mengubah data/kontrak; migrasi idempotent (`IF NOT EXISTS`) dan harus di-apply remote saat deploy.

## 2026-12-05 — Monitor: cursor hanya untuk format opaque, `since` untuk poll pertama

- Konteks: SPA mengirim `server_time` ISO sebagai `cursor`; decoder menolaknya diam-diam sehingga server mengembalikan 200 event paling awal dan memutar ulang toast lama. Cursor yang benar-benar rusak kini juga harus ditolak.
- Pilihan: poll pertama mengirim `since=<server_time>`; setelah respons, SPA memakai `next_cursor` opaque. Server menolak cursor yang ada tetapi tidak bisa didekode dengan `VALIDASI_GAGAL` 400.
- Alternatif ditolak: melonggarkan decoder agar menerima ISO (mengaburkan dua makna), atau membiarkannya (guru melihat notifikasi kejadian lama).
- Alasan: satu makna per parameter; replay dan kehilangan event sama-sama hilang.

## 2026-12-05 — Laporan rekap & berita acara memakai satu sumber label/format

- Konteks: `modeLabel` dan perhitungan durasi diduplikasi di `exports.ts` dan `berita-acara.ts` dengan hasil berbeda (mis. "Terkunci" vs "Terkunci (keluar 3x)", durasi berjalan tidak dibatasi `now`).
- Pilihan: `worker/src/lib/report.ts` menyediakan `finishModeLabel`, `sessionStatusLabel`, `modeLabel`, `effectiveDurationMinutes`; kedua rute memakainya dan berita acara menjalankan `expireExamStudentSessions` sebelum membangun baris.
- Alternatif ditolak: membiarkan dua salinan (dokumen resmi bisa berbeda) atau menyalin ulang perbaikan di dua tempat.
- Alasan: dua dokumen resmi tidak boleh berbeda untuk sesi yang sama.

## 2026-12-05 — Queue event mobile terikat sesi, finish offline diulang, auto-resume

- Konteks: queue MMKV global bisa membawa event ujian lama ke sesi baru (strike palsu); finish yang gagal saat offline tidak pernah dikirim ulang; siswa harus menekan "Lanjutkan Ujian" setelah HP restart.
- Pilihan: `offlineQueue` menyimpan `sesi_id` dan `setActiveSession/clearEvents` dipanggil saat claim/login/logout; finish AUTO offline disimpan di `pendingFinish` dan dikirim ulang saat beranda/selesai dibuka; beranda mencoba `/app/exam/resume` sekali otomatis bila ada sesi BERJALAN/TERPUTUS. Logout lokal pada layar dihapus supaya pesan "akun dipakai di perangkat lain" tidak terhapus (audit #89).
- Alternatif ditolak: membiarkan queue global (audit tidak bisa dipercaya), atau menunggu pengguna menekan tombol (PLAN 8.1 melanggar).
- Alasan: audit tetap milik sesi yang benar dan alur pemulihan PLAN 8.1/N6/N7 berfungsi; perubahan ini baru berlaku setelah APK berikutnya.

## 2026-12-05 — Token warna turunan mobile dan perbaikan kontras

- Konteks: `apps/mobile/src/theme.ts` belum mengekspor token turunan PLAN 12.2 sehingga 34 hex hardcoded tersebar di layar; badge/banner memakai warna dasar di latar pucat (kontras ≈3,1–3,2:1). Admin juga memakai `text-success`/`text-warning` di atas putih dan `text-3` untuk informasi.
- Pilihan: 11 token turunan + `primaryHover` ditambahkan ke `theme.ts` dan `colors` admin tetap sumbernya; semua pemakaian runtime diganti token (logo dan config native tetap nilai merek); teks status memakai `*-text`; info yang dulu `text-3` memakai `text-2`; label minimum 12 px; focus ring input dipulihkan.
- Alternatif ditolak: mengubah nilai dasar palet (melanggar PLAN 12.2), atau membiarkan warna acak (tidak bisa diaudit).
- Alasan: kontras AA dan satu sumber warna; perubahan visual ini ikut terverifikasi `test:ui` di 360/1024 px.

## 2026-12-05 — Skrip uji menolak password lewat argumen

- Konteks: `smoke.mjs` dan `ui-check.mjs` masih menerima `--owner-pass`, padahal `seed-owner.mjs` sudah menolak password sebagai argumen (audit #41).
- Pilihan: kedua skrip menolak `--owner-pass` dan hanya membaca `SEED_OWNER_PASSWORD`; README/PANDUAN menyebut prasyarat ini.
- Alternatif ditolak: membiarkan argumen (kebocoran riwayat shell/daftar proses).
- Alasan: satu aturan konsisten untuk semua skrip; jalur otomatis tetap tersedia lewat environment variable.

## 2026-12-05 — Bersihkan dead code yang terbukti

- Konteks: beberapa konstanta/fungsi shared tidak dipakai (`EXTRA_TIME_MAX_PER_SESI`, `SETTING_KEYS`, `formatWibDate`, `formatWibTime`, `secondsBetween`, `maxIso`, `isExpired`), script `test` kosong di shared, dan `apps/mobile/scripts/generate-assets.py` tidak direferensikan (masih memuat tagline lama).
- Pilihan: pekerjaan menghapus yang tidak dipakai; konstanta yang masih relevan (`HEARTBEAT_JITTER`, `WARNING_*`, `BLOCK_BATTERY_BELOW`, `EVENT_BATCH_MAX`) justru diimpor di tempat yang sebelumnya menyalin angkanya.
- Alternatif ditolak: membiarkannya (audit sulit membedakan kode hidup/mati) atau menghapus konstanta yang seharusnya dipakai.
- Alasan: `noUnusedLocals` sekarang menangkap dead code lokal; permukaan shared lebih kecil; tidak ada perilaku berubah.

## 2026-12-05 — Dedupe event klien (id idempotensi)

- Konteks: antrean offline sudah memberi UUID per event, tetapi id itu dibuang sebelum dikirim. Flush ulang dapat menambah baris audit dan strike EXIT_FORCED dua kali (#91).
- Pilihan: `clientEventSchema` menerima `id` opsional; migrasi `0005_event_dedupe.sql` menambah `event_log.client_event_id` + unique parsial `(sesi_id, client_event_id)`; server menulis event klien dengan `INSERT OR IGNORE` dan hanya menghitung strike/efek untuk baris yang benar-benar masuk (`writeClientEvents` mengembalikan status per baris).
- Alternatif ditolak: menyimpan hash detail (rawan bentrok dan mengubah detail), atau dedupe di klien saja (retry setelah aplikasi restart tidak terlacak).
- Alasan: satu event klien = satu baris audit, tanpa perubahan perilaku untuk event server (client_event_id NULL).

## 2026-12-05 — Ekspor aktivitas mengikuti filter dan popup memakai batas sebenarnya

- Konteks: tombol ekspor CSV aktivitas hanya mengirim `ujian_id` sehingga file tidak cocok dengan filter di layar; popup "3 kali" bertentangan bila pengaturan `max_exit_forced` diubah.
- Pilihan (pemilik, 5 Des): B13 menerima `siswa_id`/`type` dan nama file memuat filter; copy popup `forcedExit`/`locked` menerima `{maks}` yang diisi dari `max_exit_forced` (dikirim juga di `SesiAktifInfo` agar layar terkunci setelah restart tetap benar). PLAN 18.1 diperbarui pada dua angka itu.
- Alternatif ditolak: mengganti label tombol menjadi "Ekspor semua" (fitur tetap tidak sesuai layar), atau membiarkan copy "3 kali" (menyesatkan bila batas diubah).
- Alasan: dokumen yang diunduh dan teks yang dibaca siswa sama dengan keadaan server.

## 2026-12-05 — Modal buat ujian tunggal diterima (bukan wizard)

- Konteks: PLAN 11.1 W3 menyebut "wizard", implementasi berupa satu modal dengan semua field.
- Pilihan (pemilik, 5 Des): diterima sebagai modal tunggal; tidak membangun wizard pada v1.
- Alternatif ditolak: memecah menjadi 2–3 langkah (menambah kerja dan risiko tanpa menyelesaikan masalah nyata).
- Alasan: semua field wajib terlihat sekaligus dan validasi server sudah lengkap; dicatat agar drift dokumen tidak dianggap bug.

## 2026-12-05 — Reset password memutus sesi admin, bukan siswa

- Konteks: pemilik memutuskan reset password sebaiknya memutus sesi lama, tetapi siswa yang sedang ujian tidak boleh tiba-tiba ter-logout.
- Pilihan: `PATCH /admin/admins/:id` mengosongkan `active_session_id` target saat `password` diisi (berlaku untuk akun guru). `PATCH /admin/siswa/:id` tidak mengubah sesi supaya ujian berjalan aman.
- Alternatif ditolak: memutus sesi siswa juga (risiko kehilangan waktu ujian), atau tidak memutus siapa pun (sesi curian bertahan sampai 12 jam).
- Alasan: keamanan akun guru naik tanpa mengganggu ujian siswa; diuji di smoke (sesi admin lama 401 setelah reset).

## 2026-12-05 — Daftar besar hanya merender satu representasi + paginasi aktivitas

- Konteks: halaman Siswa (300 baris) dan Aktivitas (200+ event) merender tabel desktop DAN kartu mobile sekaligus; Aktivitas hanya menampilkan 200 terbaru.
- Pilihan: hook `useMediaQuery` memilih tabel (=768px) atau kartu (<768px) untuk Siswa & Aktivitas; Aktivitas memuat 100 baris + tombol "Muat lebih banyak" memakai cursor `before` (`ts|id`) yang divalidasi server (cursor rusak ? 400). Halaman lain dengan baris sedikit (Ujian/Kelas/TokenCards) tidak diubah.
- Alternatif ditolak: CSS `display:none` ganda (DOM dan React work tetap dobel), atau paginasi offset (bisa melewatkan event saat data baru masuk).
- Alasan: DOM dan biaya render turun di HP guru; riwayat audit tetap bisa ditelusuri sampai event paling lama.

## 2026-12-05 — Tes logika murni tanpa APK

- Konteks: pemilik memilih tes ringan agar regresi logika tidak hanya ketahuan di HP.
- Pilihan: `worker/scripts/logic-check.ts` di-bundle esbuild lalu `npm run test:logic`; menguji token, WIB dua arah, parser/serializer CSV (termasuk password berawalan `-` dan formula), batas event heartbeat, dan format mobile. Tidak menambah dependensi baru.
- Alternatif ditolak: Jest/Vitest (dependensi baru di luar PLAN 13), atau tidak ada tes (regresi hanya ketahuan di HP).
- Alasan: memakai esbuild yang sudah ada; cepat dan tidak butuh emulator/HP.

## 2026-12-05 — Countdown monitor dipisah dari render halaman

- Konteks: monitor menyimpan `nowTick` di state halaman, sehingga 300 kartu siswa dirender ulang setiap detik (bukan hanya angka sisa waktu).
- Pilihan: satu "jam bersama" kecil (`lib/clock.ts`, `useSyncExternalStore`) dan komponen `LiveRemaining`; hanya angka countdown yang berlangganan. Halaman tetap diperbarui tiap 15 detik dari polling.
- Alternatif ditolak: interval per kartu (300 timer), memperlambat tick ke 5 detik (countdown melompat), atau tidak menghitung detik sama sekali (guru kehilangan presisi).
- Alasan: beban render turun drastis di HP guru tanpa mengurangi ketepatan waktu yang terlihat.

## 2026-12-05 — Validasi respons admin, error inline, dan alat cadangan di repo

- Konteks: SPA mempercayai `data as T` sehingga perubahan kontrak server bisa menjadi crash render; error form hanya berupa banner global. Alat cadangan sebelumnya hanya file lokal di folder pengguna sehingga mudah hilang/terlupa.
- Pilihan: `apps/admin/src/lib/responseSchemas.ts` memvalidasi bentuk respons endpoint admin dengan zod sebelum dipakai (gagal ? pesan Indonesia, bukan crash); `Field` dipakai untuk error per field + fokus ke field pertama yang salah pada Login/Ujian/Siswa/Reset/Kelas; skrip `worker/scripts/backup-encrypted.ps1`/`restore-encrypted.ps1` masuk repo (AES-256-CBC + HMAC-SHA256, PBKDF2 200k) dan didokumentasikan di PANDUAN §5.4a.
- Alternatif ditolak: validasi hanya TypeScript (tidak menangkap drift runtime), membiarkan banner global (pengguna tidak tahu field mana), atau menyimpan skrip di luar repo (hilang saat ganti komputer).
- Alasan: kegagalan kontrak terlihat jelas dan aman; form lebih mudah diperbaiki; cadangan bisa diulang oleh sesi/agent berikutnya dari repo.

## 2026-12-05 — Keystore pindah ke EAS (remote), salinan lokal dihapus

- Konteks: keystore APK + password-nya masih tersimpan plaintext di `apps/mobile/credentials.json`/`credentials/`. Pemilik meminta dipindah ke EAS dengan cadangan terenkripsi.
- Pilihan: build credential **`ujianku` (Default)** dibuat di EAS dari `credentials/ujianku.p12` (alias `ujianku`) dengan fingerprint SHA-256 `64:90:A6:3A:…:74:B4` (sama dengan APK v6); `eas.json` diubah ke `"credentialsSource": "remote"` untuk `preview` dan `production`; `credentials.json`, folder `credentials/`, dan `keystore-password.txt` dihapus dari komputer setelah arsip terenkripsi dipastikan ada. Build EAS berikutnya mengambil kunci dari EAS; jangan pernah memilih “Generate a new Android Keystore”.
- Alternatif ditolak: membiarkan kunci plaintext di folder proyek (risiko penyalinan folder), atau hanya menyimpannya di brankas lokal tanpa EAS (build dari mesin baru tetap terhambat).
- Alasan: kunci tidak lagi ada di working tree, build tetap bisa dilakukan dari mesin mana pun, dan cadangan offline tetap tersedia.

## 2026-12-05 — Deteksi layar berlapis: split-screen terkunci, aplikasi mengambang diblokir

- Konteks: pemilik menemukan dua celah nyata. (1) Split-screen yang dimulai SETELAH preflight/"Saya Siap" lolos: deteksi lama hanya snapshot sekali di preflight + polling 2 dtk yang berhenti saat aplikasi tidak fokus; event `MULTI_WINDOW` hanya dikirim sekali saat transisi, sehingga split-screen sepanjang ujian = 1 strike dari 3 dan ujian bisa diselesaikan (terbukti: 1 event lalu finish MANUAL = SELESAI). (2) Aplikasi mengambang/PiP tidak pernah terdeteksi karena `isInMultiWindowMode` hanya melaporkan jendela aplikasi sendiri.
- Pilihan (pemilik, 5 Des 2026): guard native memantau `multi_window`, `pip`, `hasWindowFocus`, `resumed` tiap ±750 ms selama S6 dan mengirim event hanya saat berubah. SPLIT (jendela aplikasi sendiri terbagi/freeform/PiP) → form ditutup + `MULTI_WINDOW {via:"SPLIT"}` + `window_state` heartbeat → **server langsung TERKUNCI**. FLOATING (fokus layar diambil aplikasi lain) → form ditutup setelah 1,2 dtk, dilaporkan 1× per episode setelah 10 dtk → 1 strike (3x TERKUNCI). Server juga menolak finish MANUAL saat layar tidak aman; finish AUTO (waktu habis/grace) tetap jalan. Preflight dan claim memeriksa ulang layar.
- Alternatif ditolak: (a) strike bertahap untuk split-screen (tidak bisa menegakkan karena episode panjang hanya 1 event; terbukti bisa finish), (b) hanya mencatat tanpa memblokir (PLAN 9.3 mewajibkan blokir), (c) memakai Device Owner/MDM (dilarang PLAN 14.3 #13), (d) menambah API/izin overlay berbayar.
- Batasan jujur: Android tidak menyediakan API "ada overlay aplikasi lain". FLOATING adalah sinyal tidak langsung; overlay yang tidak pernah mengambil fokus tidak terdeteksi, dan notification shade yang dibiarkan >10 dtk ikut dihitung pelanggaran. Ini dicatat di PLAN 9.4/17 dan SISA; pengawasan guru tetap lapisan utama.

## 2026-12-05 — Pass preflight sekali pakai, terikat perangkat, TTL 10 menit

- Konteks: pass preflight lama hanya kunci `siswa_id`, berlaku 60 menit, tidak pernah dikonsumsi, dan claim hanya memeriksa keberadaannya. Satu pass bersih bisa dipakai untuk ujian lain, dan pemeriksaan ulang kondisi layar saat "Saya Siap" tidak ada.
- Pilihan: migrasi `0006` menambah `device_fp` + `consumed_at`; pass disimpan saat preflight lolos, harus cocok dengan `device_fp` klien (null = klien lama), dikonsumsi dengan CAS saat claim berhasil, dan kedaluwarsa dalam 600 dtk. Claim juga menolak bila klien melaporkan `window_state` bukan SAFE (pass dibersihkan + event pra-sesi).
- Alternatif ditolak: pass 60 menit yang tidak dikonsumsi (celah yang dilaporkan), atau mengikat pass ke `token_id` (menambah kompleksitas tanpa manfaat karena claim sudah sekali per token).
- Alasan: menutup pemakaian ulang pass lintas ujian tanpa memutus alur normal (preflight → claim hanya butuh detik) dan tetap kompatibel dengan APK lama yang tidak mengirim `device_fp`.

## 2026-12-05 — K4: event yang ditolak pembatas lalu lintas tidak lagi hilang diam-diam

- Konteks: `appTrafficAllowed()` membalas 200 saat sesi membanjiri endpoint, tetapi membuang event; klien menghapus antreannya karena mengira berhasil. Catatan audit (mis. bukti split-screen) bisa hilang.
- Pilihan: respons heartbeat/`/app/event` menyertakan `dropped_events` saat ada event yang tidak ditulis; klien hanya menghapus antrean bila nilainya 0. Tidak ada endpoint/kadens baru (hemat kuota tulis D1).
- Alternatif ditolak: membuat polling status layar periodik (30 dtk = ±72.000 tulisan untuk 300 siswa/2 jam, melampaui kuota) atau membalas error (membuat siswa melihat kegagalan padahal heartbeat normal).
- Alasan: satu field menutup kehilangan data tanpa biaya tulis tambahan.

## 2026-12-05 — CAS pada status akhir sesi (finish vs lock vs expiry)

- Konteks: semua UPDATE status sesi memakai `WHERE id = ?` tanpa memeriksa status lama. Balapan `/exam/finish` dengan heartbeat/expiry bisa menimpa `TERKUNCI` (siswa lolos) atau menimpa `SELESAI`/`DIBATALKAN` dengan status lama.
- Pilihan: helper `lockSesiIfActive()` (CAS `BERJALAN/TERPUTUS` → `TERKUNCI`, event `TERKUNCI` sekali), `commitActiveSession()` untuk heartbeat/event, CAS finish/expiry, dan re-read baris ketika CAS kalah. Finish SPLIT melakukan lock lalu 423; finish FLOATING 409 tanpa mengakhiri sesi (hanya untuk mode MANUAL).
- Alternatif ditolak: membiarkan race (dibuktikan di audit: finish setelah 1 strike tetap SELESAI), atau transaksi D1 multi-statement (D1 tetap serial tetapi kode harus tetap benar saat retry).
- Alasan: keputusan akhir tetap server-authoritative dan satu baris tidak bisa menimpa keputusan baris lain.

## 2026-12-05 — Migrasi 0006: indeks scan flag monitor + catatan 0005

- Konteks: query flag monitor (`ujian_id`, `type IN (...)`, `sesi_id`) memakai indeks `(ujian_id, ts)` lalu temp B-tree, sehingga membaca seluruh baris event ujian tiap polling 15 dtk; preflight purge juga memindai tabel kecil tanpa indeks.
- Pilihan: `0006` menambah indeks `event_log(ujian_id, type, sesi_id)` + `preflight_lulus(expires_at)`, dan membangun ulang `preflight_lulus` (pola CREATE/INSERT/DROP/RENAME) agar aman dijalankan ulang. Migrasi `0005` yang sudah ter-apply **tidak diubah** (ADD COLUMN tidak idempoten di SQLite); dicatat di SISA sebagai pengecualian yang hanya aman pada alur wrangler normal.
- Alternatif ditolak: mengedit migrasi 0005 (dilarang AGENTS §6), atau menambah kolom baru tanpa indeks (masalah kuota baca tetap).
- Alasan: monitor/berita acara hanya membaca baris flag; biaya baca D1 turun dan migrasi baru bisa diuji ulang.

## 2026-12-05 — Reset database produksi + akun owner baru

- Konteks: pemilik meminta isi database produksi dikosongkan dan akun owner dibuat ulang dengan username/password baru. Data produksi saat itu ternyata berisi 12 ujian, 1 siswa, 12 sesi, 339 event (bukan kosong seperti catatan lama).
- Pilihan (pemilik): cadangkan database ke file SQL di luar repo lebih dulu; hapus seluruh data bisnis dan semua akun admin; **kembalikan 8 pengaturan ke nilai bawaan**; buat owner baru `pemilik.ujianku` dengan password acak yang hanya ditampilkan sekali (tidak ditulis di dokumen/Git). Urutan delete mengikuti FK/trigger: token_cadangan → sesi_ujian → token → preflight_lulus → event_log → attempt_log → ujian → siswa → kelas → jurusan → admin → settings, lalu seed ulang settings bawaan dan reset `sqlite_sequence`.
- Alternatif ditolak: mempertahankan pengaturan lama (pemilik minta bawaan), atau hanya mengganti owner tanpa mengosongkan data (tidak memenuhi permintaan).
- Alasan: keadaan bersih sebelum ujian nyata, dan prosedur yang sama didokumentasikan di PANDUAN §5.5a agar bisa diulang.

## 2026-12-05 — APK v7 (window guard) dibangun & diverifikasi

- Konteks: perbaikan deteksi split-screen/aplikasi mengambang dan perubahan server perlu APK baru; versionCode harus naik dari 6.
- Pilihan: build EAS `482ef151-7436-48e5-a49b-9bd7b21a8777` (profil `preview`, commit `6f1b317`, versionCode 7). Artefak diunduh sebagai `ujianku-v7-arm.apk` (48.405.780 byte), SHA-256 `fbba86ac817e8bc1a0784014364060b5f8dfe5f8e1de2814e8f96b993c34e8d0`; sertifikat penanda tangan `6490A63A58E7E271BB8AEACFBCAC69E18D103A59A230791D19BB892BD7EE74B4` (sama dengan EAS credential `ujianku`/APK v6); `resources.arsc` memuat nama & nilai hash tanda tangan; 2 ABI; bundle memuat copy `windowGuard` dan `classes.dex` memuat `onWindowState`/`startWindowGuard`.
- Alternatif ditolak: OTA (belum diaktifkan, K5) atau menunda build sampai v6 diganti (celah tetap terbuka).
- Alasan: artefak terverifikasi dan bisa diuji di HP fisik; APK v6 disimpan sebagai rollback sampai v7 dinyatakan aman. **Uji HP fisik v7 belum dilakukan** (lihat SISA §1).

## 2026-12-06 — Perbaikan temuan uji HP v7: monitor, cetak token, pesan token

- Konteks: pemilik menguji APK v7. U1–U9/U11–U14 lulus; saat membuat token cadangan dari monitor muncul "Data dari server tidak sesuai format". Penyebab: baris siswa yang **belum punya sesi** dikirim dengan `exit_forced_count`/`extra_time_sec = null` (LEFT JOIN), sedangkan kontrak `MonitorSiswaRow` dan validasi zod admin mewajibkan angka. Selain itu kartu token cetak masih memuat baris token cadangan (padahal token cadangan hanya diberikan manual oleh pengawas) dan pesan token salah terlalu umum ("token salah" untuk token milik akun lain).
- Pilihan: server menormalkan null→0 pada `buildMonitorRows` (dan tipe internal dibuat jujur `number | null`); validasi admin menerima null→0 sebagai pertahanan; baris "Token cadangan (diisi guru)" dihapus dari kartu cetak dan peringatan "Jangan bagikan token ini kepada siswa lain" diganti "Token ini hanya berlaku untuk siswa tersebut." (kalimat lama menyesatkan karena token terikat akun); pesan claim dibedakan: token tidak ditemukan, token bukan milik akunmu, token bukan untuk kelasmu, token cadangan bukan milik akunmu. Smoke test ditambah untuk memastikan siswa tanpa sesi mengirim 0.
- Alternatif ditolak: hanya melonggarkan validasi admin (server tetap mengirim null dan UI bisa menampilkan kosong/aneh), atau membiarkan teks cetak lama (menyesatkan guru dan siswa).
- Alasan: monitor bisa dipakai saat ada siswa yang belum mulai (kondisi normal saat ujian), dokumen cetak tidak lagi menyebut token cadangan, dan siswa/pengawas mendapat alasan penolakan yang jelas. Deploy Worker `b9771e93` (server + admin).

## 2026-12-06 — Mode senyap ujian, panggilan masuk tidak dihukum, overlay non-fokus diterima (PLAN 9.4a)

- Konteks: pemilik melaporkan panggilan/notifikasi bisa mengganggu siswa saat ujian dan volume masih bisa diatur siswa. Aplikasi biasa tidak bisa memblokir panggilan, dan Android membatasi perubahan mode senyap. Pemilik juga menguji aplikasi mengambang: browser/Gemini (mengambil fokus) terdeteksi, tetapi kalkulator mengambang non-fokus (Floatee) tidak terdeteksi.
- Pilihan (pemilik, 6 Des 2026): (1) **bisukan otomatis tanpa izin tambahan** — saat layar ujian aktif, native menyimpan lalu menurunkan volume media/notifikasi/dering ke 0 dan mencoba mode senyap; nilai lama dipulihkan saat keluar ujian, saat modul dimatikan, dan saat aplikasi dibuka lagi bila proses sebelumnya mati; (2) panggilan masuk **tidak dihitung pelanggaran**: `AudioManager.mode` dipantau oleh window guard (`in_call`/`last_call_at`), klasifikasi layar menjadi SAFE selama panggilan, dan kembali ke aplikasi dalam 3 menit setelah panggilan tidak menambah strike; (3) overlay yang **tidak mengambil fokus** (kalkulator mengambang) **diterima sebagai batasan Android** dan didokumentasikan; deteksi tetap berjalan untuk overlay yang mengambil fokus.
- Alternatif ditolak: (a) meminta izin "Jangan Ganggu" (menambah satu layar izin sistem; dipilih tidak untuk v1), (b) memakai izin Aksesibilitas/Akses Penggunaan untuk mendeteksi overlay (invasif, bisa dimatikan siswa/OS, tetap tidak menjamin semua overlay), (c) memblokir panggilan (tidak mungkin untuk aplikasi biasa), (d) membiarkan panggilan dihitung keluar paksa (tidak adil; telepon >5 dtk bisa mengunci siswa).
- Alasan: mengurangi gangguan tanpa izin invasif, mencegah siswa dihukum karena panggilan yang tidak bisa dihindari, dan tetap jujur bahwa beberapa overlay non-fokus tidak bisa dideteksi. Batasan ringer di sebagian ROM (mis. Samsung) dicatat dan diuji di HP fisik.

## 2026-12-06 — APK v8 (mode senyap + pengecualian panggilan) dibangun & diverifikasi

- Konteks: pemilik memilih mode senyap otomatis tanpa izin tambahan dan menerima batasan overlay non-fokus; perubahan ini menyentuh native sehingga butuh APK baru.
- Pilihan: build EAS `2078999e-d3ce-44f7-8111-1f6cd6028526` (profil `preview`, commit `65ac2cf`, versionCode 8). Artefak `ujianku-v8-arm.apk` 48.406.268 byte, SHA-256 `1e582f95b7b9a419519d30c62ba3b3308ce5a15ddd386a3b3d6342c3c0e84cc1`; sertifikat `6490A63A58E7E271BB8AEACFBCAC69E18D103A59A230791D19BB892BD7EE74B4` (sama dengan EAS/APK lama); `resources.arsc` memuat hash tanda tangan; 2 ABI; `classes.dex` memuat `startExamAudio`/`stopExamAudio`/`getLastCallAt`/`onWindowState`; izin `MODIFY_AUDIO_SETTINGS` ditambahkan di manifest modul (normal, tanpa dialog).
- Alternatif ditolak: menunda perbaikan sampai APK berikutnya (gangguan panggilan tetap terjadi), atau menambahkan izin "Jangan Ganggu"/Aksesibilitas (keputusan pemilik: tidak).
- Alasan: artefak terverifikasi dan siap diuji; APK v7 disimpan sebagai rollback sampai v8 dinyatakan aman. **U16/U17 + regresi cepat belum diuji di HP** (lihat SISA §1).

## 2026-12-06 — Temuan uji v8: tombol volume & panggilan; rencana v9 DITUNDA

- Konteks: pemilik menguji APK v8 di Samsung. U1–U15 aman, tetapi U16 gagal: panggilan WhatsApp **tetap bergetar/berbunyi** walau volume sudah diturunkan; menekan tombol volume masih memunculkan panel sistem (media/notifikasi/dering/alarm masih bisa diubah) dan panel itu **memicu deteksi aplikasi mengambang** (false positive). Pemilik ingin siswa tidak bisa mengatur volume selama ujian dan panggilan masuk tidak mengganggu sama sekali. Pemilik meminta **build APK ditunda** dan perubahan dicatat untuk sesi chat berikutnya.
- Pilihan: catat rencana v9, belum implementasi/build. (1) Blokir tombol volume selama S6 dengan menelan `KEYCODE_VOLUME_UP/DOWN/MUTE` lewat pembungkus `Window.Callback`/`dispatchKeyEvent`, plus pengecualian darurat agar panel volume tidak dihitung FLOATING. (2) Panggilan **tidak bisa diblokir** oleh aplikasi biasa; dering/getaran hanya bisa dimatikan dengan izin **Do Not Disturb access** (opsi A: minta izin sekali saat preflight — disarankan; opsi B: pengawas menyalakan DND manual; opsi C: terima batasan v8). Pilihan A/B/C **menunggu keputusan pemilik**.
- Alternatif ditolak: membangun APK sekarang (pemilik minta ditunda), mengklaim aplikasi bisa memblokir panggilan (tidak benar untuk aplikasi biasa), memakai peran Call Screening/default dialer untuk menolak panggilan (invasif dan tidak cocok untuk distribusi manual), atau menghapus pengecualian panggilan dari anti-cheat (menghukum siswa karena telepon yang tidak bisa dihindari).
- Alasan: temuan lapangan penting dan tidak boleh hilang; implementasi ditunda sesuai permintaan pemilik, dan keputusan izin DND adalah keputusan pemilik (bukan teknis). Rincian langkah ada di `docs/SISA-PEKERJAAN.md` §1 “Rencana APK v9”.

## 2026-12-07 — Token otomatis saat ujian diaktifkan

- Konteks: pemilik bingung apakah token harus dibuat manual atau otomatis. Manual berisiko lupa sehingga siswa tidak bisa mulai; otomatis saat draf berisiko token usang bila data siswa/kelas berubah.
- Pilihan: token dibuat **otomatis saat status DRAF→AKTIF** untuk semua siswa aktif di kelas ujian; tombol "Buat token" tetap ada untuk siswa yang baru ditambahkan/dipindah setelah aktivasi. Pembuatan dijalankan sebelum status disimpan, sehingga kegagalan membuat token tidak meninggalkan ujian aktif tanpa token. Detail event `ADMIN_ACTION {action:"AKTIFKAN_UJIAN", token_dibuat}`.
- Alternatif ditolak: manual saja (pemilik bisa lupa), otomatis saat DRAF (token untuk siswa yang belum final).
- Alasan: keputusan pemilik 7 Des 2026; menghilangkan sumber kegagalan operasional tanpa menambah langkah UI.

## 2026-12-07 — Deadline ujian = jadwal tutup (input durasi dihapus)

- Konteks: pemilik menilai durasi tetap (mis. 60 menit) tidak adil: siswa yang mulai 30 menit setelah jadwal buka tetap mendapat 60 menit dan melewati jadwal tutup; aturan lama `ends_at = min(now + durasi, window_end)` membuat siswa yang telat otomatis kehabisan waktu tanpa penjelasan.
- Pilihan: **hapus input durasi** dari form ujian dan kolom `ujian.durasi_menit` dari DB (migrasi 0007). `sesi_ujian.ends_at` selalu = `window_end` ujian; sisa waktu setiap siswa = selisih waktu mulai dengan jadwal tutup. Extra time admin tetap boleh melewati `window_end` karena keputusan pengawas.
- Alternatif ditolak: mempertahankan durasi dengan validasi `window_end - window_start == durasi` (kaku dan tidak menyelesaikan akar masalah); menormalkan jam mulai (tidak mungkin memaksa siswa hadir tepat waktu).
- Alasan: satu deadline jam dinding yang sama untuk seluruh kelas; siswa yang datang terlambat tahu sisa waktunya dari jam tutup, bukan dari durasi pribadi.

## 2026-12-07 — Akun guru dibatasi kelas & menu; pemilik tunggal

- Konteks: pemilik akan membuat akun guru dan ingin akses dibatasi agar tidak bentrok dengan pemilik. Role tunggal `ADMIN` pada v1 tidak punya cakupan data.
- Pilihan (dipilih pemilik): guru = `ADMIN`, hanya kelas yang ditugaskan lewat tabel `admin_kelas`; menu operasional (Dashboard, Ujian, Monitor, Siswa, Kelas, Token, Aktivitas, Berita Acara, Ekspor) tersedia dengan cakupan: hanya siswa/kelas yang ditugaskan, hanya ujian yang ia buat, **tanpa** Pengaturan dan Akun; master data (jurusan/kelas) hanya pemilik. Akun `OWNER` tepat satu (indeks unik parsial), tidak bisa diubah perannya/dihapus dari UI, dan password sendiri hanya bisa diubah dengan password lama lalu sesi berakhir.
- Alternatif ditolak: guru = pemilik penuh (rawan bentrok pengaturan/ujian), guru hanya monitor (kurang mandiri), pembatasan per kelas tanpa tabel (tidak mungkin).
- Alasan: keputusan pemilik 7 Des 2026; satu sekolah dengan beberapa guru tetap bisa bekerja paralel tanpa saling menimpa.

## 2026-12-07 — Perlindungan akun saat ujian & logout paksa

- Konteks: pemilik ingin reset password/nonaktifkan langsung memutus sesi, tetapi siswa yang sedang mengerjakan ujian tidak boleh diganggu, dan akun siswa di tengah ujian tidak boleh dihapus/dinonaktifkan/diubah namanya.
- Pilihan: reset password/nonaktifkan guru & siswa mengosongkan `active_session_id` (sesi berakhir). Untuk siswa yang masih punya sesi ujian aktif (`BERJALAN/TERPUTUS/TERKUNCI`), hapus, nonaktifkan, reset password, ubah nama, dan ubah kelas ditolak dengan kode `AKUN_SEDANG_UJIAN` (409). Guru nonaktif tidak bisa login; `requireAdmin` juga menolak sesi guru yang dinonaktifkan. Pemilik yang mengubah password sendiri wajib password lama (`PASSWORD_LAMA_SALAH`, 403) dan sesinya langsung berakhir.
- Alternatif ditolak: reset tanpa logout (sesi curian tetap hidup), melarang semua reset (menyulitkan pengawas), tidak mengunci akun siswa saat ujian (nama bisa hilang dari berita acara).
- Alasan: keamanan sesi + integritas ujian berjalan.

## 2026-12-07 — Monitor menampilkan jumlah token cadangan terpakai

- Konteks: kolom status token utama (BELUM/TERPAKAI) di monitor duplikatif dengan halaman Kartu Token dan memakan tempat.
- Pilihan: hapus `token_status` dari `MonitorSiswaRow`; monitor menampilkan `backup_token_terpakai` (jumlah token cadangan yang sudah dipakai sesi siswa, dibandingkan `max_backup_token_per_sesi`). CSV rekap ikut memakai `token_cadangan_terpakai`.
- Alternatif ditolak: mempertahankan kedua kolom (padat di HP), menghapus info token sama sekali (pengawas butuh tahu sisa token cadangan).
- Alasan: keputusan pemilik 7 Des 2026; informasi yang tersisa langsung berguna untuk pengawasan.

## 2026-12-07 — Batas keluar paksa & token cadangan 1–3

- Konteks: pemilik ingin kedua batas punya rentang kecil dan bawaan 3, bukan 1–10.
- Pilihan: `max_exit_forced` dan `max_backup_token_per_sesi` dibatasi **1–3** (bawaan 3) di skema validasi dan di-clamp saat dibaca dari DB; UI memakai stepper/segmented, bukan input angka bebas.
- Alternatif ditolak: mempertahankan 1–10 (nilai ekstrem membingungkan dan bisa mengunci siswa terlalu cepat/lambat).
- Alasan: keputusan pemilik 7 Des 2026.

## 2026-12-07 — QR token hanya di lembar cetak + scan QR di APK

- Konteks: kartu token sudah punya QR, tetapi kolom QR di tabel layar memakan tempat; siswa masih mengetik token manual dan rawan salah.
- Pilihan: QR dihapus dari tabel layar dan tetap dicetak di kartu; isi QR = token 6 karakter. Aplikasi siswa mendapat tombol "Scan QR token" memakai `expo-camera` (kamera saja, `recordAudioAndroid:false`), memvalidasi token dengan pola shared, mengisi 6 kotak otomatis; izin kamera ditolak → panduan pengaturan.
- Alternatif ditolak: QR berisi URL/deep link (menambah skema dan risiko), QR di layar admin (tempat terbuang), scanner pihak ketiga berbayar.
- Alasan: keputusan pemilik 7 Des 2026; mengurangi salah input tanpa menambah langkah.

## 2026-12-07 — APK v9 opsi A: blokir tombol volume + Jangan Ganggu

- Konteks: uji v8 gagal U16/U18/U19: tombol volume masih berfungsi dan panel volume memicu false positive aplikasi mengambang; panggilan WA tetap berdering.
- Pilihan (dipilih pemilik: **Opsi A**): tombol volume `KEYCODE_VOLUME_UP/DOWN/MUTE` ditelan lewat pembungkus `Window.Callback.dispatchKeyEvent` selama S6; izin **Do Not Disturb access** diminta sekali (opsional/non-blocking) di layar Pemeriksaan Perangkat, lalu filter `INTERRUPTION_FILTER_NONE` aktif selama S6 dan dipulihkan setelahnya (termasuk setelah proses mati). Izin ditolak → perilaku v8 (volume diturunkan, panggilan bisa berbunyi) tanpa memblokir ujian.
- Alternatif ditolak: Opsi B (pengawas menyalakan DND manual, mudah lupa), Opsi C (terima batasan v8), memblokir panggilan (tidak mungkin untuk aplikasi biasa).
- Alasan: keputusan pemilik 7 Des 2026; satu-satunya cara legal untuk membisukan panggilan/getaran tanpa peran dialer.

## 2026-12-07 — Migrasi 0007 butuh tabel bisnis kosong

- Konteks: SQLite/D1 tidak bisa `DROP COLUMN` untuk kolom yang dipakai CHECK, sehingga `ujian` harus dibangun ulang. D1 selalu menegakkan FK dalam satu transaksi; `DROP TABLE ujian` gagal selama `token`/`sesi_ujian` masih punya baris.
- Pilihan: migrasi 0007 melakukan rebuild tabel dan **wajib dijalankan setelah data bisnis dikosongkan** (prosedur reset PANDUAN-DEPLOY §5.5a). Database baru (tanpa baris) aman. Migrasi 0008 menambah indeks unik satu OWNER.
- Alternatif ditolak: membiarkan kolom durasi sebagai dead column (menyesatkan), mematikan FK (dilarang D1), rebuild berantai token/sesi (kompleks dan rawan).
- Alasan: skema bersih dengan risiko operasional yang terdokumentasi dan hanya terjadi sekali saat reset produksi.

## 2026-12-07 — Desain: Linear light + prinsip nuansa

- Konteks: pemilik meminta refactor UI/UX web & APK agar mirip referensi `awesome-design-md` + skill nuansa, tanpa meninggalkan palet resmi.
- Pilihan: basis **Linear light product UI** (hairline, ritme 4px, tabel padat, satu aksen biru, monospace untuk token/waktu) + standar nuansa (sedikit teks, hierarki jelas, target 44px, state lengkap), palet PLAN 12.2 dipertahankan. Semua teks UI dirapikan (ambigu/bertele-tele dihapus), badge fase ujian dan status token dibuat eksplisit.
- Alternatif ditolak: mengganti palet mengikuti Linear (lavender, dark) — bertentangan dengan palet resmi dan tanpa dark mode.
- Alasan: keputusan pemilik 7 Des 2026; konsisten dengan aturan desain yang sudah ada.

## 2026-12-07 — Audit backend/kontrak/DB/dokumentasi

- Konteks: pemilik meminta audit bagian non-frontend dan dokumentasi dirapikan.
- Temuan yang diperbaiki: kontrak `ujian.durasi_menit` usang (dihapus), `MonitorSiswaRow.token_status` duplikatif (diganti jumlah token cadangan), endpoint admin tidak punya cakupan guru (ditambahkan `admin_kelas` + pengecekan 403), tidak ada cara deaktivasi guru (kolom `status`), akun OWNER bisa lebih dari satu via seed/manual (indeks unik parsial), error code baru untuk kasus akun dikunci saat ujian & password lama salah, respons `UjianSiswa` tidak punya fase/token siap (ditambahkan `fase`, `token_siap`), dokumentasi PLAN/AGENTS/PANDUAN/SISA memuat durasi & alur lama (diperbarui). Smoke test diperluas: scope guru, proteksi akun ujian, logout paksa, token otomatis, QR payload tidak berubah, batas settings 1–3.
- Alternatif ditolak: membiarkan kontrak lama agar tidak mengubah klien (klien memang sedang direfactor), atau hanya mendokumentasikan temuan tanpa memperbaiki.
- Alasan: kode + kontrak + dokumen harus sepakat sebelum deploy dan ujian nyata.

## 2026-12-07 — Deploy produksi bersih + APK v9 dibangun & diverifikasi

- Konteks: pemilik meminta build APK dan deploy website di akhir setelah push GitHub, dengan database produksi dikosongkan dan owner dibuat ulang. Perubahan kontrak (migrasi 0007) menuntut urutan reset→migrasi karena D1 menegakkan FK.
- Pilihan: push commit `7c7d9c0`; backup D1 produksi ke `ujianku-backups\ujianku-produksi-20261207-060615.sql`; kosongkan data + reset 8 pengaturan; migrasi `0007`/`0008` remote; seed owner `pemilik.ujianku` (password acak 18 karakter, disimpan di luar repo); deploy Worker versi `1047ab58-322e-4942-8ed1-3ce540133525`; verifikasi `/health`, login owner, dashboard 0, settings 3/3, akun guru (buat/nonaktif/403/sesi putus/hapus). Build APK v9 EAS `ac927439-56f3-427a-8e46-2408169aa7c5` (versionCode 9, commit `7c7d9c0`), artefak 58.802.229 byte, SHA-256 `95F131DFADD112ACE04FC120150F1D8672CD37E70B1FC8633C4D70D336690E0E`; sertifikat `6490A63A…74B4` cocok dengan hash tertanam; 2 ABI; dex memuat fungsi volume/DND + kamera; izin CAMERA + ACCESS_NOTIFICATION_POLICY tanpa RECORD_AUDIO.
- Alternatif ditolak: deploy tanpa reset (data uji pemilik tertinggal), migrasi sebelum reset (gagal FK), build APK sebelum push (commit build tidak terlacak).
- Alasan: produksi siap dipakai dengan akun pemilik baru; artefak APK terverifikasi dan bisa diuji di HP fisik (U1–U21 di `docs/SISA-PEKERJAAN.md` §1).

## 2026-12-08 — Ujian dibagikan ke guru kelas (bukan hanya pembuat)

- Konteks: pemilik membuat ujian untuk dua kelas, lalu login sebagai guru yang ditugaskan ke kedua kelas itu. Daftar ujian guru hanya menampilkan satu ujian (milik guru itu sendiri) karena semua endpoint admin memakai `created_by = guru`. Guru tidak bisa memantau/mencetak token ujian yang sebenarnya menjadi tanggung jawab kelasnya. Pemilik menanyakan apakah ini bug (ya).
- Pilihan: guru **melihat, memantau, mencetak token, memberi token cadangan/ekstra waktu, dan mengunduh laporan** untuk setiap ujian yang `kelas_ids`-nya beririsan dengan `admin_kelas` guru tersebut (termasuk ujian buatan pemilik) ditambah ujian yang ia buat. **Mengubah/mengaktifkan/membatalkan/menghapus ujian tetap hanya pembuat ujian atau pemilik** (`assertExamManage`). Terapkan di daftar ujian (`json_each` + `admin_kelas`, bukan pencocokan string JSON), detail, dashboard, monitor, aktivitas, ekspor, berita acara, dan token. UI AdminUjian menyembunyikan tombol manajemen untuk ujian milik guru lain.
- Alternatif ditolak: tetap creator-only (guru tidak bisa mengawasi ujian kelasnya), memberi guru hak edit penuh pada ujian pemilik (rawan bentrok), atau pencocokan `LIKE` pada JSON `kelas_ids` (kelas 1 bisa cocok dengan 11).
- Alasan: pemilik 8 Des 2026 menganggapnya bug; satu ujian biasanya dibuat pemilik untuk beberapa kelas dan guru mata pelajaran perlu mengawasinya. Smoke test menambah regresi cakupan ini.

## 2026-12-08 — U12: setiap strike keluar paksa harus diberitahukan

- Konteks: uji HP v9 U12 menemukan aplikasi mengambang >10 dtk menaikkan `exit_forced_count` di server, tetapi siswa tidak melihat popup peringatan; bila strike itu mengunci sesi, siswa langsung masuk layar terkunci tanpa penjelasan. Popup hanya dipicu jalur AppState/unpin, bukan jalur FLOATING.
- Pilihan: `sendHeartbeat` mendeteksi kenaikan `exit_forced_count` dan menampilkan popup peringatan (copy PLAN 18.1) untuk **semua** jalur strike; bila kenaikan itu membuat status TERKUNCI, popup memakai copy "Ujian terkunci" dan tombol "Lanjutkan Ujian" mengarah ke layar token cadangan, bukan langsung pindah layar. Efek `status === TERKUNCI` tidak melakukan navigasi selama popup penjelasan belum ditutup. Timer FLOATING mengulang heartbeat 2 dtk bila heartbeat sedang sibuk agar peringatan tidak tertunda sampai ±100 dtk.
- Alternatif ditolak: hanya memunculkan popup di jalur AppState (bug tetap), langsung navigasi ke layar terkunci (siswa tidak tahu sebabnya), atau menunda penguncian server (server harus tetap otoritatif).
- Alasan: prinsip server-authoritative tetap; sisi klien wajib memberi umpan balik. Perbaikan ada di kode 8 Des tetapi **belum masuk APK** — perlu build APK v10 untuk diuji ulang.

## 2026-12-08 — Data dummy testing di produksi + deploy ulang

- Konteks: pemilik ingin menguji dengan data sekolah lengkap: 6 jurusan, 4 kelas per jurusan, 10 siswa per kelas, 1 akun guru per kelas, semua password `123456`. Data uji lama harus dikosongkan lebih dulu.
- Pilihan: backup D1 produksi (`ujianku-backups\ujianku-produksi-sebelum-dummy-20261208-051434.sql`), lalu SQL dummy mengosongkan token/sesi/ujian/event/attempt/preflight/admin_kelas/siswa/kelas/jurusan + semua akun non-OWNER (owner & settings dipertahankan), kemudian mengisi 6 jurusan (TKJ/RPL/AKL/DKV/OTKP/TBSM) × 4 kelas "XI <kode> 1–4", 240 siswa, 24 guru (`guru.<kode><n>`), masing-masing ditugaskan ke kelasnya. Password di-hash PBKDF2-SHA256 30k dengan salt unik per akun. SQL disimpan di `ujianku-backups\seed-dummy-jurusan-kelas-siswa-guru-2026-12-07T22-15-06-093Z.sql` (di luar repo, karena ini data uji, bukan kode). Deploy ulang web/worker versi `2d98cce0-a39f-4b5b-8c04-0df1a5820b8f` setelah perbaikan cakupan guru; verifikasi login owner/guru/siswa dan jumlah data 6/24/240/24.
- Alternatif ditolak: membuat data lewat API satu per satu (lambat, membebani kuota, dan rawan rate limit), atau menyimpan data dummy di repo (mengotori kode produksi).
- Alasan: pemilik butuh data uji siap pakai di web produksi; owner dan pengaturan tidak boleh hilang. Kata sandi `123456` hanya untuk testing — ganti sebelum ujian nyata.

## 2026-12-08 — Jadwal ujian diubah setelah sesi berjalan: deadline siswa ikut bergeser

- Konteks: audit menemukan `PATCH /admin/ujian/:id` hanya memperbarui `ujian.window_end` ketika ujian sudah punya sesi; `sesi_ujian.ends_at` tidak ikut berubah. Akibatnya aturan "deadline siswa = jadwal tutup" (DECISIONS 7 Des 2026) tidak lagi benar setelah guru mengubah jadwal: memperpanjang jadwal tidak menambah waktu siswa, memajukan jadwal tutup tidak menghentikan sesi.
- Pilihan (pemilik, 8 Des 2026): jadwal tetap boleh diubah; **deadline sesi aktif ikut bergeser** sebesar selisih `window_end` baru dan lama. Sesi `BERJALAN`/`TERPUTUS`/`TERKUNCI` di-update per grup ISO (extra time tetap dihitung), sesi yang sudah `SELESAI`/`WAKTU_HABIS`/`DIBATALKAN` tidak disentuh, dan `ADMIN_ACTION` mencatat `geser_ends_at`.
- Alternatif ditolak: mengunci jadwal setelah ada sesi (guru kehilangan cara memperpanjang ujian secara resmi), membiarkan deadine tidak sinkron (membingungkan dan melanggar aturan), memberi ekstra waktu massal (hanya 1x per sesi).
- Alasan: satu jam tutup yang sama untuk semua siswa; perubahan jadwal oleh guru adalah keputusan pengawas dan harus tercermin di server, bukan hanya di dokumen.

## 2026-12-08 — Guru hanya melihat data siswa dari kelas yang ditugaskan

- Konteks: audit menemukan guru yang ditugaskan ke sebagian kelas pada ujian multi-kelas tetap melihat **semua** siswa peserta (nama, token, event, rekap) di monitor/kartu token/ekspor/berita acara. Ini melebihi keputusan 7 Des 2026 ("guru dibatasi kelas yang ditugaskan").
- Pilihan (pemilik, 8 Des 2026): data tingkat siswa (baris monitor, kartu token, ekspor aktivitas/rekap, berita acara, feed event monitor, aksi token cadangan & waktu tambahan) **dibatasi ke `admin_kelas` guru**. OWNER melihat semua kelas ujian. Cakupan tingkat ujian tetap: guru melihat/memantau ujian yang kelasnya beririsan. `POST /ujian/:id/tokens/generate` (menulis token baru) hanya untuk pembuat ujian atau OWNER; guru pemantau tetap boleh GET kartu (ter-scope).
- Alternatif ditolak: guru melihat semua peserta (melanggar batas kelas & privasi), menyaring hanya di UI (data tetap terkirim ke perangkat guru), melarang guru memberi token cadangan (pengawas kelas justru membutuhkannya).
- Alasan: konsisten dengan pembatasan role; pengawas hanya bertanggung jawab atas kelasnya, dan data kelas lain tidak boleh bocor lewat API.

## 2026-12-08 — Audit menyeluruh 8 Des: backend, DB, UI/UX, dokumentasi

- Konteks: pemilik meminta audit mendalam frontend/backend/DB/dokumentasi + cek dead code lalu perbaikan, memakai skill nuansa untuk UI/UX. Dua subagent audit read-only dijalankan; hasilnya diperiksa dan diperbaiki di sesi yang sama.
- Pilihan: memperbaiki temuan yang tidak butuh keputusan pemilik, antara lain: (1) `/admin/dashboard` guru 500 karena fragmen scope ber-alias `u` tanpa `FROM ujian u`; (2) expiry massal menimpa status final (CAS + `RETURNING id`, event hanya untuk baris yang berubah); (3) login burst tidak boleh menandatangani sid yang tidak persisten (reuse hanya jika kuota habis + `active_session_id` ada + device sama); (4) race waktu tambahan (predikat status) & token cadangan (re-count setelah insert + rollback); (5) cron purge dibatasi 20+9+1 = 30 subrequest (<50 free tier); (6) N+1 daftar akun guru; (7) audit `ADMIN_ACTION` untuk perubahan settings/akun guru/import; (8) label event guru dibuat bahasa Indonesia awam (event type tidak berubah); (9) dead export dihapus (`examDeadlineIso`, `minIso`, `jurusanUpdateSchema`, 12 alias input, `AdminContext.status`); (10) artefak tes tidak lagi ditulis ke repo; (11) skrip backup/restore tidak mewajibkan `credentials.json` yang sudah dihapus (keystore EAS remote); (12) UI: copy izin kamera QR persis PLAN 18.1, impor CSV untuk guru, empty vs filter, retry metadata Aktivitas, `noValidate` + error inline + fokus field yang benar, pesan WebView Indonesia, ringkasan `submitted` di layar terkunci, `?ujian_id` tidak valid, satu jalur aktivasi/batal (tanpa Select status di form), aria-invalid/live region, skala tipografi/radius/spasi via komponen, `qrcode` dimuat dinamis, dependensi `expo-linear-gradient` dihapus; (13) dokumen: PANDUAN-DEPLOY ditulis ulang urut untuk non-teknis, PANDUAN/PLAN/README diperbarui (EAS remote, batas 1–3, prasyarat tes), smoke diperluas (dashboard guru, resume, geser deadline, scope guru).
- Alternatif ditolak: hanya mendokumentasikan temuan tanpa memperbaiki (pemilik meminta perbaikan langsung), atau membuat fitur baru untuk "menutup" temuan (scope creep).
- Alasan: temuan P0/P1 nyata dan berisiko saat ujian; perbaikan dilakukan di kontrak yang sudah ada tanpa mengubah nama endpoint/event/error code. Catatan diterima tanpa perubahan: indeks `idx_token_ujian` redundan dan `admin.status` tanpa CHECK (butuh rebuild tabel; tidak sepadan), kolom `sesi_ujian.created_at` write-only, komentar TTL 60 menit di migrasi 0003 (migrasi ter-apply tidak boleh diedit), migrasi 0005/0007 tidak idempotent (dokumentasi, bukan edit), kapasitas purge 90 hari (14.500 baris/minggu; cukup untuk 1 sekolah, dipantau setelah ujian nyata), dan biaya CPU pembuatan token massal saat aktivasi (diukur di produksi nanti).

## 2026-12-08 — Token warna turunan baru & normalisasi skala UI

- Konteks: audit UI menemukan warna di luar token (`text-white`, `bg-black/35`, ring `rgba(...)` hardcoded) dan ukuran teks/radius/spasi di luar PLAN 12.3 (11/16/22/26/30 px, radius 6/10, kontrol 36/38).
- Pilihan: tambahkan tiga token turunan resmi di `apps/admin/src/index.css` `@theme` dan `apps/mobile/src/theme.ts`: `on-primary` `#FFFFFF`, `overlay` `rgba(9,9,11,0.40)`, `focus-ring` `rgba(37,99,235,0.14)` (PLAN 12.2 diperbarui). Normalisasi header tabel 12px sentence case, label field mobile 12px non-uppercase, radius 8/12, tinggi kontrol 32/40, dan spasi ke skala 4px lewat komponen bersama — tanpa mengubah palet lama.
- Alternatif ditolak: membiarkan kelas Tailwind default (melanggar aturan token), menambah lebih banyak token semantik (tidak perlu).
- Alasan: satu sumber warna/bentuk; kontras dan konsistensi terjaga tanpa dark mode atau perubahan identitas visual.

## 2026-12-08 — Push, deploy produksi, dan APK v10

- Konteks: setelah audit + perbaikan, pemilik meminta push GitHub, deploy web/server, lalu build APK v10 agar perbaikan U12 (popup keluar paksa) dan perubahan APK 8 Des masuk ke artefak yang bisa diuji di HP. Tidak ada perubahan skema, jadi tidak ada migrasi baru.
- Pilihan: commit **`4040606`** di-push ke `origin/master` (repo `fredy09rizky/ujianku-app`). `npm run deploy:worker` → Worker versi **`a7d33834-fccb-4d0c-94fc-362af34c9c31`** (build admin termasuk chunk `qrcode` terpisah). Verifikasi produksi: `/health` ok, HTML SPA baru termuat, CSP + `X-Frame-Options: DENY`, endpoint admin tanpa token 401, SPA fallback `/monitor` 200, data produksi tetap 6 jurusan/24 kelas/240 siswa/25 admin/0 ujian. Build APK **`6c594ab8-aa15-4c2b-b6bc-58f275b94a6d`** (profil `preview`, commit `4040606`, versionCode **10**, selesai 06.39 WIB), artefak **`ujianku-v10-arm.apk`** **58.786.281 byte**, SHA-256 **`29BD2180D2AFA4922044BE5BE6BDC68878C0D7AD92EC9F220F06112ECC60A126`**; sertifikat v2 `64:90:A6:3A:…:74:B4` (sama dengan EAS/APK lama), ABI hanya `arm64-v8a` + `armeabi-v7a`, `resources.arsc` memuat nama resource + hash tanda tangan, ZIP sehat. Artefak diunduh ke root repo (git-ignored).
- Alternatif ditolak: build profil `production` sekarang (profil `preview` juga menghasilkan APK dan dipakai untuk semua build uji; `production` dipakai saat APK final), atau menunda deploy sampai uji HP (pemilik meminta urutan push → deploy → build).
- Alasan: rilis terverifikasi dan bisa langsung diuji pemilik di HP fisik; APK v10 tetap build uji, bukan rilis final, karena U12/U4/U5/U7 dan regresi native harus diuji ulang.

## 2026-12-08 — Pencarian token di halaman Kartu Token

- Konteks: satu kelas bisa berisi 240+ siswa dan tabel kartu token hanya menampilkan 8 siswa per halaman. Mencari token satu siswa (mis. untuk mencetak ulang kartunya) butuh belasan klik "Berikutnya". Pemilik meminta perbaikan ini setelah audit UI/UX.
- Pilihan: kotak **Cari** di halaman Kartu Token yang memfilter di sisi klien berdasarkan nama, username, kelas, atau token (semua token sudah dimuat dalam satu request, jadi tanpa endpoint/kuota tambahan). Ditambah penghitung "Menampilkan X dari Y siswa", empty state khusus "Tidak ada token yang cocok" + tombol hapus pencarian, pagination kembali ke halaman 1 saat kata kunci berubah, dan **lembar cetak mengikuti hasil pencarian** (hanya kartu yang cocok) dengan keterangan "Hanya hasil pencarian yang dicetak". `test:ui` menambah skenario cari → sembunyikan siswa lain → cari tanpa hasil → hapus pencarian → cetak hanya 1 kartu.
- Alternatif ditolak: endpoint pencarian di server (menambah query/kuota untuk data yang sudah ada di memori), memindahkan pagination ke server (mengubah kontrak dan membuat cetak butuh banyak request), atau membiarkan tanpa pencarian (guru terjebak belasan klik).
- Alasan: perubahan hanya di web admin (tidak perlu APK baru), tanpa perubahan API/DB, dan langsung mempercepat tugas pengawas saat mencetak ulang kartu token.

## 2026-12-08 — Lembar cetak kartu token dipasang saat dibutuhkan (virtualisasi)

- Konteks: halaman Kartu Token selalu merender seluruh lembar cetak (240 siswa = 30 halaman A4 + 240 kartu + gambar QR) sejak halaman dibuka, dan QR di-encode saat itu juga walaupun guru tidak mencetak. Saat mencetak, seluruh QR dibuat beruntun sehingga UI bisa terasa membeku beberapa detik di HP/kelas besar.
- Pilihan: (1) lembar cetak hanya di-mount saat tombol **Cetak kartu** ditekan (`printSheetOpen`), bukan saat halaman dibuka; (2) encoding QR tetap per batch 8 kartu tetapi diberi jeda `requestAnimationFrame` antar batch supaya teks progress benar-benar ter-repaint; (3) lembar cetak dilepas kembali setelah event browser `afterprint`, dengan timer pengaman 60 detik untuk browser yang tidak memicu `afterprint`; (4) hanya baris yang sedang tampil (hasil pencarian) yang di-encode dan dicetak; (5) cache QR di memori tetap dipakai agar cetak ulang cepat. `test:ui` menambah asersi: sebelum klik tidak ada `.print-page`, setelah QR siap lembar muncul, `afterprint` membuatnya hilang, dan cetak dengan pencarian hanya menghasilkan 1 kartu.
- Alternatif ditolak: tetap merender 30 halaman tersembunyi (DOM berat + QR dibuat walau tidak mencetak), membuat PDF sendiri (menambah dependensi), atau mencetak per batch/halaman (mengubah alur guru menjadi banyak dialog print).
- Alasan: halaman sehari-hari jadi lebih ringan, cetak tetap satu dialog untuk semua kartu, dan UI tetap responsif karena encoding dipecah per batch. Perubahan hanya di web admin sehingga tidak perlu APK baru.

## 2026-12-08 - Peningkatan deteksi perangkat: sinyal tri-state + skor risiko di server (APK v11)

- Konteks: pemilik meminta peningkatan akurasi deteksi root, emulator, virtual Android (VMOS Pro/VPhoneOS/Virtual Master), dan app cloner agar kecurangan turun, dengan kesadaran deteksi tidak akan 100%. Kode saat itu hanya punya `isEmulator()` berbasis string Build dan `isRooted()` berbasis path yang sebagian besar tidak terbaca di Android modern, tanpa `<queries>` sehingga cek paket mati di Android 11+. Blueprint riset eksternal dari pemilik (`blueprint-anti-curang-aplikasi-ujian.md`) diverifikasi ulang dengan riset internet + audit kode: beberapa klaimnya keliru atau berisiko (paket VPhoneOS/Virtual Master salah tebak, `sourceDir`/`userId` tidak boleh hard-block, ambang kernel salah karena Android 13 sah di kernel 4.19, `sensorCount<10` tidak valid, `/data/adb` tidak terbaca, HMAC secret di APK + nonce KV melanggar aturan P0 proyek, engine soal/kunci jawaban tidak berlaku karena ujian memakai Google/Microsoft Forms di WebView).
- Pilihan (pemilik, 8 Des 2026): (1) APK v11 mengumpulkan sinyal mentah tri-state (properti build/fingerprint, `first_api_level`, ABI/native bridge, sensor + probe accelerometer ±4 dtk, telepon, GL, paket VM/cloner/root/hook via `<queries>` eksplisit, `sourceDir`/`filesDir`/`userId`, `su`/`test-keys`/Xposed/scan maps, developer options/ADB, service aksesibilitas flag-only, snapshot baterai) + `REQUIRE_SECURE_ENV` di manifest; (2) server `worker/src/lib/scoring.ts` menghitung skor per keluarga sinyal dengan plafon, penalti bukti hilang, bobot negatif untuk perlindungan siswa jujur, dan korelasi minimal 2 keluarga; bukti kuat (hash sertifikat beda/repack, ABI x86 pada APK ARM-only, cloner + path/userId, VM + root/Xposed/path sandbox, accelerometer konstan + sinyal emulator, root kuat) boleh memblokir, sedangkan sinyal lemah hanya menandai `PERANGKAT_MENCURIGAKAN`; (3) `device_check_mode` Longgar/Seimbang (bawaan)/Ketat di Pengaturan (OWNER) menggantikan `strict_root_block`/`strict_ca_block` yang tetap disimpan untuk kompatibilitas API/DB; (4) field `signals`/`accel` opsional di `/app/preflight` — tanpa endpoint baru, tabel baru, KV, atau nonce; APK v10 tetap dilayani lewat boolean lama yang dipetakan ke mode; (5) klien tidak menerima bobot/detail flags (hanya pesan/peringatan) agar tidak mengajari bypass.
- Alternatif ditolak: (a) memperkuat cek boolean saja (tidak membedakan keyakinan, keputusan kaku, tidak bisa disetel tanpa rilis); (b) mengikuti blueprint penuh termasuk HMAC secret di APK + nonce KV (melanggar P0 "nol rahasia di APK" dan aturan hemat kuota, tanpa manfaat attestation nyata); (c) hard-block `sourceDir`/`kernelMismatch`/`sensorCount` seperti blueprint (false positive: path bisa disimulasikan VirtualApp modern, kernel 4.19 dipakai Android 13, AVD modern punya ±19 sensor); (d) engine soal sendiri (arsitektur ujian memakai Forms di WebView); (e) menambah dependensi `react-native-device-info` (kolektor sudah native dan cukup, tanpa dependensi baru).
- Alasan: keputusan tetap server-authoritative dan bisa disetel tanpa rilis APK; siswa jujur tidak mudah terblokir karena hanya bukti kuat yang memblokir; semua temuan tercatat untuk pengawasan guru. Batasan jujur yang diterima: laporan sinyal berasal dari klien (tanpa attestation) sehingga klien yang dimodifikasi bisa berbohong; VMOS dengan penyamaran rapi, Magisk DenyList, dan cloud phone ARM asli bisa lolos. Akurasi wajib diuji di HP fisik + VM/emulator nyata (PLAN 16.1 #29-32, SISA U22-U25) sebelum dipakai ujian sungguhan.

## 2026-12-08 - Push, deploy produksi, dan antre build APK v11

- Konteks: setelah implementasi deteksi perangkat v11 lulus typecheck, `test:logic`, `test:envelope`, `test:smoke` (termasuk 3 kasus APK v11), dan `test:ui` (360/1024px), pemilik meminta push GitHub, deploy server, dan build APK. Build EAS memakan waktu lama sehingga pemilik meminta build tidak ditunggu.
- Pilihan: commit **`75f9dfc`** di-push ke `origin/master`. `npm run deploy:worker` → Worker versi **`4f8f41e8-52bc-4447-92e8-bf57f50c4491`** (admin SPA baru `index-YHUCNqkE.js`). Verifikasi produksi: `/health` OK (`environment: production`), bundle SPA memuat `device_check_mode` + label mode, endpoint admin tanpa token 401. Build APK v11 diantrekan dengan `eas-cli build --platform android --profile preview --non-interactive --no-wait`: build **`3bb2fe00-c9f9-4ef5-81d5-4eb67768a4b6`** (versionCode 11, commit `75f9dfc`), tidak ditunggu; artefak/SHA-256 dicatat setelah build selesai.
- Alternatif ditolak: menunggu build selesai (pemilik minta tidak menunggu), build `production` (profil `preview` dipakai untuk semua build uji; `production` saat rilis final), atau mengubah `versionCode` lagi (sudah dinaikkan ke 11 untuk APK ini).
- Alasan: server baru backward-compatible sehingga APK v10 yang sudah terpasang tetap aman; build APK bisa berjalan di cloud sementara pekerjaan lain selesai. Langkah berikutnya: unduh artefak v11, verifikasi SHA-256/sertifikat, lalu uji U22-U25 di HP fisik + emulator/VMOS/VPhoneOS/Virtual Master/Parallel Space dan setel bobot `scoring.ts` bila perlu.

## 2026-12-09 - Preflight mewajibkan sinyal perangkat; APK lama ditolak

- Konteks: implementasi APK v11 menyediakan jalur kompatibilitas untuk APK v10 (boolean `emulator`/`root` tanpa `signals`). Pemilik memutuskan **hanya APK baru yang dilayani**: server harus mewajibkan `signals` dan tidak boleh menilai perangkat dari boolean lama, karena semua pengujian selalu memakai APK terbaru dan jalur lama menurunkan akurasi/kejujuran keputusan.
- Pilihan (pemilik, 9 Des 2026): `/app/preflight` **mewajibkan `signals`**. Request tanpa `signals` (APK v10/v9) ditolak `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` (409) dengan pesan "APK yang kamu pakai belum mendukung pemeriksaan perangkat terbaru. Minta APK resmi UjianKu terbaru dari pengawas, lalu periksa ulang." Jalur boolean lama (`body.emulator`/`body.root` sebagai keputusan) dihapus; `body.user_ca`, `signature_valid`, `multi_window`, `battery`, `clock_offset` tetap dipakai, dan root/CA tetap diputuskan lewat mode (`device_check_mode`) + skor sinyal. `accel` tetap opsional (boleh tidak ada bila sensor tidak tersedia), sedangkan `signals` wajib. Smoke test diperbarui: semua skenario preflight mengirim snapshot bersih, ditambah kasus "APK lama ditolak 409". Build APK v11 (`3bb2fe00-...`) sudah FINISHED pada commit `75f9dfc`, jadi perubahan ini tidak membutuhkan build APK baru.
- Alternatif ditolak: mempertahankan fallback boolean (pemilik tidak menginginkannya dan itu jalur bypass/akurasi rendah), membuat error code baru (tidak perlu; `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` sudah berarti pemeriksaan perangkat belum/tidak sah), atau mewajibkan `accel` (akan menolak HP tanpa accelerometer yang tidak bisa mengirim angka; `signals` sudah cukup untuk menolak APK lama).
- Alasan: satu jalur evaluasi (skor server) berarti tidak ada perangkat yang lolos hanya karena klien lama melaporkan boolean; guru dan pengawas juga mendapat pesan yang jelas untuk menyuruh siswa memasang APK terbaru. Catatan: konsekuensinya APK v9/v10 yang masih terpasang di HP siswa **tidak bisa ujian** sampai diganti APK v11.

## 2026-12-09 - Deploy syarat sinyal + artefak APK v11

- Konteks: perubahan "preflight wajib `signals`" perlu dideploy ke produksi; build APK v11 yang diantrekan 8 Des ternyata sudah FINISHED, sehingga artefaknya bisa diunduh dan diverifikasi.
- Pilihan: commit **`7a638fb`** di-push ke `origin/master`; `npm run deploy:worker` → Worker versi **`cb585e22-d6c1-4a10-ac6f-302ff631710c`**. Verifikasi produksi: `/health` OK, preflight & endpoint admin tanpa token → 401. Artefak v11 diunduh ke `ujianku-v11-arm.apk`: **58.809.449 byte**, SHA-256 **`E375B262C2E74F660CCF62C5447739E1CDF97AACF19B49899BEFC52A5837C385`**; ZIP sehat, 1312 entri, 2 ABI (arm64-v8a + armeabi-v7a), `resources.arsc` memuat nama resource + nilai hash sertifikat `6490A63A…74B4`. Verifikasi sertifikat dengan `apksigner` belum bisa dilakukan di mesin ini (tidak ada JDK) — dicatat di SISA/PANDUAN.
- Alternatif ditolak: build APK baru (perubahan hanya di server; APK v11 sudah mengirim `signals`), menunggu verifikasi apksigner sebelum deploy (deploy server tidak bergantung pada artefak APK).
- Alasan: server produksi sudah menegakkan aturan baru dan APK v11 tersedia untuk diuji; sisa pekerjaan adalah uji HP fisik U22–U25 + regresi, lalu setel bobot bila hasil lapangan menunjukkan perlu.

## 2026-12-09 - Hapus total dua saklar perangkat lama (`strict_root_block`/`strict_ca_block`)

- Konteks: setelah `device_check_mode` menjadi satu-satunya kebijakan pemeriksaan perangkat, pemilik menanyakan apakah dua saklar lama aman dihapus karena sudah tidak terpakai. Kedua key hanya tersisa di tipe `AppSettings`, schema update, response admin, dan baris `settings`; tidak ada lagi kode keputusan yang membacanya.
- Pilihan (pemilik, 9 Des 2026): **hapus total** dari `AppSettings`, `DEFAULT_SETTINGS`, `settingsUpdateSchema`, `settingsDataSchema` admin, dan logika simpan di `worker/src/lib/settings.ts` (termasuk penulisan cermin). Tambah migrasi idempotent **`0009_remove_legacy_device_switches.sql`** untuk menghapus baris `strict_ca_block`/`strict_root_block` dari tabel `settings`. Halaman Pengaturan sudah hanya menampilkan mode; README/PANDUAN/PLAN/SISA diperbarui.
- Alternatif ditolak: mempertahankan key "untuk kompatibilitas" (pemilik tidak menginginkannya; hanya menimbulkan kebingungan karena bisa diubah di D1 tanpa efek), menghapus baris DB manual tanpa migrasi (tidak reproducible dan tidak tercatat), atau mengubah migrasi `0001` yang sudah ter-apply (dilarang AGENTS §6).
- Alasan: aman karena tidak ada pembaca tersisa; rollback ke kode lama tetap berperilaku sama (default `true` = mode Seimbang), migrasi hanya menghapus data dan aman dijalankan ulang. Catatan operasional: halaman admin lama yang masih terbuka di browser bisa gagal menyimpan Pengaturan karena mengirim field yang sudah tidak ada — cukup muat ulang halaman setelah deploy. APK tidak terpengaruh (APK tidak membaca settings).

## 2026-12-09 - Deploy penghapusan saklar lama + migrasi 0009 produksi

- Konteks: penghapusan `strict_root_block`/`strict_ca_block` sudah selesai di kode dan perlu diterapkan ke produksi beserta pembersihan baris DB yang tertinggal.
- Pilihan: commit **`ec39309`** di-push; `npm run deploy:worker` → Worker versi **`d47fd390-1dbb-49cc-be58-4c343a3eb47f`**; `npm run db:migrate:remote` menerapkan `0009_remove_legacy_device_switches.sql`. Verifikasi: `/health` OK, migrasi tercatat di `d1_migrations`, `SELECT key FROM settings` produksi hanya berisi 7 key (`device_check_mode` + 6 setting lama) — kedua key `strict_*` sudah tidak ada.
- Alternatif ditolak: membiarkan baris DB (pemilik minta hapus total), menjalankan DELETE manual tanpa migrasi (tidak reproducible).
- Alasan: kode dan DB sekarang sama-sama bersih; tidak ada jalur yang membaca key lama, dan rollback ke versi lama tetap aman karena default `strict_* = true` setara mode Seimbang.

## 2026-12-09 - Tampilkan detail risiko perangkat + aturan kernel menangkap Virtual Master

- Konteks: pemilik menguji APK v11 di aplikasi **Virtual Master**. Preflight menampilkan peringatan "hasil pemeriksaan perangkat tidak wajar" dan tetap boleh masuk, tetapi detailnya tidak terlihat di Monitor (hanya badge `PERANGKAT_MENCURIGAKAN`). Query `event_log` produksi menunjukkan detail `{skor:19, flags:["fingerprint_incoherent","feature_sensor_desync","missing_accel"]}`; mode produksi **KETAT** (ambang flag 12, blok 40) sehingga skor 19 hanya ditandai. CPU-Z di container menunjukkan Android 9/API 28 tetapi kernel `6.6.30-android15-...`, model "Pixel 4 (marlin)" dengan board `smdk6400`, layar/density tidak wajar, dan Root Access Yes — bukti container yang kuat, namun aturan kernel lama hanya menangkap klaim Android ≤7 di kernel 5.x+ sehingga `kernel_mismatch` tidak menyala.
- Pilihan (9 Des 2026): (1) **server-only**: perluas aturan kernel — jika kernel menyebut generasi Android (`androidNN`) dengan selisih ≥2 dari versi Android klaim, beri bobot **40**; jika klaim Android ≤9 memakai kernel 5.x+, beri **12** (kasus Virtual Master → skor ±59, BLOCK di KETAT/SEIMBANG, tetap ALLOW_FLAGGED di LONGGAR); (2) **tampilkan detail** `{skor, flags}` di Monitor (baris tabel + kartu) dan Aktivitas, dengan label Indonesia `DEVICE_FLAG_LABELS`; server mengirim `device_risk` per siswa yang dipasangkan dari `event_log.detail` (event sesi + pra-sesi, seperti flag). Sinyal mentah tetap tidak dikirim ke web. (3) Tambah tes: dua kasus kernel di `logic-check` dan assert `device_risk` di smoke.
- Alternatif ditolak: menunggu APK v12 untuk menambah sinyal (tidak perlu — `kernel_version` sudah dikirim APK v11), menyimpan telemetri mentah baru (kuota + privasi), atau hanya mengandalkan badge tanpa alasan (guru tidak bisa menilai).
- Alasan: kasus Virtual Master adalah bukti kuat yang sudah tersedia di data v11; perbaikan server langsung menaikkan keputusan menjadi BLOCK tanpa rilis APK, dan guru akhirnya bisa melihat `skor` + alasan perangkat di Monitor/Aktivitas. Catatan: event lama tetap menampilkan detailnya; preflight Virtual Master berikutnya akan memakai aturan baru.

## 2026-12-09 - Deploy detail risiko perangkat + aturan kernel

- Konteks: perubahan Monitor/Aktivitas dan aturan kernel perlu aktif di produksi agar insiden Virtual Master bisa ditindaklanjuti.
- Pilihan: commit **`922b739`** di-push; `npm run deploy:worker` → Worker versi **`456d325a-c26a-453f-9ee9-adf18d46eaa1`**. Verifikasi produksi: `/health` OK, bundle admin baru `index-JF4tG4_I.js` memuat label "Pemeriksaan perangkat: skor" dan "Versi kernel tidak cocok". Tidak ada migrasi baru dan tidak ada APK baru (`kernel_version` sudah dikirim APK v11).
- Alternatif ditolak: build APK v12 (tidak perlu; sinyal yang dibutuhkan sudah ada), mengubah bobot tanpa menampilkan detail (guru tetap tidak bisa menilai).
- Alasan: guru dapat melihat alasan pada ujian yang sudah berjalan (event lama), dan preflight Virtual Master berikutnya akan mendapat skor ±59 → BLOCK di mode KETAT/SEIMBANG.

## 2026-12-09 - Hard-block kombinasi container saat kernel tidak terkirim (retest Virtual Master)

- Konteks: setelah deploy aturan kernel, pemilik menguji ulang APK v11 di Virtual Master. Preflight **masih lolos** dengan `device_risk {skor:19, flags:[fingerprint_incoherent, feature_sensor_desync, missing_accel]}` — sama persis dengan sebelumnya dan **tanpa `kernel_mismatch`**. Artinya `kernel_version` tidak terbaca/terkirim dari dalam container (CPU-Z membaca kernel lewat `uname`/properti, bukan file `/proc/version`), sehingga aturan kernel tidak bisa dipakai di environment ini. Container juga menyembunyikan root, paket VM, dan path sandbox.
- Pilihan (9 Des 2026): tambahkan **hard-block** (di luar mode LONGGAR) untuk kombinasi tiga sinyal yang tetap lolos dari penyembunyian container: `fingerprint_incoherent` + `feature_sensor_desync` + `missing_accel`. Kombinasi ini sebelumnya menghasilkan skor 19 (dua keluarga kuat, di bawah ambang blok 40 di KETAT / 55 di SEIMBANG). Smoke menambah kasus "kombinasi container tanpa kernel diblokir"; logic-check menambah kasus yang sama (BLOCK di KETAT/SEIMBANG, tidak BLOCK di LONGGAR).
- Alternatif ditolak: menurunkan ambang blok global (memblokir siswa jujur dengan sinyal lemah), menaikkan bobot satu sinyal saja (bisa salah blokir fingerprint OEM yang aneh), menunggu APK v12 untuk membaca `System.getProperty("os.version")` (bisa dilakukan nanti sebagai penguatan; untuk sekarang sinyal yang sudah ada cukup).
- Alasan: tiga sinyal ini berasal dari dua keluarga berbeda dan sangat sulit dipalsukan bersamaan oleh container; kombinasi ini persis pola Virtual Master yang terukur. Batasan: perangkat jujur dengan fingerprint tidak konsisten + sensor tidak cocok + tanpa accelerometer (mis. tablet/box aneh) bisa terkena; mode LONGGAR tetap tersedia sebagai jalan keluar, dan guru melihat detailnya di Monitor.

## 2026-12-09 - Deploy hard-block triplet container

- Konteks: perbaikan hard-block triplet perlu aktif di produksi agar retest Virtual Master berikutnya ditolak.
- Pilihan: commit **`208c8f9`** di-push; `npm run deploy:worker` → Worker versi **`63157834-00c3-4a72-bce8-5a1b036d0353`**. Verifikasi produksi: `/health` OK. Tidak ada migrasi baru dan tidak ada APK baru (triplet memakai sinyal v11 yang sudah ada).
- Alternatif ditolak: menunggu APK v12 untuk `System.getProperty("os.version")` (bisa jadi penguatan berikutnya), menurunkan ambang blok global.
- Alasan: retest Virtual Master harus memakai aturan baru; event lama tetap menampilkan detailnya, sedangkan preflight berikutnya dengan triplet yang sama akan BLOCK.

## 2026-12-09 — Monitor: kolom Catatan lengkap lewat panel detail per siswa

- Konteks: pemilik mengeluh kolom **Catatan** di Monitor PC memotong isi. Verifikasi kode: sel desktop hanya merender `flags.slice(0,2)` + `+N`, alasan risiko `slice(0,2)` dengan sisanya hanya di atribut `title` (tooltip native), daftar `suspect` hanya badge jumlah (tidak pernah tampil), dan server `parseDeviceRisk` memotong alasan risiko ke 10. Tabel 8 kolom di layar 1024px juga memaksa gulir horizontal, sehingga Catatan/Aksi mudah "hilang".
- Pilihan: tetap ringkas sebagai default (2 badge + `+N kejadian`, badge "Perlu dicek", baris `Risiko perangkat {skor} · {alasan pertama} +N`) lalu tombol **Lihat detail** membuka **panel (modal) per siswa** berisi seluruh kejadian, semua alasan risiko perangkat (label Indonesia), tanda perlu dicek, status sesi, dan hitungan keluar paksa. Tidak membuat halaman/fitur baru; memakai komponen `Modal` yang sudah ada (focus trap, Esc, `aria-modal`). `title` native dihapus; batas baca/tulis alasan risiko dinaikkan 10→32 (server menulis detail penuh, klien tidak menerima sinyal mentah). Di tampilan kartu 360px tetap lengkap seperti sebelumnya.
- Alternatif ditolak: tooltip custom (isi panjang sulit dibaca, buruk di layar sentuh), baris expand `colspan` di tabel (perlu mengubah `DataTable` generik, HP tetap memakai kartu), hanya memperbesar kolom (tabel makin melebar), atau mengirim sinyal mentah ke web (melanggar aturan privasi/kontrak).
- Alasan: guru bisa membaca SEMUA bukti tanpa kehilangan ringkasan default, keyboard/touch ramah, dan biaya kuota nol (data sudah ada di payload monitor). `test:ui` menambah asersi: jumlah tombol = jumlah baris bercatatan, panel memuat semua flag/risiko/suspect, Escape menutup + fokus kembali, tidak overflow di 360px.

## 2026-12-09 — Audit menyeluruh 9 Des (malam): perbaikan P1/P2 tanpa fitur baru

- Konteks: audit dua subagent read-only (backend/DB/shared/dokumen; UI/UX admin & APK + skill nuansa) menemukan beberapa bug nyata meski tidak ada P0 baru. Temuan diverifikasi manual terhadap kode sebelum diperbaiki.
- Pilihan (diperbaiki): (1) berita acara: episode "offline panjang" kini difilter kelas guru (sebelumnya bocor lintas kelas tanpa nama); (2) dashboard guru: `sesi_aktif` dan `anomali_24jam` dibatasi kelasnya; (3) claim: repair reservasi token hanya untuk reservasi basi (>60 dtk) + `NOT EXISTS` sesi, sehingga race tidak lagi meninggalkan sesi dengan token BELUM; (4) pembatalan ujian memakai CAS status (tidak menimpa SELESAI) + `ADMIN_CANCEL` hanya untuk baris yang berubah + `ADMIN_ACTION BATALKAN_UJIAN` selalu dicatat; (5) audit `HAPUS_SISWA` memakai key `nama_display`, query akun/`/me` tidak lagi mengambil `pw_hash`; (6) copy/hint CA mode Longgar jujur (tidak mengklaim dicatat); (7) APK tidak lagi memblokir emulator secara lokal — status "perhatian", blokir dari `server.blokir` (server-authoritative); (8) a11y: label status checklist, `accessibilityRole="alert"` overlay offline/grace, heading sidebar kontras AA; (9) Aktivitas: detail membungkus penuh dan kartu HP memakai formatter Indonesia; (10) dead ternary `isOwner` di Kelas + pesan `test:ui` yang menyebut jumlah halaman salah.
- Alternatif ditolak: hanya mendokumentasikan temuan (pemilik meminta perbaikan), atau menambah fitur/endpoint baru untuk menutup temuan.
- Alasan: bug nyata pada alur ujian/audit; perbaikan memakai kontrak yang ada. Tidak ada migrasi baru. Koreksi dokumen yang ikut: PLAN 10.3 (tidak ada TTL ciphertext terpisah — perlindungan nyata token sekali pakai + ECDH ephemeral), PLAN W10 (strict mode → `device_check_mode`), PLAN 5 (settings boleh kosong → fallback default), PLAN 14.5 #19 (pengecualian idempotensi 0005/0007), PLAN 16.1 #33–34, README/PANDUAN (mode perangkat, v12).

## 2026-12-09 — Keputusan pemilik (malam): CA Longgar, satu sesi ujian, surface-2, panel DND

- Konteks: audit menemukan tiga kebijakan yang belum diputuskan dan satu perbedaan dokumen vs UI. Pemilik menjawab langsung dengan memilih rekomendasi.
- Pilihan (pemilik): (1) **sertifikat CA di mode Longgar cukup peringatan, tidak dicatat** sebagai event — copy/hint diperbaiki (`POPUP_COPY.preflight.caWarning`) agar tidak menjanjikan pencatatan; (2) **satu siswa hanya boleh punya satu sesi ujian aktif**: claim ujian lain saat masih ada sesi `BERJALAN/TERPUTUS/TERKUNCI` ditolak `SESIBERJALAN_DI_PERANGKAT_LAIN` (409) dengan pesan jelas, dan daftar ujian siswa menampilkan `bisa_claim=false`; (3) token warna **`surface-2` (#F4F4F5)** disahkan sebagai token turunan resmi dan dicatat di PLAN 12.2/AGENTS; (4) panel izin **Jangan Ganggu** tetap inline dan opsional/non-blocking, PLAN 18.1 #12 diperbarui (tidak ada tombol "Lewati" terpisah).
- Alternatif ditolak: (1) mencatat CA Longgar lewat event baru (menambah kontrak audit + tulisan D1), (2) membiarkan dua sesi aktif (data kehadiran ganda saat jadwal tumpang tindih), (3) mengganti `surface-2` ke `surface` (efek hover hilang), (4) membuat popup DND baru dengan tombol "Lewati" (menambah layar tanpa manfaat; siswa sudah bisa lanjut).
- Alasan: keputusan pemilik 9 Des 2026; semuanya kecil, tidak menambah layanan/dependensi, dan menjaga server sebagai sumber keputusan. Aturan satu sesi diverifikasi `test:smoke` (token ujian kedua tetap BELUM).

## 2026-12-09 — Push, deploy Worker baru, dan antre build APK v12

- Konteks: setelah audit + perbaikan 9 Des lulus `typecheck`, `test:logic`, `test:envelope`, `test:smoke` (termasuk aturan satu sesi ujian), dan `test:ui` (termasuk panel Catatan + keyboard), pemilik meminta push, deploy web/server, lalu build APK v12 tanpa menunggu.
- Pilihan: commit **`ec0a539`** di-push ke `origin/master`. `npm run deploy:worker` → Worker versi **`9ec63072-f5fe-4ea9-addf-b8c94748c89b`** (bundle admin `index-BCeMxO17.js`, CSS `index-qri2-c8G.css`). Verifikasi produksi: `/health` OK (`environment: production`, `server_time` UTC), HTML SPA + bundle/CSS baru 200, CSP + `X-Frame-Options: DENY` + header keamanan lain ada, `/admin/me` tanpa token 401, SPA fallback `/monitor` 200. `versionCode` dinaikkan 11→12, lalu build diantrekan `eas build --platform android --profile preview --non-interactive --no-wait`: build **`a01fb216-1b75-4ab2-b93b-305cd4d8069d`** (commit `ec0a539`, versionCode 12, status **IN_QUEUE** saat dicatat 22.13 WIB). Tidak ada migrasi baru.
- Alternatif ditolak: menunggu build selesai (pemilik minta tidak menunggu), build `production` (profil `preview` dipakai untuk semua build uji; `production` saat rilis final), atau menunda deploy sampai uji HP (pemilik meminta urutan push → deploy → build).
- Alasan: server baru menyertakan seluruh perbaikan audit dan tetap kompatibel dengan APK v11; artefak v12 bisa diuji setelah FINISHED. **Status build tidak diklaim sukses**: SHA-256, sertifikat, 2 ABI, dan `resources.arsc` wajib diverifikasi setelah build selesai, lalu uji HP sesuai `docs/SISA-PEKERJAAN.md` §1a.

## 2026-12-10 — APK v12 FINISHED & terverifikasi (uji HP belum)

- Konteks: build APK v12 yang diantrekan 9 Des perlu dipastikan selesai dan diverifikasi sebelum boleh diuji/dibagikan.
- Pilihan: build EAS **`a01fb216-1b75-4ab2-b93b-305cd4d8069d`** **FINISHED** pada **9 Des 2026 23.07 WIB** (commit `ec0a539`, `appBuildVersion` 12, version `1.0.0`, SDK 58, paket `id.smk.ujianku`). Artefak diunduh ke root repo (git-ignored) sebagai `ujianku-v12-arm.apk`: **58.811.293 byte**, SHA-256 **`73A662E1F0E0BAB9761F32519C2D74B9BD879F9B6142E20B27E084FBA822A7DA`**; ZIP **1312 entri**, 2 ABI (`arm64-v8a` + `armeabi-v7a`), `resources.arsc` memuat nama resource `ujianku_expected_apk_signature_sha256` **dan** nilai hash `6490a63a…74b4`; sertifikat v2 diekstrak langsung dari APK Signing Block (tanpa JDK) = `64:90:A6:3A:58:E7:E2:71:BB:8A:EA:CF:BC:AC:69:E1:8D:10:3A:59:A2:30:79:1D:19:BB:89:2B:D7:EE:74:B4`, **sama** dengan hash tertanam dan EAS credential `ujianku`. Kuota EAS Desember terpakai 12/15.
- Alternatif ditolak: menandai build sukses hanya dari status FINISHED tanpa memeriksa artefak (SHA/sertifikat/ABI/resource bisa membuktikan APK tidak sesuai), atau langsung menyatakan lulus uji HP (tidak mungkin tanpa perangkat).
- Alasan: seluruh bukti struktural dan kriptografis cocok, sehingga artefak layak dipasang untuk uji. **Batasan tegas: ini bukan uji HP.** Regresi U4/U5/U7/U12/U16–U19 v12, aturan satu sesi ujian, U22–U25 (VMOS Pro/VPhoneOS/Parallel Space; Virtual Master sudah diblokir), dan U10 tetap wajib diuji manusia sesuai `docs/SISA-PEKERJAAN.md` §1a; jangan menandai item uji lulus sebelum ada hasil nyata.

## 2026-12-11 — Hasil uji VMOS+ dan keputusan APK v13 (anti-container)

- Konteks: pemilik menguji APK v12 di **VMOS+** (virtual Android di atas HP asli). Hasil: **guest Android 9 diblokir** (`EMULATOR_BLOKIR` + `ROOT_BLOKIR`, skor 19, flags `feature_sensor_desync/su_binary/rooted`; CPU-Z memperlihatkan root aktif), tetapi **guest Android 7.1.2 LOLOS** dan bahkan `CLAIM_SUCCESS` (ujian bisa dimulai). CPU-Z: Android 7.1.2/API 25, model OnePlus A5010, board `gust`, hardware `vkhw`, kernel `4.9.112-perf+`, `Root Access: No`. Artinya VMOS+ menyamarkan seluruh `Build.*` secara koheren, menyembunyikan root, dan membagikan sensor/baterai/WiFi/SIM; sinyal v11/v12 tidak melihat apa pun. Di Android 9, aplikasi menampilkan **dua pesan** (VM + root) sementara baris checklist "Perangkat asli" hijau karena baris itu hanya heuristik lokal.
- Pilihan (pemilik, 11 Des 2026): (1) **APK v13 menambah sinyal anti-container**: baca properti sistem (`getprop`) untuk model/manufacturer/brand/device/product/fingerprint/release/SDK/board/hardware/bootloader/host/user/security-patch/fingerprint sistem-vendor-odm + `System.getProperty("os.version")` + nama properti khas VM (`vmos/vphone/redroid/waydroid/celadon/genymotion/virtualapp/virtualxposed`) → `vm_prop_hits`. (2) Server **hard-block di semua mode** bila properti sistem tidak cocok dengan `Build.*` (`platform_prop_mismatch`) atau ada nama properti khas VM (`vm_prop_hit`) — pada HP asli `Build.*` diisi dari properti yang sama, jadi perbedaan berarti lapisan Java di-hook. Bukti lebih lemah hanya **flag**: `kernel_vintage_mismatch` (Android ≤7 di kernel 4.9+; VMOS+ Android 7 memakai kernel host 4.9.112) dan `vendor_fingerprint_mismatch` (GSI/custom ROM bisa sah). Nilai negatif perangkat jujur (SIM/operator, accelerometer wajar, fingerprint koheren, ABI ARM) tidak dikurangkan saat bukti spoof/kernel ada, karena VMOS+ membagikan sensor/SIM/baterai perangkat asli. (3) **UX**: baris checklist preflight mengikuti `server.blokir` agar tidak hijau saat server memblokir; dua pesan tetap ditampilkan karena VM dan root memang dua fakta. (4) Kirim `signals` yang sama seperti sebelumnya (tanpa izin baru, tanpa root, tanpa rahasia di APK); bobot/ambang tetap hanya di server.
- Alternatif ditolak: hanya menaikkan bobot server dengan sinyal v12 (Android 7 tetap lolos karena sinyalnya tampak bersih), hard-code nama board `gust`/hardware `vkhw` (bisa berubah dan berisiko false positive), menyembunyikan pesan VM saat root muncul (menutupi bukti yang sah), atau menerima Android 7 VMOS+ sebagai batasan tanpa mencoba menutupnya.
- Alasan: prinsip "bukti kuat memblokir, sinyal lemah menandai" tetap dipakai; perubahan hanya di APK (kolektor) + server (keputusan), bukan fitur baru. Batasan jujur: jika VMOS+ juga memalsukan properti sistem, mismatch tidak menyala dan hanya flag kernel yang tersisa (tetap terlihat guru); hasil retest wajib dicatat di `docs/SISA-PEKERJAAN.md` §1. Memakai 1 kuota build EAS (sisa 3) dan wajib uji HP/VM; build tidak diklaim lulus sebelum FINISHED + diuji.

## 2026-12-11 — Deploy Worker anti-container dan antre build APK v13

- Konteks: implementasi APK v13 + aturan server lulus typecheck, `test:logic` (kasus baru VMOS+ Android 7), `test:envelope`, `test:smoke` (3 kasus preflight v13), dan `test:ui`; server baru perlu aktif sebelum artefak v13 diuji.
- Pilihan: commit **`fb326b8`** di-push ke `origin/master`. `npm run deploy:worker` → Worker versi **`53813aa2-466c-4bda-9fb1-8946da2d5f9d`**; verifikasi produksi `/health` OK (`environment: production`, `server_time` UTC), `/admin/me` tanpa token 401, SPA `/` 200. Tidak ada migrasi baru. `versionCode` 12→13; build EAS **`a04e97c2-ce2b-4ddf-8e02-e1c4eeaa06d7`** diantrekan (`--no-wait`) dengan status **IN_PROGRESS** saat dicatat 11 Des 2026 08.01 WIB. Kuota EAS Desember terpakai 13/15 (±2 tersisa).
- Alternatif ditolak: menunggu build selesai sebelum deploy (server tidak bergantung artefak dan harus aktif untuk retest), atau menunda build sampai sinyal baru diuji (tanpa build tidak ada sinyal yang bisa diuji).
- Alasan: server baru tetap kompatibel dengan APK v11/v12 (field `platform`/`vm_prop_hits`/`os_version` opsional; APK lama hanya tidak mengirimnya), sedangkan APK v13 membawa kolektor baru. **Build belum diklaim sukses**: kompilasi Kotlin baru terbukti di EAS (mesin ini tanpa JDK/Android SDK); setelah FINISHED wajib verifikasi SHA-256/sertifikat/2 ABI/`resources.arsc` dan retest VMOS+ sesuai `docs/SISA-PEKERJAAN.md` §1b.

## 2026-12-12 — APK v13 FINISHED & terverifikasi + hasil retest VMOS+ Android 7

- Konteks: build v13 (`a04e97c2`) selesai dan perlu diverifikasi sebelum dipakai uji; pemilik juga mengirim hasil retest VMOS+ Android 7 memakai v13.
- Pilihan: build **FINISHED** 11 Des 2026 08.11 WIB (commit `fb326b8`, versionCode 13). Artefak `ujianku-v13-arm.apk`: **58.812.833 byte**, SHA-256 **`CDBCE3D14E654EDBD2B5E5B098A12A3270D29D6F52459F367FBC49EF5D2BABFB`**; ZIP 1312 entri, 2 ABI, `resources.arsc` memuat resource+hash, sertifikat v2 `64:90:A6:3A:…:74:B4` cocok. Retest VMOS+ Android 7: preflight **tidak lagi hijau** — `device_risk {skor:30, flags:[feature_sensor_desync, kernel_vintage_mismatch]}` + event `PERANGKAT_MENCURIGAKAN` + suspect `SELF_REPORT_CLEAN_BUT_ANOMALY` (monitor guru melihatnya), **tetapi sesi tetap bisa dimulai** (ALLOW_FLAGGED; ambang blok KETAT 40, hanya 1 keluarga kuat). Artinya VMOS+ juga memalsukan nilai `getprop` sehingga `platform_prop_mismatch` tidak menyala, tetapi kebocoran kernel host + sensor desync tetap terdeteksi.
- Alternatif ditolak: menganggap "ditandai" sudah cukup (siswa curang tetap bisa ujian dan baru terlihat guru), atau menurunkan ambang blok KETAT global (berisiko memblokir siswa jujur).
- Alasan: bukti yang tersisa (kernel 4.9 di Android 7.1.2 + sensor desync) tidak masuk akal untuk HP asli dan layak diblokir; penanganannya server-only (tanpa kuota build). Logika diteruskan ke entri berikutnya.

## 2026-12-12 — Hard-block kombinasi kernel vintage + sensor desync (tutup VMOS+ Android 7)

- Konteks: setelah retest v13, VMOS+ Android 7 hanya ditandai (skor 30). Dua sinyal yang tetap muncul — `kernel_vintage_mismatch` (Android ≤7 di kernel 4.9+) dan `feature_sensor_desync` — berasal dari perilaku container, bukan HP Android 7 asli; kombinasi itu belum menjadi hard-block.
- Pilihan: tambah **hard-block di luar mode LONGGAR** bila `kernel_vintage_mismatch` **dan** salah satu dari `feature_sensor_desync`/`accel_constant`/`fingerprint_incoherent` ada. Mode LONGGAR tetap `ALLOW_FLAGGED`. Tambah tes logic: VMOS+ v13 diblokir di KETAT/SEIMBANG (LONGGAR tidak), dan Android 7 + kernel 3.18 (kombinasi asli) tidak diblokir. Deploy Worker **`700e5049-e98a-4686-9c01-7bfe977b3dbd`** dari commit `66191c5`; `/health` OK, `/admin/me` 401, SPA 200.
- Alternatif ditolak: menaikkan bobot `kernel_vintage_mismatch` saja (masih butuh skor 40+2 keluarga; mengubah skor untuk kasus lain), menurunkan ambang KETAT (false positive), atau menunggu APK v14 dengan sinyal tambahan (tidak perlu—bukti sudah cukup untuk dikombinasikan).
- Alasan: kombinasi dua sinyal lintas keluarga ini praktis mustahil pada HP Android 7 asli, sementara VMOS+ Android 7 konsisten memunculkannya; LONGGAR tetap menjadi jalan keluar jika ada perangkat jujur yang aneh. **Belum diverifikasi di VM**: retest VMOS+ Android 7 dengan APK v13 + server baru wajib; jika masih lolos, ambil sinyal tambahan untuk v14 (kuota EAS sisa ±2).


