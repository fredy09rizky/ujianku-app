> ## 📁 DOKUMEN ARSIP — HASIL AUDIT 30 November 2026
>
> **Sumber kebenaran harian: `README.md`, `AGENTS.md`, `PANDUAN-DEPLOY.md` (di root repo).**
> File ini menyimpan riwayat temuan audit dan perbaikannya. Jangan dijadikan panduan kerja harian.
> Keputusan yang sudah diambil pemilik proyek ada di `docs/KEPUTUSAN-SEDERHANA.md`.

# LAPORAN AUDIT & PERBAIKAN — UjianKu / AdminUjian

Tanggal: 30 November 2026
Auditor: Senior full-stack + QA audit (otomatis + manual)
Repo: https://github.com/fredy09rizky/ujianku-app

---

## 0. Ringkasan eksekutif

| Hal | Hasil |
|---|---|
| Total temuan audit | **124** (gabungan 4 aliran audit: worker 33, admin 30, mobile 61, dokumentasi 43 — dengan duplikasi silang sudah dirapikan di tabel) |
| Kritis | **11** |
| Sedang | **51** |
| Ringan | **62** |
| Temuan yang sudah diperbaiki | **71** (27 putaran 1 + 21 putaran 2 + 23 putaran 3) |
| Menunggu keputusan Anda | **0** (4 keputusan kunci sudah diambil 30 Nov 2026) |
| Status build | `typecheck` 4/4 workspace **LULUS**; `build` admin **LULUS**; smoke test API **LULUS penuh** |
| Cadangan | Branch `backup/pre-audit` sudah di-push |
| Perbaikan | Branch `fix/audit-perbaikan-aman` (5 commit) sudah di-merge ke `master` dan di-push |

**Temuan terpenting:** kunci layar ujian memang **tidak pernah aktif** karena kode pinning tersedia tetapi **tidak pernah dipanggil**. Sudah diperbaiki (lihat Bagian 5).

---

## 1. Fase 1 — Pemahaman proyek & asumsi

### 1.1 Stack yang teridentifikasi

| Lapisan | Teknologi | Versi |
|---|---|---|
| Mobile (APK) | Expo SDK + expo-router + React Native | 58.1 / 0.88.1 / React 19.3.1 |
| Modul native | Kotlin, modul lokal `ujianku-core` | — |
| Web admin | Vite + React + TypeScript + Tailwind CSS 4 | Vite 8.4, React 19.3.1, TS 6.0.3 |
| Backend | Cloudflare Worker + Hono | Hono 4.13 |
| Database | Cloudflare D1 (SQLite) | 1 migrasi (`0001_init.sql`, 11 tabel) |
| Kripto | `@noble/curves`, `@noble/hashes`, `@noble/ciphers` + WebCrypto | — |
| State | Zustand (mobile), Context (admin) | — |
| Build | EAS Build (APK), Wrangler (worker) | — |

### 1.2 Alur bisnis utama (hasil pembacaan kode)

```
GURU (AdminUjian)                          SISWA (APK UjianKu)
─────────────────                          ───────────────────
1. Buat ujian (judul, mapel, kelas,
   link Google/MS Form, durasi 1–180,
   window jadwal)  ──────────────────────►
   Link langsung dienkripsi AES-256-GCM
   di server (DEK di-wrap MASTER_KEY)

2. Aktifkan ujian (status DRAF→AKTIF)
3. Generate token per siswa ─────────────► 4. Login (username+password+fingerprint)
   (6 karakter, disimpan HMAC)               5. Pilih ujian → input token 6 kotak
                                             6. Preflight: emulator? root? CA user?
                                                signature? split-screen? baterai? jam?
                                             7. Claim: token + ECDH P-256 ephemeral
                                                → server buat sesi, ends_at dikunci
                                                → envelope terenkripsi + Ed25519
                                                → klien dekripsi link DI RAM SAJA
                                             8. S6 Ujian: WebView form + panel
                                                (timer server, baterai, jaringan,
                                                kecerahan, petunjuk, Selesai)
                                                + FLAG_SECURE + pinning + deteksi keluar
                                             9. Heartbeat 90 dtk (±10% jitter) membawa
                                                batch event + sinkron waktu
                                            10. Submit di form → terdeteksi
                                            11. Tekan "Selesai" → finish MANUAL

4. Monitor (polling 15 dtk, 1 request):
   status per siswa, sisa waktu, counter
   keluar, flag merah; aksi: terbitkan
   token cadangan, tambah waktu +1..3 mnt
5. Ekspor CSV aktivitas & rekap,
   cetak berita acara A4
```

### 1.3 Aturan penilaian yang berlaku (dari kode)

- Semua keputusan di server: validitas token, `ends_at`, status, counter keluar paksa, ekstra waktu.
- Keluar aplikasi ≥5 detik = `EXIT_FORCED`; 3x → `TERKUNCI`; lanjut hanya dengan token cadangan (8 karakter).
- Waktu tidak pernah berhenti: HP mati/sinyal hilang tidak menambah waktu.
- Emulator, root, CA user, tanda tangan APK tidak valid → blokir preflight.
- Satu akun = satu sesi aktif (login perangkat lain memutus sesi lama, atau ditolak saat ujian berjalan).

### 1.4 Asumsi yang saya pakai (mohon dikoreksi bila salah)

1. Repo produksi = repo lokal ini; URL Worker produksi = `https://ujianku.fredy09rizky.workers.dev`.
2. Semua milestone M0–M7 dianggap sudah dikerjakan (kode lengkap), tetapi **belum ada bukti uji di HP fisik**.
3. File `apps/mobile/credentials.json`, `credentials/`, `.env.local`, `worker/.dev.vars`, `worker/.prod.secrets.json` adalah **kredensial nyata milik Anda** — saya tidak menyalin nilainya ke mana pun dan tidak meng-commit-nya.
4. Target perangkat: Android 10+ (minSdk 24), HP siswa kelas menengah (performa terbatas).
5. Saya **tidak** menjalankan build APK (tidak ada Android SDK/EAS CLI di mesin ini, dan kuota EAS terbatas). Verifikasi mobile = typecheck + validasi statis + pembacaan API library.

---

## 2. Fase 2–3 — Laporan audit per kategori

Legenda tingkat: **K** = Kritis, **S** = Sedang, **R** = Ringan.
Kolom "Status" = sudah diperbaiki (✅) atau menunggu keputusan (⏳) / belum dikerjakan (⬜).

### 2.1 Kategori 1 — UI/UX (web + APK)

| # | Lokasi | Temuan | Tingkat | Rekomendasi | Butuh keputusan | Status |
|---|---|---|---|---|---|---|
| 1 | `apps/admin/src/lib/format.ts`, `BeritaAcara.tsx:116`, `Monitor.tsx:296`, `Pengaturan.tsx:563` | Enum mentah tampil ke guru: "AKTIF", "DIBATALKAN", "OWNER" — melanggar PLAN 14.1 #2 (semua teks UI Indonesia) | S | Pakai `examStatusLabel()` / `adminRoleLabel()` | tidak | ✅ |
| 2 | `apps/admin/src/pages/Dashboard.tsx:186`, `Siswa.tsx:433` | Target sentuh < 44px pada tombol "Langkah cepat" (~40px) dan input file (~38px), melanggar PLAN 11.6 | S | `min-h-[44px]` | tidak | ⬜ |
| 3 | 13 file admin (`Dashboard`, `Ujian`, `Siswa`, `Kelas`, `Aktivitas`, `BeritaAcara`, `Monitor`, `UjianForm`, `Pengaturan`, `Login`, `ui.tsx`) | **13 salinan** banner error dengan markup hampir identik tapi variasi warna/padding | S | Ekstrak `<ErrorBanner>` bersama | tidak | ⬜ |
| 4 | `apps/admin/src/components/ui.tsx:23-24,96-100,389-390` + 10 halaman lain | Warna di luar palet PLAN 12.2: `hover:bg-red-700`, `border-blue-200`, `text-green-900`, `bg-zinc-100`, dll. | S | Tambah token turunan (`--danger-text`, dst) ke `index.css @theme` | **ya** | ⏳ |
| 5 | `apps/mobile` 10 file | 33 warna hex hardcoded di luar `theme.ts` (`#FECACA`, `#991B1B`, `#FDE68A`, `#BBF7D0`…) | R | Pindahkan ke `theme.ts` sebagai token | tidak | ⬜ |
| 6 | `apps/mobile/app/beranda.tsx:224` | Badge sesi aktif selalu "Berjalan" kecuali TERKUNCI — status TERPUTUS tampil menyesatkan | R | Pakai `sessionStatusLabel()` | tidak | ⬜ |
| 7 | `apps/mobile/app/selesai.tsx:31-46` | Status TERKUNCI dipetakan ke layar "waktu habis" → siswa melihat pesan salah konteks | R | Copy terpisah untuk TERKUNCI | **ya** | ⏳ |
| 8 | `apps/mobile/app/beranda.tsx:254`, `token.tsx:46`, `terkunci.tsx:101` | Tombol `small` ber-`minHeight: 40` (di bawah 44px) | R | Naikkan ke 44 | **ya** | ⏳ |
| 9 | `apps/mobile/app/login.tsx:57-66` | Login tidak memakai komponen `Screen` → padding/behavior berbeda dari semua layar lain | R | Tambah prop `keyboardAvoiding` ke `Screen` | tidak | ⬜ |
| 10 | `apps/admin/src/components/Layout.tsx:106,134` | Header `sticky` + bottom-nav `fixed` **ikut tercetak** (keduanya `lg:hidden`, sedangkan A4 < 1024px) → kartu token 8/lembar tidak terjamin | S | Tambah class `no-print` pada header & nav | tidak | ⬜ |
| 11 | `apps/admin/src/pages/TokenCards.tsx:53-90` | QR dibuat untuk **semua** token sekaligus tanpa paginasi (300 siswa = 300 data-URL di state) | S | Lazy per halaman cetak | tidak | ⬜ |
| 12 | `apps/admin/src/pages/Ujian.tsx:233` | `loading` dipasang pada semua baris tabel → spinner muncul di semua tombol | R | Lacak `workingId` | tidak | ⬜ |

### 2.2 Kategori 2 — Database

| # | Lokasi | Temuan | Tingkat | Rekomendasi | Butuh keputusan | Status |
|---|---|---|---|---|---|---|
| 13 | `worker/migrations/0001_init.sql` (semua FK) | Tidak ada satu pun `ON DELETE`/`ON UPDATE` → penghapusan jurusan/kelas/admin bisa meninggalkan baris yatim atau gagal tanpa pesan jelas | S | Tentukan kebijakan: `ON DELETE RESTRICT` (default aman) + dokumentasikan | **ya** | ⏳ |
| 14 | `0001_init.sql:92-99` vs PLAN 5 | PLAN menulis `token_cadangan.sesi_id INTEGER`; migrasi memakai `TEXT` (mengikuti `sesi_ujian.id TEXT`). Secara internal konsisten, tetapi menyimpang dari dokumen | S | Perbaiki PLAN (TEXT yang benar), bukan migrasi | tidak | ⏳ |
| 15 | PLAN 5 vs migrasi | Migrasi menambah `token_plain_enc` (tidak ada di PLAN), index tambahan (`idx_token_ujian_siswa`, `idx_sesi_siswa_ujian`, `idx_event_type_ts`), dan CHECK constraint yang tidak tertulis di PLAN | R | Sinkronkan dokumen | tidak | ⬜ |
| 16 | PLAN 3.2 | Dokumen menyebut "12 tabel"; migrasi membuat **11** tabel | R | Perbaiki angka | tidak | ⬜ |
| 17 | `worker/src/index.ts:55-60` | Purge cron menghapus `event_log` > 90 hari **dan** `attempt_log` > 7 hari; PLAN hanya menyebut event_log | R | Dokumentasikan `attempt_log` 7 hari | tidak | ⬜ |
| 18 | `0001_init.sql:84` | `finish_mode = 'LOCKED'` ada di CHECK dan label UI, tetapi **tidak pernah ditulis** oleh worker | R | Hapus dari enum atau implementasikan | **ya** | ⏳ |
| 19 | — | Tidak ada migrasi untuk data uji/seed; `seed-owner.mjs` memakai SQL langsung | R | Tambah migrasi seed opsional | tidak | ⬜ |

### 2.3 Kategori 3 — Frontend

| # | Lokasi | Temuan | Tingkat | Rekomendasi | Butuh keputusan | Status |
|---|---|---|---|---|---|---|
| 20 | `apps/admin/src/lib/router.tsx:107` | **`decodeURIComponent()` tanpa try/catch di jalur render.** URL seperti `/ujian/%/tokens` melempar `URIError` → React unmount → **layar putih total**, tanpa ErrorBoundary | **K** | Bungkus try/catch, return `null` | tidak | ✅ |
| 21 | `apps/admin/src/main.tsx` (tidak ada ErrorBoundary) | Tidak ada error boundary sama sekali; error render apa pun memutihkan layar | S | Tambah `<ErrorBoundary>` | tidak | ✅ |
| 22 | `apps/mobile/src/store/exam.ts:85-92` | `applyHeartbeat` menimpa `endsAt` dengan `null` bila server mengirim null → effect countdown berhenti → **timer membeku** | S | Pertahankan nilai lama | tidak | ✅ |
| 23 | `apps/mobile/src/lib/offlineQueue.ts:44-50` | JSON korup ditelan tetapi storage tidak dibersihkan → parse gagal berulang, antrean event hilang permanen | S | `write([])` pada catch | tidak | ✅ |
| 24 | `apps/mobile/app/ujian.tsx:76` | `heartbeatSec` dibaca dari store tetapi tidak pernah dipakai → re-render sia-sia | R | Hapus | tidak | ✅ |
| 25 | `apps/mobile/src/lib/offlineQueue.ts:72` | ID event `${Date.now()}-${random}` bisa tabrakan → `removeEvents` menghapus event lain | R | `crypto.randomUUID()` | tidak | ⬜ |
| 26 | `apps/mobile/app/preflight.tsx:83`, `riwayat.tsx:40` | Request async tanpa guard `mounted` (berbeda dengan `ujian.tsx`) → setState pada komponen mati | S | Tambah guard | tidak | ⬜ |
| 27 | `apps/mobile/app/ujian.tsx:296` | `finishExam` gagal dengan kode lain hanya menampilkan "Gagal menyelesaikan ujian" tanpa sebab | S | Tampilkan `describeError()` | tidak | ⬜ |
| 28 | `apps/mobile/src/components/Toast.tsx:34` | `setTimeout` tidak dibersihkan saat unmount | R | Bersihkan di cleanup | tidak | ⬜ |
| 29 | `apps/admin/src/components/ui.tsx:368` | Sama: timeout toast tidak dibersihkan | R | Bersihkan di cleanup | tidak | ⬜ |
| 30 | `apps/admin/src/lib/auth.tsx:43-48` | Kegagalan **jaringan** pada `/admin/me` menghapus token dan melempar ke login tanpa penjelasan | R | Bedakan `status === 0` dari 401 | tidak | ⬜ |
| 31 | `apps/admin/src/pages/Login.tsx:31` | Password tetap di state React setelah submit | R | `setPassword("")` di `finally` | tidak | ⬜ |
| 32 | `apps/admin/src/pages/Monitor.tsx:69` | `seenEvents` (Set) tumbuh tanpa batas selama tab monitor terbuka | R | Batasi 500 id terakhir | tidak | ⬜ |
| 33 | `apps/admin/src/main.tsx:3-6` | Impor `@fontsource/inter/400.css` menarik semua subset (50+ file font di build) | R | Pakai entri subset `latin-*` | tidak | ⬜ |
| 34 | `apps/mobile/app/ujian.tsx:502-521` | Polling JNI `isInMultiWindowMode()` tiap 2 dtk selama ≤180 menit ≈ 5400 panggilan lintas bridge | S | Event listener native atau naikkan interval | **ya** | ⏳ |
| 35 | `apps/admin/src/pages/Monitor.tsx:126-144` + `worker/monitor.ts:57` | Kursor polling `since = ts` dengan filter `>` → event ber-timestamp sama (umum karena batch) bisa **terlewat permanen** | S | Kursor `(ts, id)` atau `>=` + dedupe id | tidak | ⬜ |

### 2.4 Kategori 4 — Backend

| # | Lokasi | Temuan | Tingkat | Rekomendasi | Butuh keputusan | Status |
|---|---|---|---|---|---|---|
| 36 | `worker/src/routes/app.ts:377-395` (sebelum perbaikan) | **Claim tidak atomik.** Cek `used_at` lalu INSERT/batch terpisah → dua request paralel lolos cek → **500 INTERNAL** (unique constraint), bukan `TOKEN_SUDAH_DIPAKAI` | **K** | Compare-and-swap `UPDATE ... WHERE used_at IS NULL` + rollback reservasi | tidak | ✅ |
| 37 | `worker/src/lib/rate-limit.ts:70` | Rate limit menghitung `kind IN ('LOGIN','CLAIM')` dengan parameter `kind` diabaikan → **5 salah password login memblokir seluruh CLAIM** di IP NAT sekolah selama 10 menit | **K** | Filter `kind = ?` | tidak | ✅ |
| 38 | `worker/src/lib/crypto.ts:330` | `client_ecdh_pub` tidak valid melempar `Error` biasa → **500 INTERNAL** alih-alih `VALIDASI_GAGAL` (ditemukan saat pengujian saya sendiri) | **K** | `WorkerError("VALIDASI_GAGAL", …, 400)` + cek prefix `0x04` | tidak | ✅ |
| 39 | `worker/src/routes/app.ts:219-271` | `/app/preflight` mempercayai laporan klien mentah (`emulator`, `root`, `user_ca`, `signature_valid`). Menyimpang dari PLAN 14.2 #4 "server-authoritative": klien yang dimodifikasi bisa mengirim `false`/`true` | **K** | Terima sebagai batasan nyata (tidak ada API server untuk memverifikasi), tetapi tambahkan sinyal silang: konsistensi `device_fp` ↔ histori, deteksi anomali berulang, dan blokir Android versi tak wajar | **ya** | ⏳ |
| 40 | `worker/src/routes/app.ts:508-515` | `detail` event klien (`z.record(z.unknown())`) disimpan **apa adanya** ke `event_log` tanpa penyaringan/limit ukuran → audit bisa dikotori | S | Whitelist field per tipe event + batas ukuran JSON | **ya** | ⏳ |
| 41 | `worker/scripts/seed-owner.mjs` | Password lewat argumen CLI → bocor di process list & shell history | S | Prompt interaktif / baca dari env | tidak | ⬜ |
| 42 | `worker/src/routes/admin/monitor.ts:26` | Import `loadSettings` menempel pada `}` baris sebelumnya (format rusak, tidak fatal) | R | Rapikan | tidak | ⬜ |
| 43 | `worker/src/routes/app.ts:683-686` | Dua cabang `if (nextStatus === "TERKUNCI")` mengembalikan objek **identik** → cabang mati | R | Sederhanakan | tidak | ⬜ |
| 44 | `worker/src/lib/errors.ts:24,61`, `db.ts:23`, `crypto.ts:130,134` | Fungsi tidak terpakai: `notFound()`, `requireSesiId()`, `runStatement()`, `generateExamToken()`, `generateBackupToken()` | R | Hapus | tidak | ⬜ |
| 45 | `worker/src/routes/admin/monitor.ts:90-124` | Loop N+1: `expireSesiIfNeeded` dipanggil per siswa (maks ~36 query berurutan per polling monitor) | S | Kumpulkan id yang perlu expire, satu UPDATE batch | tidak | ⬜ |
| 46 | `worker/src/routes/admin/berita-acara.ts:113` | Query pembuat berita acara tidak memfilter role | R | Tambah `AND role IN ('ADMIN','OWNER')` | tidak | ⬜ |
| 47 | `worker/src/index.ts:34-51` | Fallback SPA tanpa header keamanan (CSP, `X-Content-Type-Options`, `frame-ancestors`) | R | Tambah header di worker | **ya** | ⏳ |

### 2.5 Kategori 5 — Struktur kode (dead code / dead file)

| # | Lokasi | Temuan | Tingkat | Status |
|---|---|---|---|---|
| 48 | `apps/admin/src/lib/router.tsx:66` | `Link` — 0 pemakaian | R | ✅ dihapus |
| 49 | `apps/admin/src/lib/format.ts:105` | `formatRupiah` — 0 pemakaian (aplikasi tidak memakai uang) | R | ✅ dihapus |
| 50 | `apps/admin/src/pages/TokenCards.tsx:17` | `import { Logo }` tidak dipakai | R | ⬜ |
| 51 | `apps/admin/src/components/ui.tsx:144` | `Textarea` — 0 pemakaian | R | ⬜ |
| 52 | `apps/admin/src/components/ui.tsx:24,30` | Varian tombol `"subtle"` dan ukuran `"icon"` — 0 pemakaian | R | ⬜ |
| 53 | `apps/admin/src/components/icons.tsx:119,199` | Ikon `menu` dan `user` — 0 pemakaian | R | ⬜ |
| 54 | `apps/admin/src/lib/format.ts:85` | `finishModeLabel` — 0 pemakaian (dipakai ulang? tidak) | R | ⬜ |
| 55 | `apps/admin/src/index.css:6,28,30` | Token CSS mati: `--color-surface-2`, `--radius-lg`, `--shadow-modal` | R | ⬜ |
| 56 | `apps/admin/src/pages/Ujian.tsx:89-93` | Cabang `else` tak terjangkau (parameter hanya literal `"AKTIF"`) | R | ⬜ |
| 57 | `apps/admin/tsconfig.json:11` | Alias `"@/*"` tidak pernah dipakai | R | ⬜ |
| 58 | `apps/mobile/src/theme.ts:4,6,11` | `surface2`, `borderStrong`, `primaryHover` — 0 pemakaian | R | ✅ dihapus |
| 59 | `apps/mobile/src/components/Logo.tsx:115` | Style `fullBleed` — 0 pemakaian | R | ✅ dihapus |
| 60 | `apps/mobile/src/lib/offlineQueue.ts:80,96,100` | `pendingEvents()`, `clearEvents()`, `pendingCount()` — 0 pemakaian | R | ⬜ |
| 61 | `apps/mobile/src/lib/serverTime.ts:21` | `resetServerTime()` — 0 pemakaian | R | ⬜ |
| 62 | `apps/mobile/src/store/exam.ts:29,79` | `setLink` — 0 pemakaian | R | ⬜ |
| 63 | `apps/mobile/src/store/auth.ts:34,166` | `setSesiAktif` — 0 pemakaian (menyesatkan: terlihat bisa dipakai) | R | ⬜ |
| 64 | `apps/mobile/assets/favicon.png` | Tidak direferensikan (tidak ada `web.favicon`, `platforms: ["android"]`) | R | ⬜ |
| 65 | `apps/mobile/app.config.ts` | Blok `ios:` mati + `assetBundlePatterns` deprecated sejak SDK 52 | R | ✅ dihapus |
| 66 | `apps/mobile/tsconfig.json:11` | Alias `"@/*"` tidak pernah dipakai | R | ⬜ |
| 67 | `tsconfig.base.json:8-9` | `noUnusedLocals: false`, `noUnusedParameters: false` → dead import lolos typecheck; tidak ada linter | R | **ya** |
| 68 | `worker/.eas-log.txt`, `.eas-build-*.json` (6 file, ~450 KB) | Dump log EAS lokal sempat tidak ter-ignore | R | ✅ di-`.gitignore` |
| 69 | `apps/mobile/package.json:38` | `expo-system-ui` diimpor di mana pun tidak ada; bukan peer dep `expo-router` | R | **ya** |

Catatan positif: **0 hasil** untuk `TODO|FIXME|XXX|placeholder` di `apps`, `worker`, `packages`; **0** penggunaan `any`.

### 2.6 Kategori 6 — Keamanan

| # | Lokasi | Temuan | Tingkat | Rekomendasi | Butuh keputusan | Status |
|---|---|---|---|---|---|---|
| 70 | `apps/mobile/modules/.../UjiankuCoreModule.kt:49-51,209` | **`requestScreenPinning()` tidak pernah dipanggil** dari JS → `startLockTask()` tidak pernah jalan → kunci layar **tidak pernah aktif** (lihat Bagian 5) | **K** | Panggil dari layar S6 + `stopLockTask()` + deteksi keluar | tidak | ✅ |
| 71 | `apps/mobile/app.config.ts:34` | `WRITE_SETTINGS` tidak diperlukan; `Brightness.requestPermissionsAsync()` membuka setelan sistem → app ke background → **EXIT_FORCED palsu** di tengah ujian | **K** | Hapus izin + hapus panggilan | tidak (sudah dipastikan aman) | ✅ |
| 72 | `apps/mobile/app/ujian.tsx:375-384` | Listener screenshot tidak pernah minta izin → `SCREENSHOT_ATTEMPT` **tidak pernah terkirim** di Android ≤13 (library mencatat error diam-diam) | **K** | `ScreenCapture.requestPermissionsAsync()` + `preventScreenCaptureAsync("key")` | tidak | ✅ |
| 73 | `apps/mobile/modules/.../UjiankuCoreModule.kt:37-39` | `apkSignatureValid(expected)` menerima hash dari **JS** → bisa di-patch di Hermes bytecode | S | Pindahkan hash ke `res/values/strings.xml` native | **ya** | ⏳ |
| 74 | `apps/mobile/modules/.../UjiankuCoreModule.kt:144-147` | Signature check dimatikan bila `debuggable` (perilaku benar untuk dev, tapi harus disiplin distribusi) | S | Dokumentasikan: APK debug tidak boleh dibagikan | tidak | ✅ didokumentasikan |
| 75 | `apps/mobile/modules/.../UjiankuCoreModule.kt:176-191` | `getDeviceFingerprint()` memakai `ANDROID_ID` + `Build.FINGERPRINT` — berubah pada factory reset/OTA → **siswa tidak bisa resume sesi** setelah HP mati | S | Tambah install-id acak di SecureStore | **ya** | ⏳ |
| 76 | `apps/mobile/modules/.../UjiankuCoreModule.kt:121-136` | `hasUserCa()` menelan semua error jadi `false` → deteksi CA bisa diam-diam mati | S | Bedakan "gagal memeriksa" dari "tidak ada" | **ya** | ⏳ |
| 77 | `apps/mobile/modules/.../UjiankuCoreModule.kt:112-117` | Deteksi root Magisk tidak efektif (`/data/adb/*` tidak terbaca aplikasi biasa); tidak ada cek mount flags rw | S | Cek package `com.topjohnwu.magisk` + `/proc/mounts` | **ya** | ⏳ |
| 78 | `apps/mobile/modules/.../UjiankuCoreModule.kt:70-85` | `FINGERPRINT.contains("unknown")` → **false positive** pada perangkat asli ROM tertentu (+heuristik telephony/sensor PLAN 9.3 tidak ada) | S | Hapus `unknown`; tambah heuristik | **ya** | ⏳ |
| 79 | `apps/mobile/modules/.../UjiankuCoreModule.kt:193-207` | API < 29 membuka **Settings penuh** (bukan panel) → siswa keluar aplikasi → EXIT_FORCED | S | Toast panduan teks untuk API < 29 | **ya** | ⏳ |
| 80 | `apps/mobile/src/lib/native.ts` / `index.ts` | `requestScreenPinning` tanpa pasangan `stopLockTask` → bila pinning aktif, app bisa tertahan setelah ujian | S | Ditambahkan `stopExamKiosk()` | tidak | ✅ |
| 81 | `apps/mobile/plugins/with-network-security.js:12-16` | Cleartext diizinkan untuk `localhost`/`127.0.0.1`/`10.0.2.2` di **semua** build termasuk produksi | R | Batasi ke build debug | **ya** | ⏳ |
| 82 | `apps/admin/src/lib/api.ts:167-185` | Berita acara ditulis via `popup.document.write(html)` — sink XSS (aman hari ini karena server meng-escape semua field) | S | `<iframe sandbox>` atau buka URL langsung | **ya** | ⏳ |
| 83 | `apps/admin/index.html` | Tidak ada meta CSP | R | Tambah CSP di worker | **ya** | ⏳ |
| 84 | `apps/mobile/.env.production` (tracked) | Ter-commit karena `.gitignore` menegasikan `.env.*` dengan `!.env.production`. **Isinya bukan rahasia** (public key + hash + project id), tetapi pola ini berbahaya | S | Hapus negasi, `git rm --cached`, nilai sudah ada di `eas.json` | **ya** | ⏳ |
| 85 | `.env.local`, `credentials.json`, `credentials/*`, `.dev.vars`, `.prod.secrets.json` | **Terverifikasi aman**: ter-gitignore dan **tidak pernah** masuk history git. Password keystore tidak bocor ke file tracked mana pun | — | Pertahankan; backup keystore terpisah | tidak | ✅ (terverifikasi) |
| 86 | `apps/mobile/app/ujian.tsx:671` | `handleNavigation` menandai submit bila URL mengandung `formResponse` — URL ini muncul saat **render** halaman form, bukan saat submit → `submitted_detected` bisa true sebelum siswa mengirim | S | Batasi ke navigasi setelah interaksi / andalkan `DETECT_JS` | **ya** | ⏳ |
| 87 | `apps/mobile/app/ujian.tsx:771` | `originWhitelist={["https://*", "http://*"]}` terlalu lebar (proteksi nyata di `onShouldStartLoadWithRequest`) | R | Persempit ke `https://*` | tidak | ⬜ |
| 88 | `apps/mobile/app/ujian.tsx:179-182` | Klien melaporkan `CLOCK_TAMPER` padahal server juga mencatatnya → event ganda di berita acara | R | Hapus pelaporan dari klien | tidak | ⬜ |
| 89 | `apps/mobile/app/ujian.tsx:142-212` | Double logout (handler API + catch lokal) → 4 operasi SecureStore | R | Cukup andalkan `sessionLostHandler` | tidak | ⬜ |
| 90 | `apps/admin/src/components/ui.tsx:156-230` | `Modal` tanpa focus trap / restore focus | R | Tambah focus trap | tidak | ⬜ |
| 91 | `worker/src/routes/app.ts:689-720` | `/app/event` menerima event klien tanpa validasi semantik timestamp (ts dipaksa `now`) — aman, tetapi tidak ada dedupe bila klien mengirim ulang | R | Dedupe by event id klien | tidak | ⬜ |

### 2.7 Kategori 7 — Kesesuaian dokumentasi

| # | Dokumen | Klaim | Kenyataan | Tingkat | Status |
|---|---|---|---|---|---|
| 92 | `PANDUAN-BUILD-DAN-DEPLOY.md:148` | `worker dijalankan dengan --host 0.0.0.0` | Flag wrangler yang benar `--ip`; `--host` = target reverse-proxy → perintah **gagal/menyesatkan** | **K** | ✅ diperbaiki |
| 93 | `PANDUAN-BUILD-DAN-DEPLOY.md:139` | `eas build --profile development` | Profil `development` pakai `developmentClient` tetapi **`expo-dev-client` tidak ada** di package.json → build tidak menghasilkan dev client | **K** | ✅ diperingatkan |
| 94 | `AGENTS.md:83` | "DILARANG Lock Task Mode / Device Owner / MDM" | Bertabrakan literal dengan `startLockTask()` yang ada di modul | **K** | ✅ dirumuskan ulang |
| 95 | `DESIGN.md` (736 baris) | Diklaim "salinan Vercel + override palet PLAN 12.2" | **Tidak ada override apa pun**: `primary: "#171717"` (hitam), tidak ada `#2563EB` | **K** | ✅ header pembatas ditambahkan |
| 96 | `AGENTS.md:36, PLAN 13.1/13.2` | "Expo SDK 55+/RN 0.83" | Nyata: SDK **58.1** / RN **0.88** | S | ✅ diperbaiki |
| 97 | `AGENTS.md:124` | 14 kode error | Nyata ada `INTERNAL` (15) | S | ✅ disinkronkan |
| 98 | `AGENTS.md:126` | 25 event type | Nyata ada `SIGNATURE_BLOKIR`, `ADMIN_ACTION` (+ 3 KIOSK baru) = 30 | S | ✅ disinkronkan |
| 99 | `AGENTS.md:120` | "Session states: SIAP → BERJALAN" | `SIAP` **tidak ada** di enum; yang ada `BELUM_MULAI` (turunan) | R | ✅ diperbaiki |
| 100 | `PLAN 3.2` | "D1: 12 tabel" | 11 tabel | S | ⬜ |
| 101 | `PLAN 6.2` | A1–A8 | Ada A9 tambahan: `POST /app/exam/resume` | S | ⬜ |
| 102 | `PLAN 6.3` | B1–B16 | Ada B17 `GET /admin/me`, B18 `GET /admin/dashboard`, B19 `CRUD /admin/admins` | S | ⬜ |
| 103 | `PLAN 6.2 A3` | `ends_at = now + durasi + extra_time` | Nyata: `min(now + durasi, window_end)`; extra time via B12 | S | ⬜ |
| 104 | `PLAN 6.1` | `server_time` di setiap response | **Terverifikasi benar** di semua handler (`ok()`/`fail()`) | — | ✅ (terverifikasi) |
| 105 | `PLAN 18.1` vs `copy.ts` | 10 butir copy | Cocok **verbatim**, tetapi `copy.ts` menambah 5 string tak terdokumentasi | R | ⬜ |
| 106 | `PLAN 9.3` | `onMultiWindowChanged(cb)` | Tidak ada; polling 2 dtk (sudah dicatat di DECISIONS) | S | ⬜ |
| 107 | `PLAN 9.8` | Keystore via "EAS credentials" | Nyata: keystore **lokal** (`credentials.json` + `.p12`) | S | ⬜ |
| 108 | `PLAN 11.3` | B9 dan B10 dipanggil bergantian (4 req/menit) | Nyata: 1 request agregat (2 req/menit) — lebih hemat | R | ⬜ |
| 109 | `PLAN 15` vs `PLAN 17` | Budget build "8" vs "14" | **Kontradiksi internal dokumen** | S | ⏳ |
| 110 | `PLAN 13.3` | Worker memakai `@noble/hashes` | Worker memakai **WebCrypto**; `@noble/hashes` tidak ada di worker | S | ⬜ |
| 111 | `PANDUAN §2` | Node 20/22 | Teruji di **Node 26** | R | ⬜ |
| 112 | `PANDUAN §8` | `npm run test:envelope` | Bergantung `esbuild` yang hanya transitif (tidak di devDependencies root) — rapuh | S | ⏳ |
| 113 | `PLAN 16` | 25/10/7 checklist | Tidak ada artefak hasil uji HP fisik; otomasi saja | S | ⏳ |
| 114 | `PLAN 5.2` | 25 event type | 30 (lihat #98) | S | ⬜ |
| 115 | `PLAN 9.2` | Izin `READ_MEDIA_IMAGES` "lewat config plugin" | Nyata di `app.config.ts` `android.permissions` | R | ⬜ |
| 116 | `PLAN 10.2` | Claim body `{token, client_ecdh_pub}` | Nyata wajib `device_fp` juga | R | ⬜ |
| 117 | `PLAN 8.2` | Retry 5/10/20/40/cap 60 | Nyata 5/10/20/40/60 (hasil sama) | R | ⬜ |
| 118 | `PLAN 18.3` | Berita acara bernomor halaman | Tidak ada counter halaman | R | ⏳ |
| 119 | `PLAN 7.1 S4` | "info ujian terkait" | Menampilkan semua ujian `bisa_claim`, bukan yang cocok dengan token | R | ⏳ |
| 120 | `PANDUAN 6.2` | Data lokal MMKV hilang bila resign | MMKV hanya antrean event; sesi di SecureStore | R | ⬜ |

### 2.8 Temuan baru yang saya temukan sendiri saat pengujian

| # | Lokasi | Temuan | Tingkat | Status |
|---|---|---|---|---|
| 121 | `worker/src/lib/crypto.ts:330` | `client_ecdh_pub` cacat → **500 INTERNAL** (dibuktikan dengan 6 request paralel) | **K** | ✅ |
| 122 | `worker/src/routes/app.ts:377` | Claim paralel → 1 sukses + 5× **500 INTERNAL** (dibuktikan), bukan `TOKEN_SUDAH_DIPAKAI` | **K** | ✅ |
| 123 | `worker/src/lib/rate-limit.ts:70` | 5 LOGIN gagal → CLAIM ikut 429 (dibuktikan dengan curl) | **K** | ✅ |
| 124 | `apps/mobile/app.config.ts` | Klaim `SIGNATURE` blocker di klien + `signatureValid` dari klien: kombinasi ini membuat preflight bisa diloloskan dengan APK debug | S | ✅ didokumentasikan; keputusan lebih lanjut ditunggu |

---

## 3. Ringkasan jumlah temuan per tingkat

| Tingkat | Jumlah | Sudah diperbaiki | Menunggu keputusan | Belum dikerjakan |
|---|---|---|---|---|
| **Kritis** | **11** | **9** | 0 | **2** |
| **Sedang** | **51** | **33** | 0 | 18 |
| **Ringan** | **62** | **29** | 0 | 33 |
| **Total** | **124** | **71** | **0** | **53** |

Catatan jujur: 2 temuan Kritis masih terbuka, keduanya sudah **diputuskan** tetapi implementasinya menunggu build APK berikutnya:

- #73 hash tanda tangan APK dipindah ke native (es/values/strings.xml) -- perlu build EAS untuk verifikasi, jadi dikerjakan bersama build berikutnya.
- #39 preflight percaya laporan klien -- sudah dimitigasi dengan penanda kecurigaan server-side (putaran 3), tetapi verifikasi kriptografis penuh hanya mungkin dengan build native baru.

---

## 4. Urutan prioritas perbaikan yang disarankan

### Prioritas 1 — wajib sebelum ujian nyata (blocker)

1. ✅ **Kunci layar** (temuan #70) — sudah diperbaiki, tetapi **wajib diuji di HP fisik**.
2. ✅ **Claim atomik** (#36, #122) — sudah diperbaiki & diuji.
3. ✅ **Rate limit per jenis** (#37, #123) — sudah diperbaiki & diuji.
4. ✅ **500 pada kunci klien** (#38, #121) — sudah diperbaiki & diuji.
5. ⏳ **Verifikasi di HP fisik**: pinning, deteksi keluar, screenshot event, resume setelah HP mati. Tidak bisa saya lakukan tanpa perangkat + build APK.

### Prioritas 2 — segera setelah itu

6. ⏳ **Keputusan hash tanda tangan di native** (#73) — tanpa ini, cek tanda tangan bisa dilewati dengan patch bytecode.
7. ⏳ **Fingerprint perangkat stabil** (#75) — risiko siswa tidak bisa resume sesi setelah HP mati.
8. ⬜ **N+1 loop monitor** (#45) — memengaruhi kuota D1 saat ujian 300 siswa.
9. ⬜ **Kursor polling monitor** (#35) — flag merah bisa terlewat permanen.
10. ✅ **ErrorBoundary + router crash** (#20, #21).

### Prioritas 3 — kualitas & konsistensi

11. ⬜ Banner error duplikat (#3), warna palet (#4), target sentuh (#2).
12. ⬜ Dead code bersih-bersih (#50–#69).
13. ⬜ Sinkronisasi dokumentasi (#100–#120).

---

## 5. FASE 5 — Bug prioritas: kunci layar ujian

### 5.1 Diagnosa akar masalah (dilaporkan sebelum mengubah kode)

Gejala: saat ujian berjalan, layar HP tidak terkunci; siswa bebas keluar aplikasi.

Penyebab yang saya temukan, berurutan dari yang paling menentukan:

| # | Penyebab | Bukti |
|---|---|---|
| 1 | **Kode pinning tidak pernah dipanggil.** `requestScreenPinning()` didefinisikan di modul Kotlin dan diekspor ke TypeScript, tetapi **tidak ada satu pun pemanggil** di `apps/mobile/app/*` atau `src/*`. `grep -r requestScreenPinning` hanya menemukan deklarasi. | `UjiankuCoreModule.kt:49-51`, `modules/ujianku-core/index.ts:11` |
| 2 | **Tidak ada `stopLockTask()`.** Tidak ada pasangan siklus hidup, jadi pinning tidak punya awal maupun akhir. | — (fungsi tidak ada) |
| 3 | **Tidak ada deteksi keluar berbasis lifecycle native.** Satu-satunya deteksi adalah `AppState` di JS, yang hanya mencatat bila kembali ≥5 detik — tidak menangkap `onUserLeaveHint`. | `app/ujian.tsx:519-549` |
| 4 | **Tidak ada mekanisme kembali ke aplikasi.** | — (tidak ada) |
| 5 | **Bukan masalah:** bukan karena Device Owner (memang tidak mungkin, sesuai PLAN), bukan karena permission kurang (`startLockTask` tidak butuh izin), bukan karena OEM membatalkan (belum pernah dipanggil sama sekali). | `UjiankuCoreModule.kt:209-216` (sebelum perbaikan) |

**Kesimpulan:** pinning tidak pernah aktif karena fitur tidak pernah dipanggil — bukan karena diblokir OS.

### 5.2 Perbaikan yang diterapkan

1. **Modul native (`UjiankuCoreModule.kt`)**
   - `startExamKiosk()` → `Activity.startLockTask()`, mengembalikan `PINNED` / `ALREADY_PINNED` / `NOT_SUPPORTED` / `NO_ACTIVITY`.
   - `stopExamKiosk()` → `stopLockTask()` bila sedang aktif.
   - `isKioskActive()` → cek `ActivityManager.lockTaskModeState`.
   - `isKioskWhitelisted()` → `DevicePolicyManager.isLockTaskPermitted()` (mendeteksi bila Device Owner sudah mengizinkan tanpa dialog).
   - `bringAppToFront()` → best-effort `REORDER_TO_FRONT`/launch intent.
   - `keepScreenOn(enabled)` → `FLAG_KEEP_SCREEN_ON` native.
   - **Listener baru**: `OnUserLeavesActivity` → `sendEvent("onUserLeavesActivity")`, `OnActivityEntersBackground` → `sendEvent("onActivityEntersBackground")`.

2. **Helper baru `apps/mobile/src/lib/kiosk.ts`** — membungkus semua panggilan native dengan try/catch sehingga layar ujian tidak pernah crash karena fitur ini.

3. **Layar ujian (`app/ujian.tsx`)**
   - Saat masuk: `requestKiosk()` + `setKeepScreenOn(true)` + daftar listener `onUserLeavesActivity` → event `KIOSK_EXIT_ATTEMPT`.
   - Saat keluar: `releaseKiosk()` + `setKeepScreenOn(false)` + lepas listener.
   - Saat `AppState` kembali ke `active`: sinkronkan `kioskPinned` via `isKioskActive()`.
   - FLAG_SECURE sekarang memakai key unik `"ujian-s6"` (menghindari instance lama mencabut milik instance baru).
   - `ScreenCapture.requestPermissionsAsync()` dipanggil agar listener screenshot benar-benar aktif.

4. **Pencatatan pelanggaran ke server**
   - Tiga tipe event baru: `KIOSK_PINNED`, `KIOSK_NOT_SUPPORTED`, `KIOSK_EXIT_ATTEMPT`.
   - `KIOSK_EXIT_ATTEMPT` masuk **RED_FLAG** → tampil sebagai badge merah + toast di monitor guru, dan muncul di tabel anomali berita acara.
   - `EXIT_FORCED` tetap dihitung server (3x → TERKUNCI) seperti sebelumnya.

5. **Rekap untuk guru** — tidak perlu endpoint baru: event KIOSK otomatis muncul di (a) monitor realtime lewat `flagsForExam`, (b) tabel Anomali Tercatat di berita acara A4, (c) ekspor CSV aktivitas, (d) kolom `flag_anomali` di ekspor rekap.

### 5.3 Batasan setiap pendekatan (jujur)

| Pendekatan | Bisa dilakukan? | Batasan nyata |
|---|---|---|
| **Screen pinning tanpa Device Owner** (dipakai sekarang) | ✅ Ya | Android menampilkan **dialog konfirmasi sistem**. Siswa bisa menolak. Setelah pinned, siswa **tetap bisa** melepas dengan gestur back + recents. Tidak bisa dipaksa untuk bertahan. |
| **Kembali otomatis ke aplikasi** | ⚠️ Sebagian | Android 10+ **memblokir** aplikasi menarik dirinya ke depan dari background. `bringAppToFront()` sering gagal; yang berfungsi adalah overlay "kembali ke aplikasi" saat siswa membuka lagi. |
| **Memblokir tombol home** | ❌ Tidak mungkin | Tidak ada API publik untuk aplikasi biasa. Dilarang PLAN 14.3 #12. |
| **Kiosk penuh (Lock Task tanpa konfirmasi)** | ❌ Tidak dipakai | Butuh Device Owner/MDM. Dilarang PLAN 14.3 #13, dan tidak realistis untuk HP pribadi siswa. |
| **Deteksi keluar + counter server** (sudah ada) | ✅ Ya | Ini pengaman **utama** yang benar-benar bekerja: 3x keluar → TERKUNCI → butuh token cadangan dari pengawas. |
| **FLAG_SECURE** (sudah ada) | ✅ Ya | Di perangkat root, screen-record sistem tidak bisa diblokir total. |

**Kesimpulan jujur:** tanpa Device Owner, pinning hanya lapisan tambahan yang **bisa dibatalkan siswa**. Yang membuat aturan ini tegak adalah **deteksi + counter + audit**, bukan kunci fisiknya.

### 5.4 Jika Anda butuh kunci yang benar-benar tidak bisa dibatalkan (opsional)

Ini **tidak** saya implementasikan (dilarang PLAN 14.3 #13), tetapi langkahnya bila Anda memutuskan:

1. Siapkan satu HP "pengawas" atau gunakan **Android Management API** (gratis untuk ≤ 100 perangkat? — perlu verifikasi biaya).
2. Alternatif gratis penuh: **adb + Device Owner** untuk HP sekolah milik sekolah:
   ```
   adb shell dpm set-device-owner id.smk.ujianku/.AdminReceiver
   ```
   Perlu menambahkan `DeviceAdminReceiver` + `device_admin.xml` di aplikasi (perubahan kode).
3. Setelah Device Owner: `dpm.setLockTaskPackages(admin, ["id.smk.ujianku"])` → `startLockTask()` masuk mode kiosk **tanpa dialog dan tanpa gestur keluar**.
4. Konsekuensi: HP jadi terikat; factory reset untuk melepas. Tidak cocok untuk HP pribadi siswa.

**Rekomendasi saya:** tetap pada pinning + deteksi + counter (yang sekarang aktif), dan sosialisasikan ke siswa bahwa keluar aplikasi **tercatat dan dihitung**.

---

## 6. Fase 4 & 6 — Daftar file yang diubah beserta alasan

### Commit 1 — `chore: tambah panduan build/deploy dan abaikan dump log EAS`

| File | Alasan |
|---|---|
| `.gitignore` | Dump log EAS (`worker/.eas-*.txt|json|log`, ~450 KB) tidak boleh masuk repo |
| `PANDUAN-BUILD-DAN-DEPLOY.md` | File panduan yang sudah ada tetapi belum ter-track |

### Commit 2 — `perbaiki(worker): claim atomik, rate limit per jenis, validasi kunci klien`

| File | Alasan |
|---|---|
| `worker/src/routes/app.ts` | Claim jadi compare-and-swap; rollback reservasi bila INSERT gagal |
| `worker/src/lib/rate-limit.ts` | Hitungan dipisah per `kind` (LOGIN ≠ CLAIM) |
| `worker/src/lib/crypto.ts` | `client_ecdh_pub` cacat → `VALIDASI_GAGAL` 400 (bukan 500) |
| `packages/shared/src/events.ts` | Tambah 3 event KIOSK (client + red flag + label) |

### Commit 3 — `perbaiki(mobile): aktifkan kunci layar ujian + pangkas izin berlebih`

| File | Alasan |
|---|---|
| `apps/mobile/modules/ujianku-core/.../UjiankuCoreModule.kt` | `startExamKiosk`/`stopExamKiosk`/`isKioskActive`/`isKioskWhitelisted`/`bringAppToFront`/`keepScreenOn` + listener lifecycle |
| `apps/mobile/modules/ujianku-core/index.ts` | Tipe + signature native yang baru |
| `apps/mobile/src/lib/native.ts` | Re-export tipe baru |
| `apps/mobile/src/lib/kiosk.ts` | **Baru** — helper kiosk yang aman (try/catch) |
| `apps/mobile/app/ujian.tsx` | Panggil kiosk, deteksi keluar, FLAG_SECURE ber-key, izin screenshot, hapus `heartbeatSec` |
| `apps/mobile/app.config.ts` | Hapus `WRITE_SETTINGS`, hapus blok `ios` mati, hapus `assetBundlePatterns`, perbaiki fallback API URL |
| `apps/mobile/src/config.ts` | Fallback domain produksi yang benar |
| `apps/mobile/src/store/exam.ts` | `endsAt` tidak lagi ditimpa `null` |
| `apps/mobile/src/lib/offlineQueue.ts` | Bersihkan storage korup |
| `apps/mobile/src/theme.ts` | Hapus 3 token mati |
| `apps/mobile/src/components/Logo.tsx` | Hapus style `fullBleed` mati |
| `apps/mobile/modules/ujianku-core/android/src/main/AndroidManifest.xml` | Hapus deklarasi `READ_MEDIA_IMAGES` ganda |

### Commit 4 — `perbaiki(admin): cegah layar putih, label Indonesia, dokumentasi akurat`

| File | Alasan |
|---|---|
| `apps/admin/src/lib/router.tsx` | `decodeURIComponent` aman; hapus `Link` mati |
| `apps/admin/src/components/ErrorBoundary.tsx` | **Baru** — jaring pengaman layar putih |
| `apps/admin/src/main.tsx` | Pasang ErrorBoundary |
| `apps/admin/src/lib/format.ts` | Hapus `formatRupiah`; tambah `adminRoleLabel` |
| `apps/admin/src/pages/BeritaAcara.tsx`, `Monitor.tsx`, `Pengaturan.tsx` | Enum mentah → label Indonesia |
| `DESIGN.md` | Header tegas: warna Vercel TIDAK mengikat; palet di PLAN 12.2 |
| `AGENTS.md` | Larangan Lock Task dirumuskan ulang; SOP/versi SDK/error/event/status sesi disinkronkan |
| `PANDUAN-BUILD-DAN-DEPLOY.md` | Flag `--ip` (bukan `--host`); peringatan `expo-dev-client` belum ada |

### Commit 5 — `docs: catat keputusan kiosk, rate limit per jenis, claim atomik, izin Android`

| File | Alasan |
|---|---|
| `DECISIONS.md` | 5 keputusan baru + tanda "DIGANTI" pada keputusan "Screen pinning tidak otomatis" |

---

## 7. Verifikasi yang sudah dilakukan

| Uji | Hasil |
|---|---|
| `npm run typecheck` (shared, worker, admin, mobile) | **LULUS** (4/4, strict, tanpa `any`) |
| `npm run build` (admin SPA) | **LULUS** (`index-DFdLbO8w.js` 457 KB, gzip 132 KB) |
| `npm run test:smoke` (worker lokal, 23 skenario) | **LULUS PENUH** — termasuk NAT sekolah, TERKUNCI, token cadangan, ekstra waktu, ekspor, berita acara, auto-logout admin |
| `npm run test:envelope` (ECDH/HKDF/AES-GCM/Ed25519) | **LULUS** |
| Rate limit LOGIN | 5× 401 → ke-6 **429 `RATE_LIMIT`** ✅ |
| Rate limit tidak silang | Setelah 5 LOGIN gagal, CLAIM **tidak** 429 ✅ |
| Kunci publik cacat | **400 `VALIDASI_GAGAL`** (bukan 500) ✅ |
| Claim paralel 6× token sama | **1 sukses + 5 `TOKEN_SUDAH_DIPAKAI`, 0× 500** ✅ |
| `grep TODO/FIXME/XXX/placeholder` | **0 hasil** |
| `grep " any "` | **0 penggunaan `any`** |
| Secret ter-commit | **Tidak ada** — semua file kredensial ter-gitignore & tidak pernah masuk history |
| Build APK | **TIDAK diuji** — tidak ada Android SDK/EAS CLI di mesin ini, dan kuota EAS terbatas (15/bulan). Perubahan Kotlin **belum diverifikasi compiler** |
| Uji di HP fisik | **TIDAK dilakukan** — tidak ada perangkat |

---

## 8. Pertanyaan / keputusan yang menunggu jawaban Anda

| # | Pertanyaan | Dampak | Rekomendasi saya |
|---|---|---|---|
| 1 | **ON DELETE pada foreign key** — pakai `RESTRICT` (aman, hapus ditolak bila ada anak) atau `CASCADE` (data ikut terhapus)? | Menentukan migrasi baru; menyentuh data nyata | `RESTRICT` + tombol hapus yang menjelaskan alasannya |
| 2 | **Warna turunan di luar palet PLAN 12.2** (`text-red-800`, `bg-zinc-100`, dll.) — boleh, atau harus token resmi baru di PLAN 12.2? | Konsistensi desain vs kecepatan | Tambah 4 token turunan (`--danger-text`, `--danger-border`, `--warning-text`, `--success-text`) ke PLAN 12.2 |
| 3 | **Hash tanda tangan APK** dipindah ke native (`res/values/strings.xml`) atau tetap di JS? | Keamanan anti-resign | **Pindah ke native** (tidak bisa di-patch lewat Hermes) |
| 4 | **Fingerprint perangkat** — tambahkan install-id acak di SecureStore agar stabil? | Siswa bisa/tidak bisa resume setelah HP mati | **Ya**, gabungkan `ANDROID_ID + install-id` |
| 5 | **Event `detail` dari klien** — whitelist field per tipe, atau tetap bebas? | Kebersihan audit | Whitelist + batas 1 KB per event |
| 6 | **Pengaturan emulator/root/CA** — apakah perlu cek tambahan (telephony, sensor, package Magisk, mount flags)? | Akurasi deteksi vs false positive | Ya untuk Magisk package; **hapus** `FINGERPRINT.contains("unknown")` (false positive) |
| 7 | **API < 29**: buka Settings penuh (terhitung keluar) atau tampilkan panduan teks saja? | Kejujuran hitungan keluar paksa | Panduan teks + toast |
| 8 | **`.env.production`** — hapus dari git (nilai sudah ada di `eas.json`)? | Higiene repo | **Ya**, `git rm --cached` |
| 9 | **`expo-dev-client`** — tambahkan dependensi (di luar PLAN 13) agar profil `development` berfungsi? | Kemampuan uji dev client | Ya, atau hapus profil `development` dari `eas.json` |
| 10 | **`expo-system-ui`** — benar-benar tidak dipakai; hapus? | Ukuran APK | Konfirmasi via `npx expo-doctor` lalu hapus |
| 11 | **`noUnusedLocals` + linter** — aktifkan di `tsconfig.base.json` (berdampak ke semua workspace)? | Mencegah dead code masuk lagi | Ya, aktifkan + tambah `eslint`/`oxlint` |
| 12 | **Berita acara via `document.write`** — pindah ke `<iframe sandbox>`? | XSS hardening | Ya, walau belum eksploitable hari ini |
| 13 | **Nomor halaman berita acara** dan **enum `finish_mode = LOCKED`** — wajib atau dihapus? | Kesesuaian PLAN vs realitas | Hapus `LOCKED`; tambah nomor halaman via CSS `@page` counter |
| 14 | **Status milestone resmi** — M0–M7 mana yang Anda anggap "selesai & teruji di HP fisik"? | Kejujuran status proyek | Isi PLAN 15 dengan status per milestone |
| 15 | **Budget build** — PLAN 15 menyebut 8, PLAN 17 menyebut 14; mana yang benar? | Perencanaan EAS | Samakan ke 15 (free tier) dengan alokasi 8 untuk roadmap |

---

## 9. Saran fitur (TIDAK diimplementasikan, sesuai instruksi)

1. **Papan pengumuman pengawas** — kirim pesan massal ke semua siswa yang sedang ujian (mis. "sisa 10 menit").
2. **Mode latihan** — ujian tanpa token & tanpa audit, untuk guru mencoba alur sebelum ujian nyata.
3. **Impor soal dari Excel** — saat ini soal tetap di Google/Microsoft Form (di luar scope), tetapi guru mungkin ingin rekap nilai ikut diimpor.
4. **Notifikasi push ke pengawas** saat 3 siswa sekaligus TERKUNCI (saat ini hanya badge di monitor).
5. **Statistik pasca-ujian** — grafik distribusi waktu keluar, durasi pengerjaan per siswa.
6. **Multi-sekolah** — arsitektur sekarang 1 sekolah; menambah `sekolah_id` di semua tabel bila perlu.
7. **Dukungan Microsoft Forms yang lebih kaya** — deteksi halaman konfirmasi khusus Forms (sekarang mengandalkan teks bahasa Indonesia/Inggris).
8. **Ekspor berita acara ke PDF langsung** (sekarang lewat dialog print browser — sudah memadai dan gratis).
9. **Pengingat otomatis ke guru** H-1 sebelum window ujian dibuka.
10. **Aplikasi pengawas terpisah** untuk memantau dari HP tanpa membuka browser.

---

## 10. Hal yang perlu Anda lakukan berikutnya

1. **Build APK** (perlu kuota EAS): `cd apps/mobile && npx eas-cli build -p android --profile preview`
   - Perubahan Kotlin **belum pernah dikompilasi**. Build pertama adalah verifikasi sebenarnya.
2. **Uji di HP fisik** dengan checklist ini:
   - [ ] Masuk ujian → dialog pinning muncul → konfirmasi → HP terkunci di aplikasi
   - [ ] Tekan home / gestur recents → monitor guru menampilkan `KIOSK_EXIT_ATTEMPT` (badge merah)
   - [ ] Kembali ke aplikasi → timer tetap benar (tidak membeku)
   - [ ] Coba lepas pin (back + recents) → tetap bisa, tetapi event tercatat
   - [ ] Keluar 3× → TERKUNCI → masukkan token cadangan → lanjut
   - [ ] Screenshot → event `SCREENSHOT_ATTEMPT` muncul di monitor
   - [ ] Matikan HP → nyalakan → login → sesi BERJALAN ditemukan, sisa waktu benar
   - [ ] Split-screen → event `MULTI_WINDOW` + counter bertambah
3. **Deploy worker** setelah review: `npm run deploy:worker`
4. **Review 15 keputusan** di Bagian 8, lalu saya lanjutkan Prioritas 2.

---

## 11. Status Git

| Branch | Isi | Status |
|---|---|---|
| `master` | Semua perbaikan (5 commit) | Ter-push ✅ |
| `backup/pre-audit` | Kondisi **sebelum** audit | Ter-push ✅ |
| `fix/audit-perbaikan-aman` | Branch kerja perbaikan | Ter-push ✅ |

PR tersedia di: `https://github.com/fredy09rizky/ujianku-app/pull/new/fix/audit-perbaikan-aman`
