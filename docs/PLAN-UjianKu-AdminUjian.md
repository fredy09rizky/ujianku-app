> ## 📁 DOKUMEN ARSIP — JANGAN DIBACA PERTAMA
>
> **Sumber kebenaran harian: `README.md`, `AGENTS.md`, `PANDUAN-DEPLOY.md` (semuanya di root repo).**
>
> File ini adalah spesifikasi teknis lengkap versi asli. Isinya **sengaja tidak dihapus** karena masih
> jadi rujukan nomor bagian yang dipakai `AGENTS.md` (mis. "PLAN 12.2", "PLAN 14.2 #5").
> Baca hanya jika perlu detail teknis mendalam. Kalau ada perbedaan antara file ini dan
> `README.md`/`AGENTS.md`/`PANDUAN-DEPLOY.md`, yang baru (root) menang.

# PLAN & RANCANGAN TEKNIS: UjianKu (APK Android) + AdminUjian (Web Admin)

> Dokumen ini adalah blueprint lengkap untuk dibaca dan dieksekusi oleh AI coding agent (atau oleh kamu sendiri langkah demi langkah).
> Semua keputusan penting sudah dikunci di dokumen ini. Aturan wajib untuk AI eksekutor ada di **Bagian 14**.

| Meta | Nilai |
|---|---|
| Nama aplikasi (APK siswa) | **UjianKu** |
| Nama web admin | **AdminUjian** |
| Tanggal dokumen | 29 November 2026 |
| Versi dokumen | v1.0 |
| Platform target | Android 8.0+ (minSdk 24), APK sideload (bukan Play Store) |
| Server | Cloudflare Workers (Free tier) + D1 + KV (opsional) |
| Build APK | Expo EAS Build (Free tier, 15 build Android/bulan) |
| Desain referensi | Gaya Vercel (katalog awesome-design-md) + aksen biru |
| Bahasa UI | Indonesia (semua teks, label, popup, error) |
| Biaya operasional | Rp 0 (100% free tier) |

## Daftar Isi

1. Ringkasan Eksekutif dan Validasi Pilihan Stack
2. Keputusan Desain yang Terkunci
3. Arsitektur Sistem
4. Kuota Free Tier dan Estimasi Kapasitas
5. Model Data (Skema D1)
6. Spesifikasi API
7. Alur Aplikasi Siswa (UjianKu)
8. Skenario Gangguan: HP Mati/Lowbat, Internet Putus, Sinyal Lemah
9. Spesifikasi Keamanan APK
10. Spesifikasi Kriptografi (Pertukaran Link Ujian)
11. Spesifikasi Web Admin (AdminUjian)
12. Desain Visual, Logo, dan Branding
13. Stack dan Dependensi
14. Aturan Wajib untuk AI Eksekutor
15. Roadmap dan Milestone
16. Rencana Pengujian
17. Risiko dan Batasan (Jujur 100%)
18. Lampiran (Copywriting Popup, Format CSV, Berita Acara)

---

# 1. Ringkasan Eksekutif dan Validasi Pilihan Stack

## 1.1 Apakah pilihanmu sudah tepat? (Jawaban: YA, dengan 6 koreksi)

Kombinasi **Cloudflare Workers (free) + Expo EAS Build (free)** adalah pilihan yang tepat untuk kebutuhanmu:

- **Laptop lemah bukan masalah.** Expo EAS Build menjalankan kompilasi Android di cloud. Kamu hanya butuh editor teks + terminal. Flutter/Android Studio butuh RAM besar; Expo tidak (untuk build, karena build-nya di server Expo).
- **Cloudflare Workers free mampu.** Dengan desain yang benar (heartbeat 90 detik, monitor polling 15 detik, data agregat), satu sekolah bisa menjalankan 20-50 kelas-ujian per hari dalam batas 100.000 request/hari. Detail hitung ada di Bagian 4.
- **Reakt Native/Expo cocok untuk WebView + kontrol native.** Fitur anti-screenshot (FLAG_SECURE), deteksi emulator, dan deteksi split-screen butuh akses native ringan — Expo mendukung ini lewat library resmi + satu modul native lokal kecil (tanpa Android Studio, dibangun via EAS).

**Namun ada 6 hal dari idemu yang harus dikoreksi agar sesuai realita Android/Cloudflare:**

| # | Idemu awal | Realita | Koreksi di plan ini |
|---|---|---|---|
| 1 | Tombol di aplikasi untuk menyalakan/mematikan **paket data dan Wi-Fi** | Sejak Android 10 (API 29), aplikasi biasa **dilarang** men-toggle Wi-Fi (`WifiManager.setWifiEnabled` deprecated, selalu gagal); toggle paket data juga bukan API publik | Tombol jaringan **membuka Panel Internet bawaan sistem** (`Settings.Panel.ACTION_INTERNET_CONNECTIVITY`) berisi toggle Wi-Fi/data resmi milik Google yang siswa tinggal sentuh (Bagian 9.5) |
| 2 | "Lock screen total" seperti kiosk | Android **Lock Task Mode** butuh perangkat diprovisioning sebagai Device Owner (MDM) — tidak realistis untuk HP siswa | Kombinasi: fullscreen immersive + `FLAG_SECURE` + deteksi keluar aplikasi ( AppState) + konfirmasi keluar + hitungan 3x keluar paksa + (opsional) ajukan *screen pinning* bawaan Android (Bagian 9.6) |
| 3 | Link form terenkripsi 100% sampai ke form | Enkripsi ECDH hanya melindungi **jalur aplikasi ke server kamu**. WebView yang membuka Google/Microsoft Form tetap bicara HTTPS langsung ke server form | Terima batasan: pengawas paling jauh bisa melihat URL form di alat intercept dengan sertifikat user — mitigasi dengan **deteksi sertifikat user + blokir** (Bagian 9.7, 10.5) |
| 4 | Kuota EAS free "bebas build" | Free tier EAS = **15 build Android/bulan**, antrean prioritas rendah (bisa nunggu 90+ menit saat ramai) | Budget build per milestone dibuat eksplisit (Bagian 15) + iterasi UI via Expo Go/dev build, bukan rebuild APK |
| 5 | D1/KV free "longgar" | Sejak 1 Sept 2026 Cloudflare **menegakkan** limit harian D1 (query gagal sampai tengah malam UTC kalau lewat 100k tulisan/hari) | Heartbeat 90 dtk + event dibatch + monitor membaca agregat; kapasitas dihitung di Bagian 4 |
| 6 | Timer dihitung di HP siswa | HP bisa diubah jamnya, di-delay, atau mati | **Server adalah satu-satunya sumber waktu.** `ends_at` disimpan & dihitung di server; HP hanya menampilkan hitung mundur yang disinkronkan tiap request (Bagian 7.4) |

## 1.2 Jawaban singkat atas pertanyaan-pertanyaanmu

1. **"Apakah perlu auto-logout akun siswa kalau dipakai >1 perangkat?"** — Perlu, tapi bentuknya *device binding* + penolakan sesi ganda: satu akun siswa = satu perangkat aktif. Login dari perangkat kedua saat ujian sedang berjalan **ditolak** (bukan menggeser perangkat pertama, supaya tidak bisa dipakai mengusir siswa asli). Di luar masa ujian, login perangkat baru menggantikan sesi lama (auto-logout, tercatat di log). Akun admin: satu sesi aktif, login baru selalu memutus sesi lama. Detail: Bagian 6.4 dan 11.6.
2. **"Akun+token atau token saja?"** — Kamu sudah memilih **Akun + token unik per siswa per ujian** lewat jawaban kuesioner. Ini keputusan yang benar: jejak per orang jelas, token pribadi tidak bisa dipakai teman, dan kombinasi (akun bisa dicuri, token bisa disebar) jadi jauh lebih sulit dipakai bersama-sama.
3. **"Apakah server free kuat menangani banyak user?"** — Ya. 300 siswa serentak hanya menghasilkan ~3 request/detik rata-rata (heartbeat 90 dtk). Workers skala otomatis; D1 sanggup ratusan query/detik. Simulasi lengkap: Bagian 4.2.
4. **"HP siswa lowbat/mati tiba-tiba?"** — Waktu ujian **tetap berjalan** (server-based, seperti ujian kertas). Begitu HP menyala dan login lagi sebelum waktu habis, sesi lanjut dengan **sisa waktu server** (bukan diulang). Kejadian dicatat sebagai GANGGUAN, bukan keluar paksa, jadi tidak memakan jatah 3x. Jika menyala setelah waktu habis: status WAKTU_HABIS, keputusan ujian ulang ada di guru. Detail: Bagian 8.1.
5. **"Internet tiba-tiba putus / paket data habis?"** — Overlay offline + antrean event lokal + retry otomatis; toleransi 5 menit. Selama reconnect sebelum `ends_at`, siswa lanjut dengan sisa waktu server. Jawaban yang sudah terisi di form biasanya aman; untuk submit di detik akhir ada *grace submit offline* 120 detik (opsional, tercatat). Detail: Bagian 8.2-8.4.
6. **"Web admin harus enak dibuka dari HP/tab/laptop?"** — Ya, AdminUjian dirancang mobile-first responsive (layar 360 px s.d. desktop). Detail: Bagian 11.7.
7. **"Ada saran perubahan cara kerja?"** — Ada 12 saran perbaikan alur di **Bagian 2.4** — semuanya sudah diintegrasikan ke rancangan, bukan sekadar saran terpisah.

---

# 2. Keputusan Desain yang Terkunci

## 2.1 Tabel keputusan

| # | Keputusan | Nilai terpilih | Alasan singkat |
|---|---|---|---|
| D1 | Nama APK | UjianKu | Pilihan pemilik proyek |
| D2 | Nama web admin | AdminUjian | Pilihan pemilik proyek |
| D3 | Model akses siswa | Akun ujian (username+password+nama display) + **token ujian unik 6 karakter per siswa per ujian** + token cadangan 8 karakter | Jejak per orang paling kuat; token tunggal tidak bisa dipakai teman |
| D4 | Kebijakan keluar paksa | 3x keluar paksa → sesi TERKUNCI → wajib token cadangan dari admin; batas 1–3 di Pengaturan (bawaan 3) | Pilihan pemilik proyek; counter reset setelah lanjut dengan token cadangan |
| D5 | Sumber waktu ujian | **Server (D1 `ends_at`)**; HP hanya tampilan | Anti manipulasi jam HP; aman saat HP mati |
| D6 | Heartbeat | 90 detik ± jitter 10%, configurable 60-180 | Keseimbangan kuota vs deteksi gangguan (Bagian 4.2) |
| D7 | Monitor guru | Polling 15 detik, 1 request agregat per kelas-ujian | Hemat kuota; real-time cukup untuk pengawasan |
| D8 | Penyimpanan | **D1 sebagai sumber kebenaran**; KV hanya cache opsional (bukan wajib); tanpa Durable Objects | KV free hanya 1.000 tulisan/hari — tidak layak untuk log; D1 100.000 tulisan/hari |
| D9 | Kriptografi link ujian | ECDH P-256 (ephemeral) + AES-256-GCM + **tanda tangan Ed25519 atas kunci server** | Skema saran AI-mu benar arahnya; tanda tangan menutup celah MITM kunci; detail Bagian 10 |
| D10 | Distribusi APK | Manual via guru (file APK + kartu instruksi); tanpa Play Store | Pilihan pemilik proyek; APK ditandatangani keystore EAS |
| D11 | Desain UI | **Linear-inspired light product UI** + palet aksen biru (Vercel/Linear; lihat 12.1) | Pilihan pemilik proyek; konsisten antara APK dan web |
| D12 | Logo | Kunci + layar HP (flat, biru) | Pilihan pemilik proyek; spesifikasi di Bagian 12.5 |
| D13 | Bahasa UI | Indonesia untuk SEMUA teks | Konsistensi; kode/identifer program tetap Inggris |
| D14 | Kebijakan waktu habis | **Deadline = jadwal tutup ujian (`window_end`)**; tidak ada input durasi. Sisa waktu siswa = selisih waktu mulai dengan jadwal tutup; popup peringatan 60 dtk terakhir | Keputusan pemilik 7 Des 2026: adil untuk semua siswa, tidak ada siswa yang "kehabisan" karena mulai telat |
| D15 | Waktu tambahan | Admin memberi +1..3 menit per siswa (opsional, maksimal 1x per sesi, tercatat; boleh melewati jadwal tutup) | Sesuai spesifikasimu; juga dipakai untuk kasus khusus |
| D16 | Grace submit offline | 120 detik (configurable) setelah T-0 bila aplikasi memang offline, hanya untuk menyelesaikan submit yang sedang berjalan; status tercatat | Kejujuran ujian + kemanusiaan; detail Bagian 8.4 |
| D17 | Fitur wajib ekstra | Ekspor CSV, cetak kartu token (PDF via print browser), notifikasi merah realtime, mode offline | Pilihan pemilik proyek (semua 4 dipilih) |
| D18 | Selalu layar menyala | `expo-keep-awake` aktif selama sesi ujian | Mengurangi risiko HP mati/lockscreen di tengah ujian |
| D19 | Token otomatis | Token dibuat otomatis untuk semua siswa kelas ujian saat status DRAF→AKTIF; tombol "Buat token" tetap ada untuk siswa baru | Keputusan pemilik 7 Des 2026: pemilik tidak mungkin lupa, waktu ujian tidak terbuang |
| D20 | Akun guru | Role `ADMIN` (guru) dibatasi: hanya kelas yang ditugaskan pemilik; tanpa menu Pengaturan & Akun; ujian yang dikelola hanya buatannya | Keputusan pemilik 7 Des 2026: mencegah bentrok aksi antarguru |
| D21 | Akun pemilik | Tepat satu `OWNER`; tidak bisa diubah perannya/dihapus; ubah password sendiri wajib password lama lalu sesi berakhir | Keputusan pemilik 7 Des 2026 |
| D22 | Scan QR token | Kartu token cetak memuat QR berisi token 6 karakter; aplikasi siswa bisa memindai QR untuk mengisi token (kamera, `expo-camera`) | Keputusan pemilik 7 Des 2026: mempercepat input, kurangi salah ketik |
| D23 | Mode senyap v9 | Opsi A: minta izin "Jangan Ganggu" sekali di layar pemeriksaan; bila diberikan, panggilan/notifikasi senyap selama S6 dan dipulihkan setelahnya. Tombol volume fisik diblokir selama S6 | Keputusan pemilik (opsi A); best-effort bila izin ditolak |

## 2.2 Karakter token

| Jenis | Panjang | Alfabet | Ruang kombinatorik | Pakai |
|---|---|---|---|---|
| Token ujian | 6 karakter | 32 karakter tanpa ambigu: `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (tanpa 0,O,1,I) | 32^6 = 1.074.777.216 | 1x per siswa per ujian, memulai sesi |
| Token cadangan | 8 karakter | alfabet sama | 32^8 = 1.099.511.627.776 | 1x per penerbitan, melanjutkan sesi TERKUNCI |

- Token disimpan di server sebagai `HMAC-SHA256(token + PEPPER)` (bukan plaintext, bukan hash polos).
- Input di aplikasi: otomatis huruf kapital, monospace, 6 kotak terpisah.
- Percobaan claim gagal dibatasi: maksimum 5 kegagalan per IP per 10 menit (Bagian 6.5).

## 2.3 Status (state) sesi ujian

```
SIAP ──claim token──▶ BERJALAN ──┬── siswa konfirmasi selesai ──▶ SELESAI (mode MANUAL)
                                 ├── waktu habis di server ──────▶ WAKTU_HABIS (mode EXPIRED)
                                 ├── keluar paksa ke-3 ──────────▶ TERKUNCI ──token cadangan──▶ BERJALAN (counter reset)
                                 ├── deteksi submit form auto ──▶ SELESAI (mode AUTO)
                                 └── admin batal ────────────────▶ DIBATALKAN
BERJALAN ──heartbeat hilang > 3 siklus──▶ TERPUTUS ──heartbeat kembali (masih < ends_at)──▶ BERJALAN
                                        └─(tidak kembali sampai ends_at)─────────────────▶ WAKTU_HABIS
```

`finish_mode` yang dicatat: `MANUAL`, `AUTO`, `EXPIRED`, `LOCKED`, `ADMIN_CANCEL`.

## 2.4 12 saran perubahan cara kerja (sudah diintegrasikan)

1. **Waktu server, bukan HP** (D5) — satu koreksi terpenting untuk anti-cheat dan ketahanan lowbat.
2. **Pisahkan 3 jenis kejadian**: KELUAR PAKSA (intensi: home/back/split-screen) ≠ GANGGUAN (lowbat/crash, tak terdeteksi keluar) ≠ SINYAL PUTUS (offline). Hanya KELUAR PAKSA yang mengisi counter 3x. Tanpa ini, siswa yang HP-nya mati sendiri bisa sengaja tidak dihukum... atau justru dihukum tanpa salah — keduanya tidak adil.
3. **Pre-flight check sebelum masuk ujian** (Bagian 7.3): semua deteksi (emulator, sertifikat user, root, split-screen, baterai, jaringan) dijalankan di layar persiapan, BUKAN di tengah ujian. Ini mencegah drama "ditendang keluar di menit ke-20".
4. **Counter 3x di-reset setelah lanjut dengan token cadangan** — masih tercatat di log, tapi siswa diberi start bersih.
5. **Deteksi halaman konfirmasi form** (Google Forms menampilkan halaman "response has been recorded" — URL-nya berpola khas): aplikasi mencatat sinyal tambahan SELESAI-AUTO, tetap siswa yang menekan tombol "Selesai" secara eksplisit (Microsoft Forms tidak punya pola URL yang reliable, jadi sinyal auto hanya untuk Google Forms).
6. **Jangan pasang timer kedua di form** — aplikasi adalah satu-satunya sumber waktu. Panduan guru: Google Forms/Microsoft Forms TIDAK diatur limit waktu; jika guru tetap ingin limit di form, set 5 menit lebih panjang sebagai buffer. Ini menjawab keinginanmu "batas waktu form = batas waktu aplikasi supaya tidak bingung".
7. **Kartu token cetak per siswa** dengan QR code (Bagian 11.4) — distribusi 36 siswa selesai dalam hitungan menit, tidak mengetik satu-satu di papan.
8. **Berita acara otomatis per ujian** (Bagian 11.6) — cetak untuk arsip gurunyа: siapa mulai kapan, selesai kapan, siapa keluar paksa, siapa terkunci.
9. **Battery minimum untuk memulai** (default 20%, bisa dimatikan admin) + peringatan 25%/15%/8% + keep-awake — menekan kasus lowbat dari sumbernya.
10. **Grace submit offline 120 detik** (D16) — jawaban tidak hilang cuma karena sinyal mati di detik terakhir; kejadian tetap tercatat untuk audit guru.
11. **Kunci orientasi portrait + keep awake selama ujian** — mengurangi trigger keluar paksa yang tidak disengaja.
12. **Semua kejadian anomali hanya di-log, tidak langsung hukuman** (kecuali keluar paksa): screenshot attempt, clock tamper, CA terdeteksi sebelum claim → blokir di preflight, bukan tendangan di tengah ujian.

---

# 3. Arsitektur Sistem

## 3.1 Gambaran umum

```
+--------------------------------------------------------------+
|  HP SISWA (Android 8+)                                        |
|  APK "UjianKu" (Expo/React Native, dibangun via EAS Build)    |
|  - UI login/preflight/ujian (React Native)                    |
|  - WebView terkunci berisi Google/Microsoft Form              |
|  - Modul native kecil "ujianku-core" (Kotlin, lokal)          |
|  - Antrean offline (MMKV)                                     |
+---------------------|-----------------------------------------+
                      | HTTPS + Envelope ECDH P-256/Ed25519
                      v
+--------------------------------------------------------------+
|  CLOUDFLARE WORKER (satu Worker, Free tier)                   |
|  - Hono (API router)          - /app/*  (API siswa)           |
|  - /admin/* (API admin)       - Static assets = SPA AdminUjian|
|  - Kripto: WebCrypto ECDH/AES-GCM/Ed25519                     |
|  - Secret: MASTER_KEY, TOKEN_PEPPER, SESSION_SECRET,          |
|            SERVER_SIGN_KEY (Ed25519)                          |
+----------+------------------------+---------------------------+
           |                        |
           v                        v
+---------------------+   +----------------------------------+
|  D1 (SQLite)        |   |  KV (opsional, cache konfig)     |
|  Sumber kebenaran:  |   |  baca 100k/hari, tulis 1k/hari   |
|  akun, kelas,       |   |  TIDAK untuk log/sesi            |
|  ujian, token,      |   +----------------------------------+
|  sesi, event log    |
+---------------------+

Pengguna lain:
  GURU/ADMIN  ──browser HP/tab/laptop──▶  https://<worker-domain>/  (SPA AdminUjian)
```

## 3.2 Komponen

| Komponen | Teknologi | Peran |
|---|---|---|
| APK UjianKu | Expo SDK (React Native) + Expo Router | UI siswa, WebView form, kontrol keamanan native |
| Modul `ujianku-core` | Expo Module lokal (Kotlin) | Deteksi split-screen, deteksi emulator/root/CA user, cek tanda tangan APK, screen pinning (opsional), buka Panel Internet sistem |
| Worker API | Hono (TypeScript) di Cloudflare Workers | Semua endpoint `/app/*` dan `/admin/*`, kripto envelope, rate limit |
| AdminUjian SPA | Vite + React + Tailwind (static assets di Worker yang sama) | Dashboard guru: CRUD, monitor, ekspor |
| D1 | SQLite terkelola | 11 tabel (Bagian 5), satu database |
| KV | Workers KV | (Opsional) cache daftar ujian aktif; boleh dilewati di MVP |
| Secrets | Wrangler secrets | MASTER_KEY, TOKEN_PEPPER, SESSION_SECRET, SERVER_SIGN_PRIV |

Prinsip arsitektur:

1. **Satu Worker melayani semuanya** (API + web admin) — satu domain, satu deploy, CORS same-origin, tanpa biaya ekstra.
2. **Server-authoritative**: keputusan (mulai, habis waktu, kunci, valid token) hanya di server; HP hanya pelapor dan penampil.
3. **Semua anomali = event log** append-only; keputusan hukuman hanya: keluar paksa 3x, emulator/VM, dan (config) CA user/root.
4. **Tanpa WebSocket** (Durable Objects tidak dipakai): polling 15 dtk cukup dan jauh lebih hemat kuota free tier.

---

# 4. Kuota Free Tier dan Estimasi Kapasitas

## 4.1 Kuota resmi yang relevan (sumber: docs Cloudflare & Expo, per akhir 2026)

| Layanan | Limit Free | Catatan untuk proyek ini |
|---|---|---|
| Workers requests | **100.000/hari** (reset tengah malam UTC) | Termasuk semua request API + SPA assets |
| Workers CPU | 10 ms/request | Kripto WebCrypto & query D1 terhitung; desain request kecil |
| D1 rows read | **5 juta/hari** | Dipakai monitor + query berindeks |
| D1 rows written | **100.000/hari** | Dipakai heartbeat + event log; **ditegakkan sejak 1 Sep 2026** (query gagal sampai reset kalau lewat) |
| D1 storage | 5 GB total, 500 MB/database | Sangat longgar untuk log selama >90 hari dipurge |
| D1 queries/invocation | 50 | Batch event log dalam satu `batch()` |
| KV reads / writes | 100.000/hari / **1.000/hari** | KV hanya untuk baca cache; JANGAN tulis log ke KV |
| EAS Build (Android) | **15 build/bulan**, antrean prioritas rendah | Budget build di Bagian 15 |
| Expo Go / dev build | Expo Go gratis untuk iterasi UI awal; fitur native wajib pakai dev build | Modul `ujianku-core` tidak bisa di Expo Go |

## 4.2 Simulasi beban (kelas 36 siswa, jendela ujian 45 menit)

> Sejak 7 Des 2026 tidak ada input durasi: satu ujian punya **jendela buka–tutup**, dan sisa waktu
> siswa = selisih waktu mulai dengan `window_end`. Angka 45 menit di bawah adalah asumsi jendela
> ujian yang dipakai untuk estimasi kuota, bukan durasi per siswa.

Model perhitungan per kelas-ujian (satu kelas satu ujian):
- Request/siswa = login 1 + claim 1 + heartbeat `45 menit / HB` + selesai 1 + flush log 2
- Monitor guru = 1 request tiap 15 detik selama 45 menit = 180 request (data agregat 1 request)
- D1 tulis/siswa = login 1 + claim 4 + heartbeat (per beat) + selesai 2 + event rata-rata 3

| Heartbeat | Req/siswa | Req/kelas-ujian | Tulis D1/kelas-ujian | Baca D1/kelas-ujian | **Maks kelas-ujian/hari** |
|---|---|---|---|---|---|
| 60 dtk | 50 | 1.980 | 1.980 | 6.660 | ~50 |
| **90 dtk (default)** | **35** | **1.440** | **1.440** | **6.660** | **~69** |
| 120 dtk | 28 | 1.188 | 1.188 | 6.660 | ~84 |

Skenario nyata dengan HB=90 dtk:

| Skenario sekolah | Req/hari | % kuota 100k | Tulis/hari | % kuota 100k | Baca/hari | % kuota 5M |
|---|---|---|---|---|---|---|
| 10 kelas-ujian/hari (sekolah kecil) | 14.400 | 14% | 14.400 | 14% | 66.600 | 1,3% |
| 20 kelas-ujian/hari (normal) | 28.800 | 29% | 28.800 | 29% | 133.200 | 2,7% |
| 30 kelas-ujian/hari (padat) | 43.200 | 43% | 43.200 | 43% | 199.800 | 4,0% |
| 50 kelas-ujian/hari (ekstrem) | 72.000 | 72% | 72.000 | 72% | 333.000 | 6,7% |

Puncak konkurensi: 300 siswa serentak, HB=90 dtk dengan jitter 10%:
- Heartbeat rata-rata ~3,3 request/detik; burst claim (300 siswa dalam 2 menit) ~2,5 request/detik.
- D1 tulis rata-rata ~3,3 baris/detik (D1 mampu ratusan/detik untuk query 1 ms). Aman.
- CPU/request jauh di bawah 10 ms (1-4 query D1 + 1 operasi HMAC).

**Kesimpulan: untuk 1 sekolah (bahkan 2 sekolah berbagi akun Cloudflare), free tier aman dengan margin besar.** Kalau suatu hari melewati 100 kelas-ujian/hari, upgrade pertama yang paling murah adalah Workers Paid (USD 5/bulan), tapi itu kebutuhan jauh di masa depan.

## 4.3 Penghemat kuota yang wajib diterapkan AI eksekutor

1. Heartbeat 90 dtk + jitter ±10% (hindari lonceng serentak).
2. Event log dikirim **dibatch** lewat heartbeat / flush (bukan 1 event = 1 request).
3. Monitor guru: 1 endpoint agregat per polling (bukan N endpoint), dan hanya berjalan saat halaman monitor terbuka.
4. Ekspor CSV dihitung on-demand, bukan berkala.
5. Cache header untuk static assets SPA (Cloudflare otomatis; set `Cache-Control`).

---

# 5. Model Data (Skema D1)

Semua waktu disimpan **UTC (ISO-8601)** dan dikonversi ke WIB hanya saat ditampilkan. Semua tabel ber-index pada kolom yang dipakai query monitor. Migrasi via `wrangler d1 migrations`.

```sql
-- Jurusan & kelas (mendukung SMA/SMK; SMK wajib punya jurusan)
CREATE TABLE jurusan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kode TEXT NOT NULL UNIQUE,          -- contoh: RPL, TKJ, AKL, MIPA
  nama TEXT NOT NULL,                 -- contoh: Rekayasa Perangkat Lunak
  created_at TEXT NOT NULL
);

CREATE TABLE kelas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jurusan_id INTEGER NOT NULL REFERENCES jurusan(id),
  tingkat INTEGER NOT NULL,           -- 10, 11, 12
  nama TEXT NOT NULL,                 -- contoh: XI RPL 1
  created_at TEXT NOT NULL,
  UNIQUE(jurusan_id, tingkat, nama)
);

-- Akun ujian siswa
CREATE TABLE siswa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,              -- PBKDF2-SHA256 30k iterasi + salt per user
  nama_display TEXT NOT NULL,         -- nama untuk tampil di aplikasi & laporan
  kelas_id INTEGER NOT NULL REFERENCES kelas(id),
  status TEXT NOT NULL DEFAULT 'AKTIF',   -- AKTIF | NONAKTIF
  last_device_fp TEXT,                -- fingerprint perangkat terakhir yang login
  active_session_id TEXT,             -- sesi login aktif (HMAC session id)
  created_at TEXT NOT NULL
);

-- Akun admin/guru (multi akun, satu sesi aktif per admin)
CREATE TABLE admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,
  nama_display TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ADMIN', -- OWNER | ADMIN (tepat satu OWNER)
  status TEXT NOT NULL DEFAULT 'AKTIF', -- AKTIF | NONAKTIF (nonaktif = tidak bisa login)
  active_session_id TEXT,             -- login baru memutus sesi lama (auto logout)
  created_at TEXT NOT NULL
);

-- Penugasan kelas untuk akun guru (ADMIN); pemilik tidak dibatasi kelas
CREATE TABLE admin_kelas (
  admin_id INTEGER NOT NULL REFERENCES admin(id),
  kelas_id INTEGER NOT NULL REFERENCES kelas(id),
  PRIMARY KEY (admin_id, kelas_id)
);

-- Ujian
CREATE TABLE ujian (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  judul TEXT NOT NULL,                -- contoh: Ujian Harian 3 - Trigonometri
  mapel TEXT NOT NULL,
  kelas_ids TEXT NOT NULL,            -- JSON array [1,4,7] kelas yang ditugaskan
  link_ciphertext TEXT NOT NULL,      -- link form, AES-256-GCM dgn DEK per ujian
  link_wrapped_dek TEXT NOT NULL,     -- DEK di-wrap MASTER_KEY (AES-256-GCM)
  link_iv TEXT NOT NULL,
  link_tag TEXT NOT NULL,
  window_start TEXT NOT NULL,         -- jadwal buka (UTC)
  window_end TEXT NOT NULL,           -- jadwal tutup keras = deadline SEMUA siswa (UTC)
  status TEXT NOT NULL DEFAULT 'DRAF',-- DRAF | AKTIF | SELESAI | DIBATALKAN
  created_by INTEGER NOT NULL REFERENCES admin(id),
  created_at TEXT NOT NULL
);

-- Token ujian (1 per siswa per ujian) & token cadangan
CREATE TABLE token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ujian_id INTEGER NOT NULL REFERENCES ujian(id),
  siswa_id INTEGER NOT NULL REFERENCES siswa(id),
  token_hmac TEXT NOT NULL UNIQUE,    -- HMAC-SHA256(token + TOKEN_PEPPER)
  used_at TEXT,                       -- diisi saat claim sukses (1x)
  created_at TEXT NOT NULL
);
CREATE INDEX idx_token_ujian ON token(ujian_id);

CREATE TABLE token_cadangan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesi_id INTEGER NOT NULL REFERENCES sesi_ujian(id),
  token_hmac TEXT NOT NULL UNIQUE,
  issued_by INTEGER NOT NULL REFERENCES admin(id),
  used_at TEXT,
  created_at TEXT NOT NULL
);

-- Sesi ujian (inti pemantauan)
CREATE TABLE sesi_ujian (
  id TEXT PRIMARY KEY,                -- ULID/UUID v4
  token_id INTEGER NOT NULL REFERENCES token(id),
  siswa_id INTEGER NOT NULL REFERENCES siswa(id),
  ujian_id INTEGER NOT NULL REFERENCES ujian(id),
  device_fp TEXT NOT NULL,            -- hash fingerprint perangkat
  started_at TEXT NOT NULL,           -- server time saat claim sukses
  ends_at TEXT NOT NULL,              -- deadline server: window_end ujian (+ extra_time)
  status TEXT NOT NULL DEFAULT 'BERJALAN', -- BERJALAN|TERPUTUS|TERKUNCI|SELESAI|WAKTU_HABIS|DIBATALKAN
  exit_forced_count INTEGER NOT NULL DEFAULT 0,
  extra_time_sec INTEGER NOT NULL DEFAULT 0,   -- waktu tambahan yang diberikan admin
  last_beat_at TEXT,
  finished_at TEXT,
  finish_mode TEXT,                   -- MANUAL|AUTO|EXPIRED|LOCKED|ADMIN_CANCEL
  submitted_detected INTEGER NOT NULL DEFAULT 0, -- 1 jika halaman konfirmasi form terdeteksi
  created_at TEXT NOT NULL
);
CREATE INDEX idx_sesi_ujian ON sesi_ujian(ujian_id);
CREATE INDEX idx_sesi_status ON sesi_ujian(status);

-- Event log append-only (berita acara & audit)
CREATE TABLE event_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesi_id TEXT,                       -- NULL untuk event level akun/admin
  siswa_id INTEGER,
  ujian_id INTEGER,
  ts TEXT NOT NULL,                   -- server time (UTC)
  type TEXT NOT NULL,                 -- lihat daftar event di 5.2
  detail TEXT,                        -- JSON kecil, tanpa data sensitif
  client_event_id TEXT                -- id idempotensi dari klien (nullable)
);
CREATE INDEX idx_event_sesi ON event_log(sesi_id);
CREATE INDEX idx_event_ujian_ts ON event_log(ujian_id, ts);
-- Migrasi 0005 menambah unique parsial (sesi_id, client_event_id) agar flush ulang tidak menggandakan event.

-- Percobaan login/claim gagal (rate limit tahan-lama)
CREATE TABLE attempt_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,              -- HMAC dari IP (jangan simpan IP mentah)
  username_or_token_hint TEXT,        -- hint, tanpa nilai asli
  kind TEXT NOT NULL,                 -- LOGIN|CLAIM
  ts TEXT NOT NULL
);
CREATE INDEX idx_attempt_ip_ts ON attempt_log(ip_hash, ts);

-- Pengaturan runtime (feature flags, tanpa redeploy)
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL                 -- JSON
);
-- Nilai awal settings (diterapkan sebagai DEFAULT_SETTINGS di kode;
-- database yang baru dimigrasi boleh belum punya semua baris):
-- heartbeat_sec = 90 | offline_tolerance_sec = 300 | grace_submit_sec = 120
-- max_exit_forced = 3 | device_check_mode = "SEIMBANG" (Longgar/Seimbang/Ketat)
-- min_battery_to_start = 20 | max_backup_token_per_sesi = 3
-- Jika sebuah baris tidak ada, `loadSettings` memakai nilai bawaan yang sama.
```

## 5.1 Prinsip penyimpanan

- **Tidak ada plaintext sensitif di DB**: link form terenkripsi AES-256-GCM; token disimpan HMAC; password PBKDF2; IP di-hash.
- **Event log append-only**: tidak ada UPDATE/DELETE dari aplikasi; purge > 90 hari via cron trigger mingguan (Workers Cron, 1 trigger, hemat kuota).
- **KV opsional**: hanya cache baca `ujian AKTIF` (read-heavy). Kalau ingin sederhana, MVP boleh skip KV sepenuhnya.

## 5.2 Daftar nilai `event_log.type`

`LOGIN_SISWA`, `LOGIN_GANTI_PERANGKAT`, `LOGIN_DITOLAK_SESI_AKTIF`, `CLAIM_SUCCESS`, `CLAIM_GAGAL`, `EXIT_FORCED`, `RETURN_KE_APLIKASI`, `MULTI_WINDOW`, `SCREENSHOT_ATTEMPT`, `EMULATOR_BLOKIR`, `ROOT_BLOKIR`, `USER_CA_BLOKIR`, `CLOCK_TAMPER`, `OFFLINE_MULAI`, `OFFLINE_SELESAI`, `GRACE_SUBMIT_OFFLINE`, `KIOSK_PINNED`, `KIOSK_NOT_SUPPORTED`, `KIOSK_EXIT_ATTEMPT`, `EXTRA_TIME_DIBERIKAN`, `BACKUP_DITERBITKAN`, `BACKUP_DIGUNAKAN`, `SELESAI_MANUAL`, `SELESAI_AUTO`, `WAKTU_HABIS`, `TERKUNCI`, `ADMIN_CANCEL`, `HEARTBEAT_MISS` - plus `SIGNATURE_BLOKIR`, `ADMIN_ACTION`, `PREFLIGHT_TAK_LENGKAP`, dan `PERANGKAT_MENCURIGAKAN` (ditambahkan saat implementasi; daftar otoritatif: `packages/shared/src/events.ts`). Sejak APK v7, detail `MULTI_WINDOW` memuat `via: "SPLIT" | "FLOATING"` dan `duration_ms`; `via:"SPLIT"` berarti server langsung mengunci sesi. Sejak APK v11, event blokir perangkat memuat detail `{skor, flags}` dan event `PERANGKAT_MENCURIGAKAN` dicatat saat perangkat hanya dicurigai (bukan diblokir).

Tabel `admin` (akun pemilik/guru) memiliki `role` (`OWNER`/`ADMIN`), `status` (`AKTIF`/`NONAKTIF`), dan tabel `admin_kelas` untuk penugasan kelas guru. Hanya boleh ada satu baris `OWNER` (dijaga indeks unik parsial). Migrasi `0007` menghapus kolom `ujian.durasi_menit`; migrasi ini **wajib dijalankan pada database yang tabel business-nya sudah kosong** (lihat PANDUAN-DEPLOY §5.5a).

---

# 6. Spesifikasi API

## 6.1 Konvensi umum

- Base URL: domain Worker, contoh `https://ujianku.<subdomain>.workers.dev` (ganti dengan domain sendiri bila ada).
- Semua request/response JSON. Setiap response membungkus:

```json
{ "ok": true, "data": { ... }, "server_time": "2026-11-29T02:15:30Z" }
{ "ok": false, "error": { "code": "TOKEN_SUDAH_DIPAKAI", "message": "Token sudah pernah digunakan." }, "server_time": "..." }
```

- `server_time` WAJIB ada di setiap response — dipakai aplikasi untuk sinkronisasi hitung mundur.
- Kode error standar: `VALIDASI_GAGAL`, `LOGIN_GAGAL`, `SESI_KEDALUARSA` (401 → aplikasi auto-logout), `SESI_DIPAKAI_PERANGKAT_LAIN`, `PASSWORD_LAMA_SALAH` (403, ubah password sendiri), `TOKEN_SALAH`, `TOKEN_SUDAH_DIPAKAI`, `DI_LUAR_JADWAL`, `SESIBERJALAN_DI_PERANGKAT_LAIN`, `TERKUNCI`, `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` (409, claim tanpa preflight yang masih berlaku), `EMULATOR_DITOLAK`, `CA_USER_DITOLAK`, `ROOT_DITOLAK`, `RATE_LIMIT` (429), `KUOTA_HARIAN` (503, saat D1 limit kena), `AKUN_SEDANG_UJIAN` (409, akun siswa dilindungi selama ujian), `INTERNAL` (500, kesalahan tak terduga - lihat DECISIONS.md). `EMULATOR_DITOLAK`/`CA_USER_DITOLAK`/`ROOT_DITOLAK` dicadangkan untuk klien/versi lama: preflight v1 membalas daftar `blokir[]`, bukan kode error ini.
- Autentikasi: header `Authorization: Bearer <session-token>` (HMAC-signed, memuat `uid`, `sid`, `role`, `exp`).
- Device fingerprint: hash dari (model + androidId + build fingerprint) — dibuat di aplikasi, diverifikasi server saat claim.

## 6.2 Endpoint siswa (`/app/*`)

| # | Method & Path | Fungsi | Catatan penting |
|---|---|---|---|
| A1 | `POST /app/login` | Login akun ujian `{username, password, device_fp}` | Return: profil siswa, daftar ujian yang ditugaskan ke kelasnya (tanpa link), status sesi berjalan bila ada. Jika sesi ujian aktif di perangkat lain → `SESIBERJALAN_DI_PERANGKAT_LAIN` (ditolak, tidak menggeser). Di luar ujian: login baru mengganti `active_session_id` (auto-logout perangkat lama, event `LOGIN_GANTI_PERANGKAT`) |
| A2 | `POST /app/preflight` | Kirim hasil cek perangkat `{emulator, root, user_ca, multi_window, signature_valid, battery, clock_offset, signals, accel?}` | **`signals` WAJIB** (APK v11+). Server menghitung skor risiko per keluarga sinyal dengan plafon + korelasi, lalu `ALLOW` / `ALLOW_FLAGGED` / `BLOCK`. Bukti kuat memblokir; kejanggalan kecil hanya memberi peringatan + event `PERANGKAT_MENCURIGAKAN`. Request tanpa `signals` (APK lama) ditolak `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` (409) dengan pesan meminta APK resmi terbaru. Dipanggil sebelum claim |
| A3 | `POST /app/exam/claim` | Tukar token ujian → mulai sesi. Body: `{token, client_ecdh_pub, device_fp}` | Validasi: token valid & milik siswa & belum dipakai & ujian AKTIF & di dalam window. Claim ditolak `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` bila belum ada pemeriksaan perangkat yang masih berlaku (N1). **Satu siswa hanya boleh punya satu sesi ujian aktif**: claim ditolak `SESIBERJALAN_DI_PERANGKAT_LAIN` (409, pesan "masih punya ujian lain yang sedang berjalan") bila ada sesi `BERJALAN/TERPUTUS/TERKUNCI` di ujian lain (diputuskan pemilik 9 Des 2026). Buat sesi, **`ends_at = window_end`** (deadline sama untuk seluruh kelas; sisa waktu alami per siswa yang mulai terlambat); ekstra waktu ditambahkan lewat B12 dan boleh melewati `window_end`. Enkripsi link (Bagian 10). Return: `{sesi_id, ujian meta (window_start/window_end), ends_at, server_ecdh_pub, server_sig, ciphertext, iv, tag}` — **tanpa link plaintext** |
| A4 | `POST /app/heartbeat` | Body: `{sesi_id, events[], client_time}` | Server: update `last_beat_at`, simpan events (batch), deteksi `CLOCK_TAMPER` bila offset > 90 dtk, kembalikan `{ends_at, status, extra_time_sec}`. Jika status jadi TERKUNCI/WAKTU_HABIS di server → aplikasi mengeksekusi |
| A5 | `POST /app/event` | Flush antrean offline `{sesi_id, events[]}` | Dipakai saat reconnect; isi sama dengan heartbeat events |
| A6 | `POST /app/exam/finish` | `{sesi_id, mode: MANUAL | AUTO, submitted_detected}` | Set status SELESAI, `finished_at`. Setelah ini sesi tidak bisa dibuka lagi |
| A7 | `POST /app/exam/unlock` | `{backup_token, device_fp}` | Valid token cadangan → status TERKUNCI→BERJALAN, counter keluar paksa reset, `ends_at` TIDAK berubah (waktu tetap server). Event `BACKUP_DIGUNAKAN` |
| A8 | `GET /app/profile` | Ringkasan profil + riwayat sesi ringkas | Untuk layar "Riwayat" |
| A9 | `POST /app/exam/resume` | `{sesi_id, client_ecdh_pub, device_fp}` | Kirim ulang envelope terenkripsi untuk melanjutkan sesi setelah HP mati/restart (link tidak pernah disimpan di HP). Lihat DECISIONS.md |

## 6.3 Endpoint admin (`/admin/*`, semua butuh sesi admin)

Semua endpoint admin wajib sesi; **guru (`ADMIN`) dibatasi kelas yang ditugaskan** (data siswa/kelas/ujian di luar penugasan ditolak 403) dan **tidak boleh** membuka `GET/PUT /admin/settings`, `GET/POST/PATCH/DELETE /admin/admins`. Guru **melihat, memantau, mencetak token, memberi token cadangan/ekstra waktu, dan mengunduh laporan** untuk ujian yang menargetkan kelasnya — termasuk ujian buatan pemilik — tetapi **mengubah/mengaktifkan/membatalkan/menghapus** ujian hanya boleh oleh pembuat ujian atau pemilik. Pemilik (`OWNER`) tidak dibatasi.

| # | Method & Path | Fungsi |
|---|---|---|
| B1 | `POST /admin/login` | `{username, password}` → sesi admin baru; sesi lama otomatis diputus; akun NONAKTIF ditolak |
| B2 | `POST /admin/logout` | Hapus sesi |
| B2a | `POST /admin/me/password` | `{password_lama, password_baru}` → ubah password sendiri (pemilik & guru); password lama wajib cocok; sesi langsung berakhir |
| B3 | `GET/POST/PATCH/DELETE /admin/jurusan`, `/admin/kelas` | CRUD struktur kelas+jurusan. Guru hanya bisa **melihat** kelas yang ditugaskan; CRUD master data khusus pemilik |
| B4 | `GET/POST/PATCH/DELETE /admin/siswa` | CRUD akun ujian; `POST /admin/siswa/import` (CSV, Bagian 18.2). Guru hanya siswa di kelasnya. Selama siswa punya sesi ujian aktif, hapus/nonaktifkan/reset password/ubah nama ditolak `AKUN_SEDANG_UJIAN` |
| B5 | `POST /admin/ujian` | Buat ujian: `{judul, mapel, kelas_ids, link_form, window_start, window_end}` — **tanpa `durasi_menit`**; link langsung dienkripsi di server |
| B6 | `PATCH /admin/ujian/{id}` | Edit (kecuali setelah ada sesi berjalan: hanya window yang boleh berubah). Perubahan status DRAF→AKTIF **membuat token otomatis** untuk semua siswa di kelas ujian |
| B7 | `POST /admin/ujian/{id}/tokens/generate` | `{count?}` — buat token untuk siswa kelas yang belum punya token (untuk siswa baru setelah aktivasi) |
| B8 | `GET /admin/ujian/{id}/tokens` | Daftar token (status: BELUM/TERPAKAI) untuk halaman cetak |
| B9 | `GET /admin/monitor?ujian_id={id}` | **1 request agregat**: daftar siswa ditugaskan + status sesi, sisa waktu, counter keluar paksa, jumlah token cadangan terpakai, flag merah |
| B10 | `GET /admin/events?ujian_id={id}&since={ts}` | Event baru sejak `since` (untuk notifikasi merah realtime) |
| B11 | `POST /admin/backup-token` | `{sesi_id}` → terbitkan token cadangan (maks 1–3/sesi per settings, bawaan 3), event `BACKUP_DITERBITKAN` |
| B12 | `POST /admin/extra-time` | `{sesi_id, menit: 1..3}` → perpanjang `ends_at`, event `EXTRA_TIME_DIBERIKAN` |
| B13 | `GET /admin/export/aktivitas?ujian_id={id}` | CSV log aktivitas (BOM UTF-8, kompatibel Excel) |
| B14 | `GET /admin/export/rekap?ujian_id={id}` | CSV rekap siswa: mulai, selesai, durasi efektif, counter, token cadangan terpakai, flag |
| B15 | `GET /admin/ujian/{id}/berita-acara` | HTML print-friendly berita acara (Bagian 18.3) |
| B16 | `GET/PUT /admin/settings` | Ubah feature flags (heartbeat, tolerance, dll.). **Khusus pemilik** |
| B17 | `GET /admin/me` | Profil admin yang sedang login + `kelas_ids`/`kelas_nama` (SPA memakai ini untuk gating menu) |
| B18 | `GET /admin/dashboard` | Kartu ringkas W2 (ruang lingkup guru: ujian buatannya + ujian untuk kelas yang ditugaskan) |
| B19 | `GET/POST/PATCH/DELETE /admin/admins` | Kelola akun guru — khusus OWNER; role akun baru selalu `ADMIN`; akun pemilik tidak bisa diubah/dihapus dari sini. Reset password & nonaktifkan langsung memutus sesi guru |
| B20 | `GET /admin/ujian` | Daftar ujian (guru: ujian buatannya + ujian yang menargetkan kelas yang ditugaskan) |
| B21 | `GET /admin/ujian/{id}` | Detail satu ujian |
| B22 | `DELETE /admin/ujian/{id}` | Hapus ujian yang belum punya sesi |

**Catatan:** B9 menerima `cursor` (keyset pagination `ts|id`) selain `since`; B10 menerima filter opsional `siswa_id`, `type`, `limit`, `order`. Daftar rute otoritatif tetap router `worker/src/routes/admin/*`; tambahan kontrak dicatat di `DECISIONS.md`.

## 6.4 Model sesi login (auto-logout multi perangkat)

- Session token = HMAC-SHA256(SESSION_SECRET) atas `{uid, sid, role, exp}`; `sid` unik per login.
- Admin: `admin.active_session_id` menyimpan `sid` terakhir. Login B1 baru menimpanya → perangkat lama mendapat 401 pada request berikutnya → SPA otomatis ke layar login dengan pesan "Akunmu dipakai di perangkat lain".
- Akun guru juga satu sesi per akun. Reset password atau penonaktifan oleh pemilik langsung memutus sesi guru (`active_session_id = NULL`), dan akun NONAKTIF tidak bisa login.
- Pemilik yang mengubah password sendiri wajib memasukkan password lama; sesi langsung berakhir setelah berhasil.
- Siswa: prinsip sama, TAPI saat ada sesi ujian BERJALAN: login perangkat kedua **ditolak** dengan `SESIBERJALAN_DI_PERANGKAT_LAIN` (melindungi siswa asli; penyusup tidak bisa mengusir). Di luar ujian, login perangkat baru menimpa sesi lama (auto-logout) + event `LOGIN_GANTI_PERANGKAT`. Reset password/nonaktifkan siswa memutus sesinya, kecuali saat siswa sedang dalam sesi ujian aktif (aksi itu ditolak `AKUN_SEDANG_UJIAN`).
- Tidak ada refresh token; `exp` = 12 jam (admin) / 8 jam (siswa); cukup untuk satu hari ujian.

## 6.5 Rate limit

- Sumber 1 (tahan-lama): tabel `attempt_log` — 5 kegagalan LOGIN/CLAIM per `ip_hash` per 10 menit → `RATE_LIMIT`.
- Sumber 2 (cepat, best-effort): Map in-memory per isolate untuk burst.
- IP disimpan sebagai HMAC, bukan IP mentah (privasi).

---

# 7. Alur Aplikasi Siswa (UjianKu)

## 7.1 Peta layar

| Layar | Isi |
|---|---|
| S1 Splash | Logo UjianKu + "Ujian harian yang aman dan terkendali" + cek versi |
| S2 Login | Username + password + tombol Masuk; pesan error jelas |
| S3 Beranda | Kartu profil (nama, kelas+jurusan), daftar ujian kelasnya (judul, mapel, jadwal, status), tombol "Masukkan Token Ujian", layar Riwayat |
| S4 Input Token | 6 kotak monospace auto-kapital + info ujian terkait + tombol Mulai |
| S5 Pre-flight Check | Daftar cek + hasil otomatis (7.3); tombol "Saya Siap" hanya aktif jika lolos semua |
| S6 Ujian | WebView + **Panel Ujian** (7.4); portrait lock; keep-awake; FLAG_SECURE |
| S7 Terkunci | "Kamu telah keluar paksa 3x" + input token cadangan + info minta bantuan pengawas |
| S8 Selesai / Waktu Habis | Ringkasan (mulai, selesai, mode selesai, apakah form terdeteksi terkirim) |
| S9 Overlay Offline | (bukan layar) — overlay penuh saat sinyal hilang (7.6) |

## 7.2 Alur utama (happy path)

1. S2 login → 2. S3 pilih ujian → 3. S4 input token pribadi (dari kartu token cetak) → 4. S5 pre-flight → 5. claim (A3): server membuat sesi, `ends_at` terkunci → 6. S6 WebView memuat link hasil dekripsi di memori → 7. siswa mengerjakan; heartbeat 90 dtk menyinkronkan sisa waktu → 8. popup peringatan di 60 dtk terakhir → 9. siswa submit di form → 10. (opsional) sinyal AUTO terdeteksi → 11. siswa tekan "Selesai" → popup konfirmasi dini → 12. finish (A6) → S8.

## 7.3 Pre-flight check (S5) — semua deteksi SEBELUM ujian

| Cek | Sumber | Hasil gagal |
|---|---|---|
| Bukan emulator/VM (AVD, BlueStacks, Nox, LDPlayer, MEmu, Genymotion) | Sinyal `ujianku-core` v11: ABI/native-bridge, `first_api_level`, koherensi `Build.FINGERPRINT`, keyword Build, artefak qemu, telepon, sensor, GL, nilai accelerometer | Skor risiko ≥ ambang + ≥2 keluarga, atau bukti kuat (mis. ABI x86 pada APK ARM-only) → BLOKIR + `EMULATOR_BLOKIR` `{skor, flags}` |
| Bukan virtual Android di atas Android (VMOS Pro, VPhoneOS, Virtual Master) | Sinyal v11: paket VM terpasang (via `<queries>`), kombinasi root/Xposed bawaan VM, path sandbox, kernel vs versi Android yang diklaim | BLOKIR bila kombinasi keluarga VM kuat; jika hanya 1 sinyal → `PERANGKAT_MENCURIGAKAN` |
| Bukan app cloner/container (Parallel Space, VirtualXposed, Island/Shelter) | Sinyal v11: paket cloner, `sourceDir`/`filesDir` di luar `/data/app`/`/data/user`, `userId != 0`, hash sertifikat | BLOKIR bila paket cloner + path/userId mendukung; path sendirian hanya skor (bisa disimulasikan VirtualApp modern) |
| Bukan perangkat rooted / hook aktif (Magisk, LSPosed, LSPatch) | Path `su` (tri-state), paket root/hook, `test-keys`, `XposedBridge`, scan `/proc/self/maps`, hash sertifikat APK | Mode Seimbang/Ketat: BLOKIR bila bukti kuat (su/paket root terlihat, Xposed, atau APK di-repack). Mode Longgar: hanya peringatan. Magisk DenyList/rename bisa lolos — dicatat sebagai batasan, bukan klaim 100% |
| Tanpa sertifikat CA user (HttpCanary/Reqable/Charles) | `ujianku-core`: enumerasi KeyStore `AndroidCAStore` alias berprefix `user:` | Mode Seimbang/Ketat: BLOKIR + event `USER_CA_BLOKIR`; mode Longgar: peringatan |
| Tidak ada aplikasi aksesibilitas/auto-clicker mencurigakan | Sinyal v11: daftar service aksesibilitas aktif (hanya id/nama paket) | Tidak memblokir; skor kecil + `PERANGKAT_MENCURIGAKAN`. TalkBack/switch access di-allowlist |
| APK tanda tangan asli | `ujianku-core`: hash signature (`signingCertificateHistory` + fallback) vs nilai tertanam | BLOKIR keras + event `SIGNATURE_BLOKIR` |
| Tidak di split-screen/multi-window | `ujianku-core`: `isInMultiWindowMode` + `hasWindowFocus` | BLOKIR sampai kembali single-window; pass preflight dipakai sekali dan terikat perangkat |
| Baterai cukup | `expo-battery` | Peringatan keras < 20% (config), blokir < 10% |
| Jaringan siap | `@react-native-community/netinfo` | Peringatan (boleh lanjut, overlay offline standby) |
| Jam perangkat masuk akal | offset vs `server_time` > 90 dtk | Peringatan + event `CLOCK_TAMPER` |

Mode pemeriksaan (`device_check_mode`) disimpan di `settings` dan hanya bisa diubah OWNER di halaman Pengaturan: **Longgar / Seimbang (bawaan) / Ketat**. Bobot dan ambang skor **hanya ada di server**, tidak pernah di APK, sehingga bisa disesuaikan tanpa rilis APK. **Sejak 9 Des 2026 server mewajibkan `signals`**: APK lama yang tidak mengirim sinyal mentah ditolak `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` (409) dengan pesan agar siswa memakai APK resmi terbaru; semua pengujian wajib memakai APK terbaru.

Hasil preflight dikirim ke server (A2) SEBELUM claim — audit tertulis, bukan klaim verbal. Batasan jujur: laporan sinyal berasal dari klien (tanpa attestation), sehingga klien yang dimodifikasi bisa berbohong; keputusan server + audit + konsistensi sinyal dan pengawasan guru tetap lapisan utama.

## 7.4 Panel Ujian (chrome aplikasi di S6)

Top bar (tetap terlihat, tinggi ~48dp, tidak bisa disembunyikan):
- **Timer hitung mundur** (mm:ss, dari `ends_at` server; warna kuning < 5 menit, merah < 1 menit).
- **Indikator baterai** (persen + ikon; merah < 15%).
- **Indikator jaringan** (Wi-Fi/seluler/offline dari NetInfo).

Bottom bar (3 tombol + tombol Selesai):
- **Kecerahan**: slider mini `expo-brightness` (izin WRITE_SETTINGS diminta sekali saat pertama).
- **Jaringan**: membuka Panel Internet sistem `Settings.Panel.ACTION_INTERNET_CONNECTIVITY` (bukan toggle langsung — Android 10+ melarang aplikasi toggle sendiri). Panel ini milik sistem, ditutup = kembali ke aplikasi; ditutup dengan keluar ke home TETAP dihitung keluar paksa kecuali siswa kembali dalam toleransi.
- **Petunjuk**: modal berisi nomor instruksi ujian + info "Jangan keluar aplikasi; keluar paksa 3x = terkunci".
- **Selesai**: popup konfirmasi dini (18.1 #2) → finish MANUAL.

Perilaku WebView:
- Hanya domain form yang diizinkan (whitelist URL); navigasi keluar domain → diblokir + toast.
- `FLAG_SECURE` aktif sejak masuk S6 sampai selesai (anti screenshot/recording; thumbnail recents ikut hitam).
- Inject CSS/JS ringan: `user-select: none` + sembunyikan menu copy pada chrome form yang mungkin (best-effort; isi form milik Google/MS).
- `onNavigationStateChange`: cocokkan pola halaman konfirmasi Google Forms (URL mengandung `/formResponse` atau parameter khas halaman "terkirim") → tandai `submitted_detected`, tampilkan toast "Sistem mendeteksi jawabanmu terkirim" + event `SELESAI_AUTO` kandidat (tetap butuh konfirmasi siswa; jika waktu habis tanpa konfirmasi tapi sinyal ada → finish AUTO di server).

## 7.5 Pop-up dan aturan waktu (kunci kepatuhan siswa)

Semua copy final ada di **Lampiran 18.1**; ringkas:

| Pop-up | Trigger | Perilaku |
|---|---|---|
| "Waktu hampir habis" | 60 dtk sebelum `ends_at` | Muncul; tombol "Mengerti" **nonaktif 5 dtk** lalu bisa ditutup (sesuai spesifikasimu) |
| Konfirmasi selesai dini | Tombol "Selesai" saat waktu masih jalan | Wajib; dua tombol: periksa dulu / ya selesai |
| Peringatan keluar paksa | AppState background > 5 dtk / back di root / split-screen | Saat kembali: overlay "Keluar paksa tercatat (n/3)"; counter server (bukan client) |
| Terkunci | Counter = 3 (server men-set) | Layar S7 + wajib token cadangan |
| Waktu habis | `ends_at` lewat | WebView ditutup otomatis, layar WAKTU_HABIS; jika siswa sedang offline lihat 8.4 |
| Overlay offline | NetInfo `isInternetReachable=false` | 8.2 |

## 7.6 Hitung mundur yang tidak bisa dicurangi

1. `ends_at` ditetapkan server saat claim dan hanya berubah oleh `extra-time` admin (B12).
2. Aplikasi menghitung: `sisa = ends_at - server_time` (dari response terakhir), lalu tick lokal; setiap heartbeat membetulkan ulang.
3. Jika jam HP diubah, offset vs `server_time` berubah → event `CLOCK_TAMPER` + timer tetap ikut server (penipuan jam tidak menguntungkan).
4. Jika aplikasi dimatikan paksa, waktu tetap berjalan di server (Bagian 8.1).

---

# 8. Skenario Gangguan (Pertanyaan Khususmu)

## 8.1 HP mati / lowbat / crash

| Fase | Yang terjadi | Status di server |
|---|---|---|
| HP mati di tengah ujian | Tidak ada event keluar (aplikasi tidak sempat melapor); heartbeat berhenti | Status BERJALAN; `ends_at` **tetap berjalan** (prinsip ujian kertas: waktu tidak menunggu siapa pun) |
| HP menyala, siswa login lagi SEBELUM `ends_at` | Login normal → aplikasi menemukan sesi BERJALAN miliknya + device_fp cocok → langsung kembali ke S6 dengan **sisa waktu server** | Event `RETURN_KE_APLIKASI` + `HEARTBEAT_MISS` tercatat; status kembali BERJALAN; **TIDAK menambah counter keluar paksa** |
| HP menyala SETELAH `ends_at` | Status WAKTU_HABIS; layar info; siswa tidak bisa melanjutkan | `finish_mode=EXPIRED`; guru melihat durasi gap di berita acara dan memutuskan (mengulang dengan token baru = kebijakan guru, tercatat) |
| HP mati dan tidak menyala sampai window berakhir | Sama: WAKTU_HABIS | Guru lihat di monitor: siswa tidak kembali |

Mekanisme anti-salah-hukum: karena mati sendiri tidak menghasilkan `EXIT_FORCED`, counter 3x hanya terisi oleh kejadian keluar aplikasi yang terdeteksi secara aktif (home/back/split-screen). Gap heartbeat tanpa exit event = GANGGUAN, bukan pelanggaran.

Pencegahan dari sumbernya (dibangun di aplikasi): keep-awake selama ujian; peringatan baterai 25%/15%/8%; pre-flight memperingatkan keras bila baterai < 20% dan menyarankan isi daya dulu.

## 8.2 Internet putus (Wi-Fi hilang / paket data habis / sinyal lemah)

1. NetInfo mendeteksi offline → **Overlay Offline** penuh (FLAG_SECURE tetap aktif): "Koneksi terputus. Waktu ujian TETAP berjalan..." + hitung mundur toleransi (default 5 menit, dari settings) + petunjuk "Cek paket data/Wi-Fi lewat tombol Jaringan (panel internet)".
2. Aplikasi retry eksponensial (5s, 10s, 20s, 40s, cap 60s). Event yang gagal terkirim masuk **antrean lokal (MMKV)**.
3. Selama overlay, WebView TIDAK ditutup — jawaban yang sudah diketik di form tidak hilang.
4. Reconnect → flush antrean (A5) → heartbeat langsung → sisa waktu sinkron dari server → overlay hilang, lanjut seperti biasa. Event `OFFLINE_MULAI`/`OFFLINE_SELESAI` tercatat dengan durasi.
5. Jika tidak pernah reconnect sampai `ends_at`: status WAKTU_HABIS; berita acara menunjukkan rentang offline.

## 8.3 Monitor guru saat siswa offline

Siswa yang heartbeat-nya hilang > 3 siklus (≈4,5 menit) tampil **KUNING "TERPUTUS"** di monitor; setelah `ends_at` lewat jadi WAKTU_HABIS. Guru tidak perlu panik; sistem yang mencatat.

## 8.4 Grace submit offline (keadilan di detik terakhir)

- Saat `ends_at` tercapai TAPI aplikasi sedang offline DAN WebView sedang melakukan POST submit (atau baru saja retry), aplikasi boleh menahan penutupan maksimal `grace_submit_sec` (default 120 detik) SEMATA-MATA untuk menyelesaikan submit yang sudah berjalan.
- Selama grace, tampil overlay: "Waktu habis. Menunggu pengiriman jawaban terakhir... (jangan tutup aplikasi)".
- Event `GRACE_SUBMIT_OFFLINE` tercatat dengan durasi nyata. Guru bisa mengaudit: jika durasi wajar (30-120 dtk) → sah; kalau dicurigai (mis. siswa sengaja mode pesawat sejak awal untuk minta tambahan) → terlihat jelas di berita acara (rentang OFFLINE_MULAI).
- Grace TIDAK menambah waktu mengerjakan baru — hanya menyelesaikan pengiriman.

## 8.5 Ringkasan kebijakan (untuk sosialisasi ke siswa)

- Waktu = milik server. Mati HP / sinyal hilang tidak menambah waktu.
- Keluar paksa 3x = terkunci, lanjut hanya dengan token cadangan dari pengawas.
- Gangguan tidak disalahkan, tapi TIDAK TERSEMBUNYI: semuanya tercatat di berita acara.

---

# 9. Spesifikasi Keamanan APK

## 9.1 Matriks fitur keamanan (ide kamu vs implementasi)

| Fitur idemu | Implementasi di UjianKu | Level proteksi | Bagian |
|---|---|---|---|
| Anti copy text | Inject CSS `user-select:none` + blokir menu konteks di WebView | Best-effort (isi form milik Google/MS) | 7.4 |
| Anti screenshot | `expo-screen-capture` → FLAG_SECURE aktif selama ujian | Kuat (non-root) | 9.2 |
| Anti screen record | FLAG_SECURE juga membuat recording hitam | Kuat (non-root) | 9.2 |
| Deteksi upaya screenshot | Listener screenshot → event `SCREENSHOT_ATTEMPT` ke server | Log/audit | 9.2 |
| Anti split-screen / layer belah | Pemantau native (`isInMultiWindowMode`) → form diblokir + event `MULTI_WINDOW` (`via: SPLIT`) → server **langsung TERKUNCI** | Kuat untuk perilaku aplikasi sendiri | 9.4 |
| Anti aplikasi mengambang (floating) | Tidak ada API resmi; sinyal tidak langsung `hasWindowFocus` + `isInPictureInPictureMode` → form diblokir, 1 pelanggaran per episode ≥10 dtk. Overlay non-fokus tetap tidak terdeteksi | Terbatas tapi berlapis (jujur: batasan Android) | 9.4, 17 |
| Deteksi VM/emulator | `Device.isDevice` + heuristik native; BLOKIR ujian + log | Kuat untuk emulator umum | 9.3 |
| Deteksi root | Cek `su`/Magisk; BLOKIR (config) | Sedang-kuat | 9.3 |
| Deteksi alat intercept (HttpCanary/Reqable) | (a) NSC: app HANYA percaya sertifikat sistem; (b) deteksi CA user di KeyStore → blokir preflight; (c) tanda tangan Ed25519 menutup manipulasi payload (Bagian 10) | Kuat untuk non-root; root bisa memaksa (diblokir oleh cek root) | 9.7 |
| Lock screen saat ujian | Fullscreen immersive + portrait lock + keep-awake + back di-root diblokir + deteksi keluar (3x) + opsi ajukan screen pinning | Kiosk-lite (tanpa MDM) | 9.6 |
| Indikator baterai | `expo-battery` di panel ujian | Penuh | 7.4 |
| Tombol kecerahan | `expo-brightness` (slider) | Penuh | 7.4 |
| Tombol data/Wi-Fi | Buka Panel Internet SISTEM (Android 10+ melarang toggle programatik) | Penuh, sesuai batasan OS | 9.5 |
| Anti reverse engineering (ubah dex + resign) | Hermes bytecode + R8/ProGuard + cek tanda tangan APK + tanpa secret di APK | Sedang (naikkan biaya penipuan) | 9.8 |
| Anti manipulasi jam | Sinkron `server_time`; offset > 90 dtk = event | Kuat | 7.6 |

## 9.2 Anti screenshot / recording (expo-screen-capture)

- Aktifkan `preventScreenCaptureAsync()` saat masuk layar S6; nonaktifkan saat selesai.
- Android 14+ tidak butuh izin tambahan; Android 13 ke bawah, listener screenshot butuh `READ_MEDIA_IMAGES` — tambahkan lewat config plugin, dan beri penjelasan izin ke guru (tidak ada izin lokasi/kontak yang diminta, kebijakan privasi sederhana).
- Listener `addScreenshotListener` → queue event `SCREENSHOT_ATTEMPT` (dengan timestamp) → tercatat di berita acara. Screenshot yang berhasil pun hasilnya hitam; jejak niatnya tetap tercatat.

## 9.3 Deteksi emulator/VM/root (modul `ujianku-core`, APK v11+)

Modul native lokal (Kotlin, di repo, dibangun EAS — tidak butuh Android Studio). Sejak APK v11 modul mengumpulkan **sinyal mentah** (bukan satu boolean) untuk dinilai server:

```
fun collectSignals(): { ... }   // ±30 sinyal tri-state, selesai < 300 ms
fun probeAccelerometer(target, timeoutMs) // sampling MEMS ±4 dtk (deteksi nilai konstan)
fun isEmulator(): Boolean       // heuristik string lama, kini sinyal bobot rendah
fun isRooted(): Boolean         // path/paket lama, kini sinyal bobot rendah
fun hasUserCa(): Boolean        // KeyStore "AndroidCAStore" -> alias "user:"
fun apkSignatureValid(): Boolean // signingCertificateHistory vs hash resource tertanam
fun isInMultiWindowMode(): Boolean / isInPictureInPictureMode() / isWindowFocused()
fun startWindowGuard() / stopWindowGuard()   // sampler ±750 ms (APK v7)
fun openInternetPanel() / startExamKiosk() / ... // tidak berubah
```

Keluarga sinyal yang dikirim (detail kontrak: `DeviceSignals` di `packages/shared/src/types.ts`): (a) **properti build** — koherensi `Build.FINGERPRINT`, `ro.product.first_api_level` vs `SDK_INT`, keyword emulator, native bridge/ABI campuran, ABI x86 pada APK ARM-only; (b) **perilaku** — varian/distinct accelerometer, fitur vs sensor, string GPU/EGL; (c) **hardware** — artefak qemu/Genymotion, telepon/SIM; (d) **container** — `sourceDir`/`filesDir`, `userId`, paket VM/cloner; (e) **virtual Android** — paket VMOS/VPhoneOS/Virtual Master, root/Xposed bawaan VM, kernel vs versi Android yang diklaim; (f) **root** — path `su`, paket root, `test-keys`; (g) **hooking** — `XposedBridge`, scan `/proc/self/maps`, hash sertifikat; (h) **konteks lemah** — developer options, ADB, service aksesibilitas (auto-clicker, flag-only); (i) snapshot baterai; (j) **APK v13+ properti sistem** — `getprop` (`ro.product.*`, `ro.build.fingerprint/version.*`, `ro.boot.*`, `ro.hardware`, `ro.board.platform`, fingerprint sistem/vendor/odm), `os.version`, dan nama properti khas VM/container (`vm_prop_hits`).

Prinsip yang mengikat:

- **Bobot dan ambang hanya di server** (`worker/src/lib/scoring.ts`). APK hanya mengumpulkan sinyal; klien tidak pernah menerima detail sinyal/bobot agar tidak mengajari bypass.
- **Tri-state**: `true` / `false` / `null` (OS menolak) / tidak ada (tidak dikumpulkan). Field hilang tidak boleh dianggap "bersih"; keluarga tanpa bukti sama sekali mendapat penalti kecil.
- **Plafon per keluarga** + **korelasi minimal 2 keluarga** untuk BLOCK non-bukti-kuat. Satu sinyal lemah tidak boleh memblokir.
- **Bukti kuat** (hard block): APK di-repack (hash sertifikat beda), ABI x86 pada APK ARM-only, paket cloner + path/userId mendukung, paket VM + root/Xposed/ path sandbox, accelerometer konstan + sinyal emulator lain, serta root kuat (path `su`/paket root terlihat) pada mode Seimbang/Ketat.
- **Properti sistem vs `Build` (APK v13+)** adalah bukti spoof yang langsung diblokir **di semua mode**: pada perangkat asli `Build.*` diisi dari properti sistem yang sama, jadi nilai yang berbeda (model/manufacturer/brand/device/product/fingerprint/release/SDK) berarti lapisan Java di-hook oleh container. Nama properti yang khas VM/container (`vmos`, `vphone`, `redroid`, `waydroid`, `celadon`, `genymotion`, `virtualapp`, dst.) juga menjadi bukti kuat. Bukti yang lebih lemah — fingerprint sistem/vendor/odm berbeda dari perangkat yang diklaim, atau Android ≤7 memakai kernel 4.9+ — hanya **menandai** (`vendor_fingerprint_mismatch`, `kernel_vintage_mismatch`) karena GSI/custom ROM bisa sah.
- **Kernel vs Android** adalah bukti container yang kuat: kernel string biasanya menyebut generasi Android-nya (mis. `6.6.30-android15-...`); selisih ≥2 dari versi Android yang diklaim, atau klaim Android ≤9 dengan kernel 5.x+ (mustahil di perangkat asli), diberi bobot besar (40/12). Sejak APK v13 server memeriksa **`kernel_version` DAN `os.version`** (container kadang hanya menyembunyikan `/proc/version`). Catatan uji Virtual Master 9 Des 2026: container **tidak mengirim `kernel_version`** (skor tetap 19), sehingga yang menangkap retest adalah kombinasi triplet di butir berikutnya.
- **Kombinasi container tanpa kernel** juga di-hard-block (di luar mode Longgar): fingerprint tidak konsisten + fitur/sensor tidak cocok + accelerometer hilang. Retest Virtual Master 9 Des menunjukkan container bisa menyembunyikan kernel/root/paket VM, tetapi tiga sinyal ini tetap konsisten muncul (skor 19); kombinasi ini dianggap bukti kuat dan menjadi alasan Virtual Master diblokir.
- **VMOS+ (uji 11–12 Des 2026)**: Android 9 diblokir lewat root + `feature_sensor_desync`. **Android 7.1.2** awalnya lolos; APK v13 membuatnya **ditandai** (skor 30: `feature_sensor_desync` + `kernel_vintage_mismatch`) walau properti sistemnya ikut dipalsukan, lalu server menambah **hard-block kombinasi** `kernel_vintage_mismatch` + salah satu dari `feature_sensor_desync`/`accel_constant`/`fingerprint_incoherent` di luar Longgar (Android 7 dengan kernel 4.9+ **dan** sensor desync tidak masuk akal untuk HP asli). Hasil retest wajib dicatat di `docs/SISA-PEKERJAAN.md` §1.
- **Nilai negatif untuk perangkat jujur** (SIM/operator, accelerometer wajar, fingerprint koheren, ABI ARM) tidak dikurangkan bila sudah ada bukti spoof/kernel baru — VMOS+ membagikan sensor/baterai/SIM perangkat asli sehingga tanpa aturan ini nilainya saling meniadakan.
- **Detail untuk guru**: Monitor dan Aktivitas menampilkan `skor` + daftar alasan (label Indonesia dari `DEVICE_FLAG_LABELS`), bukan hanya badge `PERANGKAT_MENCURIGAKAN`; detail diambil dari `event_log.detail` (`{skor, flags}`) dan dipasangkan ke sesi siswa seperti flag pra-sesi. Kolom **Catatan** di Monitor memakai ringkasan ringkas + tombol **Lihat detail** yang membuka panel berisi seluruh kejadian/flag/alasan risiko tanpa terpotong (dibuat 9 Des 2026). Sinyal mentah tidak pernah dikirim ke web.
- **Mode pemeriksaan** `device_check_mode` (Longgar/Seimbang/Ketat) disimpan di D1 dan hanya OWNER yang bisa mengubah. `signals` bersifat **wajib**: preflight dari APK lama tanpa sinyal mentah ditolak 409 (`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`), bukan dilayani dengan boolean lama.
- **`<queries>` eksplisit** di manifest untuk paket VM/cloner/root/hook (Android 11+); `QUERY_ALL_PACKAGES` tidak dipakai. Paket yang di-rename (mis. Magisk) tidak terlihat — diterima sebagai batasan.
- **`REQUIRE_SECURE_ENV`** ditambahkan ke `<application>` (deklarasi resmi Android agar container menolak memuat aplikasi). Container yang tidak mematuhinya tetap tertangkap sinyal lain; ini bukan jaminan.
- **Tidak ada HMAC/secret di APK** dan tidak ada KV/nonce: laporan dikirim lewat sesi siswa yang sudah terautentikasi; server tetap satu-satunya yang memutuskan. Batasan jujur: klien yang dimodifikasi tetap bisa berbohong (tanpa attestation), jadi audit + konsistensi + pengawasan guru tetap lapisan utama.
- Root/emulator tingkat lanjut (Magisk DenyList, cloud phone ARM asli) bisa lolos — diterima (Bagian 17); tujuannya menaikkan biaya curang, bukan 100%.

## 9.4 Anti split-screen / floating

Pemantauan berjalan **selama S6**, bukan hanya saat aplikasi terlihat:

- Guard native (APK v7) mengirim snapshot `multi_window`, `pip`, `focused`, `resumed`. JS mengklasifikasikan:
  - **SPLIT** (aplikasi ujian sendiri terbagi/freeform/PiP) → form langsung ditutup; klien mengirim `MULTI_WINDOW {via:"SPLIT"}` dan `window_state:"SPLIT"` di heartbeat; **server langsung TERKUNCI** (bukan strike bertahap).
  - **FLOATING** (aplikasi lain mengambil alih fokus layar) → form ditutup setelah ±1,2 dtk; bila bertahan ≥10 dtk dilaporkan `MULTI_WINDOW {via:"FLOATING"}` dan dihitung 1 pelanggaran (3x → TERKUNCI).
- Tombol "Selesai" (MANUAL) ditolak saat layar tidak aman; finish AUTO (waktu habis/grace) tetap jalan.
- Preflight + claim memeriksa ulang layar; pass preflight dipakai sekali, terikat `device_fp`, berlaku 10 menit.
- Batasan jujur: Android tidak menyediakan API "apakah ada overlay aplikasi lain". Deteksi FLOATING adalah **sinyal tidak langsung** (kehilangan fokus layar). Overlay yang tidak pernah mengambil fokus tidak terdeteksi; notification shade yang dibiarkan >10 dtk juga terhitung pelanggaran. FLAG_SECURE, kiosk-lite, counter server, dan pengawasan guru tetap menjadi lapisan utama. Tercatat di Bagian 17.

## 9.4a Mode senyap ujian & panggilan masuk

- Saat S6 aktif, native menyimpan volume lama lalu menurunkan **media, notifikasi, dan dering** ke 0 serta mencoba mode senyap (`RINGER_MODE_SILENT`). Nilai lama dipulihkan saat ujian selesai, saat modul dimatikan, dan saat aplikasi dibuka lagi bila proses sebelumnya mati di tengah ujian.
- **APK v9 (Opsi A, 7 Des 2026):** layar Pemeriksaan Perangkat menampilkan izin **"Jangan Ganggu" (Do Not Disturb access)** yang bersifat opsional/non-blocking. Bila siswa memberikannya, aplikasi mengaktifkan filter `INTERRUPTION_FILTER_NONE` selama S6 (panggilan & notifikasi senyap) dan memulihkan filter sebelumnya setelah selesai; bila ditolak, aplikasi jatuh ke perilaku v8 (volume diturunkan, panggilan bisa berbunyi). Izin ini hanya bisa diberikan pengguna lewat pengaturan sistem — aplikasi tidak bisa memaksa.
- **Tombol volume fisik diblokir selama S6** lewat pembungkus `Window.Callback.dispatchKeyEvent`: volume media/notifikasi/dering/alarm tidak berubah, panel volume sistem tidak muncul, dan panel volume tidak lagi salah dihitung sebagai aplikasi mengambang.
- Panggilan masuk dianggap gangguan sah: selama panggilan (`AudioManager.mode` = dering/aktif/VoIP) layar ujian tidak diblokir dan tidak dikunci, dan kembali ke aplikasi dalam 3 menit setelah panggilan tidak menambah strike keluar paksa. Aplikasi tetap **tidak bisa menolak/memblokir panggilan**; DND hanya membisukan dering/getaran.

## 9.5 Tombol jaringan & kecerahan (yang BISA dilakukan Android)

- Android 10+ (API 29): `WifiManager.setWifiEnabled` deprecated & **selalu gagal**; toggle data bukan API publik. Karena itu tombol "Jaringan" membuka `Settings.Panel.ACTION_INTERNET_CONNECTIVITY` — dialog resmi Google berisi toggle Wi-Fi & data yang bisa disentuh siswa tanpa keluar dari alur (panel menutup = kembali ke aplikasi).
- Kecerahan: `expo-brightness.setBrightnessAsync` (izin `WRITE_SETTINGS` diminta sekali di preflight).
- Kedua kontrol ini membuat siswa bisa mengatur HP **tanpa keluar dari aplikasi** — persis tujuanmu.

## 9.6 Lock screen kiosk-lite

1. Fullscreen immersive sticky + portrait lock (`expo-screen-orientation` kunci portrait).
2. `BackHandler` di root S6: back menampilkan toast "Gunakan tombol Selesai bila sudah selesai" (tidak keluar).
3. Keep-awake aktif; FLAG_SECURE aktif.
4. Keluar via home/gesture = AppState background > 5 dtk = keluar paksa (counter server) + saat kembali muncul overlay peringatan.
5. (Opsional, config) Saat mulai ujian, aplikasi memanggil `startLockTask()` untuk mengajukan **screen pinning** bawaan Android: jika pengawas sudah mengaktifkan "Pin screens" di pengaturan, siswa cukup konfirmasi → HP benar-benar terkunci di aplikasi sampai ujian selesai (unpin butuh tahan tombol back+recents = tetap tercatat).
6. Kiosk penuh (Lock Task Mode tanpa konfirmasi) butuh Device Owner/MDM — sengaja TIDAK dipakai (tidak realistis untuk HP pribadi siswa).

## 9.7 Anti intercept (HttpCanary, Reqable, mitm proxy)

Tiga lapis:

1. **Network Security Config (config plugin kecil)**: `<base-config><trust-anchors><certificates src="system"/></trust-anchors></base-config>` — aplikasi HANYA mempercayai CA sistem. Sertifikat user yang dipasang HttpCanary/Reqable **ditolak oleh OS untuk trafik aplikasi ini** → TLS-MITM gagal di semua request native ke API kamu.
2. **Deteksi CA user di preflight** (9.3) → blokir + log, bahkan sebelum TLS sempat dipalsukan.
3. **Envelope kripto untuk link ujian** (Bagian 10) dengan tanda tangan Ed25519: bahkan bila MITM berhasil membaca payload (perangkat root), link form tetap tidak terbaca karena kunci AES tidak pernah dikirim — dan publikasi kunci server yang dipalsukan akan gagal verifikasi tanda tangan.

Batasan jujur: WebView yang membuka domain form (google.com/forms.office.com) tetap mempercayai CA user di perangkat non-root (NSC default WebView) → pengawas yang menginstall CA bisa MELIHAT URL form. Mitigasi: blokir CA user di preflight membuat skenario ini tidak lolos gate; perangkat root diblokir oleh cek root. Sisa celah: root yang menyembunyikan root dari aplikasi — diterima sebagai risiko (Bagian 17).

## 9.8 Hardening APK & anti reverse engineering

| Langkah | Cara | Efek |
|---|---|---|
| Hermes bytecode | Default Expo (SDK 55+) | Logika JS dikompilasi bytecode, jauh lebih sulit dibaca daripada dex/sumber |
| R8/ProGuard (shrink resources mati) | `expo-build-properties`: `enableProguardInReleaseBuilds: true`, `enableShrinkResourcesInReleaseBuilds: false` | Obfuscation nama class; resource shrinking sengaja dimatikan (lihat baris di bawah) |
| Tanpa secret di APK | Semua kunci di Worker secrets; hanya public verify key (Ed25519) di APK | Dekompilasi tidak menghasilkan kunci apa pun |
| Cek tanda tangan | `apkSignatureValid()` vs hash tertanam | APK di-unpack-ubah-resign gagal lewat gate preflight (event) |
| minSdk 24 / targetSdk terbaru | app.json | Dapat manfaat hardening OS terbaru |
| `debuggable false` (release) | default EAS release | debugger tidak bisa attach |
| `enableShrinkResourcesInReleaseBuilds` | **`false`** — resource shrinker membuang hash tanda tangan APK yang dirujuk dinamis lewat `getIdentifier` (bug 3 Des 2026; lihat DECISIONS.md). Code shrinking (R8/ProGuard) tetap aktif. |
| Ukuran APK | Satu APK dua arsitektur (arm64-v8a + armeabi-v7a). Target ukuran **bukan** syarat; 58,8 MB diterima (bertambah karena pemindai QR/ML Kit di v9). Hermes + font subset Inter tetap dipakai. |
| Keystore | Dikelola **EAS credentials** (sejak 5 Des 2026): `eas.json` memakai `"credentialsSource": "remote"`, build mengambil kunci dari EAS. Salinan lokal sudah dihapus | Konsisten antar build; kalau keystore baru = semua lama terdeteksi resign |

Catatan jujur: proteksi APK = menaikkan biaya, bukan mustahil. Kombinasi cek tanda tangan + gate server (semua keputusan penting di server) membuat APK bajakan TIDAK berguna: server menolak preflight yang tidak valid dan sesi tanpa claim sah.

---

# 10. Spesifikasi Kriptografi (Pertukaran Link Ujian)

## 10.1 Penilaian atas saran AI yang kamu terima

Saran itu (AES-256-GCM + ECDH P-256 + dekripsi di RAM + hapus kunci) **sudah benar arahnya** dan diadopsi di plan ini, dengan 2 perbaikan penting:

1. **Tanda tangan Ed25519 atas kunci publik sementara server.** Tanpa ini, MITM (alat intercept dengan CA user di perangkat non-root, yang mungkin lolos deteksi) bisa menukar kunci publik server dengan miliknya dan ikut "menyepakati" kunci AES → link bocor. Dengan tanda tangan (kunci publik verifikasi tertanam di APK — ini aman karena hanya untuk VERIFIKASI), pertukaran kunci tidak bisa dipalsukan.
2. **Enkripsi at-rest di D1.** Link form disimpan terenkripsi (AES-256-GCM, DEK per ujian di-wrap MASTER_KEY) sehingga kebocoran database tidak langsung membocorkan semua link.

## 10.2 Alur lengkap claim (A3)

```
HP SISWA                                   CLOUDFLARE WORKER
---------                                  -----------------
1. generate keypair ECDH P-256
   (ephemeral, di RAM)
2. POST /app/exam/claim
   { token, client_ecdh_pub }  ──────────▶ 3. validasi token (HMAC lookup),
                                              siswa, jadwal, belum dipakai
                                           4. generate keypair ECDH P-256 (ephemeral)
                                           5. shared = ECDH(server_priv, client_pub)
                                              aes_key = HKDF-SHA256(shared, salt=nonce,
                                                        info="ujianku-link-v1", 32B)
                                           6. dekripsi DEK ujian (AES-GCM, MASTER_KEY)
                                              → dekripsi link form (AES-GCM, DEK)  [in-memori]
                                           7. ciphertext = AES-256-GCM(aes_key, link, iv)
                                           8. server_sig = Ed25519(SERVER_SIGN_PRIV,
                                              server_pub ‖ client_pub ‖ token_id ‖ iat)
                                           9. buang semua kunci ephemeral & link plaintext
10. verifikasi server_sig (kunci publik
    Ed25519 tertanam di APK)
11. shared = ECDH(client_priv, server_pub)
    aes_key = HKDF(...) → SAMA dengan server
12. link = AES-256-GCM-decrypt(ciphertext)
13. muat link ke WebView (S6)
14. nol(ciphertext, aes_key, link) saat
    WebView siap      ───────────────────▶  (tidak menyimpan korelasi token↔link
                                              di log; hanya event CLAIM_SUCCES)
```

Alat/dependensi: server pakai WebCrypto bawaan Workers (`crypto.subtle`, mendukung ECDH P-256, HKDF, AES-GCM, Ed25519). Aplikasi pakai **@noble/curves** (p256), **@noble/hashes** (hkdf/sha256), **@noble/ciphers** (gcm) — pustaka JS murni, aman di Hermes/Expo, RNG dari `react-native-get-random-values`.

## 10.3 Kenapa desain ini cukup

| Ancaman | Perlindungan |
|---|---|
| Membaca trafik (Wi-Fi sniffing) | HTTPS + ciphertext (kunci tak pernah dikirim) |
| MITM dengan CA user (HttpCanary) | NSC menolak CA user (9.7) + tanda tangan Ed25519 menolak kunci palsu + blokir preflight |
| Dump DB Cloudflare | Link at-rest terenkripsi (DEK di-wrap MASTER_KEY) |
| Dekompilasi APK mencari kunci | Tidak ada kunci dekripsi di APK; hanya public verify key (bukan rahasia) |
| Replay response claim | `iat` dalam signature + token sekali pakai (server, satu sesi per token) + ECDH ephemeral per claim. **Tidak ada TTL ciphertext terpisah**: ciphertext hanya berguna bersama kunci ECDH ephemeral yang sudah didestruksi, dan token yang sama tidak bisa diclaim dua kali (CAS `used_at`). |
| Logging jaringan di HP siswa | Tidak ada link plaintext di log; kunci dihapus dari RAM |

## 10.4 Aturan implementasi kripto (WAJIB untuk AI eksekutor)

1. Semua nonce/IV dari CSPRNG, tidak pernah dipakai dua kali dengan key yang sama.
2. `aes_key` tidak pernah disimpan persisten; hanya di memori variabel, dinolkan setelah dipakai.
3. Jangan pernah mengirim `aes_key`, `link` plaintext, atau DEK dalam response/log/error.
4. Tanda tangan mencakup `client_pub` → server tidak bisa dipakai signing oracle untuk payload bebas.
5. Kunci publik verifikasi Ed25519 + konstanta signature-hash APK adalah SATU-SATUNYA nilai tertanam di APK, keduanya bukan rahasia.
6. Rotasi: SERVER_SIGN_PRIV bisa dirotasi dengan mempublikasikan key-id; APK menyimpan daftar key-id aktif.

## 10.5 Apa yang TIDAK dilindungi (supaya ekspektasi benar)

- Isi halaman form (pertanyaan/urutan) terlihat di HP siswa — memang begitu, siswa harus mengerjakan.
- URL form bisa terlihat oleh intercept WebView di perangkat root tersembunyi (9.7) — diterima, tercatat di Bagian 17.
- Jawaban siswa disimpan di milik Google/Microsoft (sesuai desainmu: server guru = form; server UjianKu = kehadiran & audit).

---

# 11. Spesifikasi Web Admin (AdminUjian)

## 11.1 Layar-layar admin

| Layar | Fitur |
|---|---|
| W1 Login | Username+password; pesan "akun dipakai di perangkat lain"/"akun dinonaktifkan" bila sesi diputus |
| W2 Dashboard | Kartu ringkas: ujian berjalan hari ini, jumlah siswa, sesi aktif, anomali (guru: ruang lingkupnya sendiri) |
| W3 Kelola Ujian | CRUD ujian (judul, mapel, kelas target multi-pilih, link form, jadwal buka/tutup **tanpa durasi**); modal buat ujian; badge fase Draf/Belum dimulai/Berlangsung/Berakhir/Selesai/Dibatalkan; aktivasi membuat token otomatis |
| W4 Kartu Token | Token dibuat otomatis saat ujian aktif; tabel siswa+token (tanpa kolom QR di layar); **halaman cetak** berisi kartu per siswa + QR berisi token (hanya di lembar cetak); cetak via dialog print browser (Simpan sebagai PDF). Guru hanya melihat kartu siswa kelas yang ditugaskan (8 Des 2026) |
| W5 Kelola Siswa | CRUD akun siswa; import CSV; reset password; nonaktifkan. Siswa yang sedang ujian dilindungi (aksi identitas ditolak) |
| W6 Kelas & Jurusan | CRUD; mendukung SMA (tanpa jurusan) & SMK (dengan jurusan). Guru: lihat kelas yang ditugaskan saja |
| W7 Monitor Realtime | Grid kartu per siswa: status berwarna, sisa waktu, counter keluar paksa, **jumlah token cadangan terpakai**; kolom **Catatan** berisi ringkasan flag + tombol **Lihat detail** (panel lengkap seluruh kejadian, skor risiko perangkat, dan alasan "perlu dicek"); tombol "Terbitkan Token Cadangan" dan "Waktu Tambahan +1..3 menit" per kartu; notifikasi merah dari endpoint events tiap 15 dtk. Guru hanya melihat siswa dari kelas yang ditugaskan, juga pada ujian multi-kelas (8 Des 2026) |
| W8 Aktivitas | Tabel event log dengan filter (ujian, siswa, tipe); tombol ekspor CSV |
| W9 Berita Acara | Halaman print-friendly per ujian (18.3) |
| W10 Pengaturan | Feature flags (heartbeat, toleransi offline, grace, **mode Pemeriksaan Perangkat Longgar/Seimbang/Ketat**, min baterai, **maks keluar paksa 1–3**, **maks token cadangan 1–3**). **Khusus pemilik** |
| W11 Akun (pemilik) | Kelola akun guru: buat, ubah identitas, atur kelas penugasan, reset password, aktif/nonaktif, hapus; ubah password pemilik sendiri (wajib password lama, lalu logout) |

## 11.2 Auto-logout admin (sesuai permintaanmu)

- Satu akun admin = satu sesi aktif. Login dari browser kedua memutus sesi pertama (B1 menimpa `active_session_id`).
- SPA menyimpan session token di memory + sessionStorage; setiap response 401 → redirect login dengan pesan jelas.
- Idle timeout di SPA: 30 menit tanpa aktivitas → auto-logout lokal (server token tetap sah sampai exp, tapi monitor tidak terbuka diam-diam).

## 11.3 Monitor realtime (polling 15 dtk)

- W7 memanggil B9 saja tiap 15 detik (event baru ikut di respons agregat via kursor) — total ~4 request/menit per guru yang membuka monitor (≈180 request per sesi 45 menit; 2 guru paralel pun masih kecil dibanding kuota).
- Flag merah (TERKUNCI, EMULATOR_BLOKIR, SCREENSHOT_ATTEMPT, dsb.) muncul sebagai badge + notifikasi toast; polling events membuatnya muncul maksimal 15 detik setelah kejadian.

## 11.4 Ekspor CSV & cetak token (pilihan wajib kamu)

- Ekspor aktivitas (B13): kolom `waktu_wib, nama, kelas, username, tipe_event, detail`. BOM UTF-8 supaya Excel tidak salah baca.
- Ekspor rekap (B14): satu baris per siswa: `nama, kelas, username, token_cadangan_terpakai, mulai, selesai, durasi_efektif, mode_selesai, keluar_paksa, offline_total, flag_anomali`.
- Kartu token (W4): grid 2x4 per lembar A4 (print CSS `@page`), tiap kartu: logo kecil, nama ujian, nama siswa, kelas, token besar monospace, QR token (hanya di lembar cetak, tidak di tabel layar). QR berisi token 6 karakter sehingga siswa bisa memindainya di aplikasi. Cetak = dialog print browser → PDF. Tidak butuh layanan berbayar.

## 11.5 Berita acara otomatis (W9/B15)

Per ujian: identitas ujian, daftar siswa dengan mulai/selesai/mode, daftar anomali (keluar paksa, screenshot, offline panjang, clock tamper), token cadangan yang diterbitkan, kolom tanda tangan guru & kepala program. Format A4 print-friendly, nomor halaman. Ini dokumen formal yang bisa diarsipkan sekolah.

## 11.6 Kompatibilitas multi perangkat (HP / tablet / laptop) — permintaan khususmu

| Aspek | Aturan desain |
|---|---|
| Breakpoint | `<768px` mobile-first (grid 1 kolom, tabel berubah jadi kartu); `768-1024px` 2 kolom; `>1024px` layout desktop penuh |
| Touch target | Minimal 44px (nyaman di HP & tablet) |
| Monitor di HP | Kartu siswa berbentuk chip kecil yang bisa discroll; indikator merah tetap terlihat |
| Cetak | Selalu layout A4 fixed, abaikan breakpoint (media print) |
| Browser | Chrome/Edge/Firefox/Safari Android & iOS modern, tanpa dependensi eksotis |

## 11.7 Keamanan web admin

- Semua endpoint admin butuh sesi HMAC; cookie TIDAK dipakai (menghindari CSRF lintas situs); `Authorization` header.
- Rate limit login admin sama seperti siswa (6.5).
- Password admin: PBKDF2 30k+iterasi; akun OWNER dibuat lewat seed script pertama kali (interaktif, tidak lewat API publik).
- Log admin action (buat ujian, terbitkan token cadangan, ekstra waktu, hapus siswa) ke `event_log` (append-only).

---

# 12. Desain Visual, Logo, dan Branding

## 12.1 Referensi desain (katalog awesome-design-md)

- **Basis: Linear (light product UI)** — permintaan pemilik 7 Des 2026. Rujukan: folder `linear.app` di katalog `VoltAgent/awesome-design-md` + prinsip Vercel yang sudah dipakai. Yang diambil: garis hairline 1px, ritme 4px, tabel teknis padat, satu aksen biru, letter-spacing negatif pada judul, monospace untuk token/waktu/kode, minim dekorasi (tanpa gradient/glassmorphism).
- **Aksen biru**: palet PLAN 12.2 tetap yang menang (bukan lavender Linear).
- **Standar kualitas "nuansa"**: bersih, sejajar, sedikit teks, hierarki jelas, komponen konsisten, kontras WCAG AA, target sentuh ≥44px, state kosong/loading/error yang jelas, responsif 360/768/1280px. Skill rujukan: `zdansyah/nuansa-ui-ux-design-Skill-Agent`.
- `docs/DESIGN.md` tidak dibuat (DECISIONS 30 Nov); token warna tetap satu sumber di `apps/admin/src/index.css` `@theme` dan `apps/mobile/src/theme.ts`.

## 12.2 Palet warna (final)

| Token | Hex | Pemakaian |
|---|---|---|
| `--bg` | `#FFFFFF` | Latar utama |
| `--surface` | `#FAFAFA` | Kartu, panel |
| `--border` | `#E4E4E7` | Garis pemisah, outline input |
| `--text` | `#0A0A0A` | Teks utama |
| `--text-2` | `#52525B` | Teks sekunder |
| `--text-3` | `#A1A1AA` | Placeholder, label kecil |
| `--primary` | `#2563EB` | Tombol utama, link, timer normal, fokus |
| `--primary-hover` | `#1D4ED8` | Hover/press |
| `--primary-subtle` | `#EFF6FF` | Latar chip/badge biru |
| `--success` | `#16A34A` (+bg `#F0FDF4`) | Status berjalan/selesai |
| `--warning` | `#D97706` (+bg `#FFFBEB`) | Terputus, baterai rendah, < 5 menit |
| `--danger` | `#DC2626` (+bg `#FEF2F2`) | Terkunci, flag merah, < 1 menit |
| `--offline` | `#71717A` | Overlay offline (abu netral, bukan merah) |

**Token turunan (resmi, ditambahkan 30 Nov 2026 — DECISIONS "Token warna turunan").** Dipakai untuk
pasangan latar/teks badge, banner, dan chip agar kontras terbaca tanpa keluar palet:

| Token | Hex | Pemakaian |
|---|---|---|
| `--primary-border` | `#BFDBFE` | Outline kotak biru |
| `--danger-text` | `#991B1B` | Teks di atas latar danger |
| `--danger-border` | `#FECACA` | Outline kartu danger |
| `--danger-strong-border` | `#FCA5A5` | Outline keadaan fokus danger |
| `--danger-hover` | `#B91C1C` | Hover tombol bahaya |
| `--success-text` | `#166534` | Teks di atas latar success |
| `--success-border` | `#BBF7D0` | Outline kartu success |
| `--warning-text` | `#92400E` | Teks di atas latar warning |
| `--warning-border` | `#FDE68A` | Outline kartu warning |
| `--offline-bg` | `#F4F4F5` | Latar chip terputus |
| `--offline-border` | `#E4E4E7` | Outline chip terputus |
| `--surface-2` | `#F4F4F5` | Latar hover/latar halus kontrol (disahkan 9 Des 2026; dipakai luas sejak refactor 7–8 Des) |
| `--border-strong` | `#D4D4D8` | Garis kontrol saat hover (turunan netral, ditambahkan 5 Des 2026) |
| `--on-primary` | `#FFFFFF` | Teks/ikon di atas latar `primary` atau `danger` (ditambahkan 8 Des 2026) |
| `--overlay` | `rgba(9, 9, 11, 0.40)` | Latar gelap transparan di belakang modal/popup (ditambahkan 8 Des 2026) |
| `--focus-ring` | `rgba(37, 99, 235, 0.14)` | Cincin fokus lembut pada input (ditambahkan 8 Des 2026) |

Kelas Tailwind acak (`text-red-800`, `bg-zinc-100`, `border-blue-200`) **DILARANG** — selalu pakai
token di atas. Sumber kebenaran tetap blok `@theme` di `apps/admin/src/index.css` dan objek `colors`
di `apps/mobile/src/theme.ts`.

## 12.3 Tipografi & bentuk

- Font: **Inter** (semua); **JetBrains Mono** untuk token/kode/waktu. APK: `@expo-google-fonts/inter` + `@expo-google-fonts/jetbrains-mono` (subset latin, hemat ukuran).
- Skala: 12/13/14/15/17/20/24/28. Judul semibold dengan letter-spacing negatif ringan; body regular; label 12 medium (sentence case, bukan uppercase berlebihan).
- Radius: 8 (input/tombol), 12 (kartu), 16 (modal/panel besar). Shadow maksimal 1 level halus (`0 1px 3px rgba(0,0,0,.08)`), kartu memakai border hairline.
- Spacing grid 4px. Density: padat tapi lapang (Baris tabel 48–56px, padding kartu 16/24px).

## 12.4 Aplikasi ke layar

- **APK S6 (ujian)**: panel atas/bawah putih dengan border bawah `--border`; timer besar (JetBrains Mono 20 semibold) berubah kuning/merah sesuai ambang; WebView menempati ruang penuh; tombol bergaya ghost (outline) dengan ikon garis.
- **AdminUjian**: sidebar tipis 220px (desktop) / bottom-nav 5 item (HP); tabel zebra halus; badge status pill kecil; tombol utama biru `--primary`.
- Mode gelap: TIDAK dipakai di v1 (satu tema = konsisten & hemat effort; bisa jadi v2).

## 12.5 Logo & ikon aplikasi (konsep "Kunci + Layar HP")

| Elemen | Spesifikasi |
|---|---|
| Bentuk dasar | Squircle 1024x1024 (untuk ikon Android adaptive: lapisan latar + lapisan depan terpisah) |
| Latar | Gradasi halus `#2563EB` → `#1D4ED8`, diagonal 45 derajat |
| Objek utama | Outline smartphone putih (rounded rect, sudut 48, stroke 44px pada kanvas 1024, margin 200px) |
| Di layar HP | Lubang kunci putih solid: lingkaran besar (r=90) + batang kunci membulat ke bawah (w=70, h=120, radius 35) — simbol "ujian terkunci & aman" |
| Aksen | Titik kecil `#93C5FD` (kamera) di atas layar |
| Wordmark | "UjianKu" — Inter Bold, warna `--text` di latar terang / putih di latar biru; "Ku" biru `--primary` |
| AdminUjian | Logo sama (kunci+HP) + wordmark "AdminUjian" — suku "Admin" biru `--primary`; dipakai di halaman login web dan header SPA |
| Favicon/favicon PWA | 32px: lubang kunci putih di squircle biru |
| Splash APK | Latar putih, logo tengah 160px, tagline "Ujian harian yang aman dan terkendali" 13px `--text-2` |
| Variasi | Monokrom (putih/abu) untuk stempel berita acara; putih-penuh untuk watermark PDF |

Catatan eksekusi: buat logo sebagai SVG (vector), ekspor PNG 1024/512/192/48 untuk ikon. AI eksekutor boleh membuat SVG sederhana sesuai spec ini — bentuknya geometris semua, tidak butuh desainer.

## 12.6 Naming & copywriting brand

- Tagline aplikasi: "Ujian harian yang aman dan terkendali".
- Tagline admin: "Panggung guru: kelola ujian, awasi, arsipkan".
- Nama paket APK: `id.smk.ujianku` (ganti `smk` dengan inisial sekolahmu saat eksekusi, contoh `id.smkn1jkt.ujianku`).
- Suara copy: bahasa Indonesia baku tapi ramah; tanpa jargon; kalimat pendek di popup (lihat 18.1).

---

# 13. Stack dan Dependensi

## 13.1 Monorepo (satu repository, dua paket + satu modul)

```
ujianku/
├─ apps/
│  ├─ mobile/            # APK UjianKu (Expo SDK 58)
│  └─ admin/             # SPA AdminUjian (Vite + React + TS + Tailwind)
├─ worker/               # Cloudflare Worker (Hono + D1 migrations + wrangler.jsonc)
├─ packages/shared/      # Tipe TS bersama (enum event, kode error, kontrak API)
├─ docs/                 # PLAN (spesifikasi) + SISA-PEKERJAAN (antrean kerja aktif)
└─ AGENTS.md             # ringkasan aturan Bagian 14 untuk AI eksekutor
```

## 13.2 Dependensi mobile (plan divalidasi terhadap SDK 55 / RN 0.83; implementasi memakai **SDK 58 / RN 0.88**)

| Paket | Peran |
|---|---|
| `expo`, `expo-router`, `react-native` | Kerangka & navigasi |
| `react-native-webview` | Halaman form ujian |
| `expo-screen-capture` | FLAG_SECURE + listener screenshot |
| `expo-battery`, `expo-brightness` | Indikator baterai & kecerahan |
| `expo-keep-awake` | Layar tetap menyala saat ujian |
| `expo-screen-orientation` | Kunci portrait |
| `expo-device` | `Device.isDevice` (deteksi emulator tingkat 1) |
| `expo-secure-store` | Simpan session token perangkat |
| `@react-native-community/netinfo` | Status jaringan & offline |
| `react-native-mmkv` | Antrean event offline (cepat, kecil) |
| `@noble/curves`, `@noble/hashes`, `@noble/ciphers` | ECDH P-256, HKDF, AES-GCM (JS murni) |
| `expo-camera` | Scan QR token ujian di layar token (kamera saja, tanpa rekam audio) |
| `react-native-get-random-values` | RNG untuk noble |
| `@expo-google-fonts/inter`, `@expo-google-fonts/jetbrains-mono` | Tipografi |
| `expo-build-properties` | ProGuard, shrink resources, Hermes |
| `zustand` | State global ringan |
| `expo-navigation-bar` | Menyembunyikan navigation bar saat S6 |
| `expo-splash-screen`, `expo-font`, `expo-status-bar`, `expo-constants`, `expo-linking` | Bagian bawaan Expo yang dipakai kerangka Expo Router |
| `react-native-safe-area-context`, `react-native-screens` | Dependensi peer Expo Router |

Modul native lokal `ujianku-core` (Kotlin, ~400 baris): lihat API di 9.3. Didaftarkan lewat Expo Modules API — TIDAK butuh Android Studio, dibangun EAS.

## 13.3 Dependensi worker & admin

| Paket | Peran |
|---|---|
| `hono` | Router API di Workers |
| `wrangler` | Deploy, D1 migrations, secrets |
| `react`, `react-dom`, `vite`, `typescript`, `tailwindcss` | SPA AdminUjian |
| `qrcode` (client-side) | QR kartu token |
| `zod` | Validasi skema request/response di worker & shared |
| `@cloudflare/workers-types` | Tipe runtime Workers untuk TypeScript |
| `@noble/hashes` | HMAC/turunan kunci untuk kode klien bersama (`packages/shared`) |
| `@tailwindcss/vite`, `@vitejs/plugin-react` | Plugin build Vite untuk Tailwind v4 dan React |

## 13.4 Infrastruktur & akun

1. Akun Cloudflare gratis → buat D1 database + secrets (`wrangler secret put`). Proyek ini **tidak** memakai KV/Durable Objects/WebSocket (aturan hemat kuota).
2. Akun Expo gratis → `eas build` (Android APK, profil `preview`), keystore di **EAS credentials** sesuai §9.8 (`credentialsSource: remote`; tidak ada `credentials.json` lokal).
3. Domain: `*.workers.dev` gratis. Kalau sekolah punya domain, bisa dipasang gratis di Cloudflare.

---

# 14. Aturan Wajib untuk AI Eksekutor

> Salin bagian ini (dan `AGENTS.md`) utuh ke prompt AI yang membangun proyek. Aturan ini LEBIH KUAT daripada preferensi AI.

## 14.1 Identitas & bahasa

1. Nama aplikasi: **UjianKu**. Nama web admin: **AdminUjian**. Jangan mengganti.
2. SEMUA teks UI (label, tombol, popup, error, email, dsb.) dalam **Bahasa Indonesia**. Copy popup WAJIB persis seperti Lampiran 18.1.
3. Identifier kode, nama variabel, dan komentar: Inggris; teks yang tampil ke user: Indonesia.

## 14.2 Prinsip arsitektur (pelanggaran = gagal review)

4. **Server-authoritative**: semua keputusan (valid token, mulai/habis waktu, kunci, counter keluar paksa) dihitung di Worker. Client hanya melapor & menampilkan.
5. **Tidak ada rahasia di APK.** Satu-satunya konstanta tertanam: public verify key Ed25519 + hash tanda tangan APK (keduanya bukan rahasia).
6. **Tidak pernah log** plaintext token, password, link form, atau kunci kripto.
7. Waktu: simpan UTC; tampil WIB; `server_time` di SEMUA response; timer client selalu dire-sync dari server.
8. Tidak memakai: WebSocket/Durable Objects, KV untuk tulisan rutin, API berbayar, layanan pihak ketiga berbayar.
9. Heartbeat 90 dtk (±10% jitter), event dibatch, monitor 1 request agregat — kuota free tier tidak boleh diboroskan.
10. Gunakan hanya dependensi di Bagian 13; penambahan lain harus punya alasan kuat dan tidak berbayar.

## 14.3 Batasan platform (jangan coba hal yang memang dilarang OS)

11. JANGAN panggil `WifiManager.setWifiEnabled` atau toggle data programatik — pakai `Settings.Panel.ACTION_INTERNET_CONNECTIVITY`.
12. JANGAN berusaha memblokir tombol home secara paksa — pakai deteksi AppState + counter + opsi screen pinning.
13. JANGAN pakai Device Owner / MDM / kiosk penuh yang tidak bisa dibatalkan siswa. YANG DIIZINKAN: `startLockTask()` untuk **screen pinning yang dikonfirmasi pengguna** (selalu didampingi deteksi keluar + counter + audit; lihat DECISIONS 2026-11-30 "Kunci layar ujian").
14. Screenshot/recording dicegah dengan FLAG_SECURE (expo-screen-capture); jangan berharap bisa memblokir screen-record sistem di perangkat root.

## 14.4 Kripto

15. Ikuti Bagian 10 persis: ECDH P-256 ephemeral + HKDF-SHA256 + AES-256-GCM + tanda tangan Ed25519.
16. IV/nonce selalu baru dari CSPRNG; kunci ephemeral dihapus setelah pakai; kunci tidak pernah masuk log/persisten.
17. Token & token cadangan disimpan sebagai HMAC-SHA256(token + TOKEN_PEPPER); plaintext token hanya ada: saat generate (di response admin, sekali) dan di kartu token cetak.

## 14.5 Kualitas kode

18. TypeScript strict, tanpa `any`; validasi input di server (schema parser, mis. zod); error konsisten dengan kode di 6.1.
19. D1 migrations terurut & idempotent; tabel sesuai Bagian 5 (nama kolom boleh disesuaikan minimal, struktur & indeks harus setara). Pengecualian terdokumentasi: migrasi yang sudah ter-apply **tidak boleh diedit**, dan `0005` (`ALTER TABLE ADD COLUMN`) serta `0007` (rebuild tabel `ujian`, wajib setelah data bisnis kosong) hanya aman dijalankan sekali lewat alur Wrangler normal — lihat `docs/SISA-PEKERJAAN.md` §2.
20. Komponen UI mengikuti prinsip PLAN 12.3–12.4 + palet 12.2; tanpa framework CSS lain; tanpa mode gelap.
21. AdminUjian mobile-first: uji di 360px width; tabel jadi kartu di <768px.
22. Tanpa placeholder, tanpa TODO yang tertinggal, tanpa fitur "stub" yang pura-pura jalan. Fitur yang belum dibangun tidak boleh muncul di UI.

## 14.6 Proses build (EAS, hemat kuota 15 build/bulan)

23. Iterasi UI harian: Expo Go (layar tanpa native) atau dev build sekali; JANGAN rebuild APK untuk perubahan JS.
24. Build APK rilis hanya di milestone (Bagian 15) dengan budget tercantum.
25. `eas.json`: profil `preview`/`production` = APK release. Hermes, ProGuard, resource shrinking, versi SDK, dan arsitektur diatur di `apps/mobile/app.config.ts` (sumber kebenaran; shrink resources dimatikan, lihat §9.8).

## 14.7 Definition of Done per fitur

26. Fungsi sesuai spesifikasi bagian terkait; checklist pengujian terkait lulus (Bagian 16); tidak ada error di log; teks Indonesia; angka kuota (heartbeat/monitor) sesuai; event yang relevan tercatat.
27. Kalau ada konflik antara ide AI eksekutor dan dokumen ini → dokumen ini menang. Kalau ada yang TIDAK diatur di dokumen ini → pilih opsi paling sederhana yang server-authoritative, lalu catat keputusannya di `DECISIONS.md`.

---

# 15. Roadmap dan Milestone

> Urutan dibuat agar tiap milestone punya hasil yang bisa dites. Total kebutuhan build EAS Android: **8 dari 15 build/bulan** — sisa 7 dipakai sebagai cadangan iterasi perbaikan bug di M7 dan pasca rilis.

| Milestone | Isi | Build EAS | Acceptance criteria |
|---|---|---|---|
| M0 (0 build) | Setup monorepo, akun Cloudflare, D1 + migrations, secrets, Worker hello + SPA shell online | 0 | `wrangler deploy` sukses; halaman admin blank terbuka di domain workers.dev |
| M1 (0 build) | Admin: login+auto-logout, CRUD jurusan/kelas/siswa, import CSV, CRUD ujian (link terenkripsi), generate token, kartu token cetak | 0 | Semua B1-B8 berfungsi; kartu token tercetak dari HP browser |
| M2 (1 build dev-client) | Mobile: S1-S3 (splash, login, beranda, riwayat) + modul `ujianku-core` versi awal (stub preflight) untuk dev client | 1 | Login siswa dari HP fisik sukses; daftar ujian muncul |
| M3 (2 build) | Mobile: S4-S5 token + preflight lengkap (ujianku-core v1: emulator/root/CA/multi-window/signature), claim API A3 + kripto envelope (Bagian 10) | 2 | Claim di HP asli sukses; WebView membuka form; emulator ditolak |
| M4 (2 build) | Mobile: S6 panel ujian (timer, baterai, kecerahan, panel internet, petunjuk, selesai), heartbeat, popup 60 dtk, konfirmasi dini, deteksi keluar 3x + TERKUNCI + token cadangan | 2 | Checklist 16.1 items 1-14 lulus di HP fisik |
| M5 (0 build) | Admin: monitor realtime 15 dtk + events, terbitkan token cadangan, ekstra waktu, ekspor CSV x2, berita acara, settings | 0 | Checklist 16.2 lulus |
| M6 (1 build) | Keamanan APK final: NSC config plugin, ProGuard on + resource shrinking **off**, signature check on, offline queue + grace submit, clock tamper | 1 | Checklist 16.3 lulus; hash tanda tangan ada di `resources.arsc`; ukuran bukan syarat (N4=C) |
| M7 (2 build) | Uji lapangan penuh 1 kelas (36 siswa simulasi), perbaikan bug, hardening copy, rilis v1.0.0 + distribusi via guru | 2 | Uji lapangan lulus; berita acara dihasilkan |

Setelah v1.0.0: pemeliharaan via EAS Update (JS OTA, gratis) untuk perbaikan UI/logika — tidak menghabiskan kuota build.

---

# 16. Rencana Pengujian

## 16.1 Checklist mobile (HP fisik Android 10+; tambahan Android 8 & 14)

1. Login siswa valid/salah; pesan error jelas; rate limit 5x.
2. Login perangkat kedua saat ujian berjalan → ditolak dengan pesan benar.
3. Login perangkat kedua di luar ujian → perangkat pertama ter-logout (401) dan tercatat.
4. Token salah → error; token sudah dipakai → error; token milik orang lain → error.
5. Claim saat di luar window → ditolak `DI_LUAR_JADWAL`.
6. Preflight: emulator (coba di BlueStacks) ditolak; HP asli lolos.
7. Preflight: dengan CA HttpCanary terpasang → ditolak + event `USER_CA_BLOKIR`.
8. Split-screen **sebelum** "Saya Siap" → claim ditolak (pemeriksaan layar); split-screen **setelah** masuk ujian → form tertutup + event + sesi langsung TERKUNCI (bukan 3x).
8b. Aplikasi mengambang/PiP di atas layar → form tertutup; bila bertahan >10 dtk tercatat 1 pelanggaran; 3x → TERKUNCI.
8c. Tombol Selesai (MANUAL) saat split-screen/aplikasi mengambang → ditolak dengan pesan `windowGuard.finishBlocked`; finish otomatis saat waktu habis tetap selesai.
9. Home keluar >5 dtk → counter nambah; kembali < toleransi → lanjut sisa waktu server.
10. 3x keluar paksa → TERKUNCI; token cadangan salah → tetap terkunci; benar → lanjut, counter reset.
11. Screenshot (tombol power-volume) → hitam; listener → event tercatat.
12. Screen record → hasil hitam.
13. Timer: ubah jam HP maju/mundur 10 menit → timer tidak berubah (ikuti server) + event `CLOCK_TAMPER`.
14. Popup 60 dtk: tombol Mengerti terkunci 5 dtk lalu aktif.
15. Tombol Selesai → konfirmasi; batal → tetap di ujian.
16. Selesai MANUAL → status SELESAI; token tidak bisa dipakai lagi.
17. Deteksi halaman konfirmasi Google Forms → toast + flag `submitted_detected`.
18. Airplane mode 3 menit → overlay offline; nyalakan → flush antrean; sisa waktu sinkron server.
19. HP dimatikan 2 menit → nyalakan → login → kembali ke ujian dengan sisa waktu benar (bukan diulang).
20. Waktu habis saat online → WebView tertutup otomatis, layar WAKTU_HABIS.
21. Waktu habis saat offline sedang submit → grace ≤120 dtk, event `GRACE_SUBMIT_OFFLINE`, lalu tutup.
22. Baterai <20% peringatan; keep-awake aktif (layar tidak padam selama ujian).
23. Tombol kecerahan berfungsi; panel internet terbuka & kembali ke aplikasi.
24. Ekstra waktu +2 menit dari admin → timer bertambah, event tercatat.
25. APK di-unpack-ubah-resign → preflight menolak (signature check).
26. **Scan QR token**: kartu token cetak dipindai dari layar token → 6 kotak terisi otomatis; QR rusak/bukan token → pesan jelas; izin kamera ditolak → panduan membuka izin.
27. **Tombol volume diblokir (U18)**: selama S6, tombol naik/turun/bisukan tidak mengubah volume apa pun, panel volume tidak muncul, dan tidak memicu deteksi aplikasi mengambang.
28. **Panggilan senyap (U19)**: dengan izin Jangan Ganggu diberikan, panggilan/notifikasi tidak berdering/bergetar selama S6; setelah selesai filter DND dipulihkan. Tanpa izin: perilaku v8, tidak mengunci sesi.
29. **APK v11 sinyal perangkat**: di HP asli normal, preflight lolos dan cepat (±4 dtk untuk probe sensor); tidak ada pesan mencurigakan; server menerima `signals` (cek log/event).
30. **APK v11 emulator**: AVD/BlueStacks ditolak dengan pesan emulator; event `EMULATOR_BLOKIR` memuat `{skor, flags}`.
31. **APK v11 virtual Android/cloner**: VMOS Pro, VPhoneOS, Virtual Master, Parallel Space (uji satu per satu bila tersedia) ditolak atau minimal muncul `PERANGKAT_MENCURIGAKAN` (sesuai mode). Catat hasil nyata per alat untuk menyetel bobot.
32. **APK v11 aksesibilitas**: dengan auto-clicker berbasis aksesibilitas aktif, perangkat hanya ditandai (tidak memblokir TalkBack/pembaca layar — uji keduanya).
33. **Monitor Catatan (web)**: baris dengan flag/risiko perangkat/perlu dicek menampilkan ringkasan di tabel desktop dan tombol **Lihat detail**; panel berisi SEMUA kejadian, skor + seluruh alasan risiko, dan tanda perlu dicek; bisa dibuka/tutup dengan keyboard (Esc) dan rapi di 360px.
34. **Satu sesi ujian per siswa**: saat sesi ujian masih BERJALAN, membuka ujian lain tidak menampilkan tombol mulai aktif dan claim ditolak dengan pesan jelas.

## 16.2 Checklist admin web

1. Login di HP (360px), tablet, laptop — semua nyaman dipakai.
2. Auto-logout: login browser kedua → browser pertama ter-logout dengan pesan benar. Login guru kedua juga memutus sesi guru pertama.
3. CRUD ujian: link form tersimpan terenkripsi (cek DB: bukan plaintext); tidak ada input durasi; jadwal buka/tutup wajib valid.
4. Aktivasi ujian (DRAF→AKTIF) langsung membuat token untuk semua siswa kelasnya; badge fase tampil benar (Draf/Belum dimulai/Berlangsung/Berakhir/Selesai/Dibatalkan).
5. Kartu token: token unik & benar, QR hanya di lembar cetak, QR terbaca aplikasi siswa.
6. Monitor: status siswa update ≤15 dtk; flag merah muncul; kolom token menampilkan jumlah token cadangan terpakai.
7. Terbitkan token cadangan dari monitor; siswa bisa lanjut; batas 1–3 di Pengaturan.
8. Ekspor CSV terbuka di Excel tanpa karakter rusak (BOM).
9. Berita acara cetak rapi A4 tanpa baris durasi input.
10. Import CSV 36 siswa sukses; duplikat username ditolak dengan pesan jelas.
11. Akun guru: hanya kelas yang ditugaskan; menu Pengaturan & Akun tidak muncul; ujian guru lain tidak terlihat; nonaktif/reset password langsung memutus sesi guru.
12. Siswa yang sedang ujian: tombol hapus/nonaktif/reset password/ubah nama ditolak dengan pesan jelas.
13. Pengaturan: batas keluar paksa & token cadangan hanya menerima 1–3 (bawaan 3).
14. Pengaturan: mode pemeriksaan perangkat (Longgar/Seimbang/Ketat) tersimpan dan berlaku; hanya OWNER yang bisa membuka halaman; perubahan tercatat `ADMIN_ACTION`.

## 16.3 Checklist server & kripto

1. `ends_at` = `window_end` ujian (+ extra_time bila diberikan) — verifikasi via API; semua siswa punya deadline jam yang sama.
2. Ciphertext claim tidak bisa didekripsi tanpa token (uji replay & kunci salah).
3. Tanda tangan Ed25519 gagal verifikasi bila payload diubah 1 byte.
4. Rate limit 5 kegagalan/IP/10 menit aktif.
5. Semua response memuat `server_time`.
6. Simulasi D1 limit (opsional): heartbeat diatur 60 dtk + 50 kelas simulasi via script → pastikan pengukuran sesuai Bagian 4.
7. Link di DB terenkripsi; log tidak memuat token/link/kunci (grep audit).

---

# 17. Risiko dan Batasan (Jujur 100%)

| Risiko | Realita | Mitigasi yang sudah di plan |
|---|---|---|---|
| HP pribadi siswa bervariasi (Android 8-15, RAM kecil) | WebView form + panel bisa berat di HP lawas | APK kecil, tanpa animasi berat; tes di HP lawas di M7 |
| Emulator tingkat lanjut (spoof root/fingerprint) | Deteksi heuristik bisa di-spoof | Kombinasi cek + audit; kecurangan tingkat ini butuh keahlian & jejak di log |
| Floating app overlay | Tidak ada API resmi; overlay yang tidak mengambil fokus tidak terdeteksi | Deteksi tidak langsung via fokus layar (blokir form + pelanggaran 3x) + FLAG_SECURE + pengawasan manusia; batasan didokumentasikan (pemilik menerima 6 Des) |
| Volume/dering HP & panggilan masuk | Aplikasi biasa tidak bisa memblokir panggilan; mode senyap dibatasi sebagian ROM (uji v8: WA tetap bergetar/berbunyi di Samsung) | v8: volume media/notifikasi/dering diturunkan otomatis + dipulihkan, panggilan tidak dihitung pelanggaran. v9 (7 Des): tombol volume diblokir + izin Do Not Disturb opsional (Opsi A); bila ditolak, perilaku kembali ke v8 |
| URL form terlihat via CA user di WebView perangkat root tersembunyi | Batasan WebView | Blokir CA user + blokir root di gate; sisanya risiko tercatat |
| Root yang menyembunyikan diri | Cek `su`/Magisk bisa gagal | Diterima; dampak: siswa bisa intercept WebView — tetap tidak bisa memanipulasi server/timer |
| Deteksi VM/emulator tidak 100% (VMOS/VPhoneOS/cloud phone) | Sinyal klien bisa diakali; container tertentu bisa memalsukan path/properti | Skor multi-keluarga + korelasi + audit `PERANGKAT_MENCURIGAKAN`; pengawasan guru tetap utama; bobot disetel dari hasil uji nyata (PLAN 16.1 #29–32) |
| Perangkat jujur terblokir (tablet, HP tanpa SIM, ROM vendor) | Deteksi perangkat bisa salah | Mode Longgar untuk sementara, sinyal lemah hanya menandai (tidak memblokir), bukti kuat yang memblokir, dan semua keputusan tercatat |
| Siswa pinjam HP teman | Device binding mengganti sesi | Login luar ujian mengganti perangkat (tercatat); saat ujian ditolak; guru bisa audit |
| D1 limit kena (hari ekstrem >69 kelas-ujian) | Query gagal sampai tengah malam UTC | Monitoring kuota di dashboard Cloudflare; turunkan heartbeat ke 120 dtk lewat settings tanpa redeploy |
| Cloudflare workers.dev kadang diblokir jaringan sekolah | Domain subdomain bisa terfilter | Opsi: pasang domain sekolah (gratis di Cloudflare) |
| Expo EAS antrean lambat saat ramai | Build bisa menunggu >90 menit | Budget **15 build/bulan** (kuota free tier); roadmap memakai 8, sisa 7 cadangan |
| Kuota D1 write ditegakkan sejak Sep 2026 | Sudah dihitung di Bagian 4 | Heartbeat 90 dtk + batching |
| Ini proyek siswa: keberlanjutan | Satu orang menanggung semua | Dokumen ini + berita acara otomatis mengurangi ketergantungan; kode TypeScript terstandar mudah disambung |

---

# 18. Lampiran

## 18.1 Copywriting popup (persis, bahasa Indonesia)

1. **Waktu hampir habis (T-60 dtk)**
   - Judul: "Waktu hampir habis!"
   - Isi: "Sisa waktumu 60 detik. Segera kirim jawabanmu di form sekarang. Aplikasi akan menutup ujian otomatis saat waktu habis."
   - Tombol: "Mengerti" (nonaktif 5 detik, lalu aktif).
2. **Konfirmasi selesai dini**
   - Judul: "Yakin sudah selesai?"
   - Isi: "Pastikan jawabanmu SUDAH dikirim di form. Setelah keluar, kamu tidak bisa masuk lagi ke ujian ini kecuali pengawas memberi token cadangan."
   - Tombol: "Periksa jawaban dulu" (kembali) | "Ya, saya sudah selesai" (finish).
3. **Peringatan keluar paksa (saat kembali ke aplikasi)**
   - Judul: "Keluar paksa tercatat"
   - Isi: "Kamu keluar dari aplikasi saat ujian berjalan. Tercatat {n} dari {maks} kali. Setelah {maks} kali, ujianmu terkunci dan hanya bisa dilanjutkan dengan token cadangan dari pengawas."
   - Tombol: "Lanjutkan ujian". `{maks}` diisi dari pengaturan `max_exit_forced` (bawaan 3); teks tetap persis selain dua angka itu.
4. **Overlay offline**
   - Judul: "Koneksi terputus"
   - Isi: "Waktu ujian TETAP BERJALAN. Periksa Wi-Fi atau paket datamu lewat tombol Jaringan. Ujianmu akan dilanjutkan otomatis saat koneksi kembali.\nMemeriksa ulang dalam {x} detik. Batas toleransi: {toleransi} menit."
5. **Layar terkunci (S7)**
   - Judul: "Ujian terkunci"
   - Isi: "Kamu telah keluar paksa {maks} kali. Minta TOKEN CADANGAN dari pengawas, lalu masukkan di bawah ini." (`{maks}` dari pengaturan, bawaan 3)
   - Input: 8 kotak token cadangan. Tombol: "Lanjutkan Ujian".
6. **Waktu habis**
   - Judul: "Waktu habis"
   - Isi: "Waktu ujian sudah berakhir dan aplikasi menutup form. Jika jawabanmu sudah terkirim, tidak ada yang perlu dikhawatirkan."
7. **Preflight gagal (per tipe)**
   - Emulator: "Aplikasi terdeteksi berjalan di emulator/VM. Ujian hanya boleh diikuti dari HP asli. Perangkatmu juga sudah dicatat di server."
   - CA user: "Terdeteksi sertifikat keamanan pihak ketiga (mis. aplikasi perekam jaringan) di HP-mu. Lepas dulu, lalu ulangi pemeriksaan. Kejadian ini dicatat di server."
   - Root: "HP-mu terdeteksi dalam kondisi rooted. Untuk menjaga kejujuran ujian, kamu tidak bisa mengikuti ujian dari HP ini."
   - Signature: "APK terdeteksi tidak asli atau telah dimodifikasi. Minta pengawas membagikan APK resmi."
8. **Baterai rendah**
   - Isi: "Baterai {persen}%. Sebaiknya sambungkan charger sekarang. Waktu tetap berjalan saat HP mati."
9. **Waktu tambahan diberikan (toast)**
   - Isi: "Pengawas memberi tambahan {menit} menit. Gunakan dengan baik."
10. **Grace submit offline**
    - Judul: "Waktu habis — menyelamatkan jawaban"
    - Isi: "Menunggu pengiriman jawaban terakhir (maksimal {grace} detik). Jangan tutup aplikasi."
11. **Layar tidak satu layar penuh (split-screen / aplikasi mengambang)**
    - Judul: "Layar ujian ditutup sementara"
    - Isi split-screen: "Ujian harus berjalan di satu layar penuh. Tutup mode split-screen (tarik pembatas layar), lalu kembali ke aplikasi ini."
    - Isi aplikasi mengambang: "Ada aplikasi lain di atas layar ujian. Tutup aplikasi mengambang atau jendela kecil itu, lalu kembali ke aplikasi ini."
    - Keterangan tambahan: "Waktu ujian tetap berjalan."
    - Tombol Selesai saat layar tidak aman (MANUAL): "Kamu belum bisa menekan Selesai selama layar ujian tidak dalam satu layar penuh. Tutup split-screen atau aplikasi mengambang, lalu coba lagi."
12. **Izin mode senyap / Jangan Ganggu (APK v9)**
    - Judul: "Mode senyap selama ujian"
    - Isi: "Supaya panggilan dan notifikasi tidak mengganggu, izinkan UjianKu menyalakan Jangan Ganggu selama ujian. Setelah ujian selesai, pengaturan HP-mu dikembalikan seperti semula."
    - Tombol: "Buka izin Jangan Ganggu". Panel ini **inline dan opsional/non-blocking** di layar Pemeriksaan Perangkat (bukan popup terpisah): siswa dapat melanjutkan ujian tanpa menekan apa pun, sehingga tidak ada tombol "Lewati" terpisah (diputuskan pemilik 9 Des 2026).
    - Status: "Izin Jangan Ganggu sudah aktif." / "Izin Jangan Ganggu belum diberikan. Panggilan dan notifikasi masih bisa berbunyi."
13. **Pemindai QR token (layar token)**
    - Petunjuk: "Arahkan kamera ke QR di kartu token."
    - Gagal: "QR bukan token UjianKu." Kamera ditolak: "Izin kamera belum diberikan. Buka pengaturan untuk mengizinkan kamera."

## 18.2 Format CSV import siswa

```csv
username,password,nama_display,kelas,jurusan
farhan12,f4rh4n!!,Farhan Ramadhan,XI RPL 1,RPL
siti23,s1t1#Aja,Siti Nurhaliza,XI RPL 1,RPL
budi34,budi1234,Budi Santoso,XI AKL 2,AKL
```

Aturan: header WAJIB persis; kelas baru otomatis dibuat **oleh pemilik** (guru hanya bisa mengimpor ke kelas yang sudah ditugaskan dan tidak bisa membuat jurusan/kelas baru); jurusan opsional untuk SMA; password wajib >= 6 karakter; duplikat username → baris ditolak dengan laporan per baris.

## 18.3 Struktur berita acara (print A4)

- Header: logo monokrom, "BERITA ACARA UJIAN HARIAN", judul ujian, mapel, tanggal, kelas/jurusan, guru pengawas.
- Tabel kehadiran: No, Nama, Username, Mulai (WIB), Selesai (WIB), Durasi Efektif, Mode Selesai, Catatan (counter keluar paksa, offline total, flag).
- Bagian anomali: daftar event merah kronologis.
- Bagian token cadangan yang diterbitkan: waktu, untuk siapa, oleh siapa.
- Tanda tangan: Guru Pengawas (1), Guru Mata Pelajaran (1), Kepala Program (1).
- Footer: "Dihasilkan otomatis oleh AdminUjian pada {timestamp WIB}".

## 18.4 Glosarium

- **Claim**: pertukaran token ujian dengan sesi ujian + link terenkripsi (A3).
- **Keluar paksa**: kejadian aplikasi meninggalkan foreground >5 dtk atau masuk multi-window saat ujian, terdeteksi aktif.
- **Gangguan**: HP mati/crash (heartbeat hilang tanpa exit event) — tidak mengisi counter.
- **Grace submit**: jendela ≤120 dtk untuk menyelesaikan submit yang sudah berjalan saat waktu habis sambil offline.
- **Envelope**: paket `{ciphertext, iv, tag, server_ecdh_pub, server_sig}` dari endpoint claim.

---

Dokumen ini selesai. Siap diserahkan ke AI eksekutor dengan urutan: `AGENTS.md` (ringkasan Bagian 14) + dokumen ini + `DECISIONS.md` (keputusan yang lebih baru menang).




