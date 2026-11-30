> ## 📁 DOKUMEN ARSIP — KEPUTUSAN PEMILIK PROYEK
>
> **Sumber kebenaran harian: `README.md`, `AGENTS.md`, `PANDUAN-DEPLOY.md` (di root repo).**
> File ini berisi riwayat 15 keputusan teknis dalam bahasa sederhana, dijawab 30 November 2026.
> Simpan sebagai catatan sejarah. Untuk keputusan baru, lihat `DECISIONS.md` di root.

# KEPUTUSAN TEKNIS — PENJELASAN BAHASA SEDERHANA

Dokumen ini menjawab 15 pertanyaan di Bagian 8 `LAPORAN-AUDIT.md` dengan bahasa awam.
Tujuannya: Anda tidak perlu paham coding untuk memutuskan.

**Cara pakai:** setiap nomor punya rekomendasi saya (sudah ditandai ⭐). Kalau Anda setuju
dengan semua rekomendasi, cukup balas **"setuju semua"**. Saya hanya benar-benar butuh
jawaban Anda pada 4 hal yang ditandai 🔴.

---

## Ringkasan: apa yang sudah saya putuskan sendiri (tidak perlu Anda jawab)

Ini semua murni teknis dan sudah saya kerjakan. Tidak ada risiko yang perlu Anda tanggung.

| Hal | Keputusan saya | Alasan singkat |
|---|---|---|
| Filter event di monitor bisa melewatkan peringatan | Diperbaiki | Peringatan guru tidak boleh hilang |
| Monitor membebani database saat 300 siswa | Diperbaiki | Hemat kuota gratis Cloudflare |
| Data "catatan kejadian" bisa diisi sampah oleh HP siswa yang dimodifikasi | Dibatasi | Berita acara harus bisa dipercaya |
| Web admin bisa dibuka di dalam situs lain (clickjacking) | Ditutup | Pengamanan standar |
| Warna tombol/teks di web admin tidak sesuai pedoman | Diseragamkan | Tampilan konsisten |
| 13 salinan kode tampilan error yang berbeda-beda | Digabung 1 | Mudah dirawat |
| Cetakan kartu token bisa tercetak dengan menu aplikasi | Diperbaiki | Cetakan A4 bersih |
| Tombol kecil di HP susah dipencet | Diperbesar | Nyaman di layar 360px |
| Data "sidik jari HP" berubah setelah HP di-restart/update → siswa tidak bisa lanjut ujian | Diperbaiki | Ini bug serius yang sudah saya tutup |
| HP asli dituduh "emulator" karena merek tertentu | Diperbaiki | Menghindari siswa diblokir padahal jujur |
| Notifikasi kecil (toast) bocor memori | Diperbaiki | HP tidak melambat |
| Puluhan potongan kode tidak terpakai | Dihapus | Kode lebih ringan |

---

## 🔴 4 KEPUTUSAN YANG SAYA BUTUH ANDA JAWAB

### 1. Kalau guru menghapus data, data terkait harus bagaimana?

**Konteks sederhana:** Misalnya Anda menghapus satu kelas. Di kelas itu masih ada 30 siswa,
dan tiap siswa punya riwayat ujian. Apa yang harus terjadi?

| Opsi | Kelebihan | Kekurangan |
|---|---|---|
| **A. Ditolak, tidak boleh dihapus** ⭐ | Riwayat ujian aman, tidak ada data yatim, tidak bisa salah hapus permanen | Guru harus menghapus/ memindahkan siswa dulu; terasa "rewel" |
| **B. Semua ikut terhapus otomatis** | Sekali klik langsung bersih | **Riwayat ujian dan berita acara ikut hilang permanen** — berbahaya untuk dokumen resmi sekolah |
| **C. Data siswa jadi "yatim" (dibiarkan)** | Bisa hapus cepat | Database jadi kotor, laporan bisa error, sulit dibersihkan |

⭐ **Rekomendasi saya: A (ditolak).** Sekolah butuh berita acara sebagai dokumen resmi. Data yang
tidak sengaja terhapus tidak bisa dikembalikan.
**Yang akan Anda lihat:** saat mencoba hapus kelas yang masih ada siswanya, muncul pesan
"Kelas ini masih punya 30 siswa. Pindahkan atau hapus siswanya dulu."

---

### 2. Apakah siswa yang sah boleh ditandai "mencurigakan" saat ujian?

**Konteks sederhana:** Aplikasi mengirim laporan dari HP siswa: "HP ini bukan emulator, tidak
di-root, tidak ada aplikasi perekam". Masalahnya, **laporan itu datang dari HP siswa sendiri** —
kalau APK-nya sudah dimodifikasi, laporannya bisa bohong.

| Opsi | Kelebihan | Kekurangan |
|---|---|---|
| **A. Terima apa adanya (sekarang)** | Aplikasi sederhana, tidak ada siswa jujur yang salah dituduh | Siswa dengan APK modifikasi bisa lolos tanpa terdeteksi |
| **B. Tambah "deteksi kejanggalan"** ⭐ | Siswa jujur tetap tenang; HP yang mencurigakan (mis. laporan tidak masuk akal, ganti HP berkali-kali) ditandai untuk guru periksa | Perlu tambahan kode; sesekali bisa muncul tanda "perlu dicek" pada HP yang sebenarnya wajar |
| **C. Blokir keras di server** | Paling ketat | **Tidak mungkin** — server tidak punya cara memeriksa HP siswa dari jarak jauh |

⭐ **Rekomendasi saya: B.** Tambahkan penanda kecurigaan (tidak memblokir) yang muncul di monitor
guru sebagai "perlu dicek", bukan tuduhan otomatis. Guru yang memutuskan.

---

### 3. Cetak berita acara: perlu nomor halaman?

**Konteks sederhana:** Berita acara adalah dokumen resmi yang dicetak untuk arsip sekolah, sering
lebih dari satu lembar. Kalau lepas, tidak ada penanda urutan.

| Opsi | Kelebihan | Kekurangan |
|---|---|---|
| **A. Tambahkan nomor halaman** ⭐ | Dokumen resmi jadi rapi; kalau lembar lepas tidak tertukar | Perlu sedikit kode tambahan (1 jam kerja) |
| **B. Tidak perlu** | Selesai sekarang | Dokumen lepas sulit diurutkan |

⭐ **Rekomendasi saya: A.** Ini dokumen formal sekolah (ada tanda tangan kepala program),
nomor halaman adalah standar dokumen resmi.

---

### 4. Status "terkunci" perlu tercatat sebagai cara ujian berakhir?

**Konteks sederhana:** Ada 5 cara ujian bisa berakhir di sistem: siswa menekan "selesai",
waktu habis otomatis, waktu habis karena keluar aplikasi 3x (terkunci), dan pembatalan admin.
Satu kategori ("LOCKED") ada di sistem tapi **tidak pernah dipakai**. Siswa yang terkunci
tercatat berakhir sebagai "waktu habis".

| Opsi | Kelebihan | Kekurangan |
|---|---|---|
| **A. Hapus kategori yang tidak terpakai** ⭐ | Bersih; laporan tidak membingungkan | Tidak ada catatan khusus "berakhir karena terkunci" |
| **B. Pakai kategori itu** | Lebih rinci di laporan | Perubahan database kecil; perlu uji ulang laporan |

⭐ **Rekomendasi saya: B.** Sebenarnya lebih baik dicatat jujur: siswa yang terkunci karena
keluar 3x **bukan** sama dengan siswa yang kehabisan waktu. Berita acara jadi lebih akurat untuk
pembelaan siswa maupun guru.

---

## 13 KEPUTUSAN LAIN — SAYA SUDAH PILIHKAN (tinggal Anda setujui)

Kalau Anda setuju, tidak perlu menjawab satu-satu. Cukup bilang "setuju semua".

### 5. Kode pengaman "tanda tangan APK" dipindah supaya tidak bisa diakali
**Sederhana:** Sekarang tanda pengenal asli APK disimpan di bagian yang "terbaca" aplikasi.
Kalau ada yang membongkar APK, penanda itu bisa diganti. Kalau dipindah ke bagian yang lebih
dalam, jauh lebih sulit diubah.
⭐ **Rekomendasi: pindahkan.** Kelebihan: APK palsu lebih sulit lolos. Kekurangan: perlu build
APK baru untuk menguji (memakai kuota build).

### 6. Sidik jari HP dibuat tetap
**Sederhana:** Ini sudah saya kerjakan di putaran 2. Sebelumnya, kalau HP siswa di-restart atau
di-update, "sidik jari" berubah dan siswa tidak bisa melanjutkan ujiannya.
⭐ **Rekomendasi: sudah selesai.** Tidak ada keputusan tersisa.

### 7. Catatan kejadian dibatasi isinya
**Sederhana:** Bagian "detail" catatan kejadian sekarang hanya menerima informasi yang memang
dibutuhkan. Kalau HP siswa mengirim data aneh, data itu dibuang.
⭐ **Rekomendasi: sudah selesai.**

### 8. Deteksi emulator/root diperbaiki
**Sederhana:** Ada dua hal: (a) HP asli merek tertentu dituduh emulator → sudah saya perbaiki;
(b) deteksi root kurang tajam → bisa ditambah pemeriksaan aplikasi Magisk.
⭐ **Rekomendasi: tambah pemeriksaan Magisk.** Kelebihan: HP yang di-root lebih terdeteksi.
Kekurangan: bisa ada sedikit kasus HP wajar yang terdeteksi (paling buruk: siswa diminta
menghubungi pengawas, tidak diblokir permanen).

### 9. Tombol Jaringan di Android lama
**Sederhana:** Di HP Android 7–9, tombol "Jaringan" membuka layar setelan penuh, sehingga siswa
"keluar aplikasi" dan terhitung pelanggaran padahal hanya mau menyalakan Wi-Fi.
⭐ **Rekomendasi: tampilkan panduan teks saja** di Android lama (jangan buka setelan).
Kelebihan: siswa tidak dihukum karena hal sepele. Kekurangan: siswa harus menyalakan Wi-Fi
manual dari panel notifikasi.

### 10. File `.env.production` dihapus dari daftar file proyek?
**Sederhana:** File itu berisi alamat server dan kode publik (bukan rahasia). Isinya juga sudah
ada di file lain. Menyimpannya di dua tempat membingungkan.
⭐ **Rekomendasi: hapus dari git** (nilainya tetap ada di `eas.json`).
Kelebihan: tidak ada data ganda. Kekurangan: tidak ada (aman).

### 11. Tambah alat untuk menguji aplikasi di HP tanpa build APK?
**Sederhana:** Sekarang ada pengaturan "development" di konfigurasi build, tapi **alat
pendukungnya belum ada**, jadi pengaturan itu tidak bisa dipakai. Ini tidak memengaruhi APK
untuk siswa.
⭐ **Rekomendasi: hapus pengaturan yang tidak berfungsi** daripada menambah alat baru.
Kelebihan: konfigurasi jujur, tidak ada yang gagal. Kekurangan: tidak bisa uji lewat jalur itu
(masih bisa uji via `expo start`).

### 12. Paket `expo-system-ui` dihapus?
**Sederhana:** Ada satu paket yang sepertinya tidak dipakai. Menghapusnya membuat APK sedikit
lebih kecil.
⭐ **Rekomendasi: cek dulu dengan alat resmi, baru hapus.** Risiko menghapus paket yang ternyata
dipakai: aplikasi bisa error saat dibuka. Saya tidak akan hapus tanpa verifikasi build.

### 13. Pemeriksaan kode otomatis diperketat?
**Sederhana:** Sekarang kode yang tidak terpakai bisa lolos tanpa peringatan. Kalau diperketat,
komputer akan menolak kode yang "nganggur" sejak awal.
⭐ **Rekomendasi: ya, aktifkan.** Kelebihan: kode tetap bersih ke depannya. Kekurangan: semua
workspace harus lolos (sudah saya bersihkan, jadi seharusnya aman).

### 14. Berita acara dibuka lewat cara yang lebih aman
**Sederhana:** Saat ini berita acara dibuka di jendela baru dengan cara yang (kalau nanti ada bug)
bisa disalahgunakan untuk menyisipkan kode jahat. Hari ini **aman** karena semua teks sudah
dibersihkan server.
⭐ **Rekomendasi: perbaiki cara membukanya** (pakai cara yang lebih terkunci).
Kelebihan: lebih tahan banting. Kekurangan: perlu uji ulang halaman berita acara.

### 15. Angka anggaran build di dokumen saling bertentangan (8 vs 14)
**Sederhana:** Dua bagian dokumen menyebut angka berbeda untuk jumlah build APK bulanan.
⭐ **Rekomendasi: samakan ke 15** (batas gratis EAS), dengan catatan roadmap butuh 8.
Kelebihan: dokumen konsisten. Kekurangan: tidak ada.

---

## 🔴 Yang benar-benar perlu keputusan Anda (ringkas)

Kalau Anda tidak mau membaca semuanya, cukup jawab 4 ini:

| No | Pertanyaan | Jawaban saya sarankan |
|---|---|---|
| 1 | Hapus kelas/jurusan yang masih berisi siswa: ditolak atau ikut terhapus? | **Ditolak** |
| 2 | HP siswa yang laporannya mencurigakan: blokir, atau tandai untuk guru periksa? | **Tandai, jangan blokir** |
| 3 | Berita acara perlu nomor halaman? | **Perlu** |
| 4 | Siswa terkunci 3x dicatat "terkunci" atau "waktu habis"? | **"Terkunci"** |

Sisanya (nomor 5–15) ikut rekomendasi saya kecuali Anda bilang lain.
