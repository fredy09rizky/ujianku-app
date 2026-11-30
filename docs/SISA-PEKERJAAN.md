# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — ini satu-satunya daftar antrean kerja, bukan arsip.**
> Berkas ini menggantikan `docs/LAPORAN-AUDIT.md` (riwayat lengkap 124 temuan ada di riwayat git).
> Rujukan aturan tetap: `AGENTS.md` (root) + `docs/PLAN-UjianKu-AdminUjian.md`.
> Terakhir diperbarui: 30 November 2026.

---

## 1. Prasyarat sebelum ujian nyata

Semua item di bawah ini **belum bisa dinyatakan lulus** sampai diuji di HP fisik Android.
Tidak ada artefak pengujian perangkat nyata di repo (audit #113).

| # | Yang harus diuji | Cara | Status |
|---|---|---|---|
| U1 | Dialog sematan layar muncul, konfirmasi, HP terkunci di aplikasi | HP fisik Android 10+ | ⬜ belum |
| U2 | Lepas sematan → tercatat + dihitung keluar paksa + disematkan ulang otomatis | HP fisik | ⬜ belum (diperbaiki 30 Nov) |
| U3 | Tombol Jaringan saat offline → panel terbuka, WebView tertutup, sematkan ulang setelah online | HP fisik | ⬜ belum (diperbaiki 30 Nov, batas 60 dtk) |
| U4 | Keluar aplikasi >5 detik → counter bertambah, popup muncul | HP fisik | ⬜ belum |
| U5 | Keluar 3× → TERKUNCI → token cadangan → lanjut, counter reset | HP fisik | ⬜ belum |
| U6 | Screenshot → layar hitam + event `SCREENSHOT_ATTEMPT` di monitor | HP fisik | ⬜ belum |
| U7 | Split-screen → event `MULTI_WINDOW` + counter | HP fisik | ⬜ belum |
| U8 | Matikan HP → nyalakan → login → sisa waktu benar (bukan mulai ulang) | HP fisik | ⬜ belum |
| U9 | Token → preflight → "Saya Siap" → **langsung masuk layar ujian, form termuat** | HP fisik | ⬜ belum (bug diperbaiki 30 Nov, belum diuji) |
| U10 | Emulator ditolak, HP asli lolos | HP fisik + emulator | ⬜ belum |
| U11 | APK di-unpack/resign → preflight menolak | HP fisik | ⬜ belum |

**Catatan penting:** perubahan Kotlin (`UjiankuCoreModule.kt`) belum pernah diverifikasi compiler Android.
Build EAS pertama setelah perubahan adalah verifikasi sebenarnya.

---

## 2. Temuan audit yang masih terbuka

Riwayat lengkap 124 temuan: `git log --all -- docs/LAPORAN-AUDIT.md` (berkas itu dihapus 30 Nov 2026
setelah item terbuka dipindahkan ke sini). Kolom "Tingkat": K = Kritis, S = Sedang, R = Ringan.

### 2.1 Perlu keputusan pemilik dulu

| # | Lokasi | Temuan | Tingkat | Usulan |
|---|---|---|---|---|
| 73 | `apps/mobile/.../UjiankuCoreModule.kt`, `src/config.ts:19` | Hash tanda tangan APK dibaca dari **JS** → bisa di-patch di Hermes bytecode. Harus dipindah ke `res/values/strings.xml` native | **K** | Pindah ke native; butuh build APK untuk verifikasi |
| 39 | `worker/src/routes/app.ts` `/app/preflight` | Preflight mempercayai laporan klien mentah. Sudah dimitigasi penanda kecurigaan server-side (`suspectReasons()` di `worker/src/lib/monitor.ts`), verifikasi kriptografis penuh butuh native baru | **K** | Terima sebagai batasan + pertahankan penanda kecurigaan |
| 76 | `UjiankuCoreModule.kt` `hasUserCa()` | Semua error ditelan jadi `false` → deteksi CA bisa diam-diam mati | S | Bedakan "gagal memeriksa" dari "tidak ada" |
| 77 | `UjiankuCoreModule.kt` `isRooted()` | Deteksi Magisk tidak efektif; tidak ada cek package `com.topjohnwu.magisk` | S | Tambah cek package + mount flags |
| 79 | `UjiankuCoreModule.kt` `openInternetPanel()` | API < 29 membuka Settings penuh → siswa keluar aplikasi → EXIT_FORCED palsu | S | Panduan teks untuk API < 29 |
| 81 | `apps/mobile/plugins/with-network-security.js` | Cleartext `localhost`/`127.0.0.1`/`10.0.2.2` berlaku di semua build termasuk produksi | R | Batasi ke build debug |
| 82 | `apps/admin/src/lib/api.ts` `openHtmlDocument()` | Berita acara ditulis via `popup.document.write(html)` — aman hari ini (server meng-escape) tetapi rapuh | S | `<iframe sandbox>` atau buka URL langsung |
| 84 | `apps/mobile/.env.production` | Masih ter-track di git; `.gitignore` menegasikan dengan `!.env.production`. Isinya bukan rahasia (public key + hash + project id) | S | Hapus negasi + `git rm --cached` |
| 13 | `worker/migrations/0001_init.sql` | Tidak ada `ON DELETE` pada FK. Mitigasi sudah ada lewat trigger di `0002_integrity_guards.sql` | S | Pertahankan trigger; cukup dokumentasikan |
| 18 | `finish_mode = 'LOCKED'` | Sudah **diputuskan dipakai** dan sudah ditulis `worker/src/lib/sesi.ts` | — | ✅ selesai |

### 2.2 Bisa dikerjakan tanpa keputusan

| # | Lokasi | Temuan | Tingkat |
|---|---|---|---|
| 2 | `apps/admin/src/pages/Dashboard.tsx`, `Siswa.tsx` | Target sentuh < 44px pada tombol langkah cepat & input file | S |
| 3 | 13 file admin | 13 salinan banner error; `ErrorBanner` sudah ada di `ui.tsx` tetapi **0 pemakai** | S |
| 5 | `apps/mobile` 10 file | 33 warna hex hardcoded di luar `theme.ts` | R |
| 6 | `apps/mobile/app/beranda.tsx` | Badge sesi aktif selalu "Berjalan" kecuali TERKUNCI — TERPUTUS menyesatkan | R |
| 8 | `apps/mobile` tombol `small` | `minHeight: 40` di bawah 44px | R |
| 9 | `apps/mobile/app/login.tsx` | Tidak memakai komponen `Screen` → padding beda dari layar lain | R |
| 11 | `apps/admin/src/pages/TokenCards.tsx` | QR dibuat untuk semua token sekaligus (300 siswa = 300 data-URL) | S |
| 12 | `apps/admin/src/pages/Ujian.tsx` | `loading` dipasang pada semua baris tabel → spinner di semua tombol | R |
| 25 | `apps/mobile/src/lib/offlineQueue.ts` | ID event `${Date.now()}-${random}` bisa tabrakan | R |
| 26 | `apps/mobile/app/preflight.tsx`, `riwayat.tsx` | Request async tanpa guard `mounted` | S |
| 27 | `apps/mobile/app/ujian.tsx` | `finishExam` gagal dengan kode lain hanya "Gagal menyelesaikan ujian" tanpa sebab | S |
| 28 | `apps/mobile/src/components/Toast.tsx` | `setTimeout` tidak dibersihkan saat unmount | R |
| 29 | `apps/admin/src/components/ui.tsx` | Sama: timeout toast tidak dibersihkan | R |
| 30 | `apps/admin/src/lib/auth.tsx` | Kegagalan jaringan pada `/admin/me` menghapus token tanpa penjelasan | R |
| 31 | `apps/admin/src/pages/Login.tsx` | Password tetap di state setelah submit | R |
| 32 | `apps/admin/src/pages/Monitor.tsx` | `seenEvents` (Set) tumbuh tanpa batas selama tab terbuka | R |
| 33 | `apps/admin/src/main.tsx` | `@fontsource/inter/400.css` menarik semua subset (50+ file font) | R |
| 34 | `apps/mobile/app/ujian.tsx` | Polling JNI `isInMultiWindowMode()` tiap 2 dtk ≤180 menit ≈ 5400 panggilan | S |
| 41 | `worker/scripts/seed-owner.mjs` | Password lewat argumen CLI → bocor di process list & shell history | S |
| 42 | `worker/src/routes/admin/monitor.ts` | Import menempel pada `}` baris sebelumnya (format rusak, tidak fatal) | R |
| 43 | `worker/src/routes/app.ts` | Dua cabang `if (nextStatus === "TERKUNCI")` mengembalikan objek identik → cabang mati | R |
| 44 | `worker/src/lib/*` | Fungsi tidak terpakai: `notFound()`, `requireSesiId()`, `runStatement()`, `generateExamToken()`, `generateBackupToken()` | R |
| 46 | `worker/src/routes/admin/berita-acara.ts` | Query pembuat berita acara tidak memfilter role | R |
| 50 | `apps/admin/src/pages/TokenCards.tsx` | `import { Logo }` tidak dipakai | R |
| 51 | `apps/admin/src/components/ui.tsx` | `Textarea` — 0 pemakaian | R |
| 52 | `apps/admin/src/components/ui.tsx` | Varian tombol `"subtle"`, ukuran `"icon"` — 0 pemakaian | R |
| 53 | `apps/admin/src/components/icons.tsx` | Ikon `menu`, `user` — 0 pemakaian | R |
| 54 | `apps/admin/src/lib/format.ts` | `finishModeLabel` — 0 pemakaian | R |
| 55 | `apps/admin/src/index.css` | Token CSS mati: `--color-surface-2`, `--radius-lg`, `--shadow-modal` | R |
| 56 | `apps/admin/src/pages/Ujian.tsx` | Cabang `else` tak terjangkau | R |
| 57 | `apps/admin/tsconfig.json` | Alias `"@/*"` tidak pernah dipakai | R |
| 60 | `apps/mobile/src/lib/offlineQueue.ts` | `pendingEvents()`, `clearEvents()`, `pendingCount()` — 0 pemakaian | R |
| 61 | `apps/mobile/src/lib/serverTime.ts` | `resetServerTime()` — 0 pemakaian | R |
| 62 | `apps/mobile/src/store/exam.ts` | `setLink` — 0 pemakaian | R |
| 63 | `apps/mobile/src/store/auth.ts` | `setSesiAktif` — 0 pemakaian | R |
| 64 | `apps/mobile/assets/favicon.png` | Tidak direferensikan (tidak ada web.favicon) | R |
| 66 | `apps/mobile/tsconfig.json` | Alias `"@/*"` tidak pernah dipakai | R |
| 67 | `tsconfig.base.json` | `noUnusedLocals`/`noUnusedParameters` — status perlu dicek ulang | R |
| 69 | `apps/mobile/package.json` | `expo-system-ui` tidak diimpor di mana pun | R |
| 87 | `apps/mobile/app/ujian.tsx` | `originWhitelist={["https://*", "http://*"]}` terlalu lebar | R |
| 88 | `apps/mobile/app/ujian.tsx` | Klien melaporkan `CLOCK_TAMPER` padahal server juga mencatat → event ganda | R |
| 89 | `apps/mobile/app/ujian.tsx` | Double logout (handler API + catch lokal) | R |
| 90 | `apps/admin/src/components/ui.tsx` | `Modal` tanpa focus trap / restore focus | R |
| 91 | `worker/src/routes/app.ts` | `/app/event` tidak dedupe event klien yang dikirim ulang | R |

### 2.3 Kesesuaian dokumen vs kode

| # | Dokumen | Klaim | Kenyataan |
|---|---|---|---|
| 101 | PLAN 6.2 | A1–A8 | Ada A9 `POST /app/exam/resume` (tercatat di DECISIONS 29 Nov) |
| 102 | PLAN 6.3 | B1–B16 | Ada B17 `/admin/me`, B18 `/admin/dashboard`, B19 CRUD `/admin/admins` |
| 103 | PLAN 6.2 A3 | `ends_at = now + durasi` | Nyata `min(now + durasi, window_end)` (tercatat di DECISIONS) |
| 105 | PLAN 18.1 | 10 butir copy | `copy.ts` menambah 5 string tak terdokumentasi |
| 106 | PLAN 9.3 | `onMultiWindowChanged(cb)` | Tidak ada API-nya; memakai polling 2 dtk |
| 107 | PLAN 9.8 | Keystore via EAS credentials | Nyata keystore lokal (`credentials.json` + `.p12`) |
| 110 | PLAN 13.3 | Worker memakai `@noble/hashes` | Worker memakai WebCrypto |
| 111 | PANDUAN §2 | Node 20/22 | Teruji di Node 26 (lihat `engines` paket) |
| 114 | PLAN 5.2 | 25 event type | 30 event type |
| 116 | PLAN 10.2 | Claim body `{token, client_ecdh_pub}` | Wajib `device_fp` juga |
| 118 | PLAN 18.3 | Berita acara bernomor halaman | Belum ada counter halaman |
| 119 | PLAN 7.1 S4 | Info ujian terkait token | Menampilkan semua ujian `bisa_claim` |

**Catatan:** nomor-nomor ini merujuk PLAN asli. Bila PLAN kelak disunting, nomor bisa bergeser —
gunakan pencarian teks, bukan hanya nomor.

---

## 3. Keputusan pemilik 30 Nov 2026 — status eksekusi

Lima belas pertanyaan audit dijawab pemilik. Riwayat lengkap ada di `DECISIONS.md`.

| # | Keputusan | Status eksekusi |
|---|---|---|
| 1 | Hapus kelas/jurusan yang masih berisi siswa → **DITOLAK** | ✅ sudah (trigger migrasi 0002 + cek aplikasi) |
| 2 | HP dengan laporan mencurigakan → **TANDAI** "perlu dicek", jangan blokir | ✅ sudah (`suspectReasons()`) |
| 3 | Berita acara **perlu** nomor halaman | ⬜ belum |
| 4 | Siswa terkunci 3× dicatat **`LOCKED`**, bukan "waktu habis" | ✅ sudah (`sesi.ts`) |
| 5 | Hash tanda tangan APK pindah ke native | ⬜ belum (butuh build APK) |
| 6 | Sidik jari HP dibuat tetap (install-id) | ✅ sudah (`device.ts`) |
| 7 | Detail catatan kejadian dibatasi | ✅ sudah (`sanitizeEventDetail`) |
| 8 | Tambah cek Magisk + perbaiki deteksi emulator salah tuduh | ⬜ belum |
| 9 | Android lama → panduan teks saja | ⬜ belum |
| 10 | Hapus `.env.production` dari git | ⬜ belum |
| 11 | Hapus profil `development` yang tidak berfungsi | ⬜ belum |
| 12 | Cek `expo-system-ui` sebelum hapus | ⬜ belum |
| 13 | Aktifkan pemeriksaan kode otomatis | ◐ sebagian (`noUnusedLocals`) |
| 14 | Buka berita acara lewat cara lebih aman | ⬜ belum |
| 15 | Samakan anggaran build ke 15 | ✅ sudah (PLAN 17 diperbaiki) |

---

## 4. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan)

Sesuai AGENTS.md §10 (dilarang scope creep). Dicatat agar tidak hilang:

1. Papan pengumuman pengawas (pesan massal ke siswa yang sedang ujian).
2. Mode latihan (ujian tanpa token & audit) untuk guru mencoba alur.
3. Notifikasi push ke guru saat 3 siswa sekaligus TERKUNCI.
4. Statistik pasca-ujian (grafik distribusi waktu keluar, durasi pengerjaan).
5. Multi-sekolah (butuh `sekolah_id` di semua tabel).
6. Deteksi halaman konfirmasi Microsoft Forms yang lebih kaya.
7. Pengingat otomatis H-1 sebelum window ujian dibuka.

---

## 5. Cara memakai berkas ini

1. Sebelum mulai kerja, pilih item dari §2 yang **tidak** memerlukan keputusan pemilik.
2. Untuk item §2.1, tanyakan dulu ke pemilik — jangan ambil keputusan sendiri.
3. Setelah item selesai, pindahkan ke bagian "selesai" di commit message; jangan hapus barisnya
   sebelum build APK terverifikasi (item mobile baru benar-benar lulus setelah uji HP fisik).
4. Item §1 hanya bisa dicentang oleh manusia yang memegang HP fisik.

---

## 6. Sudah dikerjakan 30 November 2026 (sesi lanjutan)

Catatan agar tidak dikerjakan dua kali. **Belum ada yang terverifikasi di HP fisik.**

### Bug yang dilaporkan pemilik

| Bug | Akar masalah | Perbaikan |
|---|---|---|
| Setelah "Saya Siap", siswa nyangkut di halaman input token | Efek penjaga di `preflight.tsx` mengeksekusi `router.replace("/token")` setelah `claim()` mengosongkan `pendingToken`, sehingga menimpa navigasi ke `/ujian` | Ref `claimedRef` di-set sebelum `pendingToken` dikosongkan; kondisi penjaga jadi `!pendingToken && !claimedRef.current` |
| Lepas sematan tidak terdeteksi, tidak disematkan ulang | Deteksi hanya lewat `AppState` dengan ambang 5 detik; unpin tanpa background tidak tertangkap; tidak ada re-pin | Poll `isKioskActive()` 1,5 dtk saat app di depan; transisi tersemat→tidak = `KIOSK_EXIT_ATTEMPT` + `EXIT_FORCED` + heartbeat + popup + re-pin otomatis (cooldown 2 dtk, backoff bila perangkat menolak) |
| Menu Jaringan mati saat tersemat | Lock task memblokir pembukaan aktivitas lain | Tombol hanya aktif saat offline; alur: tandai → lepas sematan → buka panel → tutup WebView → tunggu online (maks 60 dtk) → re-pin + heartbeat. Tercatat `KIOSK_EXIT_ATTEMPT {via:"NETWORK_PANEL"}`, tidak dihitung keluar paksa |
| Teks mulai/selesai meluber di Riwayat | Baris `space-between` tanpa `flexShrink` | Komponen `MetaRow` (satu keterangan per baris) + `flexShrink: 1`; pola sama diterapkan di beranda, selesai, token, badge, tombol |

### Perbaikan lain

- **Perilaku kiosk dipertegas** (DECISIONS 30 Nov): melepas sematan sendiri = keluar paksa; tombol Jaringan = satu-satunya jalan resmi; batas perbaikan jaringan 60 detik.
- **`submitted_detected` false positive**: URL `formResponse` pada render pertama tidak lagi dianggap submit (`formLoadedRef`).
- **Whitelist `detail` event**: `via` kini diterima untuk `EXIT_FORCED`, `KIOSK_PINNED`, `KIOSK_NOT_SUPPORTED` agar guru tahu cara siswa keluar.
- **Teks UI**: istilah diseragamkan ke "ujian" (bukan "ulangan"), "guru" (bukan "pengawas"), "masuk/keluar" (bukan login/logout), "buat token" (bukan generate). Istilah teknis ("D1", "heartbeat", "D1 request agregat", "PBKDF2", "sesi") dihapus dari teks yang dilihat guru/siswa. Teks popup resmi (`copy.ts`) TIDAK diubah.
- **`Monitor` menampilkan batas keluar paksa yang sebenarnya** — pembagi hardcoded `/3` dihapus; `GET /admin/monitor` kini mengirim `batas: { max_exit_forced, max_backup_token_per_sesi }` dari settings yang sudah dimuat, tanpa request tambahan (DECISIONS 30 Nov).
- **Tagline** "Ulangan harian…" → "Ujian harian…" di `constants.ts`.
- **Dead code dibersihkan**: `badRequest`, `tryReturnToApp` + `bringAppToFront` (TS & Kotlin), `isEventType`, `RedFlagEventType`, `EventInput`, `WarningEventTypes`, `APP_NAME`, `TOKEN_HINT_MASK`, `BACKUP_TOKEN_HINT_MASK`, `SettingKey`, `favicon.png` (duplikat `icon.png`), direktori kosong `worker/src/middleware/`.
- **Konstanta yang tadinya menganggur kini dipakai**: batas `settingsUpdateSchema` memakai `HEARTBEAT_MIN/MAX_SEC`, `OFFLINE_TOLERANCE_MIN/MAX_SEC`, `GRACE_SUBMIT_MIN/MAX_SEC` (tidak lagi angka telanjang).

### Belum dikerjakan (menunggu keputusan atau build)

- Semua item §2.2 sisa dan item §1 (uji HP fisik) — perlu build APK baru.

### Sudah dikerjakan 30 Nov 2026 (lanjutan sesi kedua)

Keputusan pemilik dijawab dan dieksekusi:

| # | Item | Hasil |
|---|---|---|
| 73 | Hash tanda tangan APK ke native | ✅ Config plugin `with-apk-signature-hash.js` menulis resource; Kotlin `apkSignatureValid()` tanpa argumen, gagal tertutup. Hash tidak lagi ada di bundle JS |
| 76 | CA gagal-periksa dibedakan | ✅ Native melempar saat store tak terbaca; JS kirim `ca_check_failed`; server catat `PREFLIGHT_TAK_LENGKAP` + peringatan, **tidak memblokir** |
| 77 | Deteksi Magisk | ✅ Cek 9 nama paket root manager |
| 78 | Deteksi emulator salah tuduh | ✅ Sudah benar sebelumnya (`unknown` sengaja tidak dipakai) — tidak ada perubahan |
| 79 | API < 29 | ✅ `openInternetPanel()` kembalikan `Boolean`; API < 29 tidak membuka Settings, JS tampilkan panduan teks |
| 81 | Cleartext localhost | ✅ Hanya aktif bila `EXPO_PUBLIC_DEV_API=1`; build rilis tanpa pengecualian |
| 82 | `document.write` berita acara | ✅ iframe sandbox tanpa `allow-scripts` + tombol Cetak di halaman pembungkus |
| — | `.env.production` ter-track | ✅ Keluar dari index, tetap ada di disk |
| — | `esbuild` tak dideklarasikan | ✅ Ditambah ke devDependencies root (0.28.2); lockfile disinkronkan |
| — | Profil `development` eas.json | ✅ Dihapus (tidak berfungsi tanpa `expo-dev-client`) |
| — | `expo-system-ui` | ✅ Dihapus dari manifest; diverifikasi bukan peer dependency |
| — | APK duplikat | ✅ `application-723828ca….apk` dihapus (identik dengan `ujianku-v1-arm.apk`) |

**Catatan penting #73:** pemeriksaan tanda tangan pada build rilis akan **gagal** bila `EXPO_PUBLIC_APK_SIGNATURE_SHA256` tidak diset saat build. Ini disengaja (gagal tertutup). Profil `preview` dan `production` di `eas.json` sudah memuat nilai itu.

**Masih perlu perhatian:** `ErrorBanner` di `apps/admin/src/components/ui.tsx` masih yatim (0 pemakai) sementara 10 halaman admin punya 15 salinan markup banner sendiri. Belum dikerjakan karena menyentuh banyak file admin sekaligus.
