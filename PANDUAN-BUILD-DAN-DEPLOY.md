# Panduan Build & Deploy UjianKu dari Nol

Dokumen ini menjelaskan cara menyiapkan, membangun, menguji, dan men-deploy **UjianKu** (APK Android) dan **AdminUjian** (web) dari kondisi repo kosong sampai produksi. Semua perintah ditulis untuk **Windows + PowerShell**, dengan catatan untuk macOS/Linux bila berbeda.

> Dokumen ini bersifat operasional. Spesifikasi produk tetap di `PLAN-UjianKu-AdminUjian.md`; aturan kerja ada di `AGENTS.md`. Jangan mengubah perilaku aplikasi hanya karena panduan ini.

---

## 1. Arsitektur singkat

| Komponen | Teknologi | Lokasi |
|---|---|---|
| API + web admin + cron | Cloudflare Worker (Hono + D1) | `worker/` |
| AdminUjian (SPA) | Vite + React + TypeScript + Tailwind | `apps/admin/` |
| UjianKu (APK) | Expo SDK 58 + expo-router + modul native Kotlin | `apps/mobile/` |
| Kontrak bersama | TypeScript + zod | `packages/shared/` |

Worker melayani tiga hal sekaligus:

1. `/admin/*` dan `/app/*` — API JSON.
2. `/` dan rute SPA lainnya — file statis hasil build `apps/admin/dist` (binding `ASSETS`).
3. Cron Trigger mingguan — purge `event_log` lebih dari 90 hari.

Tidak ada WebSocket, Durable Object, KV, atau layanan berbayar. Semua keputusan waktu/status dihitung server.

---

## 2. Prasyarat

| Kebutuhan | Versi/ketentuan |
|---|---|
| Node.js | 20 LTS atau lebih baru (disarankan 22 LTS) |
| npm | 10+ (ikut Node) |
| Git | terpasang |
| Akun Cloudflare | gratis; email terverifikasi |
| Akun Expo | gratis; untuk EAS Build |
| JDK | 17 atau 21 — hanya untuk `keytool` (membuat keystore) |
| Android SDK | opsional; hanya jika ingin build lokal / `apksigner` |

Cek cepat:

```powershell
node -v
npm -v
git --version
keytool -help
```

Jika `keytool` tidak dikenal, pasang JDK (mis. Temurin 21) lalu buka terminal baru.

**Tidak perlu** Android Studio untuk build APK karena EAS Build berjalan di server Expo. Android Studio/SDK hanya diperlukan untuk `npx expo run:android` atau verifikasi `apksigner` lokal.

---

## 3. Setup repo dan dependensi

```powershell
git clone <URL-REPO> ujianku
cd ujianku
npm install
```

`npm install` meng-install seluruh workspace: `packages/shared`, `worker`, `apps/admin`, `apps/mobile`.

Cek typecheck dasar:

```powershell
npm run typecheck
```

Semua workspace harus lulus tanpa error.

---

## 4. Menjalankan di lokal

### 4.1 Buat kunci pengembangan

```powershell
npm run gen:secrets
```

Perintah ini membuat:

- `worker/.dev.vars` — `MASTER_KEY`, `TOKEN_PEPPER`, `SESSION_SECRET`, `SERVER_SIGN_PRIV`, `SERVER_SIGN_PUB`, `ENVIRONMENT=development`.
- `apps/mobile/.env.local` — `EXPO_PUBLIC_API_URL=http://127.0.0.1:8787`, public verify key, dan slot hash APK.

Keduanya **tidak boleh di-commit**. Jika `.dev.vars` sudah ada dan ingin kunci baru (ingat: data lama tidak bisa dibuka lagi):

```powershell
npm run gen:secrets -- --force
```

### 4.2 Migrasi database lokal

```powershell
npm run db:migrate:local
```

Migrasi berjalan di D1 lokal (`.wrangler/`).

### 4.3 Seed akun OWNER lokal

```powershell
npm run seed:owner -- --username owner --password "owner12345" --nama "Owner Sekolah"
```

Tanpa `--remote`, perintah menulis ke D1 **lokal**. Ganti password sebelum dipakai di produksi.

### 4.4 Jalankan worker + admin

```powershell
# Terminal 1 — build admin lalu jalankan worker di http://127.0.0.1:8787
npm run dev:worker
```

`predev` otomatis mem-build SPA admin, jadi `http://127.0.0.1:8787` langsung menampilkan AdminUjian.

Untuk hot reload admin, jalankan Vite terpisah (proxy `/admin`, `/app`, `/health` ke worker):

```powershell
# Terminal 2
npm run dev:admin
# buka http://127.0.0.1:5173
```

Login memakai akun OWNER yang baru di-seed.

### 4.5 Menjalankan aplikasi mobile

Modul native `ujianku-core` (deteksi root/emulator, FLAG_SECURE, immersive mode) **tidak tersedia di Expo Go**. Untuk menguji alur lengkap perlu dev client/APK.

Pilihan:

```powershell
cd apps/mobile

# A. Build lokal dev client (butuh Android SDK + JDK) — profil "development" di
#    eas.json memakai developmentClient, tetapi paket expo-dev-client BELUM ada
#    di package.json. Tanpa paket itu, build development tidak menghasilkan dev
#    client. Untuk sekarang gunakan pilihan B atau C.
#    (Keputusan menambah expo-dev-client menunggu persetujuan pemilik proyek.)

# B. Build lokal APK (butuh Android SDK + JDK + emulator/perangkat)
npx expo run:android

# C. Iterasi UI saja tanpa modul native (Expo Go) — fitur proteksi tidak aktif
npx expo start
```

Untuk perangkat fisik, `EXPO_PUBLIC_API_URL` harus menunjuk IP LAN komputer (bukan `127.0.0.1`), mis. `http://192.168.1.10:8787`. Worker perlu mendengarkan di semua antarmuka: `npm run dev -- --ip 0.0.0.0`. Perhatikan bahwa flag wrangler yang benar adalah `--ip`; `--host` berarti target reverse-proxy, bukan alamat listen. Emulator Android memakai `http://10.0.2.2:8787`.

---

## 5. Deploy web (Worker + AdminUjian) dari nol

### 5.1 Login Cloudflare

```powershell
npx wrangler login
```

Atau gunakan `CLOUDFLARE_API_TOKEN` di environment (jangan simpan token di repo).

### 5.2 Buat database D1

```powershell
cd worker
npx wrangler d1 create ujianku-db
```

Salin `database_id` dari output ke `worker/wrangler.jsonc`:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "ujianku-db",
    "database_id": "<DATABASE_ID>",
    "migrations_dir": "migrations"
  }
]
```

Sesuaikan juga `compatibility_date` bila perlu (tanggal tidak boleh di masa depan relatif saat deploy).

### 5.3 Terapkan migrasi ke database produksi

```powershell
npm run db:migrate:remote
```

Ulangi perintah ini setiap kali ada migration baru. **Jangan pernah mengedit migration yang sudah diterapkan** — buat file baru.

### 5.4 Isi secret produksi

Secret yang wajib ada di Worker:

| Nama | Isi |
|---|---|
| `MASTER_KEY` | 32 byte acak base64url — membungkus DEK link form |
| `TOKEN_PEPPER` | 32 byte acak base64url — HMAC token ujian |
| `SESSION_SECRET` | 32 byte acak base64url — tanda tangan sesi |
| `SERVER_SIGN_PRIV` | private key Ed25519 (PKCS8, base64url) |
| `SERVER_SIGN_PUB` | public key Ed25519 (raw 32 byte, base64url) |

Nilai dibuat oleh `npm run gen:secrets` di `worker/.dev.vars`. Unggah satu per satu **tanpa menempelkan nilainya ke chat/commit**:

```powershell
cd worker
npx wrangler secret put MASTER_KEY
npx wrangler secret put TOKEN_PEPPER
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SERVER_SIGN_PRIV
npx wrangler secret put SERVER_SIGN_PUB
```

Alternatif: buat file JSON sementara (mis. `worker/.prod.secrets.json`, sudah di-ignore) lalu:

```powershell
npx wrangler secret bulk .prod.secrets.json
```

Hapus file itu setelah selesai.

**Penting:** `SERVER_SIGN_PUB` harus sama persis dengan `EXPO_PUBLIC_SERVER_SIGN_PUB` yang ditanam di APK. Kalau salah, aplikasi menolak envelope token.

`ENVIRONMENT=production` sudah diatur sebagai `vars` di `wrangler.jsonc`; jangan menaruhnya sebagai secret.

#### Konsekuensi rotasi (pahami sebelum mengganti)

- Ganti `MASTER_KEY` → link form lama tidak bisa didekripsi (perlu input ulang link).
- Ganti `TOKEN_PEPPER` → semua token ujian lama invalid; token harus di-generate ulang.
- Ganti `SESSION_SECRET` → semua sesi aktif logout.
- Ganti pasangan Ed25519 → APK lama tidak bisa verifikasi; harus rilis APK baru.

### 5.5 Seed OWNER produksi

```powershell
npm run seed:owner -- --remote --username owner --password "<PASSWORD_KUAT>" --nama "Owner Sekolah"
```

- Gunakan password acak minimal 12 karakter; jangan pakai password lokal.
- Password muncul di riwayat shell bila diberikan lewat argumen. Bila terminal interaktif, jalankan tanpa `--password` agar diminta saat itu juga.
- Segera ganti password setelah login pertama bila akun dibuat oleh orang lain.

### 5.6 Build + deploy

```powershell
npm run deploy:worker
```

`predeploy` otomatis menjalankan build admin (`apps/admin/dist`), lalu `wrangler deploy` mengunggah Worker + aset statis + konfigurasi cron.

Verifikasi:

```powershell
# Ganti dengan URL worker Anda
Invoke-RestMethod https://ujianku.<subdomain>.workers.dev/health
```

Buka URL worker di browser → halaman login AdminUjian harus muncul. Login dengan akun OWNER.

### 5.7 URL produksi dan domain

Secara default Worker aktif di `https://<nama-worker>.<subdomain-akun>.workers.dev`. `preview_urls` sengaja dimatikan agar hanya ada satu URL produksi.

Untuk domain sekolah:

1. Cloudflare Dashboard → Workers & Pages → `ujianku` → Settings → Domains & Routes.
2. Tambahkan Custom Domain (domain harus dikelola Cloudflare).
3. Setelah aktif, ubah `EXPO_PUBLIC_API_URL` di `apps/mobile/eas.json` **dan** `apps/mobile/.env.production`, lalu build APK baru (URL tertanam di APK; tidak bisa diubah lewat OTA).

### 5.8 Cron purge

`wrangler.jsonc` sudah berisi:

```jsonc
"triggers": { "crons": ["0 3 * * SUN"] }
```

Cloudflare hanya menerima nama hari (`SUN`), bukan angka `0`. Cron ini menghapus `event_log` lebih dari 90 hari sekali seminggu (hemat kuota).

---

## 6. Build APK dari nol

### 6.1 Login dan inisialisasi proyek EAS

```powershell
cd apps/mobile
npx eas-cli login
npx eas-cli init
```

Catatan untuk proyek ini: `app.config.ts` bersifat dinamis, sehingga `eas init` tidak selalu bisa menulis `projectId` otomatis. Jika muncul peringatan, set manual:

- `extra.eas.projectId` di `app.config.ts` (fallback), atau
- variabel `EAS_PROJECT_ID` di `eas.json` / environment EAS.

Cek proyek:

```powershell
npx eas-cli project:info
```

### 6.2 Buat keystore upload (sekali seumur aplikasi)

**Jangan pernah kehilangan keystore.** APK dengan tanda tangan berbeda tidak bisa meng-update APK lama; pengguna harus uninstall (data lokal MMKV hilang).

```powershell
cd apps/mobile
New-Item -ItemType Directory -Force credentials | Out-Null

keytool -genkeypair -v `
  -storetype PKCS12 `
  -keystore credentials/ujianku.p12 `
  -alias ujianku `
  -keyalg RSA -keysize 2048 -validity 10000 `
  -storepass "<PASSWORD_KEYSTORE>" `
  -keypass "<PASSWORD_KEYSTORE>" `
  -dname "CN=UjianKu, OU=Sekolah, O=UjianKu, L=Jakarta, ST=DKI Jakarta, C=ID"
```

Simpan password di tempat aman (mis. `credentials/keystore-password.txt` yang sudah di-ignore, atau password manager). Jangan commit.

### 6.3 Hubungkan keystore ke EAS (credentials lokal)

Buat `apps/mobile/credentials.json`:

```json
{
  "android": {
    "keystore": {
      "keystorePath": "credentials/ujianku.p12",
      "keystorePassword": "<PASSWORD_KEYSTORE>",
      "keyAlias": "ujianku",
      "keyPassword": "<PASSWORD_KEYSTORE>"
    }
  }
}
```

`eas.json` profil `preview` dan `production` sudah memakai `"credentialsSource": "local"`, sehingga EAS memakai keystore ini, bukan keystore remote. File `credentials.json` dan folder `credentials/` sudah masuk `.gitignore`.

### 6.4 Ambil SHA-256 sertifikat APK

```powershell
keytool -list -v -keystore credentials/ujianku.p12 -alias ujianku -storepass "<PASSWORD_KEYSTORE>"
```

Cari baris `SHA256:` (atau `SHA-256:`). Ubah menjadi huruf kecil tanpa titik dua, mis.:

```
6490a63a58e7e271bb8aeacfbcac69e18d103a59a230791d19bb892bd7ee74b4
```

Nilai ini **bukan rahasia** dan harus ditanam di APK agar aplikasi bisa memverifikasi dirinya sendiri.

### 6.5 Isi variabel build

Isi nilai yang sama di dua tempat:

**`apps/mobile/.env.production`** (dipakai build/export lokal):

```dotenv
EXPO_PUBLIC_API_URL=https://ujianku.<subdomain>.workers.dev
EXPO_PUBLIC_SERVER_SIGN_PUB=<SERVER_SIGN_PUB dari worker>
EXPO_PUBLIC_APK_SIGNATURE_SHA256=<SHA256 sertifikat, lowercase tanpa titik dua>
EAS_PROJECT_ID=<project-id EAS>
```

**`apps/mobile/eas.json`** pada `build.preview.env` dan `build.production.env` — nilai yang sama, karena EAS Build memakai env dari profil, bukan dari `.env.production`.

Aturan keamanan: semua `EXPO_PUBLIC_*` **tertanam di APK dan bisa dibaca siapa pun**. Hanya public key, URL API, dan hash sertifikat yang boleh di situ. Jangan pernah menaruh `MASTER_KEY`, `SERVER_SIGN_PRIV`, token, atau password.

### 6.6 Konfigurasi Android yang sudah diatur

- `app.config.ts`: `id.smk.ujianku`, `versionCode` 1, `minSdkVersion` 24, `compileSdkVersion` 37, `targetSdkVersion` 36, ProGuard + shrink resources, cleartext dimatikan.
- `plugins/with-network-security.js`: hanya CA sistem yang dipercaya, `allowBackup=false`, pengecualian cleartext hanya `localhost`/`127.0.0.1`/`10.0.2.2` untuk pengembangan.
- Modul native `modules/ujianku-core`: pemeriksaan root/emulator/user CA, FLAG_SECURE, immersive mode.
- `expo.install.exclude: ["react"]`: mencegah Expo Doctor salah menganggap React 19.3.1 tidak kompatibel.

**Catatan compileSdk:** Expo SDK 58 (AAR `expo.modules.*` 58.0.x) menuntut `compileSdk` minimal 37. `targetSdk` sengaja tetap 36 agar perilaku runtime tidak berubah. Jangan menurunkan `compileSdk` ke 36 — build akan gagal di `:app:checkReleaseAarMetadata`.

### 6.7 Build APK preview

```powershell
cd apps/mobile
npx eas-cli build --platform android --profile preview
```

- `preview` = APK internal, cocok untuk uji lapangan.
- `production` = APK rilis final.
- Gunakan `--non-interactive` di CI/otomasi dan `--no-wait` bila tidak ingin menunggu di terminal.

Cek kuota EAS sebelum build (free tier 15 build Android/bulan):

```powershell
npx eas-cli build:list --limit 5
```

### 6.8 Unduh dan verifikasi APK

Setelah status `FINISHED`, ambil URL artifact:

```powershell
npx eas-cli build:view <BUILD_ID> --json
```

Unduh:

```powershell
Invoke-WebRequest -Uri "<ARTIFACT_URL>" -OutFile ujianku-preview.apk
```

Verifikasi sertifikat (butuh Android build-tools):

```powershell
apksigner verify --print-certs ujianku-preview.apk
```

Atau minimal dengan `keytool`:

```powershell
keytool -printcert -jarfile ujianku-preview.apk
```

Hash SHA-256 harus sama dengan `EXPO_PUBLIC_APK_SIGNATURE_SHA256`. Jika berbeda, aplikasi akan menolak berjalan (preflight gagal).

Install:

```powershell
adb install -r ujianku-preview.apk
```

Atau salin APK ke HP, aktifkan "Install unknown apps", lalu buka.

### 6.9 Build berikutnya dan OTA

- Naikkan `android.versionCode` di `app.config.ts` untuk setiap APK baru yang didistribusikan.
- Keystore dan `credentials.json` tetap sama → update APK bisa menimpa versi lama.
- `expo-updates` **belum** dipasang di proyek ini, jadi belum ada OTA. Perubahan JS saat ini memerlukan build APK baru sampai `expo-updates` ditambahkan dan dikonfigurasi.
- Hemat kuota: jangan build APK untuk perubahan UI murni; gunakan dev client/Expo Go selama pengembangan.

---

## 7. Variabel environment — referensi cepat

| Variabel | Di mana | Rahasia? | Keterangan |
|---|---|---|---|
| `MASTER_KEY` | Worker secret | Ya | Membungkus DEK link form |
| `TOKEN_PEPPER` | Worker secret | Ya | HMAC token ujian |
| `SESSION_SECRET` | Worker secret | Ya | Tanda tangan sesi |
| `SERVER_SIGN_PRIV` | Worker secret | Ya | Ed25519 private |
| `SERVER_SIGN_PUB` | Worker secret + APK | Tidak | Ed25519 public |
| `ENVIRONMENT` | `wrangler.jsonc` vars | Tidak | `production`/`development` |
| `EXPO_PUBLIC_API_URL` | `eas.json` + `.env.production` | Tidak | URL Worker |
| `EXPO_PUBLIC_SERVER_SIGN_PUB` | `eas.json` + `.env.production` | Tidak | Harus sama dengan secret |
| `EXPO_PUBLIC_APK_SIGNATURE_SHA256` | `eas.json` + `.env.production` | Tidak | Hash sertifikat APK |
| `EAS_PROJECT_ID` | `eas.json`/`app.config.ts` | Tidak | ID proyek Expo |

`CLOUDFLARE_API_TOKEN` dan kredensial EAS hanya untuk CI/CLI, tidak pernah masuk repo.

---

## 8. Pengujian sebelum rilis

```powershell
# Typecheck seluruh workspace (strict, tanpa any)
npm run typecheck

# Build SPA admin
npm run build:admin

# Uji envelope kripto (ECDH/HKDF/AES-GCM/Ed25519) tanpa server
npm run test:envelope

# Uji asap API — worker harus berjalan + .dev.vars + akun OWNER lokal
npm run test:smoke -- --base http://127.0.0.1:8787 --owner-pass "<PASSWORD_OWNER_LOKAL>"

# Uji UI admin di viewport 360px (butuh Edge/Chrome)
npm run test:ui -- --base http://127.0.0.1:8787 --owner-pass "<PASSWORD_OWNER_LOKAL>"

# Kesehatan proyek Expo
cd apps/mobile
npx expo-doctor

# Validasi konfigurasi Worker tanpa deploy
cd ../../worker
npx wrangler deploy --dry-run
```

Checklist manual minimum:

- [ ] Login admin di 360px; tabel berubah jadi kartu di layar sempit.
- [ ] Login perangkat kedua memutus sesi pertama.
- [ ] Generate token ujian; kartu token bisa dicetak; token cadangan 8 karakter.
- [ ] Claim token di HP fisik; emulator ditolak.
- [ ] WebView membuka form; heartbeat 90 detik terlihat di monitor.
- [ ] Keluar paksa 3x → TERKUNCI → token cadangan membuka.
- [ ] Offline 5 menit → event `OFFLINE_MULAI`/`OFFLINE_SELESAI`; submit grace tercatat.
- [ ] Ekstra waktu +1..3 menit maksimal 1x tercatat di event.
- [ ] Ekspor CSV dan berita acara berhasil.
- [ ] Cron purge tidak error di dashboard Worker.

---

## 9. Troubleshooting

### Build EAS gagal: `checkReleaseAarMetadata` / `compile against version 37`

Penyebab: `compileSdkVersion` 36 sementara paket Expo 58 menuntut 37.
Perbaikan: `compileSdkVersion: 37` (sudah diterapkan). `targetSdkVersion` tetap 36.

### Build EAS gagal: `Gradle build failed with unknown error`

Log EAS disimpan sebagai Brotli (header `Content-Encoding: br`), bukan teks. Unduh lalu dekompresi:

```powershell
$o = npx eas-cli build:view <BUILD_ID> --json | ConvertFrom-Json
Invoke-WebRequest $o.logFiles[0] -OutFile build-log.br
node -e "const fs=require('fs'),z=require('zlib');fs.writeFileSync('build-log.txt',z.brotliDecompressSync(fs.readFileSync('build-log.br')))"
```

Cari `FAILURE:`, `What went wrong`, atau `Execution failed`.

### `eas init` tidak menulis projectId

`app.config.ts` dinamis tidak bisa diedit otomatis oleh EAS CLI. Set `EAS_PROJECT_ID` di `eas.json`/environment atau edit fallback `extra.eas.projectId`.

### `credentials.json` tidak ditemukan / keystore ditolak

Pastikan:

- `credentialsSource: "local"` di profil build.
- `apps/mobile/credentials.json` ada dan `keystorePath` relatif terhadap `apps/mobile`.
- File `.p12` benar-benar ada dan password cocok.
- EAS CLI dijalankan dari `apps/mobile`, bukan root repo.

### `npx expo-doctor` gagal

- `disableHierarchicalLookup` harus dihapus dari `metro.config.js` (sudah).
- Versi React harus 19.3.1 dan TypeScript 6.0.3 (selaras dengan React Native 0.88).
- `expo.install.exclude: ["react"]` sudah diisi untuk mencegah false positive.

### Cron ditolak Cloudflare

Gunakan `0 3 * * SUN`, bukan `0 3 * * 0`.

### Admin menampilkan data lokal saat produksi

Worker lokal memakai D1 lokal. Untuk produksi jalankan migrasi + seed dengan `--remote`, dan pastikan APK menunjuk URL Worker produksi (bukan `127.0.0.1`).

### APK tidak bisa update APK lama

APK lama dan baru harus ditandatangani keystore yang sama. Jika keystore hilang/berbeda, uninstall dulu (data lokal hilang).

### Rate limit terasa aneh

Rate limit hanya menghitung **kegagalan** login/claim (5 kegagalan per IP-hash per 10 menit). Login sukses tidak menambah counter.

### CSV terlihat rusak di Excel

Ekspor memakai BOM UTF-8. Jika menguji via `response.text()`, BOM bisa hilang; baca sebagai `arrayBuffer()` untuk verifikasi byte.

---

## 10. Keamanan dan kuota

- Jangan commit: `worker/.dev.vars`, `apps/mobile/credentials.json`, `apps/mobile/credentials/`, `.env.local`, token Cloudflare/EAS.
- Jangan log plaintext token, password, link form, kunci, atau IP mentah. IP disimpan sebagai HMAC.
- Token disimpan sebagai HMAC-SHA256; link form dienkripsi AES-256-GCM; event log append-only.
- Free tier: Worker 100.000 request/hari, D1 100.000 tulisan/hari (mulai Sep 2026), EAS 15 build Android/bulan. Heartbeat 90 detik, monitor agregat 15 detik, tanpa WebSocket.
- Setelah rilis, perbaikan JS sebaiknya lewat EAS Update (setelah `expo-updates` ditambahkan), bukan build APK baru.

---

## 11. Nilai khusus proyek ini (bukan rahasia)

| Item | Nilai |
|---|---|
| URL Worker | `https://ujianku.fredy09rizky.workers.dev` |
| Paket Android | `id.smk.ujianku` |
| Proyek EAS | `@fredyyusufrizky/ujianku` |
| EAS Project ID | `4c86688b-a1ec-46cf-8b0f-e77cce0c4fa7` |
| SHA-256 sertifikat APK | `6490a63a58e7e271bb8aeacfbcac69e18d103a59a230791d19bb892bd7ee74b4` |
| Username OWNER | `owner` (password tidak dicatat di dokumen ini) |
| D1 database | `ujianku-db` (`fd921915-b2e0-495e-a499-f23aab7656f6`) |

Ganti `id.smk.ujianku` dengan inisial sekolah final sebelum rilis; mengganti package name memerlukan APK baru dan membuat data lama tidak terbaca.

---

## 12. Urutan go-live ringkas

1. `npm install`
2. `npx wrangler login` → `npx wrangler d1 create ujianku-db` → isi `database_id`
3. `npm run gen:secrets`
4. `npm run db:migrate:remote`
5. `npx wrangler secret put ...` (5 secret)
6. `npm run seed:owner -- --remote ...`
7. `npm run deploy:worker`
8. Verifikasi `/health` + login admin
9. Siapkan keystore + `credentials.json`
10. Isi `eas.json` + `.env.production` (API URL, public key, signature hash, project ID)
11. `npx eas-cli build --platform android --profile preview`
12. Unduh APK → verifikasi sertifikat → install di HP fisik
13. Uji satu kelas (M7) → perbaiki → build `production` → distribusikan
