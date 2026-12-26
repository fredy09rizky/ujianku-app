# Panduan Deploy UjianKu

Panduan ini menjelaskan cara **memasang web admin + server** dan **membuat file APK** untuk HP siswa.
Ditulis agar bisa diikuti orang yang **bukan pemilik repo** dan **tidak terlalu paham teknis**:
setiap langkah menyebutkan folder tempat perintah dijalankan dan apa yang seharusnya terjadi.

Semua perintah memakai **Windows + PowerShell**. Di macOS/Linux biasanya hanya tanda kutip yang berbeda.
Bingung istilah? Lihat **Kamus singkat** di bagian 12.

---

## 0. Baca dulu: ada dua pekerjaan yang berbeda

| Kalau yang Anda ubah… | Cukup lakukan… | Bagian |
|---|---|---|
| Teks, warna, atau halaman **web admin** | Deploy ulang web + server | §5.6 |
| Aturan/logika **server** (waktu, token, dll.) | Deploy ulang web + server | §5.6 |
| Apa pun di **APK** (tampilan, pesan, fitur HP) | Deploy web + server, lalu **buat APK baru** | §5.6 → §6 |
| Memasang semuanya **dari nol** | Ikuti urut §1 → §6 | §7 |

Dua hal yang paling sering bikin bingung:

1. **Web admin tidak punya server sendiri.** Perintah `npm run deploy:worker` membangun web admin
   lebih dulu, lalu mengunggah web + server sekaligus dalam satu kali kirim.
2. **APK tidak ikut berubah saat deploy.** Perubahan di APK selalu butuh APK baru (memakai kuota
   gratis Expo). Fitur update otomatis (OTA) belum aktif di proyek ini.

---

## 1. Tiga bagian yang harus hidup

| Bagian | Untuk siapa | Bentuknya | Ada di folder |
|---|---|---|---|
| **Server (Worker)** | — | Otak sistem: menyimpan data, menghitung waktu ujian, melayani web admin | `worker/` |
| **Web AdminUjian** | Guru / pengawas | Halaman web, dibuka di browser HP atau laptop | `apps/admin/` |
| **APK UjianKu** | Siswa | File aplikasi Android, dipasang manual (tidak lewat Play Store) | `apps/mobile/` |

Semuanya berjalan di **paket gratis** Cloudflare dan Expo. Tidak ada tagihan bulanan.

---

## 2. Persiapan sekali saja

| Kebutuhan | Wajib? | Keterangan |
|---|---|---|
| **Node.js 26** | Wajib | Mesin untuk menjalankan perintah proyek. Versi ini yang dipakai dan diuji; Expo SDK 58 menolak Node di bawah 22.13 |
| **Git** | Wajib | Mengambil dan menyimpan versi kode |
| **Akun Cloudflare** | Wajib | Gratis. Email harus terverifikasi |
| **Akun Expo** | Wajib | Gratis. Dipakai membuat APK di internet |
| **JDK 17/21** | Opsional | Hanya untuk memeriksa/merotasi kunci tanda tangan APK. **Tidak perlu** untuk membuat APK biasa |

Tidak perlu Android Studio: pembuatan APK dikerjakan komputer Expo di internet.

Cek semuanya sudah ada (jalankan di PowerShell mana pun):

```powershell
node -v
npm -v
git --version
```

Hasil yang benar: `node -v` menampilkan **v26.x**. Kalau `git` tidak dikenal, pasang Git lalu
**tutup dan buka lagi** terminal. Kalau suatu saat perlu `keytool`, pasang JDK (misalnya Temurin 21).

---

## 3. Ambil kode dan pasang dependensi

```powershell
git clone https://github.com/fredy09rizky/ujianku-app.git ujianku
cd ujianku
npm install
```

Satu `npm install` memasang semua bagian (server, web admin, APK, dan kode bersama).

Cek kode tidak rusak:

```powershell
npm run typecheck
```

Semua bagian harus **lulus tanpa error**. Kalau ada error, jangan lanjut deploy.

---

## 4. Coba dulu di komputer sendiri (disarankan)

Langkah ini memastikan semuanya jalan sebelum menyentuh server produksi.

### 4.1 Buat kunci untuk pengembangan

```powershell
npm run gen:secrets
```

Perintah ini membuat dua file:

- `worker/.dev.vars` — kunci rahasia server **untuk lokal**.
- `apps/mobile/.env.local` — alamat server lokal untuk aplikasi.

**Kedua file tidak boleh diunggah ke GitHub.** Sudah otomatis diabaikan Git.
Kalau `.dev.vars` sudah ada dan ingin dibuat ulang, tambahkan `--force`.

**Menguji aplikasi di HP terhadap server lokal:** HP tidak bisa memakai `127.0.0.1` (itu alamat HP
itu sendiri). Cara paling mudah: sambungkan HP lewat USB, lalu jalankan `adb reverse tcp:8787 tcp:8787`
dan tetap pakai `127.0.0.1`. Alternatif tanpa kabel: jalankan
`npm run gen:secrets -- --force --api http://<IP-LAN-komputer>:8787`, set `EXPO_PUBLIC_DEV_API=1`
di `apps/mobile/.env.local`, dan pastikan HP + komputer di jaringan yang sama.

### 4.2 Siapkan database lokal

```powershell
npm run db:migrate:local
```

Perintah ini membuat tabel-tabel database kosong di komputer Anda (bukan di internet).

### 4.3 Buat akun pemilik (OWNER) lokal

```powershell
npm run seed:owner -- --username owner --nama "Owner Sekolah"
```

Password ditanyakan di terminal (tidak lewat argumen). Tanpa tulisan `--remote`, akun ini hanya
dibuat di database komputer. Untuk skrip otomatis, set variabel lingkungan `SEED_OWNER_PASSWORD`.

### 4.4 Jalankan semuanya

```powershell
# Terminal 1 — membangun web admin lalu menjalankan server
npm run dev:worker
```

Buka `http://127.0.0.1:8787`. Halaman login AdminUjian harus muncul.

Kalau ingin tampilan web berubah otomatis saat diedit:

```powershell
# Terminal 2
npm run dev:admin
# buka http://127.0.0.1:5173
```

### 4.5 Uji cepat (opsional, tetapi berguna)

```powershell
npm run test:logic      # logika murni (token, CSV, WIB, event)
npm run test:envelope   # pengamanan tautan formulir
```

Dua perintah ini tidak butuh server. Untuk uji yang butuh server:

```powershell
# Terminal 1: npm run dev:worker tetap berjalan
$env:SEED_OWNER_PASSWORD = "<password owner lokal>"
npm run test:smoke      # uji server dari ujung ke ujung
npm run test:ui         # uji tampilan web di layar sempit; butuh Edge/Chrome
```

`test:ui` butuh **minimal satu ujian dan satu token** di database lokal — jalankan `test:smoke`
lebih dulu (smoke membuat data ujinya).

`gen:secrets` juga menulis `KEY_ATTESTATION_TEST_TOKEN` ke `worker/.dev.vars` lokal. Token ini
hanya dipakai `test:smoke` untuk melewati verifikasi rantai attestation asli; Worker menolaknya
kecuali `ENVIRONMENT` bukan `production`. **Jangan pernah menambahkan variabel itu ke secret
produksi.** Di produksi, claim/resume hanya lolos dengan bukti Android Key Attestation asli.

---

## 5. Deploy web admin + server ke internet

Pemasangan pertama: ikuti §5.1–§5.6 berurutan. Untuk pembaruan rutin sesudahnya: cukup §5.6.

> **Penting soal folder:** perintah `npx wrangler ...` harus dijalankan dari folder `worker/`
> (di situlah file konfigurasi Cloudflare berada). Perintah `npm run ...` dijalankan dari folder
> utama repo. Setiap langkah di bawah sudah menyebut foldernya.

### 5.1 Masuk ke Cloudflare

```powershell
cd worker
npx wrangler login
cd ..
```

Browser akan terbuka dan meminta izin. Klik izin, lalu kembali ke terminal.

### 5.2 Buat database produksi (hanya sekali)

```powershell
cd worker
npx wrangler d1 create ujianku-db
cd ..
```

Perintah ini menampilkan `database_id`. Salin nilainya ke `worker/wrangler.jsonc` pada baris
`"database_id": "..."`.

**Proyek ini sudah punya database produksi** (`fd921915-b2e0-495e-a499-f23aab7656f6`), jadi langkah
ini **dilewati** kecuali Anda memang membuat database baru. Jangan menjalankan ulang untuk database
yang sudah ada.

### 5.3 Isi / perbarui tabel database produksi

Dari folder utama repo:

```powershell
npm run db:migrate:remote
```

Jalankan setiap kali ada **file migrasi baru**. Jangan pernah mengedit file migrasi yang sudah
pernah dijalankan — buat file baru.

> **Urutan wajib:** terapkan migrasi remote **sebelum** `npm run deploy:worker`. Kode baru memakai
> tabel `login_fail` + `attestation_nonce` (migrasi `0012`); bila Worker baru berjalan sebelum
> tabelnya ada, login dan claim/resume akan gagal 500.

### 5.4 Unggah lima kunci rahasia ke server

Masih dari folder `worker/` (kembali dengan `cd ..` sesudahnya):

```powershell
cd worker
npx wrangler secret put MASTER_KEY
npx wrangler secret put TOKEN_PEPPER
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SERVER_SIGN_PRIV
npx wrangler secret put SERVER_SIGN_PUB
cd ..
```

Masing-masing akan meminta nilainya. Tempel nilainya lalu tekan Enter. Layar tidak menampilkan
nilai yang ditempel (itu normal).

| Nama kunci | Gunanya |
|---|---|
| `MASTER_KEY` | Mengunci tautan formulir ujian |
| `TOKEN_PEPPER` | Membuat token ujian tidak bisa ditebak |
| `SESSION_SECRET` | Tanda tangan sesi login |
| `SERVER_SIGN_PRIV` | Kunci privat tanda tangan server |
| `SERVER_SIGN_PUB` | Kunci publik tanda tangan server (bukan rahasia) |

**Sumber nilai produksi:** `worker/.prod.secrets.json` (file lokal yang sengaja diabaikan Git).
Simpan cadangannya di tempat aman **di luar repo** (lihat Lampiran A). **Jangan** memakai nilai dari
`worker/.dev.vars`: itu kunci pengembangan dan nilainya berbeda. **Jangan tempel nilainya ke chat,
email, atau file yang diunggah ke GitHub.**

⚠️ `SERVER_SIGN_PUB` **harus sama persis** dengan `EXPO_PUBLIC_SERVER_SIGN_PUB` di
`apps/mobile/eas.json`. Kalau beda, APK akan menolak membuka ujian (tanda tangan tidak valid).

**Akibat kalau kunci diganti nanti:**

- Ganti `MASTER_KEY` → tautan formulir lama tidak bisa dibuka lagi, harus diisi ulang.
- Ganti `TOKEN_PEPPER` → semua token ujian lama hangus, harus dibuat ulang.
- Ganti `SESSION_SECRET` → semua yang sedang login ter-logout.
- Ganti pasangan kunci tanda tangan → APK lama tidak bisa dipakai, harus rilis APK baru.

### 5.5 Buat akun pemilik (OWNER) produksi

Dari folder utama repo:

```powershell
npm run seed:owner -- --remote --username pemilik.ujianku --nama "Owner Sekolah"
```

Password ditanyakan di terminal. Password pemilik/guru wajib minimal 12 karakter, tidak boleh
password umum, dan tidak boleh memuat username. Gunakan frasa sandi acak. Jangan pakai password
lokal. Untuk skrip otomatis (mis. CI), set variabel lingkungan `SEED_OWNER_PASSWORD`. Menjalankan
perintah ini lagi aman (akun diperbarui, tidak dobel) dan memutus sesi owner yang masih aktif.

### 5.6 Kirim ke internet

Dari folder utama repo:

```powershell
npm run deploy:worker
```

Proses ini membangun web admin, lalu mengunggah server + halaman web + jadwal pembersihan otomatis.
Di akhir, catat **Version ID** yang ditampilkan (dipakai untuk catatan rilis).

Sebelum unggah, skrip `worker/scripts/predeploy-check.mjs` memeriksa `vars.MIN_APP_BUILD` di
`worker/wrangler.jsonc`: deploy **ditolak** bila nilai gate APK lebih tinggi dari `APP_BUILD_CODE` di
`apps/mobile/app.config.ts` (mencegah APK lama terblokir tanpa APK pengganti). Menaikkan gate adalah
perubahan config yang disengaja, bukan efek samping deploy kode.

Cek berhasil (dari folder mana pun):

```powershell
Invoke-RestMethod https://ujianku.fredy09rizky.workers.dev/health
```

Hasilnya harus memuat `"ok": true`. Lalu buka `https://ujianku.fredy09rizky.workers.dev` di browser;
halaman login AdminUjian harus muncul dan bisa dipakai dengan akun OWNER tadi.

### 5.7 (Opsional) Pasang domain sekolah sendiri

Alamat `workers.dev` kadang diblokir jaringan sekolah. Bila perlu:

1. Cloudflare Dashboard → Workers & Pages → `ujianku` → Settings → Domains & Routes.
2. Tambahkan Custom Domain (domain harus dikelola Cloudflare).
3. Setelah aktif, ubah `EXPO_PUBLIC_API_URL` di `apps/mobile/eas.json`, lalu **buat APK baru**.

⚠️ Alamat server tertanam di dalam APK. Mengganti alamat = wajib APK baru.

### 5.8 Pembaruan rutin (tanpa memasang ulang)

Sesudah pemasangan pertama, untuk mengirim perubahan kode:

```powershell
git pull
npm install
npm run typecheck
npm run db:migrate:remote   # hanya bila ada file migrasi baru
npm run deploy:worker
```

Data siswa/ujian **tidak hilang** karena deploy. Jangan menjalankan Lampiran B kecuali memang ingin
menghapus data.

---

## 6. Membuat file APK baru

Kuota gratis Expo = **15 build per bulan**. Selalu cek sisa kuota sebelum build.

| APK | versionCode | Catatan |
|---|---|---|
| v6 | 6 | APK Juni 2026 |
| v7 | 7 | |
| v8 | 8 | mode senyap + pengecualian panggilan |
| v9 | 9 | blokir tombol volume + Jangan Ganggu + scan QR |
| v10 | 10 | perbaikan notifikasi keluar paksa (U12) |
| v11 | 11 | deteksi perangkat: sinyal tri-state + skor risiko server (FINISHED; artefak sudah diunduh) |
| v12 | 12 | perbaikan audit 9 Des 2026: preflight tidak memblokir emulator lokal (server yang memutus), a11y panel/offline, penyesuaian visual kecil; build `a01fb216-1b75-4ab2-b93b-305cd4d8069d` (commit `ec0a539`) **FINISHED 9 Des 23.07 WIB**, artefak terunduh & terverifikasi (lihat §13) |
| v13 | 13 | anti-container VMOS+: baca properti sistem (`getprop`) + `os.version`, hard-block spoof properti/VM-prop, checklist mengikuti keputusan server; build `a04e97c2-ce2b-4ddf-8e02-e1c4eeaa06d7` (commit `fb326b8`) **FINISHED 11 Des 08.11 WIB**, artefak terunduh & terverifikasi (lihat §13) |
| v14 | 14 | audit 13 Des 2026: migrasi `0010` (satu sesi aktif per siswa di level DB), race resume/claim/kiosk ditutup, tombol **Muat ulang** dengan jeda 10 dtk, label **"Mode senyap (Opsional)"**, "Jaringan" pindah ke overlay offline, perbaikan admin & dokumentasi; build `ac06d708-f975-4ee7-b5fa-5ada3c5469c2` (commit `e37abbe`) **FINISHED 13 Des 2026**, artefak terunduh & terverifikasi (lihat §13) |
| v15 | 15 | audit 16 Des 2026: skoring `vendor_fingerprint_mismatch`, Aktivitas semua ujian + filter tanggal, audit aktor + CRUD master, banner reload, ekspor terbatas; build `b939dbc1-cfcd-4f71-91c6-6480f8594d53` (commit `7531f0b`) **FINISHED & TERUJI HP 16–17 Des 2026**, artefak `ujianku-v15-arm.apk` (lihat §13) |
| v16 | 16 | audit 17 Des 2026: perbaikan error/modal/hak tombol admin, countdown & batas keluar mobile, audit siswa, UTC, CAS expiry, transaksi jadwal/akun guru, backup token; build `2197233d-1890-4c37-8d92-341d2ca62256` (commit `e60b5a3`) **FINISHED 17 Des 2026 21.51 WIB**, belum diunduh/diverifikasi/diuji HP |
| v17 | 17 | Key Attestation hardware, force-update 426, fingerprint fail-closed, race S-06/S-07, audit 18 Des. Build pertama `492c2694` **ERRORED** (deklarasi `AsyncFunction` Kotlin, sudah diperbaiki di `9257dce`); build ulang `cab6a38f` (commit `78a59a7`) **FINISHED 19 Des 2026** di akun `fredy09rizky`. Sudah dipasang & teruji sebagian di HP fisik (claim TEE, resume setelah app dibunuh 23 Des); sisa uji ada di `docs/SISA-PEKERJAAN.md` §1 |
| v18 | 18 | Build `842a0b31-ecbd-4244-b172-da1f5ed62e7a` (commit `4d81929`) **FINISHED 24 Des 2026**; belum diunduh/diverifikasi/diuji HP |
| v19 | 19 | Validasi token sebelum preflight (T1–T4); build `902dbbfa-89b9-412e-b253-10a30a28f0a1` (commit `ff4fea5`) **FINISHED 24 Des 2026**; gate `MIN_APP_BUILD` dinaikkan ke 19. Bug token check: `Authorization` tidak terkirim ke `/app/exam/token/check` sehingga semua siswa ditolak `SESI_KEDALUARSA` |
| v20 | 20 | Perbaikan token check mengirim sesi + perbaikan audit 26 Des; build `23f86567-5a28-4edb-8686-ebd1de0549a5` (commit `fd18b6a`) **FINISHED 26 Des 2026 16.22 WIB**; artefak `ujianku-v20-arm.apk` 58.830.389 byte, SHA-256 `D24169CF…B6BC3`, sudah diunduh & checksum cocok; belum diuji HP; gate tetap 19 |
| v21 | 21 | Keputusan pemilik D1–D5: token check `ada_sesi` + copy berbeda, kode `SESI_UJIAN_TIDAK_DITEMUKAN` + klien tidak logout, migrasi `0014`, pembaruan wrangler/expo/minimatch. Build `bc59ee54-6aae-4aa7-8de9-a82a211636bf` (commit `452de23`) **FINISHED 26 Des 2026 17.49 WIB**; artefak `ujianku-v21-arm.apk` 58.831.965 byte, SHA-256 `155A2773…36E46D`, sudah diunduh & checksum cocok; belum diuji HP; gate tetap 19 |

### 6.1 Cek sisa kuota build

```powershell
cd apps/mobile
npx eas-cli build:list --limit 5
cd ../..
```

Perhatikan bulan berjalan: maksimal 15 build per bulan.

### 6.2 Masuk ke Expo

```powershell
cd apps/mobile
npx eas-cli login
cd ../..
```

### 6.3 Periksa isi `apps/mobile/eas.json`

Buka file itu dan pastikan empat nilai ini terisi di profil `preview` **dan** `production`:

| Nama | Isi |
|---|---|
| `EXPO_PUBLIC_API_URL` | Alamat server produksi, mis. `https://ujianku.fredy09rizky.workers.dev` |
| `EXPO_PUBLIC_SERVER_SIGN_PUB` | Sama persis dengan `SERVER_SIGN_PUB` di server |
| `EXPO_PUBLIC_APK_SIGNATURE_SHA256` | Sidik jari sertifikat APK (lihat bagian 13) |
| `EAS_PROJECT_ID` | ID proyek Expo (sudah terisi) |

**Tidak perlu membuat kunci tanda tangan baru.** Sejak 5 Des 2026 keystore dikelola EAS
(`"credentialsSource": "remote"`); build mengambil kunci dari EAS secara otomatis. Untuk build di akun
Expo baru sebelum keystore diunggah, pakai profil `preview-localcreds` (lihat §6.10).

⚠️ Semua yang berawalan `EXPO_PUBLIC_` **bisa dibaca siapa pun** yang membongkar APK. Isi hanya
alamat server, kunci publik, dan sidik jari. Jangan pernah taruh kunci rahasia di sini.

### 6.4 Naikkan nomor versi SEBELUM build

Buka `apps/mobile/app.config.ts` dan pastikan `APP_BUILD_CODE` satu angka di atas APK FINISHED
terakhir. **APK v21** (`versionCode 21`, build `bc59ee54-6aae-4aa7-8de9-a82a211636bf`, commit
`452de23`) FINISHED 26 Des 2026; sumber berikutnya wajib memakai `versionCode 22`. Jangan menurunkan
nomor versi: APK baru harus bisa menimpa APK lama.

### 6.5 Buat APK

```powershell
cd apps/mobile
npx eas-cli build --platform android --profile preview
cd ../..
```

| Profil | Untuk apa |
|---|---|
| `preview` | APK uji coba di lapangan |
| `production` | APK final yang dibagikan ke siswa |

Build berjalan di internet, biasanya 10–30 menit (bisa lebih lama saat ramai). Jangan tutup terminal
kalau tidak perlu; tautan build akan ditampilkan.

### 6.6 Unduh dan periksa APK

```powershell
cd apps/mobile
npx eas-cli build:view <BUILD_ID> --json
Invoke-WebRequest -Uri "<ARTIFACT_URL>" -OutFile ujianku-v21-arm.apk
Get-FileHash ujianku-v21-arm.apk -Algorithm SHA256
cd ../..
```

Ganti `<BUILD_ID>` dengan ID build dan `<ARTIFACT_URL>` dengan tautan unduhan dari perintah pertama.

Periksa APK sebelum dibagikan:

1. **Ukuran file** wajar (puluhan MB) dan **SHA-256** dicatat.
2. Buka APK sebagai file ZIP; pastikan `resources.arsc` memuat teks
   `ujianku_expected_apk_signature_sha256` **dan** nilai hash tanpa titik dua. Ini membuktikan cek
   tanda tangan di dalam APK tidak kosong.
3. Sertifikat penanda tangan harus sama dengan `EXPO_PUBLIC_APK_SIGNATURE_SHA256`. Kalau
   `apksigner` tersedia: `apksigner verify --print-certs ujianku-v21-arm.apk`. Kalau tidak ada,
   baca sertifikat dari APK Signing Block (APK v2) dengan skrip kecil.
   `keytool -printcert -jarfile` **tidak berlaku** untuk APK yang hanya ditandatangani v2
   (tidak ada `META-INF/*.RSA`), jangan dipakai sebagai satu-satunya bukti.
4. Arsitektur hanya `arm64-v8a` dan `armeabi-v7a`, dan `versionCode` benar.

### 6.7 Pasang di HP siswa

```powershell
adb install -r ujianku-v21-arm.apk
```

Atau salin file APK ke HP, izinkan "Install unknown apps", lalu buka file-nya.

### 6.8 Catat hasil rilis

Simpan di catatan internal (atau `docs/SISA-PEKERJAAN.md` bila Anda mengelola repo): tanggal,
`versionCode`, ID build EAS, nama file, ukuran, dan SHA-256. Ini bukti artefak dan memudahkan
rollback.

### 6.9 Kapan perlu APK baru, kapan tidak

| Perubahan | Perlu APK baru? |
|---|---|
| Teks/warna/halaman web admin, aturan server | ❌ Tidak — cukup `npm run deploy:worker` |
| Tampilan, pesan, atau perilaku di aplikasi siswa | ✅ Ya |
| Fitur native (kamera, volume, Jangan Ganggu) | ✅ Ya |
| Alamat server diganti | ✅ Ya |
| Ganti keystore/kunci tanda tangan | ✅ Ya (dan APK lama tidak bisa ditimpa) |

Perubahan tampilan saja **di web admin** tidak perlu APK baru. Perubahan apa pun **di APK** tetap
butuh APK baru karena OTA belum aktif.

### 6.10 Ganti akun Expo (kuota build habis)

Kuota 15 build/bulan dihitung **per akun Expo**, bukan per proyek. Bila akun lama habis:

1. `cd apps/mobile` lalu `npx eas-cli logout`.
2. Login akun baru: `npx eas-cli login` (browser) atau, untuk non-interaktif, buat **Access Token** di
   Account Settings akun baru lalu set `EXPO_TOKEN` di terminal.
3. **Kosongkan dulu** `EAS_PROJECT_ID` di `apps/mobile/.env.local` dan `.env.production` (file lokal,
   tidak masuk Git) agar EAS tidak mencoba membuka project milik akun lama. Lalu
   `npx eas-cli init --account <username-baru> --non-interactive`. Karena `app.config.ts` memakai
   rumus (dynamic config), perintah itu berhenti dengan "cannot automatically write…"; **salin
   `projectId` yang dicetak** ke `extra.eas.projectId` di `app.config.ts` dan ke `EAS_PROJECT_ID` di
   profil `preview`/`production` `apps/mobile/eas.json` (juga `.env.local`/`.env.production`).
4. **Jangan ganti nama paket** (`id.smk.ujianku`) dan **jangan buat keystore baru**: APK baru harus
   ditandatangani keystore lama supaya bisa menimpa APK siswa. Sertifikatnya harus tetap SHA-256
   `6490a63a…74b4` (sama dengan `EXPO_PUBLIC_APK_SIGNATURE_SHA256`).
5. Keystore harus memakai file lama (sama seperti sebelumnya). **Per 19 Des 2026 keystore sudah terunggah**
   ke project akun `fredy09rizky`: build credentials **`Default`** dengan sertifikat SHA-256
   `6490a63a…74b4`, jadi build berikutnya cukup memakai profil `preview` (remote) tanpa setup lagi.
   Untuk akun baru berikutnya: unggah lewat `npx eas-cli credentials -p android` → menu upload
   `credentials.json` → pilih **(Default)**; atau sementara pakai profil **`preview-localcreds`** yang
   membaca `apps/mobile/credentials.json` + `apps/mobile/credentials/` (salinan dari arsip pemilik;
   keduanya di-.gitignore).
6. Build dan verifikasi seperti §6.5–§6.8. Jangan menurunkan `versionCode`.

---

## 7. Urutan checklist dari nol sampai siap dipakai

Centang satu per satu. Bagian awal hanya sekali; bagian akhir setiap rilis.

- [ ] 1. Pasang Node.js 26, Git, dan (opsional) JDK 17/21 — §2
- [ ] 2. `git clone https://github.com/fredy09rizky/ujianku-app.git ujianku` lalu `cd ujianku` — §3
- [ ] 3. `npm install` lalu `npm run typecheck` harus lulus — §3
- [ ] 4. `npm run gen:secrets` — §4.1
- [ ] 5. `npm run db:migrate:local` — §4.2
- [ ] 6. `npm run seed:owner -- --username owner --nama "Owner Sekolah"` — §4.3
- [ ] 7. `npm run dev:worker` lalu buka `http://127.0.0.1:8787` — §4.4
- [ ] 8. `cd worker` → `npx wrangler login` → `cd ..` — §5.1
- [ ] 9. `cd worker` → `npx wrangler d1 create ujianku-db` → salin `database_id` → `cd ..` — §5.2
- [ ] 10. `npm run db:migrate:remote` — §5.3
- [ ] 11. `cd worker` → lima `wrangler secret put` → `cd ..` — §5.4
- [ ] 12. `npm run seed:owner -- --remote --username pemilik.ujianku --nama "Owner Sekolah"` — §5.5
- [ ] 13. `npm run deploy:worker` lalu cek `/health` dan buka web admin — §5.6
- [ ] 14. `cd apps/mobile` → `npx eas-cli login` — §6.2
- [ ] 15. Pastikan `apps/mobile/eas.json` terisi, lalu naikkan `versionCode` — §6.3–§6.4
- [ ] 16. `npx eas-cli build --platform android --profile preview` — §6.5
- [ ] 17. Unduh APK, periksa tanda tangan, pasang di HP fisik — §6.6–§6.7
- [ ] 18. Uji satu kelas sungguhan → perbaiki → build `production` → bagikan — §6.5

---

## 8. Lampiran A — Kunci server: cadangkan dan pulihkan

### A.1 Apa yang perlu dicadangkan

| File | Isi | Di mana |
|---|---|---|
| `worker/.prod.secrets.json` | Lima kunci rahasia server produksi | Hanya di komputer pemilik (tidak masuk Git) |
| Keystore APK | Kunci tanda tangan APK | Di **EAS credentials** (bukan file lokal) |

Kalau `worker/.prod.secrets.json` hilang **dan** tidak ada cadangan: tautan formulir lama tidak bisa
dibuka, token lama hangus, semua sesi ter-logout, dan APK lama tidak bisa dipakai (harus rilis APK
baru). Kalau keystore APK hilang: APK baru tidak bisa menimpa APK lama; siswa harus uninstall dulu.

### A.2 Membuat cadangan terenkripsi

Dari folder utama repo:

```powershell
powershell -ExecutionPolicy Bypass -File .\worker\scripts\backup-encrypted.ps1
```

Skrip meminta password arsip dua kali (minimal 8 karakter) dan membuat satu file `.ujkenc` berisi
kunci server (dan keystore APK bila salinan lokal masih ada). Simpan file itu di flashdisk atau
cloud pribadi. Password arsip tidak disimpan di mana pun.

### A.3 Memulihkan dari cadangan

Di komputer mana pun, asalkan punya file + password:

```powershell
powershell -ExecutionPolicy Bypass -File .\worker\scripts\restore-encrypted.ps1 `
  -File "C:\path\ujianku-cadangan-....ujkenc" -OutDir "C:\path\hasil-pulih"
```

Hasilnya berisi `worker/.prod.secrets.json` (dan keystore bila dulu ikut dicadangkan). Kembalikan
file ke posisi semula, atau tempel nilainya lewat `wrangler secret put` (folder `worker/`).

### A.4 Menguji cadangan

Bandingkan **6 karakter pertama** tiap nilai di cadangan dengan nilai di server. Jangan menyalin
seluruh nilai ke terminal bersama atau ke chat.

### A.5 Keystore APK di EAS

Keystore sekarang tidak ada di repo. Untuk melihat/mengunduh cadangannya:

```powershell
cd apps/mobile
npx eas-cli credentials -p android
```

Pilih menu keystore, lalu **Download credentials**. Simpan salinannya di tempat aman. **Jangan**
memilih opsi membuat keystore baru kecuali benar-benar memulai dari nol (lihat Lampiran C).

---

## 9. Lampiran B — Reset database produksi (hati-hati)

Lakukan **hanya** bila memang ingin menghapus seluruh data ujian (mis. ganti tahun ajaran atau
sebelum menerapkan migrasi yang butuh tabel kosong). Langkah ini **tidak bisa dibatalkan** tanpa
file cadangan.

**Urutan wajib:** cadangkan → kosongkan → migrasi → buat owner. Jangan dibalik.

### B.1 Cadangkan dulu

Dari folder `worker/` (perintah `wrangler` harus dari sini):

```powershell
cd worker
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
New-Item -ItemType Directory -Force "C:\Users\<NAMA-ANDA>\Downloads\ujianku-backups" | Out-Null
npx wrangler d1 export ujianku-db --remote --output "C:\Users\<NAMA-ANDA>\Downloads\ujianku-backups\ujianku-$ts.sql"
cd ..
```

File berisi data siswa; simpan di luar repo, jangan di-commit.

### B.2 Kosongkan data

Buat file `reset-prod.sql` **di luar repo** (mis. di folder unduhan), lalu jalankan dari folder
`worker/`:

```powershell
cd worker
npx wrangler d1 execute ujianku-db --remote --file "C:\path\reset-prod.sql"
cd ..
```

Isi `reset-prod.sql` (urutan delete mengikuti foreign key & trigger; jangan diacak; **jangan pakai**
`BEGIN`/`COMMIT` karena D1 menolak transaksi SQL mentah):

```sql
DELETE FROM admin_kelas;
DELETE FROM token_cadangan;
DELETE FROM sesi_ujian;
DELETE FROM token;
DELETE FROM preflight_lulus;
DELETE FROM event_log;
DELETE FROM attempt_log;
DELETE FROM login_fail;
DELETE FROM attestation_nonce;
DELETE FROM ujian;
DELETE FROM siswa;
DELETE FROM kelas;
DELETE FROM jurusan;
DELETE FROM admin;
DELETE FROM settings;
INSERT INTO settings (key, value) VALUES
  ('heartbeat_sec', '90'), ('offline_tolerance_sec', '300'), ('grace_submit_sec', '120'),
  ('max_exit_forced', '3'), ('device_check_mode', '"SEIMBANG"'),
  ('min_battery_to_start', '20'), ('max_backup_token_per_sesi', '3');
DELETE FROM sqlite_sequence WHERE name <> 'd1_migrations';
```

Jangan menghapus tabel `d1_migrations` atau menjalankan ulang migrasi lama. **Jangan** menghapus
`attestation_crl`: isinya daftar pencabutan resmi Google (bukan data bisnis) dan akan disegarkan Cron
6 jam; menghapusnya hanya membuat cek CRL fail-open sementara.

### B.3 Migrasi lalu buat owner baru

Dari folder utama repo:

```powershell
npm run db:migrate:remote
npm run seed:owner -- --remote --username pemilik.ujianku --nama "Owner Sekolah"
```

> **Penting (rilis 7 Des 2026):** migrasi `0007_roles_and_window.sql` membangun ulang tabel `ujian`
> untuk menghapus kolom durasi. D1 menegakkan foreign key, sehingga migrasi itu **gagal bila
> `token`/`sesi_ujian` masih punya baris**. Karena itu urutannya wajib: cadangkan → kosongkan →
> migrasi. Database baru (belum ada data) tidak terpengaruh.

---

## 10. Lampiran C — Keystore APK: mesin baru atau rotasi kunci (interaktif)

> **Status 5 Des 2026: SELESAI.** EAS memiliki build credential **`ujianku` (Default)** dengan
> SHA-256 sertifikat `64:90:A6:3A:…:74:B4`; `eas.json` memakai `"credentialsSource": "remote"`.

Normalnya **tidak ada yang perlu dilakukan** di bagian ini. Hanya perlu bila keystore EAS hilang
atau Anda sengaja memulai identitas aplikasi baru.

### C.1 Bila keystore EAS hilang tetapi punya cadangan

```powershell
cd apps/mobile
npx eas-cli credentials -p android
```

Pilih **“credentials.json: Upload/Download credentials between EAS servers and your local json”**,
lalu **“Upload credentials from credentials.json to EAS”**. Pada “Select build credentials” pilih
yang bertanda **(Default)**, jawab **Yes** pada “already has a keystore configured. Overwrite?”.
EAS mencadangkan keystore lama sebelum menimpa. Setelah muncul **“Keystore updated”**, build APK baru.

### C.2 Bila benar-benar memulai dari nol (belum ada APK terpasang)

Membuat keystore baru **memutus** rantai pembaruan APK lama: siswa harus uninstall APK lama sebelum
memasang yang baru. Kalau ini disengaja:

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

Simpan password di tempat aman. Lalu ambil sidik jarinya:

```powershell
keytool -list -v -keystore credentials/ujianku.p12 -alias ujianku -storepass "<PASSWORD_KEYSTORE>"
```

Cari baris `SHA256:`, ubah ke huruf kecil tanpa titik dua, lalu isi
`EXPO_PUBLIC_APK_SIGNATURE_SHA256` di `apps/mobile/eas.json`. Unggah keystore ke EAS lewat menu
`npx eas-cli credentials -p android` (jangan memilih “Generate a new Android Keystore”). Setelah itu
**hapus** `credentials.json` + folder `credentials/` dari komputer (pastikan cadangan terenkripsi
sudah dibuat lebih dulu).

---

## 11. Kalau ada masalah

### `wrangler` bilang konfigurasi tidak ditemukan / perintah gagal

Perintah `npx wrangler ...` harus dijalankan dari folder `worker/` (tempat `wrangler.jsonc`).
Perintah `npm run ...` dijalankan dari folder utama repo. Ini penyebab paling umum.

### Build gagal: `checkReleaseAarMetadata` / `compile against version 37`

Expo SDK 58 butuh `compileSdkVersion` 37. Pastikan nilainya 37 (bukan 36) di
`apps/mobile/app.config.ts`. `targetSdkVersion` tetap 36 — jangan diubah.

### Build gagal: `Gradle build failed with unknown error`

Log build disimpan terkompresi (Brotli), jadi tidak terbaca sebagai teks biasa:

```powershell
$o = npx eas-cli build:view <BUILD_ID> --json | ConvertFrom-Json
Invoke-WebRequest $o.logFiles[0] -OutFile build-log.br
node -e "const fs=require('fs'),z=require('zlib');fs.writeFileSync('build-log.txt',z.brotliDecompressSync(fs.readFileSync('build-log.br')))"
```

Buka `build-log.txt`, cari kata `FAILURE:`, `What went wrong`, atau `Execution failed`.

### `eas init` tidak menulis projectId

`app.config.ts` berisi rumus, bukan nilai tetap, sehingga EAS tidak bisa mengeditnya otomatis.
Isi manual `EAS_PROJECT_ID` di `eas.json` (sudah terisi di proyek ini).

### Kunci/credentials ditolak saat build

- Sejak 5 Des 2026 build memakai `"credentialsSource": "remote"`; kunci ada di EAS (`ujianku`,
  Default). `credentials.json` lokal memang sudah dihapus.
- Hanya bila memakai profil `"local"`: `credentials.json` harus ada, `keystorePath` benar, file
  `.p12` ada, dan password cocok.
- Perintah dijalankan dari folder `apps/mobile`, bukan dari folder utama repo.

### `npx expo-doctor` gagal

- React harus 19.3.1 dan TypeScript 6.0.3 (mengikuti React Native 0.88).
- `expo.install.exclude: ["react"]` sudah diisi di `apps/mobile/package.json`.

### Cron (pembersih data + daftar pencabutan attestation)

Ada **dua Cron Trigger** di `worker/wrangler.jsonc`:

- `0 3 * * SUN` — pembersih data lama (event > 30 hari, attempt/login_fail > 7 hari, nonce kedaluwarsa).
- `0 */6 * * *` — mengunduh **CRL attestation Google** (`https://android.googleapis.com/attestation/status`),
  mengambil serial berstatus `REVOKED`/`SUSPENDED` saja, lalu menyimpannya ringkas di tabel
  `attestation_crl` (1 baris). Claim/resume membaca daftar itu dari cache isolate; bila daftar belum
  pernah terisi (mis. deploy baru) pengecekan dilewati sementara (**fail-open**) dan peringatan masuk log
  — ujian tidak berhenti. Jika unduhan gagal, daftar terakhir yang sah dipertahankan.

Cloudflare memakai angka 1–7 dengan 1 = Minggu, jadi `0 3 * * 1` juga valid. Untuk menguji keduanya
tanpa menunggu jadwal, saat `wrangler dev` berjalan buka:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/cdn-cgi/local/scheduled
```

Cron lokal dengan jadwal kosong menjalankan **kedua** pekerjaan sekaligus. Kode HTTP 200 dengan isi `ok`
berarti selesai tanpa error. Cek isi CRL lokal:

```powershell
cd worker
npx wrangler d1 execute ujianku-db --local --command "SELECT jumlah, fetched_at FROM attestation_crl"
cd ..
```

Karena pembersihan berjalan sekali seminggu, baris dapat bertahan sampai run Minggu berikutnya setelah
umur 30 hari.

### Web admin menampilkan data lama / data lokal

Berarti web admin masih terhubung ke database lokal. Ulangi `npm run db:migrate:remote` dan pastikan
APK menunjuk alamat server produksi (bukan `127.0.0.1`).

### APK baru tidak bisa menimpa APK lama

APK lama dan baru harus ditandatangani file kunci yang sama. Kalau keystore hilang, satu-satunya
jalan adalah uninstall APK lama (data lokal ikut hilang). Lihat Lampiran A/C.

### Login/token ditolak padahal password benar

Batas 5 kegagalan token dihitung per **(IP + siswa)** per 10 menit, ditambah cap lebar **30
kegagalan per IP** per 10 menit. Login memakai 5 kegagalan per **(username + IP)** per 10 menit,
ditambah cap lebar **50 kegagalan per IP** dan **20 kegagalan per username** per 10 menit. Hanya
**kegagalan** yang dihitung; login yang berhasil tidak menambah hitungan. Bucket login siswa dan
login admin dipisah, jadi salah password siswa tidak mengunci akun guru. Satu akun yang salah
password berulang tidak mengunci akun lain di IP sekolah yang sama. Untuk akun pemilik/guru,
password baru wajib minimal 12 karakter, bukan password umum, dan tidak memuat username.

### Muncul layar "Perbarui aplikasi UjianKu" atau error HTTP 426

Sejak v17, Worker menolak semua endpoint `/app/*` dari APK yang build-nya di bawah `MIN_APP_BUILD`
(kini **19**; nilai ada di `worker/wrangler.jsonc` sebagai variabel Worker, bukan konstanta kode).
APK lama tidak mengirim header `X-App-Build`; APK v19 mengirim `19`, v20 mengirim `20`, v21 mengirim
`21` dari `extra.appBuild`. Solusinya: bagikan APK yang sudah FINISHED + diverifikasi dan build-nya
≥ gate (v19 masih diterima; v20 dan v21 sudah FINISHED tetapi belum diuji HP) lalu minta siswa
memasangnya. Tidak ada tombol "lanjutkan" di APK lama; ini blokir keras atas keputusan pemilik. Bila
perlu menurunkan gate sementara, ubah nilai itu, jalankan `npm run deploy:worker`, lalu naikkan lagi
setelah APK baru tersebar — jangan menurunkan `versionCode`.

### Muncul "HP ini tidak lolos pemeriksaan keamanan perangkat" saat menekan Saya siap

APK v17 memakai **Android Key Attestation**: kunci EC P-256 baru dibuat di AndroidKeyStore dengan
nonce dari server sebagai `attestationChallenge`. Worker memeriksa rantai sertifikat sampai root
Google (RSA/ECDSA), paket `id.smk.ujianku`, SHA-256 sertifikat signing APK, tantangan, status
`deviceLocked` + `verifiedBootState` VERIFIED, security level TEE/StrongBox, dan tanda tangan bukti.
HP yang ditolak antara lain: emulator/VM, perangkat root/bootloader terbuka, ROM tidak resmi, atau
HP tanpa hardware keystore yang berantai ke root Google (mis. perangkat tanpa layanan Google).
Tidak ada override dari aplikasi; siswa yang HP-nya tidak didukung harus memakai HP lain yang lolos.
Play Integrity **tidak** dipakai; file service account Google Cloud tidak diperlukan aplikasi.

Alasan penolakan yang tercatat di event `INTEGRITAS_BLOKIR` diterjemahkan di menu
Aktivitas/Monitor (daftar kode ada di `packages/shared/src/event-format.ts`). Jangan pernah menyalin
sertifikat, nonce, atau kunci privat ke chat/log publik. Untuk menguji ulang di HP, pastikan
tanggal/jam HP benar dan coba lagi; setiap percobaan memakai kunci dan nonce baru.

### `test:smoke` atau `test:ui` gagal karena prasyarat

- `worker/.dev.vars` harus ada (`npm run gen:secrets`).
- Akun OWNER lokal harus sudah dibuat (`npm run seed:owner -- --username owner ...`).
- Server lokal harus berjalan (`npm run dev:worker` di terminal lain).
- `SEED_OWNER_PASSWORD` harus di-set di terminal yang menjalankan tes.
- `test:ui` butuh minimal satu ujian/token: jalankan `test:smoke` lebih dulu.

### Aktivasi ujian agak lama / muncul "Token belum lengkap dibuat"

Token tidak lagi dibuat sekaligus dalam satu permintaan. Web admin membuat token **40 per permintaan**
dan mengulang sampai semua siswa di kelas sasaran punya token; proses ini berjalan **selagi ujian masih
draf**, jadi bila terputus di tengah, ujian tetap draf (tidak ada ujian aktif tanpa token). Bila muncul
pesan itu, tekan **Aktifkan** sekali lagi atau buka **Kartu token → Buat token**; pembuatan bersifat
idempoten (tidak menduplikasi token yang sudah ada).

### Migrasi `0007` gagal karena foreign key

Database produksi masih punya data `token`/`sesi_ujian`. Ikuti Lampiran B: cadangkan → kosongkan →
migrasi.

### File CSV terlihat rusak di Excel

File CSV dibuat dengan penanda khusus agar huruf beraksen tampil benar. Kalau dibuka lewat alat lain,
penanda itu bisa hilang. Buka langsung dengan Excel.

---

## 12. Kamus singkat

| Istilah | Arti sederhana |
|---|---|
| **Deploy** | Mengirim kode dari komputer ke server di internet agar bisa diakses orang lain |
| **Migrasi (migration)** | File berisi perintah untuk membuat/mengubah tabel database. Seperti menggambar ulang denah gudang |
| **Database (D1)** | Tempat menyimpan semua data: siswa, ujian, token, catatan kejadian |
| **Worker** | Program yang berjalan di server Cloudflare (otak sistem) |
| **Build** | Proses mengubah kode menjadi file yang bisa dijalankan (misalnya APK) |
| **APK** | File aplikasi Android yang dipasang di HP siswa |
| **Keystore** | File kunci digital untuk menandatangani APK. Seperti stempel resmi sekolah |
| **EAS** | Layanan gratis Expo yang membuat APK di internet, jadi komputer Anda tidak perlu kuat |
| **Secret** | Kunci rahasia yang hanya disimpan di server, tidak pernah masuk kode |
| **Typecheck** | Pemeriksaan otomatis apakah penulisan kode konsisten |
| **Env / environment variable** | Pengaturan bernilai yang disimpan di luar kode (misalnya alamat server) |
| **Lokal** | Berjalan di komputer Anda sendiri, belum di internet |
| **Produksi** | Versi sungguhan yang dipakai siswa dan guru |
| **Cron** | Jadwal otomatis di server (misalnya membersihkan data lama setiap minggu) |

---

## 13. Alamat dan nilai penting proyek ini

Semua nilai di bawah **bukan rahasia** dan aman disimpan di dokumen.

| Item | Nilai |
|---|---|
| Repo GitHub | `https://github.com/fredy09rizky/ujianku-app.git` |
| Alamat web admin + server | `https://ujianku.fredy09rizky.workers.dev` |
| Nama paket Android | `id.smk.ujianku` (tetap; ganti hanya bila rebranding) |
| Akun Expo aktif | `fredy09rizky` (akun lama `fredyyusufrizky` kuota habis; lihat §6.10) |
| Nama proyek Expo | `@fredy09rizky/ujianku` |
| EAS Project ID | `3a62b468-f189-4ff4-8094-a896db58ba02` |
| EAS build credentials (Android) | **`Default`** — keystore `ujianku` terunggah 19 Des 2026, SHA-256 sertifikat `6490a63a…74b4` |
| Sidik jari sertifikat APK (SHA-256) | `6490a63a58e7e271bb8aeacfbcac69e18d103a59a230791d19bb892bd7ee74b4` |
| Nama database | `ujianku-db` (`fd921915-b2e0-495e-a499-f23aab7656f6`) |
| Worker produksi | versi **`abf6ed3c-1ca7-44b3-a47a-2c7a7c599cfe`** (dideploy 26 Des 2026; gate **`MIN_APP_BUILD=19`**; CRL Google Cron 6 jam; migrasi `0014` diterapkan; memuat D1 `ada_sesi`, D2 `SESI_UJIAN_TIDAK_DITEMUKAN`, login ulang HP sama saat ujian, tutup otomatis menghormati ekstra waktu + audit `WAKTU_HABIS`, peringatan CRL, reservasi token). Diverifikasi pasca-deploy: `/health` 200, gate 18 → 426, build 19/21 → 401 tanpa auth, admin SPA baru tersaji |
| Username pemilik | `pemilik.ujianku` (data direset 19 Des 2026; password acak baru disimpan di `ujianku-credential/owner-password.txt` milik pemilik; tidak dicatat di repo) |
| APK terbaru (FINISHED) | **APK v21** — build EAS `bc59ee54-6aae-4aa7-8de9-a82a211636bf`, versionCode 21, commit `452de23`, **FINISHED 26 Des 2026 17.49 WIB**, profil `preview` (akun `fredy09rizky`). Artefak `ujianku-v21-arm.apk` 58.831.965 byte, SHA-256 `155A27732B577B7334661A19ECE886251A72232B82484F1392FC6FE81536E46D`, sudah diunduh & checksum cocok; **belum diuji HP**. Sebelumnya v20 (`23f86567`, commit `fd18b6a`, 16.22 WIB) 58.830.389 byte, SHA-256 `D24169CF…B6BC3`; belum diuji HP. Gate tetap 19 sampai APK terverifikasi + dibagikan. Log v21: `https://expo.dev/accounts/fredy09rizky/projects/ujianku/builds/bc59ee54-6aae-4aa7-8de9-a82a211636bf`. |

⚠️ Nama paket `id.smk.ujianku` **dipertahankan** untuk rilis nyata (keputusan pemilik 13 Des 2026;
ganti hanya bila ada rebranding). Mengganti nama paket setelah siswa memasang APK memaksa uninstall.

---

## 14. Yang tidak boleh masuk GitHub

Semua file ini sudah masuk `.gitignore`. Jangan hapus aturannya:

- `worker/.dev.vars` — kunci rahasia server (pengembangan)
- `worker/.prod.secrets.json` — kunci rahasia server (produksi)
- `apps/mobile/credentials/` dan `apps/mobile/credentials.json` — salinan lokal keystore (hanya untuk
  profil `preview-localcreds`/Lampiran C; jangan di-commit). Arsip utama ada di
  `ujianku-credential/apps/mobile/` + EAS credentials
- Semua file `.env.local` / `.env.production`
- Token Cloudflare dan token Expo
- File APK hasil build

Aturan tambahan:

- Jangan pernah mencatat (log) token asli, password, tautan formulir, atau kunci.
- Kuota gratis: Worker 100.000 permintaan/hari, D1 100.000 penulisan/hari, EAS 15 build/bulan.
- Jangan membuat APK untuk perubahan yang hanya menyentuh web admin.
