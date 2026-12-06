# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — ini satu-satunya daftar antrean kerja, bukan arsip.**
> Rujukan aturan: `AGENTS.md` + `docs/PLAN-UjianKu-AdminUjian.md`; keputusan teknis di `DECISIONS.md`.
> **Terakhir diperbarui: 6 Desember 2026** (uji HP v7 oleh pemilik; perbaikan bug monitor/cetak/pesan token; deploy ulang).

---

## 0. Status singkat per 6 Desember 2026

| Hal | Kondisi nyata |
|---|---|
| Kode lokal | Bersih dari TODO/`any`/placeholder; `npm run typecheck` lulus 4 workspace. |
| Uji lokal 5 Des malam | `test:smoke` (termasuk split-screen SPLIT→TERKUNCI, FLOATING 3x, finish FLOATING 409, pass preflight sekali pakai/terikat device, monitor flag pra-sesi), `test:ui` (8 halaman 360/1024px), `test:logic` (termasuk classifier layar), `test:envelope` — semuanya lulus. |
| Produksi | **Ter-deploy 6 Des 2026**: Worker versi **`b9771e93-41c6-473e-bd7d-226527dc90c8`** (perbaikan monitor + pesan token + cetak kartu); `/health` OK + `server_time` ada. Migrasi `0006` sudah ter-apply. |
| D1 produksi | Berisi **data uji pemilik** (ujian uji + siswa + sesi/event dari pengujian APK v7). 8 pengaturan bawaan. 1 akun OWNER `pemilik.ujianku`. Cadangan sebelum reset ada di luar repo. **Kosongkan lagi sebelum ujian nyata** (§5.5a PANDUAN). |
| APK | **`ujianku-v8-arm.apk`** = build EAS `2078999e-d3ce-44f7-8111-1f6cd6028526`, versionCode **8**, commit `65ac2cf`, **48.406.268 byte**, SHA-256 `1e582f95…c0e84cc1`, sertifikat `6490A63A…74B4`, 2 ABI, memuat audio/call guard. Menggantikan v7 (`482ef151`) yang sudah diuji U1–U14. **U16/U17 + regresi cepat v8 belum diuji HP.** v7 disimpan sebagai rollback. |
| Kuota build | Desember terpakai **7** (1, 3×2, 4, 5 pagi v6, 5 malam v7, 6 Des v8) dari 15 → sisa ±8. |
| Blocker | U10 (emulator, PC belum kuat); temuan aplikasi mengambang non-fokus (batasan Android); permintaan volume/panggilan menunggu keputusan pemilik. |

---

## 1. Uji HP fisik APK v7 (wajib sebelum ujian nyata)

APK v7 mengubah deteksi layar, kiosk, dan alur Selesai, jadi butir terkait perlu diuji ulang di HP fisik
Android 10+. Hasil v6 (5 Des) tetap tercatat sebagai riwayat, bukan bukti untuk v7.

| # | Yang harus diuji | Status v7 |
|---|---|---|
| U1 | Dialog sematan muncul, konfirmasi, HP terkunci di aplikasi | ✅ lulus (6 Des) |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | ✅ lulus (6 Des) |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | ✅ lulus (6 Des) |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | ✅ lulus (6 Des) |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | ✅ lulus (6 Des) |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | ✅ lulus (6 Des) |
| U7 | **Split-screen setelah "Saya Siap"** → form tertutup + sesi langsung TERKUNCI; split sebelum "Saya Siap" → claim ditolak | ✅ lulus (6 Des) |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | ✅ lulus (6 Des) |
| U9 | Token → preflight → "Saya Siap" → langsung masuk layar ujian, form termuat | ✅ lulus (6 Des) |
| U10 | Emulator ditolak, HP asli lolos | ⏸ **ditunda** — PC pemilik belum kuat menjalankan emulator |
| U11 | APK di-unpack/resign → preflight menolak | ✅ lulus (6 Des) |
| U12 | **Aplikasi mengambang/PiP** di atas layar → form tertutup; >10 dtk = 1 pelanggaran; 3x → TERKUNCI | ✅ lulus (6 Des; browser mengambang terdeteksi) |
| U13 | **Tombol Selesai saat layar tidak aman**: tekan Selesai (manual) saat split-screen/aplikasi mengambang → **ditolak + pesan, ujian tetap berjalan**. **Waktu habis** (otomatis) → ujian **tetap selesai otomatis**, tidak nyangkut di layar blokir | ✅ lulus (6 Des) |
| U14 | **Pemeriksaan perangkat kedaluwarsa**: lolos preflight, diamkan **>10 menit**, lalu tekan "Saya Siap" → aplikasi otomatis memeriksa ulang + menampilkan pesan, lalu tombol bisa ditekan lagi dan berhasil (bukan error buntu) | ✅ lulus (6 Des) |
| U15 | **HP tanpa sematan layar** (fitur tidak didukung atau siswa menolak dialog): ujian tetap berjalan normal; deteksi split-screen & aplikasi mengambang tetap aktif; tidak crash dan tidak terkunci hanya karena sematan tidak aktif | ⚠️ sebagian (6 Des, Samsung): menolak sematan tidak mengunci; split-screen setelahnya mengunci (sesuai kebijakan). Kalkulator mengambang **non-fokus** tidak terdeteksi (batasan Android, lihat §2). |
| U16 | **Panggilan masuk saat ujian**: terima panggilan (atau biarkan berdering), lalu kembali ke aplikasi → **tidak** dihitung keluar paksa, sesi tidak terkunci, timer tetap sesuai server | ⬜ belum (APK v8) |
| U17 | **Volume otomatis**: saat ujian aktif, volume media/notifikasi/dering turun (best-effort); setelah Selesai/keluar aplikasi volume kembali seperti semula; bila aplikasi mati saat ujian, volume pulih saat aplikasi dibuka lagi | ⬜ belum (APK v8) |

**Catatan uji:** U1–U15 di atas adalah hasil uji **APK v7** (6 Des). APK v8 menambahkan mode senyap ujian
dan pengecualian panggilan, jadi sebelum dipakai: uji **U16 + U17**, lalu regresi cepat **U1, U2, U4, U5,
U7, U12** di HP fisik. U7/U10/U12 butuh HP yang mendukung split-screen/PiP dan emulator. Jangan menyatakan
fitur native lulus hanya dari typecheck.

### Panduan singkat U13–U15 (bahasa sehari-hari)

**U13 — "Selesai" saat layar tidak aman**
1. Masuk ujian, lalu buat layar tidak aman (split-screen atau aplikasi mengambang). Tekan **Selesai**.
2. **Harus terjadi:** muncul pesan *"Kamu belum bisa menekan Selesai selama layar ujian tidak dalam satu layar penuh…"*, popup konfirmasi tertutup, dan **ujian tetap berjalan** (timer jalan terus, form tetap tertutup).
3. Tutup split-screen/aplikasi mengambang → form terbuka lagi → tekan Selesai → baru boleh selesai.
4. Uji bagian otomatis: buat ujian uji durasi 1 menit, biarkan aplikasi mengambang/split-screen aktif saat waktu habis. **Harus terjadi:** aplikasi otomatis masuk layar Selesai/Waktu habis, **bukan** tertahan di layar blokir. Ini karena penutupan otomatis dipicu jam server, bukan tombol siswa.

**U14 — pemeriksaan perangkat kedaluwarsa**
1. Masuk ke layar Pemeriksaan Perangkat sampai semua centang hijau dan tombol "Saya Siap" aktif.
2. **Diamkan di layar itu ±11 menit.** Jangan tekan "Periksa ulang" (itu justru memperbarui masa berlaku pemeriksaan). Layar boleh disentuh sesekali agar HP tidak tidur.
3. Setelah >10 menit, langsung tekan **"Saya Siap"**.
4. **Harus terjadi:** percobaan pertama ditolak, aplikasi menampilkan pesan pemeriksaan kedaluwarsa + menjalankan pemeriksaan ulang otomatis; setelah selesai, tombol bisa ditekan lagi dan percobaan kedua berhasil masuk ujian.
5. Kalau tombol mati permanen, error terus berulang tanpa pemeriksaan ulang, atau halaman macet → itu bug.
6. Kenapa diuji: pemeriksaan perangkat sekarang **sekali pakai + berlaku 10 menit** (supaya tidak bisa dipakai ulang untuk ujian lain). Aplikasi harus pulih sendiri, bukan menyuruh siswa keluar-masuk aplikasi.

**U15 — HP yang sematan layarnya tidak didukung/ditolak**
1. Saat dialog Android **"Sematkan layar ini?"** muncul setelah masuk ujian, pilih **"Tidak"/"Batal"** (jangan konfirmasi).
2. **Harus terjadi:** layar ujian tetap terbuka, timer tetap berjalan, form tetap bisa dikerjakan, aplikasi tidak crash, dan **tidak ada sanksi "terkunci" hanya karena menolak sematan**.
3. Tetap di ujian, lalu buka aplikasi mengambang/split-screen → form **harus tetap tertutup** (deteksi keamanan tidak ikut mati hanya karena sematan tidak aktif).
4. Keluar aplikasi (tombol Home) lebih dari 5 detik → counter keluar paksa **tetap** bertambah dan popup peringatan muncul.
5. Ulangi di HP yang memang tidak punya fitur sematan layar (atau diblokir kebijakan perangkat): ujian tetap jalan; di monitor guru muncul catatan `KIOSK_NOT_SUPPORTED` (bila platform menolak) atau tidak ada catatan khusus (bila siswa yang menolak dialog).
6. Catatan perilaku: selama sematan belum pernah dikonfirmasi, dialog sematan bisa muncul lagi saat siswa **kembali ke aplikasi** (misalnya setelah melihat notifikasi atau panel jaringan). Itu **bukan bug**; yang diuji adalah ujian tetap bisa dipakai dan deteksi tetap hidup. Kalau dialog terasa mengganggu saat uji, catat sebagai temuan agar aplikasi berhenti menawarkan sematan setelah beberapa penolakan.

---

## 2. Temuan yang masih terbuka / batasan yang diterima

| # | Lokasi | Temuan | Tingkat | Status/usulan |
|---|---|---|---|---|
| 39 | `worker/src/routes/app.ts` `/app/preflight` | Laporan preflight tetap berasal dari klien; tanpa attestation perangkat (Play Integrity = layanan eksternal) tidak bisa diverifikasi kriptografis. Pemilik menerima batasan ini 5 Des. | K | ✅ diterima; penanda kecurigaan dipertahankan |
| — | deteksi aplikasi mengambang | Android tidak menyediakan API overlay aplikasi lain. Deteksi FLOATING memakai sinyal fokus layar; overlay non-fokus tidak terdeteksi. Notification shade yang dibiarkan >10 dtk ikut dihitung pelanggaran (tradeoff). | S | ✅ diterima sebagai best-effort; tercatat di PLAN 9.4/17 dan DECISIONS |
| — | `worker/migrations/0005_event_dedupe.sql` | `ALTER TABLE ADD COLUMN` tidak idempoten bila DB dipulihkan tanpa tabel `d1_migrations`. Tidak diedit (dilarang); migrasi `0006` memakai pola rebuild yang idempoten. | S | ✅ didokumentasikan |
| — | `worker/src/lib/rate-limit.ts` | Pembatas N2 bersifat per-isolate (bukan terdistribusi). Penyalahgunaan ekstrem masih mungkin; N2 adalah mitigasi. Event yang ditolak kini ditandai `dropped_events` (K4 selesai). | R | ✅ diterima; catat bila kuota jadi masalah |
| K2 | `apps/mobile/app.config.ts` | Pemilik 5 Des memutuskan membiarkan izin `READ_MEDIA_IMAGES` (dibutuhkan listener screenshot Android ≤13). | S | ✅ tidak diubah |
| K5 | `apps/mobile` | Pemilik 5 Des memutuskan tetap APK-only (OTA belum aktif); setiap perbaikan JS mobile butuh APK baru. | S | ✅ tidak diubah |
| — | mesin pengembang | Tidak ada JDK/`apksigner`/`adb`. Verifikasi APK memakai SHA-256 file + isi `resources.arsc` + parsing APK Signing Block (sudah terbukti pada v6). Uji pasang APK tetap butuh HP + `adb`/pengiriman manual. | S | ✅ prosedur dicatat di PANDUAN §6.7 |
| — | `apps/admin` monitor | Kartu siswa menampilkan label flag; detail `via` (SPLIT/FLOATING) belum ditampilkan per baris. Tidak wajib untuk keamanan. | R | kandidat perbaikan kecil |
| B6 | `worker/src/lib/monitor.ts` + `apps/admin/src/lib/responseSchemas.ts` | Monitor menolak seluruh respons bila ada siswa **belum mulai** (`exit_forced_count`/`extra_time_sec` = null dari LEFT JOIN). Terjadi saat pemilik membuka monitor ujian yang punya siswa belum claim. | S | ✅ **diperbaiki 6 Des**: server menormalkan ke 0; validasi admin menerima null→0; smoke ditambah; deploy `b9771e93` |
| R1 | `apps/admin` TokenCards | Kartu cetak masih memuat baris "Token cadangan (diisi guru)" dan peringatan "Jangan bagikan…" yang menyesatkan (token terikat akun). | R | ✅ **diperbaiki 6 Des**: baris token cadangan dihapus; teks diganti "Token ini hanya berlaku untuk siswa tersebut."; keterangan halaman cetak diperbarui |
| R2 | `worker/src/routes/app.ts` | Pesan token salah terlalu umum; siswa tidak tahu bila memakai token milik siswa lain. | R | ✅ **diperbaiki 6 Des**: pesan dibedakan: token tidak ditemukan / bukan milik akun / bukan untuk kelas / token cadangan bukan milik akun |
| U15a | Samsung screen-pinning | Dialog sematan Samsung memakai tombol "Lain kali"/"Mengerti". Menolak sematan **tidak** mengunci; sesi terkunci karena **split-screen setelahnya** (kebijakan SPLIT = lock langsung) — bukan bug. Dialog bisa muncul lagi saat kembali ke aplikasi. | — | ✅ perilaku sesuai kebijakan; dicatat untuk sosialisasi |
| D1 | deteksi aplikasi mengambang | Aplikasi mengambang **non-fokus** (mis. kalkulator Floatee) tidak terdeteksi: Android tidak memberi API untuk overlay yang tidak mengambil fokus layar. Browser/Gemini yang mengambil fokus terdeteksi. | S | ✅ **diputuskan 6 Des**: batasan diterima & didokumentasikan; opsi Aksesibilitas ditolak |
| D2 | volume & panggilan masuk | Saat ujian, volume media/dering masih bisa diubah siswa; panggilan masuk bisa berdering dan (bila >5 dtk) berpotensi dihitung keluar paksa. | S | ✅ **diputuskan 6 Des & diimplementasikan di APK v8**: volume media/notifikasi/dering diturunkan otomatis (best-effort) + dipulihkan; panggilan masuk dikecualikan dari strike/blokir |

---

## 3. Keputusan pemilik 5 Desember 2026 (malam)

| # | Keputusan | Status |
|---|---|---|
| 1 | Split-screen saat ujian → form diblokir **dan sesi langsung TERKUNCI** (bukan 3x). | ✅ kode + server |
| 2 | Aplikasi mengambang/PiP → form diblokir; bertahan >10 dtk = 1 pelanggaran; 3x → TERKUNCI. Deteksi best-effort. | ✅ kode |
| 3 | Reset DB produksi: **semua data bisnis + semua akun admin dihapus**, **pengaturan dikembalikan ke bawaan**, owner baru dibuat. | ✅ selesai |
| 4 | Username owner baru: `pemilik.ujianku`; password acak ditampilkan sekali. | ✅ selesai |
| 5 | Cadangkan database sebelum dihapus. | ✅ `ujianku-backups\ujianku-produksi-20261205-210744.sql` (di luar repo) |

---

## 4. Sudah dikerjakan 5 Desember 2026 (malam)

| Area | Hasil |
|---|---|
| Mobile/native | Guard native `onWindowState` (split/PiP/fokus/resumed, ±750 ms, emit saat berubah, stop di `OnDestroy`); form diblokir total saat SPLIT/FLOATING (WebView tetap ter-mount agar jawaban tidak hilang); 1 event `MULTI_WINDOW` per episode (`via` SPLIT/FLOATING); `window_state` ikut heartbeat/finish; finish MANUAL ditolak saat layar tidak aman; preflight + claim memeriksa ulang layar; polling JNI 2 dtk dihapus (item #34/N14), polling kiosk 2 dtk + dipicu event; pengecualian dialog izin/sematan/panel jaringan/popup tetap dipertahankan. |
| Server | `MULTI_WINDOW via SPLIT` → lock langsung (CAS) + event `TERKUNCI` sekali; FLOATING = strike (3x); `window_state` di heartbeat/finish; finish MANUAL FLOATING 409 & SPLIT 423; CAS pada finish/heartbeat/event/expiry agar tidak ada balapan; pass preflight sekali pakai + terikat `device_fp` + TTL 10 menit; `dropped_events` (K4); monitor menampilkan flag MULTI_WINDOW/CLOCK_TAMPER pra-sesi; migrasi `0006` (kolom pass + 2 indeks). |
| Shared/admin | Tipe `WindowState`, skema `window_state`/`device_fp`; label `MULTI_WINDOW` = "Split-screen / aplikasi mengambang"; copy popup baru `POPUP_COPY.windowGuard`; detail event `MULTI_WINDOW` boleh `via`/`duration_ms`. |
| Uji otomatis | Smoke menambah 8 skenario keamanan baru + tetap lulus semua uji lama; logic-check menambah classifier layar; envelope lulus; UI-check 8 halaman 360/1024px lulus; typecheck 4 workspace lulus. |
| Dokumentasi | PLAN 9.3/9.4/17/18.1/5.2/16.1, AGENTS (batasan + kuota build), README (aturan + reset DB), PANDUAN (reset DB §5.5a, verifikasi APK tanpa JDK, versionCode v7, username owner), DECISIONS (7 entri baru), SISA (ditulis ulang ringkas). |
| Kebersihan | APK v1–v5, log/artefak EAS lokal, `worker/dist`, `.tmp-*.mjs`, `.prod.pub` dihapus; export `isUjiankuCoreAvailable`/`LogoMark` yang tak terpakai dirapikan; `backups/` masuk `.gitignore`. |
| Produksi | Migrasi `0006` remote; DB dikosongkan + settings bawaan + owner `pemilik.ujianku`; Worker `4bcc3046` + web baru (`index-DRnLkT84.js`) ter-deploy; login owner & dashboard 0 diverifikasi lewat API. |
| APK | Build EAS `482ef151` selesai; artefak diunduh & diverifikasi (SHA-256, sertifikat, `resources.arsc`, ABI, isi bundle). Disimpan sebagai `ujianku-v7-arm.apk` (gitignored). |
| Uji HP v7 (6 Des) | U1–U9 & U11–U14 lulus di HP fisik; U10 ditunda (PC belum kuat emulator); U15 diuji di Samsung: menolak sematan aman, split-screen tetap terkunci, browser mengambang terdeteksi, kalkulator non-fokus tidak terdeteksi. |
| Perbaikan 6 Des | Bug monitor (null counters) + validasi admin; cetak kartu token (hapus baris token cadangan, perjelas teks); pesan token salah/bukan milik akun; smoke test monitor tanpa sesi; deploy Worker `b9771e93` (admin + server). |
| APK v8 (6 Des) | Mode senyap ujian: media/notifikasi/dering diturunkan ke 0 (best-effort) dan dipulihkan; panggilan masuk dikecualikan dari blokir/strike (`in_call`/`last_call_at`); overlay non-fokus diterima sebagai batasan. Build EAS `2078999e`, versionCode 8, terverifikasi (SHA-256, sertifikat, `resources.arsc`, ABI, isi dex/bundle). |

---

## 5. Kesesuaian dokumen vs kode (setelah pembaruan)

| # | Dokumen | Klaim | Kenyataan |
|---|---|---|---|
| 105 | PLAN 18.1 | 10 butir copy | `copy.ts` menambah string `windowGuard` dan `submittedDetected`/`backBlocked`/`keepInside` (sudah di PLAN 18.1). |
| 110 | PLAN 13.2 | `@noble/*` untuk mobile | Dipakai `packages/shared`; worker memakai WebCrypto (sesuai PLAN). |
| 119 | PLAN 7.1 S4 | Info ujian terkait token | Menampilkan semua ujian `bisa_claim`. |
| 124 | PLAN 9.3/9.4 | Deteksi multi-window | ✅ diperbarui: guard native + SPLIT lock + FLOATING best-effort. |
| 125 | PLAN 11.1 W3 | Wizard buat ujian | Satu modal panjang (diputuskan 5 Des, K8). |
| 126 | AGENTS §3 / PLAN 14.4 #17 | Plaintext token hanya saat generate & kartu cetak | Juga didekripsi dari `token_plain_enc` saat `GET /admin/ujian/{id}/tokens` (DECISIONS 29 Nov). |

**Catatan:** `PLAN 6.1`, `5.2`, `18.1`, `9.3`, `9.4`, `16.1`, dan `17` sudah diselaraskan. Kode + `DECISIONS.md` menang.

---

## 6. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan)

1. Papan pengumuman pengawas (pesan massal ke siswa yang sedang ujian).
2. Mode latihan (ujian tanpa token & audit) untuk guru mencoba alur.
3. Notifikasi push ke guru saat 3 siswa sekaligus TERKUNCI.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi pengerjaan).
5. Multi-sekolah (butuh `sekolah_id` di semua tabel).
6. Deteksi halaman konfirmasi Microsoft Forms yang lebih kaya.
7. Pengingat otomatis H-1 sebelum window ujian dibuka.
8. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.

---

## 7. Antrean berikutnya (urutan yang disarankan)

1. **Uji HP fisik APK v7** (§1) — minimal U2/U4/U5/U6/U7/U9/U12/U13/U14/U15; catat hasil di tabel.
2. Bila ada temuan: perbaiki → typecheck + smoke/ui → build APK berikutnya (naikkan versionCode).
3. **U10** (emulator) dengan emulator yang tersedia; **U7/U12** di HP yang mendukung split-screen/PiP.
4. Verifikasi APK v7 di HP: pasang menimpa v6 (tanda tangan sama), uji alur token → ujian → selesai.
5. Isi data produksi (jurusan, kelas, siswa, ujian) lalu geladi dengan beberapa siswa sebelum ujian nyata.
6. Pantau kuota D1/Workers setelah ujian nyata pertama (indeks monitor baru menurunkan biaya baca).
7. Setelah v7 dinyatakan aman: simpan v7, hapus v6 bila tidak lagi dibutuhkan; perbarui baris ini.

**Aturan pemakaian:**
1. Pilih item yang tidak memerlukan keputusan pemilik terlebih dahulu.
2. Item di §2 yang butuh keputusan: tanyakan dulu ke pemilik.
3. Item di §1 hanya bisa dicentang oleh manusia yang memegang HP fisik.
4. Untuk perubahan `apps/mobile`, "selesai" belum sah tanpa uji HP fisik (AGENTS.md §7).
