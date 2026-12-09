# UjianKu

Aplikasi ujian sekolah berbasis HP siswa. Guru menyiapkan ujian lewat **web admin**,
siswa mengerjakan lewat **APK Android**, dan server mencatat kehadiran, waktu, serta
kejadian penting selama ujian.

Biaya operasional **Rp 0** — semuanya memakai paket gratis Cloudflare dan Expo.

---

## 1. Apa yang ada di proyek ini

| Bagian | Untuk siapa | Bentuknya |
|---|---|---|
| **AdminUjian** | Guru / pengawas | Halaman web, dibuka di browser HP atau laptop |
| **UjianKu** | Siswa | File APK, dipasang manual di HP (tidak lewat Play Store) |
| **Server** | — | Berjalan di Cloudflare, jadi tidak ada komputer yang harus dinyalakan |

Alamat web admin yang sudah online:

**https://ujianku.fredy09rizky.workers.dev**

---

## 2. Cara kerja singkat

1. **Pemilik** masuk ke web admin, membuat akun guru (opsional) dan data kelas/siswa (bisa impor dari file CSV).
2. **Guru** membuat ujian: judul, kelas, tautan formulir Google/Microsoft Forms, serta jadwal buka dan tutup. **Tidak ada input durasi:** semua siswa berhenti di jam tutup yang sama, jadi siswa yang mulai lebih telat otomatis punya sisa waktu lebih pendek dan tidak bisa melewati jadwal tutup.
3. Saat ujian diaktifkan (DRAF → AKTIF), **token dibuat otomatis** untuk semua siswa di kelas ujian. Pemilik/guru mencetak **kartu token** (setiap siswa dapat satu token 6 karakter + QR).
4. **Siswa** memasang APK, login dengan akunnya, lalu memasukkan token — bisa juga **memindai QR** di kartu token.
5. Server membuka formulir ujian di dalam aplikasi. Waktu dihitung **oleh server**, bukan oleh HP.
6. **Guru** memantau dari halaman monitor: siapa yang masih mengerjakan, siapa yang terputus,
   siapa yang bermasalah.
7. Setelah selesai, guru bisa mengunduh rekap (CSV) dan mencetak berita acara.

### Aturan yang sudah tertanam di aplikasi

| Aturan | Nilainya |
|---|---|
| Waktu ujian | Berakhir tepat di **jadwal tutup** ujian (deadline sama untuk semua siswa) |
| Siswa keluar aplikasi saat ujian | Dihitung. Bawaan 3 kali (dapat diatur 1–3 di Pengaturan) → ujian terkunci |
| Membuka kunci | Guru memberi **token cadangan** (8 karakter) |
| Peringatan waktu hampir habis | Muncul saat sisa 60 detik |
| Waktu tambahan dari guru | +1 sampai +3 menit, maksimal sekali per siswa |
| Satu akun | Hanya boleh di satu HP/browser pada satu waktu (guru & siswa) |
| Sesi ujian bersamaan | Satu siswa hanya bisa menjalankan **satu ujian** pada satu waktu; ujian lain menunggu sampai sesi itu selesai |
| Emulator / VM | Ditolak atau ditandai sesuai mode **Pemeriksaan Perangkat** (lihat baris berikutnya) |
| HP root, sertifikat CA pihak ketiga, emulator/VM, APK dimodifikasi | Ditolak atau ditandai sesuai mode **Pemeriksaan Perangkat** (Longgar/Seimbang/Ketat); **APK v11 wajib** (APK lama tanpa sinyal perangkat ditolak); kejadian dicatat |
| Split-screen saat ujian | Form ditutup dan sesi langsung terkunci |
| Aplikasi mengambang / jendela kecil | Form ditutup; bawaan 3 kali terdeteksi = terkunci (deteksi best-effort, batasan Android) |
| Panggilan masuk / suara HP | Volume dikecilkan otomatis; dengan izin "Jangan Ganggu" panggilan/notifikasi senyap selama ujian; panggilan masuk **tidak** dihitung pelanggaran |
| Tombol volume saat ujian | Diblokir selama ujian (tidak bisa mengubah volume/menampilkan panel) |
| Internet putus | Toleransi 5 menit, waktu tetap berjalan |

Akun guru dibatasi: hanya kelas yang ditugaskan pemilik, bisa melihat & memantau ujian untuk kelasnya
(termasuk ujian buatan pemilik) serta mencetak token/memberi token cadangan **hanya untuk siswa di
kelasnya**, tetapi hanya pemilik atau pembuat ujian yang bisa mengubah/menghapus ujian dan membuat
token baru. Guru tidak bisa membuka **Pengaturan** maupun **Akun**.
Pemilik dapat menonaktifkan, mereset password, atau menghapus
akun guru; semua aksi itu langsung memutus sesi guru. Siswa yang sedang ujian tidak bisa dihapus,
dinonaktifkan, direset password, atau diubah namanya sampai ujiannya selesai.

Aplikasi ini **tidak** bisa memblokir tombol Home atau mematikan HP siswa secara paksa —
Android tidak mengizinkan itu tanpa alat tambahan berbayar. Yang dilakukan: mencatat setiap
percobaan keluar, supaya guru punya bukti.

---

## 3. Mencoba di komputer sendiri

Butuh **Node.js 26** (versi yang dipakai dan diuji proyek ini). Alasan batasnya:
Expo SDK 58 hanya menerima `^22.13 / ^24.3 / ^26 / >=27`; Vite 8 menerima
`^20.19 / >=22.12`, dan Wrangler `>=22.12`. Node 20/22 lama tidak bisa dipakai
karena ditolak Expo.

```powershell
npm install          # memasang semua bagian proyek
npm run gen:secrets  # membuat kunci untuk pemakaian lokal
npm run db:migrate:local   # menyiapkan database kosong di komputer
npm run seed:owner -- --username owner --nama "Owner Sekolah"   # password ditanyakan, tidak lewat argumen
npm run dev:worker   # menjalankan server + web admin
```

Perintah `seed:owner` akan menanyakan password di terminal. Password **tidak boleh** ditulis
sebagai argumen karena tercatat di riwayat shell; untuk skrip otomatis pakai variabel
lingkungan `SEED_OWNER_PASSWORD`.

Lalu buka **http://127.0.0.1:8787** dan login dengan akun di atas. Untuk mengubah tampilan
web admin dengan cepat: `npm run dev:admin` lalu buka **http://127.0.0.1:5173**.

Menguji APK butuh HP fisik. Emulator di komputer sengaja **ditolak** oleh aplikasi, karena
emulator dianggap cara curang.

---

## 4. Perintah yang sering dipakai

Semua perintah dijalankan dari folder utama proyek.

| Perintah | Gunanya |
|---|---|
| `npm run typecheck` | Memeriksa apakah penulisan kode konsisten di semua bagian |
| `npm run build:admin` | Membuat file web admin yang siap diunggah |
| `npm run dev:worker` | Menjalankan server + web admin di komputer |
| `npm run dev:admin` | Menjalankan web admin saja, dengan perubahan langsung terlihat |
| `npm run deploy:worker` | **Mengirim** web admin + server ke internet |
| `npm run db:migrate:local` | Menyiapkan/memperbarui tabel database di komputer |
| `npm run db:migrate:remote` | Menyiapkan/memperbarui tabel database produksi |
| `npm run test:smoke` | Uji cepat apakah server menjawab dengan benar |
| `npm run test:envelope` | Uji bagian pengamanan tautan formulir |
| `npm run test:logic` | Uji logika murni (token, CSV, WIB, event, format mobile) |
| `npm run test:ui` | Uji tampilan web admin di layar sempit |

**Prasyarat uji:** `npm run dev:worker` harus sedang berjalan, `worker/.dev.vars`
sudah ada (dibuat `npm run gen:secrets`), akun OWNER lokal sudah dibuat
(`npm run seed:owner -- --username owner ...`), dan password OWNER diberikan lewat
variabel lingkungan `SEED_OWNER_PASSWORD` (bukan argumen). `test:ui` juga butuh
**minimal satu ujian + token** di database lokal (jalankan `test:smoke` lebih dulu)
dan Edge atau Chrome terpasang.

Untuk memasang web admin atau membuat APK, ikuti langkahnya di
**[PANDUAN-DEPLOY.md](PANDUAN-DEPLOY.md)** — termasuk daftar solusi kalau ada yang gagal.

---

## 5. Mau mengubah sesuatu? Buka file ini

| Kalau ingin tahu / mengubah | Buka |
|---|---|
| Cara memasang, deploy, membuat APK | [PANDUAN-DEPLOY.md](PANDUAN-DEPLOY.md) |
| Memberi tugas ke AI / asisten kode | [AGENTS.md](AGENTS.md) |
| Kenapa suatu hal diputuskan begitu | [DECISIONS.md](DECISIONS.md) |
| **Apa yang belum selesai / masih bermasalah** | [docs/SISA-PEKERJAAN.md](docs/SISA-PEKERJAAN.md) |
| Spesifikasi teknis lengkap (rujukan detail) | [docs/PLAN-UjianKu-AdminUjian.md](docs/PLAN-UjianKu-AdminUjian.md) |

### Mengubah teks atau tampilan

| Yang ingin diubah | File |
|---|---|
| Tulisan di APK (tombol, pesan, popup) | `apps/mobile/app/` dan `apps/mobile/src/` |
| Warna dan ukuran huruf di APK | `apps/mobile/src/theme.ts` |
| Halaman web admin | `apps/admin/src/` |
| Warna dan ukuran huruf di web admin | `apps/admin/src/index.css` |
| Aturan server (waktu ujian, token, batas percobaan) | `worker/src/` |
| Pesan error yang dilihat pengguna | `packages/shared/src/errors.ts` |

⚠️ **Mengubah warna atau tulisan di web admin cukup `npm run deploy:worker`.**
**Mengubah apa pun di APK butuh APK baru** — dan itu memakai kuota build (15 per bulan).

---

## 6. Isi folder proyek

```
ujianku/
├─ apps/
│  ├─ mobile/       # APK UjianKu (Expo)
│  └─ admin/        # Web AdminUjian (Vite + React)
├─ worker/          # Server + database (Cloudflare)
├─ packages/shared/ # Kode yang dipakai bersama APK, web, dan server
├─ docs/            # Spesifikasi teknis + antrean pekerjaan (2 berkas saja)
├─ README.md        # file ini
├─ AGENTS.md        # aturan untuk AI
├─ PANDUAN-DEPLOY.md
└─ DECISIONS.md     # catatan keputusan teknis
```

---

## 7. Hal yang perlu diingat

- **Jangan pernah** mengunggah file kunci atau password ke GitHub. Semua sudah diatur di `.gitignore`.
- **Jangan kehilangan akses keystore APK.** Sejak 5 Des 2026 keystore dikelola **EAS credentials**
  (`ujianku`, Default) dan salinan lokal sudah dihapus; cadangan terenkripsi ada di arsip pemilik.
  Kalau keystore hilang total, siswa harus uninstall aplikasi lama sebelum memasang versi baru.
- **Kuota gratis Expo = 15 build APK per bulan.** Jangan membuat APK untuk hal sepele.
- **Uji dulu di lokal** sebelum mengirim perubahan ke server yang dipakai siswa.
- Data kejadian dihapus otomatis setelah 90 hari, sekali seminggu. Ini menjaga kuota gratis tetap aman.
- Ingin mengosongkan database produksi (mis. sebelum tahun ajaran baru)? Ikuti **PANDUAN-DEPLOY.md §5.5a**; cadangkan dulu, lalu buat owner baru di §5.5.
