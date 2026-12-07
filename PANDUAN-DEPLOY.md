# Panduan Deploy UjianKu

Panduan ini menjelaskan cara **memasang (deploy) web admin** dan **membuat file APK** untuk HP siswa.

Ditulis untuk dipakai sendiri oleh pemilik proyek. Semua perintah memakai **Windows + PowerShell**.
Kalau berbeda hasil di macOS/Linux, biasanya hanya soal tanda kutip.

> Bingung istilah? Lihat **Kamus singkat** di bagian 9.

---

## 1. Gambaran besar: ada 3 bagian yang harus hidup

| Bagian | Apa itu | Letaknya di repo |
|---|---|---|
| **Server (Worker)** | Otak sistem. Menyimpan data, menghitung waktu ujian, melayani web admin | `worker/` |
| **Web AdminUjian** | Halaman web untuk guru. Hasil build-nya ikut diunggah ke server yang sama | `apps/admin/` |
| **APK UjianKu** | Aplikasi di HP siswa | `apps/mobile/` |

Penting dipahami: **web admin tidak punya server sendiri**. Saat Anda menjalankan
`npm run deploy:worker`, komputer akan membangun web admin lebih dulu, lalu mengunggah
keduanya (server + halaman web) dalam satu kali kirim.

Semua bagian berjalan di **paket gratis** Cloudflare dan Expo. Tidak ada tagihan bulanan.

---

## 2. Yang harus disiapkan sekali saja

| Kebutuhan | Keterangan |
|---|---|
| Node.js 26 | Mesin untuk menjalankan perintah proyek. Ini versi yang dipakai dan diuji. Expo SDK 58 menolak Node di bawah 22.13 (Vite 8 sendiri masih menerima 20.19) |
| Git | Untuk mengambil dan menyimpan versi kode |
| Akun Cloudflare | Gratis. Email harus terverifikasi |
| Akun Expo | Gratis. Dipakai untuk membuat APK di cloud |
| JDK 17 atau 21 | Hanya untuk alat `keytool` (membuat kunci tanda tangan APK) |

Cek semuanya sudah ada:

```powershell
node -v
npm -v
git --version
keytool -help
```

Kalau `keytool` tidak dikenal: pasang JDK (misalnya Temurin 21), lalu **tutup dan buka lagi** terminal.

**Tidak perlu Android Studio.** Pembuatan APK dikerjakan komputer Expo di internet.

---

## 3. Ambil kode dan pasang dependensi

```powershell
git clone <URL-REPO> ujianku
cd ujianku
npm install
```

Satu perintah `npm install` sudah memasang semua bagian (server, web admin, APK, dan kode bersama).

Cek kode tidak rusak:

```powershell
npm run typecheck
```

Semua bagian harus **lulus tanpa error**. Kalau ada error, jangan lanjut deploy.

---

## 4. Coba dulu di komputer sendiri (lokal)

Langkah ini wajib dicoba sebelum menyentuh server produksi.

### 4.1 Buat kunci untuk pengembangan

```powershell
npm run gen:secrets
```

Perintah ini membuat dua file:

- `worker/.dev.vars` — kunci rahasia server.
- `apps/mobile/.env.local` — alamat server lokal.

**Kedua file ini tidak boleh diunggah ke GitHub.** Sudah otomatis diabaikan Git.

Kalau `.dev.vars` sudah ada dan ingin membuat ulang, tambahkan `--force`.

**Menguji APK/dev client di HP terhadap server lokal:** HP tidak bisa memakai `127.0.0.1`
(itu alamat HP itu sendiri). Jalankan `npm run gen:secrets -- --force --api http://<IP-LAN-komputer>:8787`,
set `EXPO_PUBLIC_DEV_API=1` di `apps/mobile/.env.local`, dan pastikan HP serta komputer berada di
jaringan yang sama. Alternatifnya, sambungkan HP lewat USB lalu jalankan
`adb reverse tcp:8787 tcp:8787` dan tetap pakai `127.0.0.1`.

### 4.2 Siapkan database lokal

```powershell
npm run db:migrate:local
```

Ini membuat tabel-tabel database kosong di komputer Anda.

### 4.3 Buat akun pemilik (OWNER) lokal

```powershell
npm run seed:owner -- --username owner --nama "Owner Sekolah"
```

Password ditanyakan di terminal (tidak lewat argumen). Untuk skrip otomatis, set variabel
lingkungan `SEED_OWNER_PASSWORD` sebelum menjalankan perintah.

Tanpa tulisan `--remote`, akun ini hanya dibuat di database komputer Anda, bukan database produksi.

### 4.4 Jalankan semuanya

```powershell
# Terminal 1 — membangun web admin lalu menjalankan server
npm run dev:worker
```

Buka `http://127.0.0.1:8787` di browser. Halaman login AdminUjian harus muncul.

Kalau ingin web admin otomatis berubah saat diedit (tanpa jalankan ulang):

```powershell
# Terminal 2
npm run dev:admin
# buka http://127.0.0.1:5173
```

---

## 5. Deploy web admin + server ke internet

Ikuti berurutan. Cukup sekali untuk pemasangan awal.

### 5.1 Masuk ke Cloudflare

```powershell
npx wrangler login
```

Browser akan terbuka dan meminta izin. Klik izin.

### 5.2 Buat database produksi

```powershell
cd worker
npx wrangler d1 create ujianku-db
```

Perintah ini menampilkan `database_id`. Salin nilainya ke `worker/wrangler.jsonc` pada baris
`"database_id": "..."`.

**Catatan folder:** setelah langkah ini terminal berada di folder `worker/`. Langkah 5.3 dan 5.4
juga dijalankan dari folder itu; sebelum langkah 5.5 kembali ke folder utama dengan `cd ..`.

### 5.3 Isi tabel database produksi

```powershell
npm run db:migrate:remote
```

Jalankan perintah ini **setiap kali ada file migrasi baru**. Jangan pernah mengedit file migrasi
yang sudah pernah dijalankan — buat file baru.

### 5.4 Unggah kunci rahasia ke server

Ada 5 kunci yang harus ada di server. Masing-masing diunggah satu per satu (masih dari folder `worker/`):

```powershell
npx wrangler secret put MASTER_KEY
npx wrangler secret put TOKEN_PEPPER
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SERVER_SIGN_PRIV
npx wrangler secret put SERVER_SIGN_PUB
```

**Sumber kunci produksi:** ambil dari `worker/.prod.secrets.json` (file lokal yang sengaja
di-ignore git; simpan cadangannya di tempat aman **di luar repo**). **Jangan** memakai nilai dari
`worker/.dev.vars`: itu kunci pengembangan dan nilainya berbeda. Kalau `.prod.secrets.json` hilang,
kunci tidak bisa dipulihkan dari repo.
**Jangan tempel nilainya ke chat, email, atau file yang diunggah ke GitHub.**

| Nama kunci | Gunanya |
|---|---|
| `MASTER_KEY` | Mengunci tautan formulir ujian |
| `TOKEN_PEPPER` | Membuat token ujian tidak bisa ditebak |
| `SESSION_SECRET` | Tanda tangan sesi login |
| `SERVER_SIGN_PRIV` | Kunci privat tanda tangan server |
| `SERVER_SIGN_PUB` | Kunci publik tanda tangan server (bukan rahasia) |

⚠️ `SERVER_SIGN_PUB` **harus sama persis** dengan `EXPO_PUBLIC_SERVER_SIGN_PUB` di
`apps/mobile/eas.json`. Kalau beda, APK menolak membuka ujian (tanda tangan tidak valid).

**Akibat kalau kunci diganti nanti:**

- Ganti `MASTER_KEY` → tautan formulir lama tidak bisa dibuka lagi, harus diisi ulang.
- Ganti `TOKEN_PEPPER` → semua token ujian lama hangus, harus dibuat ulang.
- Ganti `SESSION_SECRET` → semua yang sedang login ter-logout.
- Ganti pasangan kunci tanda tangan → APK lama tidak bisa dipakai, harus rilis APK baru.

### 5.4a Cadangkan kunci produksi

`worker/.prod.secrets.json` **hanya ada di komputer ini** dan tidak masuk Git. Sebelum menganggap
server aman, cadangkan isinya ke tempat aman di luar repo (password manager atau flashdisk
terenkripsi):

1. Buka `worker/.prod.secrets.json` dengan editor teks.
2. Salin kelima nilai (`MASTER_KEY`, `TOKEN_PEPPER`, `SESSION_SECRET`, `SERVER_SIGN_PRIV`,
   `SERVER_SIGN_PUB`) ke catatan aman — jangan ke chat/email/Google Docs publik.
3. Simpan juga catatan: `SERVER_SIGN_PUB` harus sama dengan nilai di `apps/mobile/eas.json`.
4. Uji cadangan dengan membandingkan 6 karakter pertama tiap nilai (jangan menyalin seluruh nilai
   ke terminal bersama).

Jika file ini hilang tanpa cadangan: tautan formulir lama tidak bisa dibuka, token lama hangus,
semua sesi ter-logout, dan APK lama tidak bisa dipakai (harus rilis APK baru).

**Alat bantu cadangan (ada di repo, 5 Des 2026):** dari root repo jalankan

```powershell
powershell -ExecutionPolicy Bypass -File .\worker\scripts\backup-encrypted.ps1
```

Skrip meminta password arsip dua kali (minimal 8 karakter) dan membuat satu file `.ujkenc`
berisi kunci server **dan** keystore APK. Simpan file itu di flashdisk/cloud pribadi; password
arsip tidak disimpan di mana pun.

Untuk memulihkan (di komputer mana pun, asal punya file + password):

```powershell
powershell -ExecutionPolicy Bypass -File .\worker\scripts\restore-encrypted.ps1 `
  -File "C:\path\ujianku-cadangan-....ujkenc" -OutDir "C:\path\hasil-pulih"
```

Hasilnya berisi `worker/.prod.secrets.json` dan `apps/mobile/credentials/` asli. Setelah dipulihkan,
kembalikan file ke posisi semula (atau tempel nilainya lewat `wrangler secret put`).

### 5.5a Cadangkan lalu kosongkan database produksi (hati-hati)

Lakukan **hanya** bila memang ingin menghapus seluruh data ujian. Langkah ini tidak bisa dibatalkan
tanpa file cadangan. Jalankan dari root repo:

```powershell
# 1) Cadangkan dulu (file berisi data siswa; simpan di luar repo, jangan di-commit)
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
New-Item -ItemType Directory -Force "C:\Users\<NAMA>\Downloads\ujianku-backups" | Out-Null
npx wrangler d1 export ujianku-db --remote --output "C:\Users\<NAMA>\Downloads\ujianku-backups\ujianku-$ts.sql"

# 2) Kosongkan data + kembalikan 8 pengaturan ke bawaan + hapus semua akun admin
#    (urutan delete mengikuti foreign key & trigger; jangan diacak)
npx wrangler d1 execute ujianku-db --remote --file "C:\path\reset-prod.sql"

# 3) WAJIB: terapkan migrasi baru setelah data kosong, lalu buat owner baru
npm run db:migrate:remote
npm run seed:owner -- --remote --username pemilik.ujianku --nama "Owner Sekolah"
```

> **Penting (rilis 7 Des 2026):** migrasi `0007_roles_and_window.sql` membangun ulang tabel `ujian`
> untuk menghapus kolom durasi. D1 menegakkan foreign key dalam satu transaksi, sehingga migrasi itu
> **gagal bila `token`/`sesi_ujian` masih punya baris**. Urutannya wajib: backup → kosongkan data →
> migrasi. Database baru (belum ada data) tidak terpengaruh.

Isi `reset-prod.sql` (buat sendiri di luar repo). **Jangan pakai `BEGIN`/`COMMIT`**: D1 menolak
transaksi SQL mentah; setiap statement dijalankan autocommit dengan urutan yang sudah aman.

```sql
DELETE FROM admin_kelas;
DELETE FROM token_cadangan;
DELETE FROM sesi_ujian;
DELETE FROM token;
DELETE FROM preflight_lulus;
DELETE FROM event_log;
DELETE FROM attempt_log;
DELETE FROM ujian;
DELETE FROM siswa;
DELETE FROM kelas;
DELETE FROM jurusan;
DELETE FROM admin;
DELETE FROM settings;
INSERT INTO settings (key, value) VALUES
  ('heartbeat_sec', '90'), ('offline_tolerance_sec', '300'), ('grace_submit_sec', '120'),
  ('max_exit_forced', '3'), ('strict_ca_block', 'true'), ('strict_root_block', 'true'),
  ('min_battery_to_start', '20'), ('max_backup_token_per_sesi', '3');
DELETE FROM sqlite_sequence WHERE name <> 'd1_migrations';
```

Jangan menghapus tabel `d1_migrations`, `_cf_KV`, atau menjalankan ulang migrasi lama. Setelah data
bersih dan migrasi ter-apply, buat owner baru pada langkah 5.5.

### 5.5 Buat akun pemilik (OWNER) produksi

Kembali ke folder utama repo dulu:

```powershell
cd ..
npm run seed:owner -- --remote --username pemilik.ujianku --nama "Owner Sekolah"
```

Password ditanyakan di terminal. Dianjurkan password acak minimal 12 karakter; sistem menerima
minimal 6 karakter. Jangan pakai password lokal.
Untuk skrip otomatis (mis. CI), set `SEED_OWNER_PASSWORD` di lingkungan proses.

### 5.6 Kirim ke internet

```powershell
npm run deploy:worker
```

Proses ini membangun web admin, lalu mengunggah server + halaman web + jadwal pembersihan otomatis.

Cek berhasil:

```powershell
Invoke-RestMethod https://ujianku.fredy09rizky.workers.dev/health
```

Lalu buka `https://ujianku.fredy09rizky.workers.dev` di browser. Halaman login AdminUjian
harus muncul dan bisa dipakai dengan akun OWNER tadi.

### 5.7 (Opsional) Pasang domain sekolah sendiri

Alamat `workers.dev` kadang diblokir jaringan sekolah. Bila perlu:

1. Cloudflare Dashboard → Workers & Pages → `ujianku` → Settings → Domains & Routes.
2. Tambahkan Custom Domain (domain harus dikelola Cloudflare).
3. Setelah aktif, ubah `EXPO_PUBLIC_API_URL` di `apps/mobile/eas.json`, lalu **buat APK baru**.

⚠️ Alamat server tertanam di dalam APK. Mengganti alamat = wajib APK baru, tidak bisa lewat update biasa.

---

## 6. Membuat file APK

Kuota gratis Expo = **15 build per bulan**. Per 7 Desember 2026 sudah terpakai 9 build (v1–v9, hitungan WIB),
jadi sisa ±6. **Selalu cek sisa kuota sebelum build:**

```powershell
cd apps/mobile
npx eas-cli build:list --limit 5
```

### 6.1 Masuk ke Expo

```powershell
cd apps/mobile
npx eas-cli login
```

### 6.2 Buat kunci tanda tangan APK (sekali seumur aplikasi)

> 🔴 **Ini bagian paling kritis.** Kalau file kunci ini hilang, APK versi baru tidak bisa
> memperbarui APK lama. Siswa harus uninstall dulu (data lokal hilang). Simpan cadangannya.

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

Simpan password di tempat aman (password manager). Jangan diunggah ke GitHub.

### 6.3 Hubungkan kunci ke Expo

Buat file `apps/mobile/credentials.json` (hanya jika membuat keystore baru; proyek ini sudah memakai EAS remote):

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

File ini sudah otomatis diabaikan Git.

### 6.4 Ambil kode sidik jari (SHA-256) APK

```powershell
keytool -list -v -keystore credentials/ujianku.p12 -alias ujianku -storepass "<PASSWORD_KEYSTORE>"
```

Cari baris `SHA256:`. Ubah jadi huruf kecil tanpa titik dua. Contoh hasil akhir:
`6490a63a58e7e271bb8aeacfbcac69e18d103a59a230791d19bb892bd7ee74b4`

Nilai ini **bukan rahasia**. Justru harus ditanam di APK supaya aplikasi bisa memastikan
dirinya tidak dimodifikasi orang lain.

### 6.5 Isi alamat server dan kunci di profil build

Buka `apps/mobile/eas.json`. Semua nilai ini harus diisi di `build.preview.env`
**dan** `build.production.env`:

```json
{
  "EXPO_PUBLIC_API_URL": "https://ujianku.fredy09rizky.workers.dev",
  "EXPO_PUBLIC_SERVER_SIGN_PUB": "<SERVER_SIGN_PUB dari server>",
  "EXPO_PUBLIC_APK_SIGNATURE_SHA256": "<SHA256 dari langkah 6.4>",
  "EAS_PROJECT_ID": "4c86688b-a1ec-46cf-8b0f-e77cce0c4fa7"
}
```

⚠️ Semua yang berawalan `EXPO_PUBLIC_` **bisa dibaca siapa pun** yang membongkar APK.
Isi hanya alamat server, kunci publik, dan sidik jari. Jangan pernah taruh kunci rahasia di sini.

### 6.6 Buat APK

```powershell
cd apps/mobile
npx eas-cli build --platform android --profile preview
```

| Profil | Untuk apa |
|---|---|
| `preview` | APK uji coba di lapangan |
| `production` | APK final yang dibagikan ke siswa |

Build berjalan di internet, biasanya 10–30 menit (bisa lebih lama saat ramai).

### 6.7 Unduh dan periksa APK

```powershell
# Lihat tautan unduhan
npx eas-cli build:view <BUILD_ID> --json

# Unduh
Invoke-WebRequest -Uri "<ARTIFACT_URL>" -OutFile ujianku-preview.apk
```

Periksa tanda tangannya:

```powershell
apksigner verify --print-certs ujianku-preview.apk
```

Atau kalau `apksigner` tidak ada (mis. JDK tidak terpasang), verifikasi tanpa Android SDK:

1. `Get-FileHash ujianku-preview.apk -Algorithm SHA256` — catat nilainya.
2. Buka APK sebagai ZIP dan pastikan `resources.arsc` memuat teks
   `ujianku_expected_apk_signature_sha256` **dan** nilai hash tanpa titik dua
   (mis. `6490a63a…74b4`). Ini membuktikan cek tanda tangan di APK tidak kosong.
3. Sertifikat penanda tangan APK bisa dibaca dari APK Signing Block (APK v2) dengan
   skrip kecil; nilai SHA-256 sertifikat **harus sama** dengan
   `EXPO_PUBLIC_APK_SIGNATURE_SHA256`. Kalau berbeda, aplikasi akan menolak berjalan.
4. Pastikan arsitektur hanya `arm64-v8a` dan `armeabi-v7a` serta versionCode benar.

`keytool -printcert -jarfile` **tidak berlaku** untuk APK yang hanya ditandatangani
v2 (tidak ada `META-INF/*.RSA`), jadi jangan dipakai sebagai satu-satunya bukti.

### 6.8 Pasang di HP siswa

```powershell
adb install -r ujianku-preview.apk
```

Atau salin file APK ke HP, izinkan "Install unknown apps", lalu buka file-nya.

### 6.9 Kalau nanti ada perubahan

- Naikkan `android.versionCode` di `apps/mobile/app.config.ts` **sebelum** build APK baru.
  APK v6 memakai versionCode 6, v7=7, v8=8, v9=9; build lama v1–v5 memakai
  versionCode 1. Naikkan satu angka setiap APK dibagikan (`appVersionSource: "local"`), lalu
  jalankan `npx eas-cli build:list` untuk memastikan build sebelumnya memang berbeda.
- **Sejak 5 Des 2026** keystore dikelola **EAS credentials** (`ujianku`, Default); `eas.json` memakai
  `"credentialsSource": "remote"` dan salinan lokal sudah dihapus. Build EAS akan mengambil kunci dari
  EAS; file `credentials.json`/`credentials/` tidak diperlukan lagi di komputer ini.
- Kalau suatu saat perlu membuat kunci baru, ikuti §6.2–6.8; pastikan kunci baru **sama** dengan yang
  ada di EAS atau uninstall APK lama.
- Perubahan tampilan saja **tidak perlu** APK baru — cukup uji lewat komputer.
- Fitur update otomatis (OTA) **belum aktif** di proyek ini. Artinya setiap perubahan kode
  saat ini masih butuh APK baru.

### 6.10 Pindahkan keystore APK ke EAS credentials (sekali, interaktif)

> **Status 5 Des 2026: SELESAI.** EAS memiliki build credential **`ujianku` (Default)** dengan
> SHA-256 sertifikat `64:90:A6:3A:…:74:B4` (sama dengan APK v6); `eas.json` sudah `"remote"`; file
> lokal `credentials.json` + folder `credentials/` sudah dihapus. Instruksi di bawah disimpan untuk
> mesin baru/rotasi kunci.

Sebelum 5 Des 2026, keystore masih lokal (`apps/mobile/credentials.json` + `apps/mobile/credentials/`)
sehingga password-nya tersimpan sebagai teks biasa. Instruksi berikut disimpan untuk mesin baru atau
rotasi kunci; **status saat ini sudah selesai** (lihat catatan di atas).

```powershell
cd apps/mobile
npx eas-cli credentials -p android
```

Pada menu **“What do you want to do?”** pilih
**“credentials.json: Upload/Download credentials between EAS servers and your local json”**
(jangan masuk ke menu “Keystore” — di sana tidak ada opsi upload). Lalu pilih
**“Upload credentials from credentials.json to EAS”**.

Jika muncul **“Select build credentials”**, pilih yang bertanda **(Default)**, lalu jawab **Yes**
pada pertanyaan **“already has a keystore configured. Overwrite?”** (EAS otomatis mencadangkan
keystore lama sebelum menimpa). Tunggu sampai muncul **“Keystore updated”**.

Setelah berhasil, dari root repo ubah `apps/mobile/eas.json`: ganti
`"credentialsSource": "local"` menjadi `"remote"` pada profil `preview` dan `production`.
Baru setelah itu **hapus** `apps/mobile/credentials.json`, folder `apps/mobile/credentials/`, dan
`keystore-password.txt` — pastikan cadangan terenkripsi (§5.4a) sudah dibuat dan diuji lebih dulu.

**Alternatif dari menu “Keystore”** (sama-sama aman): pilih **“Set up a new keystore”** → beri nama
(mis. `ujianku`) → jawab **Yes** pada “set this as your default build credentials?” → pada pertanyaan
**“Generate a new Android Keystore?”** jawab **No** → masukkan path
`apps/mobile/credentials/ujianku.p12`, password keystore, alias `ujianku`, dan password key
(semua dari `credentials.json`). Jangan pernah menjawab **Yes** pada pertanyaan generate, karena itu
membuat kunci baru yang tidak cocok dengan APK lama.

Langkah ini harus interaktif; jangan diotomatiskan karena memilih opsi yang salah bisa membuat EAS
membuat keystore baru — APK lama tidak akan bisa ditimpa lagi.

---

## 7. Urutan singkat dari nol sampai siap dipakai

1. `npm install`
2. `npm run gen:secrets`
3. `npm run db:migrate:local` → coba di lokal → pastikan jalan
4. `npx wrangler login` (di folder `worker`)
5. `npx wrangler d1 create ujianku-db` → salin `database_id` ke `wrangler.jsonc`
6. `npm run db:migrate:remote`
7. `npx wrangler secret put ...` untuk 5 kunci (langkah 4–7 dijalankan dari folder `worker/`; kembali dengan `cd ..` sebelum langkah 8)
8. `npm run seed:owner -- --remote --username pemilik.ujianku ...`
9. `npm run deploy:worker`
10. Buka URL server → login admin → berhasil
11. (Opsional, hanya bila membuat kunci baru) Buat kunci APK (`keytool` + `credentials.json`); proyek ini sudah memakai EAS remote
12. Isi `eas.json` (alamat server, kunci publik, sidik jari, project ID)
13. `npx eas-cli build --platform android --profile preview`
14. Unduh APK → periksa tanda tangan → pasang di HP fisik
15. Uji satu kelas sungguhan → perbaiki → build `production` → bagikan

---

## 8. Kalau ada masalah

### Build gagal: `checkReleaseAarMetadata` / `compile against version 37`

Penyebab: Expo SDK 58 butuh `compileSdkVersion` 37. Pastikan nilainya 37 (bukan 36)
di `apps/mobile/app.config.ts`. `targetSdkVersion` tetap 36 — jangan diubah.

### Build gagal: `Gradle build failed with unknown error`

Log build disimpan dalam bentuk terkompresi (Brotli), jadi tidak terbaca sebagai teks biasa:

```powershell
$o = npx eas-cli build:view <BUILD_ID> --json | ConvertFrom-Json
Invoke-WebRequest $o.logFiles[0] -OutFile build-log.br
node -e "const fs=require('fs'),z=require('zlib');fs.writeFileSync('build-log.txt',z.brotliDecompressSync(fs.readFileSync('build-log.br')))"
```

Buka `build-log.txt`, cari kata `FAILURE:`, `What went wrong`, atau `Execution failed`.

### `eas init` tidak menulis projectId

File `app.config.ts` proyek ini berisi rumus, bukan nilai tetap, sehingga EAS tidak bisa
mengeditnya otomatis. Isi manual `EAS_PROJECT_ID` di `eas.json` (sudah terisi di proyek ini).

### `credentials.json` tidak ditemukan / kunci ditolak

Periksa:

- **Sejak 5 Des 2026:** build memakai `"credentialsSource": "remote"`; kunci ada di EAS
  (`ujianku`, Default). `credentials.json` lokal memang sudah dihapus.
- Hanya bila memakai profil `"local"`: `credentials.json` harus ada, `keystorePath` benar, file
  `.p12` ada, dan password cocok.
- Perintah dijalankan dari folder `apps/mobile`, bukan dari folder utama repo.

### `npx expo-doctor` gagal

- React harus 19.3.1 dan TypeScript 6.0.3 (mengikuti React Native 0.88).
- `expo.install.exclude: ["react"]` sudah diisi di `apps/mobile/package.json`.

### Cron (pembersih data otomatis) ditolak Cloudflare

Gunakan `0 3 * * SUN` (atau `0 3 * * 1`, karena Cloudflare memakai angka 1–7 dengan 1 = Minggu).
Angka `0` untuk hari tidak valid karena rentangnya mulai dari 1.

Untuk menguji pembersih otomatis tanpa menunggu hari Minggu, saat `wrangler dev` berjalan buka:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/cdn-cgi/local/scheduled
```

### Web admin menampilkan data lama / data lokal

Berarti web admin masih terhubung ke database lokal. Ulangi `npm run db:migrate:remote`
dan pastikan APK menunjuk alamat server produksi (bukan `127.0.0.1`).

### APK baru tidak bisa menimpa APK lama

APK lama dan baru harus ditandatangani file kunci yang sama. Kalau file kunci hilang,
satu-satunya jalan adalah uninstall APK lama (data lokal ikut hilang).

### Batas percobaan terasa aneh

Batas 5 kali hanya menghitung **kegagalan** login atau token, per alamat IP, per 10 menit.
Login yang berhasil tidak menambah hitungan. Ada juga pembatas cepat di memori server:
10 kegagalan per 1 menit. Bucket login siswa dan login admin dipisah, jadi salah password
siswa tidak mengunci akun guru (dan sebaliknya).

### File CSV terlihat rusak di Excel

File CSV dibuat dengan penanda khusus agar huruf beraksen tampil benar. Kalau dibuka lewat
alat lain, penanda itu bisa hilang. Buka langsung dengan Excel.

---

## 9. Kamus singkat

| Istilah | Arti sederhana |
|---|---|
| **Deploy** | Mengirim kode dari komputer Anda ke server di internet agar bisa diakses orang lain |
| **Migrasi (migration)** | File berisi perintah untuk membuat atau mengubah tabel database. Seperti menggambar ulang denah gudang |
| **Database (D1)** | Tempat menyimpan semua data: siswa, ujian, token, catatan kejadian |
| **Worker** | Program yang berjalan di server Cloudflare (otak sistem) |
| **Build** | Proses mengubah kode menjadi file yang bisa dijalankan (misalnya APK) |
| **APK** | File aplikasi Android yang dipasang di HP siswa |
| **Keystore** | File kunci digital untuk menandatangani APK. Seperti stempel resmi sekolah |
| **EAS** | Layanan gratis Expo yang membuat APK di internet, jadi komputer Anda tidak perlu kuat |
| **Secret** | Kunci rahasia yang hanya disimpan di server, tidak pernah masuk kode |
| **Typecheck** | Pemeriksaan otomatis apakah penulisan kode konsisten. Seperti ejaan, tapi untuk kode |
| **Env / environment variable** | Pengaturan bernilai yang disimpan di luar kode (misalnya alamat server) |
| **Lokal** | Berjalan di komputer Anda sendiri, belum di internet |
| **Produksi** | Versi sungguhan yang dipakai siswa dan guru |
| **Cron** | Jadwal otomatis di server (misalnya membersihkan data lama setiap minggu) |

---

## 10. Alamat dan nilai penting proyek ini

Semua nilai di bawah **bukan rahasia** dan aman disimpan di dokumen.

| Item | Nilai |
|---|---|
| Alamat web admin + server | `https://ujianku.fredy09rizky.workers.dev` |
| Nama paket Android | `id.smk.ujianku` |
| Nama proyek Expo | `@fredyyusufrizky/ujianku` |
| EAS Project ID | `4c86688b-a1ec-46cf-8b0f-e77cce0c4fa7` |
| Sidik jari sertifikat APK (SHA-256) | `6490a63a58e7e271bb8aeacfbcac69e18d103a59a230791d19bb892bd7ee74b4` |
| Nama database | `ujianku-db` (`fd921915-b2e0-495e-a499-f23aab7656f6`) |
| Worker produksi | versi `2d98cce0-a39f-4b5b-8c04-0df1a5820b8f` (8 Des 2026) |
| Username pemilik | `pemilik.ujianku` (password acak dibuat 7 Des 2026, disimpan pemilik; tidak dicatat di dokumen ini) |
| APK terbaru | `ujianku-v9-arm.apk` — build EAS `ac927439-56f3-427a-8e46-2408169aa7c5`, versionCode 9, commit `7c7d9c0`, 58.802.229 byte, SHA-256 `95F131DFADD112ACE04FC120150F1D8672CD37E70B1FC8633C4D70D336690E0E`, sertifikat `6490A63A58E7E271BB8AEACFBCAC69E18D103A59A230791D19BB892BD7EE74B4` |

⚠️ Ganti `id.smk.ujianku` dengan kode sekolah sebenarnya **sebelum rilis pertama**.
Mengganti nama paket setelah siswa memasang APK membuat data lama tidak terbaca.

---

## 11. Yang tidak boleh masuk GitHub

Pastikan file-file ini tidak pernah di-commit. Semuanya sudah masuk `.gitignore`:

- `worker/.dev.vars` — kunci rahasia server
- `apps/mobile/credentials/` dan `apps/mobile/credentials.json` — **sudah dihapus 5 Des 2026**;
  keystore kini di EAS credentials (`ujianku`, Default) + cadangan terenkripsi di arsip pemilik
- Semua file `.env.local`
- Token Cloudflare dan token Expo

Aturan tambahan:

- Jangan pernah mencatat (log) token asli, password, tautan formulir, atau kunci.
- Kuota gratis: Worker 100.000 permintaan/hari, D1 100.000 penulisan/hari, EAS 15 build/bulan.
- Setelah rilis, perbaikan tampilan sebaiknya lewat update Expo (OTA) setelah fitur itu ditambahkan,
  bukan membuat APK baru terus-menerus.

---

## 12. Butuh detail lebih dalam?

| Mau tahu | Buka |
|---|---|
| Cara pakai sehari-hari & daftar perintah | `README.md` |
| Aturan kerja untuk AI / asisten kode | `AGENTS.md` |
| Keputusan teknis yang pernah diambil | `DECISIONS.md` |
| Spesifikasi lengkap | `docs/PLAN-UjianKu-AdminUjian.md` |
| Apa yang belum selesai / masih bermasalah | `docs/SISA-PEKERJAAN.md` |


