# AGENTS.md — Aturan Operasional untuk AI Eksekutor

> **File ini wajib dibaca agent coding (Claude Code / Cursor / Codex / lainnya) SEBELUM menulis satu baris kode pun.**
> Aturan di sini LEBIH KUAT daripada preferensi agent. Ini adalah ringkasan operasional; spesifikasi lengkap ada di `PLAN-UjianKu-AdminUjian.md` (disebut "PLAN" di bawah, dengan nomor bagian).

---

## 0. Hierarki sumber kebenaran

1. **PLAN-UjianKu-AdminUjian.md** — spesifikasi lengkap. SELALU MENANG atas ide agent sendiri (aturan #27 PLAN).
2. **AGENTS.md** (file ini) — ringkasan aturan + cheat sheet harian.
3. **DESIGN.md** — referensi **struktur/komponen/tipografi Vercel** (disalin apa adanya; bagian warnanya TIDAK mengikat). Palet yang mengikat adalah PLAN 12.2, diimplementasikan di `apps/admin/src/index.css` (`@theme`) dan `apps/mobile/src/theme.ts`. PLAN 12.2 menang saat konflik.
4. **DECISIONS.md** — log keputusan yang TIDAK diatur dokumen (lihat Aturan 13).

---

## 1. Konteks proyek (30 detik)

| Hal | Nilai |
|---|---|
| Produk | **UjianKu** (APK Android, Expo) + **AdminUjian** (web SPA) |
| Fungsi | Akun siswa + token unik per ujian → WebView membuka Google/Microsoft Form milik guru → server mencatat kehadiran, waktu, dan audit |
| Server | Cloudflare Workers **free tier** (Hono + D1). Tanpa WebSocket, tanpa Durable Objects, tanpa layanan berbayar |
| Build | Expo EAS Build **free tier** = 15 build Android/bulan. Budget 8 build untuk seluruh roadmap (PLAN 15) |
| Pengguna | 1 sekolah (SMA/SMK), ±300 siswa, guru sebagai admin |
| Distribusi | APK manual via guru, TIDAK masuk Play Store |
| Bahasa | **SEMUA teks UI = Bahasa Indonesia** (persis Lampiran PLAN 18.1 untuk popup). Kode, variabel, komentar = Inggris |

---

## 2. Struktur monorepo (jangan mengubah bentuk ini)

```
ujianku/
├─ apps/
│  ├─ mobile/            # APK UjianKu (Expo SDK 58, RN 0.88, expo-router)
│  └─ admin/             # SPA AdminUjian (Vite + React + TS + Tailwind)
├─ worker/               # Cloudflare Worker (Hono + D1 migrations + wrangler.jsonc)
├─ packages/shared/      # Tipe TS bersama: enum event, kode error, kontrak API
├─ DESIGN.md             # referensi Vercel (warna tidak mengikat; lihat PLAN 12.2)
├─ AGENTS.md             # file ini
└─ DECISIONS.md          # log keputusan agent (dibuat saat keputusan baru)
```

---

## 3. Perintah penting

```bash
# Worker
cd worker
wrangler dev                     # dev lokal
wrangler d1 migrations apply ujianku-db --local   # migrasi lokal
wrangler d1 migrations apply ujianku-db --remote # migrasi produksi
wrangler deploy                  # deploy (M0+)

# Admin SPA
cd apps/admin && npm run dev     # Vite dev server
npm run build                    # build produksi SPA

# Mobile — DISIPLIN BUILD (lihat Aturan 11)
cd apps/mobile
npx expo start                   # iterasi harian via Expo Go / dev client
eas build -p android --profile preview   # APK uji — HANYA di milestone
eas build -p android --profile production # APK rilis — HANYA M7
```

---

## 4. Aturan keras P0 (pelanggaran = gagal review)

### Arsitektur
- [ ] **Server-authoritative.** Semua keputusan (valid token, mulai/habis waktu, kunci, counter keluar paksa, ekstra waktu) dihitung di Worker. Client hanya melapor dan menampilkan (PLAN 14.2 #4).
- [ ] **Nol rahasia di APK.** Satu-satunya konstanta tertanam: public verify key Ed25519 + hash tanda tangan APK (keduanya bukan rahasia) (PLAN 14.2 #5).
- [ ] **Jangan pernah log** plaintext token, password, link form, kunci kripto, atau IP mentah (PLAN 14.2 #6; IP disimpan sebagai HMAC, PLAN 6.5).
- [ ] **Server = satu-satunya sumber waktu.** Simpan UTC, tampil WIB, `server_time` ada di SETIAP response, timer client selalu re-sync dari server (PLAN 14.2 #7).
- [ ] **Hemat kuota free tier:** heartbeat 90 dtk ±10% jitter (configurable 60–180), event dibatch, monitor = 1 request agregat (`B9`). Dilarang: WebSocket, Durable Objects, KV untuk tulisan rutin, API berbayar (PLAN 14.2 #8–9).
- [ ] **Dependensi hanya dari PLAN 13.** Tambahan lain butuh alasan kuat + gratis + dicatat di DECISIONS.md (PLAN 14.2 #10).

### Batasan platform Android (JANGAN melawan OS)
- [ ] DILARANG `WifiManager.setWifiEnabled` / toggle data programatik → pakai `Settings.Panel.ACTION_INTERNET_CONNECTIVITY` (PLAN 14.3 #11).
- [ ] DILARANG memblokir tombol home secara paksa → pakai deteksi `AppState` + counter keluar paksa + opsi screen pinning (PLAN 14.3 #12).
- [ ] DILARANG memakai **Device Owner / MDM / kiosk penuh** (mode Lock Task yang tidak bisa dibatalkan siswa) (PLAN 14.3 #13).
  - Yang **DIIZINKAN**: `startLockTask()` untuk **screen pinning yang dikonfirmasi pengguna** (PLAN 9.6 butir 5). Tanpa Device Owner, Android menampilkan dialog konfirmasi sistem dan siswa tetap bisa melepas pin dengan gestur back+recents — karena itu pinning **selalu** didampingi deteksi keluar + pencatatan audit, bukan dijadikan satu-satunya pengaman.
  - Implementasi: `UjiankuCoreModule.startExamKiosk()` / `stopExamKiosk()`, dipanggil dari `src/lib/kiosk.ts` oleh layar S6 (`app/ujian.tsx`). Hasil pinning dicatat sebagai event `KIOSK_PINNED` / `KIOSK_NOT_SUPPORTED`; percobaan keluar dicatat sebagai `KIOSK_EXIT_ATTEMPT`.
- [ ] Screenshot/recording dicegah via FLAG_SECURE (`expo-screen-capture`). Di perangkat root, screen-record sistem tidak bisa diblokir total — terima batasan ini, jangan berpura-pura bisa (PLAN 14.3 #14).

### Kripto (ikuti PLAN 10 PERSIS)
- [ ] Alur claim: ECDH P-256 ephemeral kedua pihak → HKDF-SHA256 (salt=nonce, info=`"ujianku-link-v1"`) → AES-256-GCM → tanda tangan Ed25519 atas `server_pub ‖ client_pub ‖ token_id ‖ iat` (PLAN 10.2).
- [ ] Nonce/IV selalu baru dari CSPRNG, tidak pernah dipakai 2x dengan key sama (PLAN 10.4 #1).
- [ ] `aes_key` hanya di memori, dinolkan setelah pakai; TIDAK PERNAH di response/log/error/persisten (PLAN 10.4 #2–3).
- [ ] Token & token cadangan disimpan sebagai `HMAC-SHA256(token + TOKEN_PEPPER)`. Plaintext token hanya muncul: 1x di response generate (admin) dan di kartu token cetak (PLAN 14.4 #17).
- [ ] Server: gunakan `crypto.subtle` bawaan Workers. Aplikasi: `@noble/curves` + `@noble/hashes` + `@noble/ciphers` + `react-native-get-random-values` (PLAN 10.2).

### Kualitas kode
- [ ] TypeScript strict, **tanpa `any`**; validasi input server dengan schema parser (zod); error konsisten dengan kode di PLAN 6.1 (PLAN 14.5 #18).
- [ ] D1 migrations terurut & idempotent; struktur tabel & indeks harus setara dengan PLAN 5 (PLAN 14.5 #19).
- [ ] UI mengikuti DESIGN.md + palet PLAN 12.2. Tanpa framework CSS lain, tanpa mode gelap di v1 (PLAN 14.5 #20).
- [ ] AdminUjian **mobile-first**: wajib teruji di 360px; tabel jadi kartu di <768px (PLAN 14.5 #21).
- [ ] **Tanpa placeholder, tanpa TODO tertinggal, tanpa stub yang pura-pura jalan.** Fitur yang belum dibangun TIDAK BOLEH muncul di UI (PLAN 14.5 #22).
- [ ] Password disimpan PBKDF2; link form di DB terenkripsi AES-256-GCM; event log append-only (PLAN 5.1).

---

## 5. Cheat sheet konstanta (ingat ini, jarang perlu buka PLAN)

| Konstanta | Nilai |
|---|---|
| Token ujian | 6 karakter, alfabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (tanpa 0,O,1,I) |
| Token cadangan | 8 karakter, alfabet sama |
| Penyimpanan token | `HMAC-SHA256(token + TOKEN_PEPPER)` |
| Keluar paksa | 3x → status TERKUNCI → wajib token cadangan → counter reset |
| Heartbeat | 90 dtk ±10% jitter (settings: 60–180) |
| Monitor guru | Polling 15 dtk, 1 request agregat |
| Popup T-60 | Tombol "Mengerti" nonaktif 5 dtk, lalu aktif |
| Offline tolerance | 5 menit; grace submit offline 120 dtk (configurable) |
| Ekstra waktu | +1..3 menit, maks 1x per sesi, event tercatat |
| Durasi ujian | 1–180 menit |
| Rate limit | 5 kegagalan per IP-hash per 10 menit, dihitung **terpisah per jenis** (LOGIN vs CLAIM) → `RATE_LIMIT` (429) |
| Sesi | exp 12 jam (admin) / 8 jam (siswa); tanpa refresh token |
| Clock tamper | offset > 90 dtk → event `CLOCK_TAMPER` |
| Session states | BELUM_MULAI (turunan monitor, belum ada baris sesi) → BERJALAN → SELESAI / WAKTU_HABIS / TERKUNCI |
| Auth header | `Authorization: Bearer <session-token>` (HMAC atas `{uid,sid,role,exp}`) |
| Response envelope | `{ok, data|error:{code,message}, server_time}` — `server_time` WAJIB |

**Kode error** (PLAN 6.1 + `INTERNAL` dari DECISIONS.md): `VALIDASI_GAGAL`, `LOGIN_GAGAL`, `SESI_KEDALUARSA`, `SESI_DIPAKAI_PERANGKAT_LAIN`, `TOKEN_SALAH`, `TOKEN_SUDAH_DIPAKAI`, `DI_LUAR_JADWAL`, `SESIBERJALAN_DI_PERANGKAT_LAIN`, `TERKUNCI`, `EMULATOR_DITOLAK`, `CA_USER_DITOLAK`, `ROOT_DITOLAK`, `RATE_LIMIT`, `KUOTA_HARIAN`, `INTERNAL`. Daftar otoritatif: `packages/shared/src/errors.ts`.

**Event log types** (PLAN 5.2 + tambahan di DECISIONS.md, append-only): `LOGIN_SISWA`, `LOGIN_GANTI_PERANGKAT`, `LOGIN_DITOLAK_SESI_AKTIF`, `CLAIM_SUCCESS`, `CLAIM_GAGAL`, `EXIT_FORCED`, `RETURN_KE_APLIKASI`, `MULTI_WINDOW`, `SCREENSHOT_ATTEMPT`, `EMULATOR_BLOKIR`, `ROOT_BLOKIR`, `USER_CA_BLOKIR`, `SIGNATURE_BLOKIR`, `CLOCK_TAMPER`, `OFFLINE_MULAI`, `OFFLINE_SELESAI`, `GRACE_SUBMIT_OFFLINE`, `KIOSK_PINNED`, `KIOSK_NOT_SUPPORTED`, `KIOSK_EXIT_ATTEMPT`, `EXTRA_TIME_DIBERIKAN`, `BACKUP_DITERBITKAN`, `BACKUP_DIGUNAKAN`, `SELESAI_MANUAL`, `SELESAI_AUTO`, `WAKTU_HABIS`, `TERKUNCI`, `ADMIN_CANCEL`, `ADMIN_ACTION`, `HEARTBEAT_MISS`. Daftar otoritatif: `packages/shared/src/events.ts`.

**Palet** (PLAN 12.2): bg `#FFFFFF`, surface `#FAFAFA`, border `#E4E4E7`, text `#0A0A0A`, primary `#2563EB` (hover `#1D4ED8`), success `#16A34A`, warning `#D97706`, danger `#DC2626`. Font: Inter + JetBrains Mono (token/waktu). Radius 8/12/16, grid spacing 4px.

---

## 6. Alur kerja wajib per fitur

1. Baca bagian PLAN yang relevan (API = 6, mobile = 7–9, kripto = 10, admin = 11, desain = 12).
2. Tulis/kembangkan di `packages/shared` dulu bila mengubah kontrak API (tipe bersama).
3. Implement server dulu (Worker), lalu client — server-authoritative berarti kontrak server adalah acuan.
4. Jalankan typecheck + test lokal sebelum claim selesai.
5. Cek Definition of Done (Bagian 9 di bawah).

---

## 7. Aturan migrasi & data D1

- Migrations bernomor urut (`0001_init.sql`, `0002_...`), idempotent, TIDAK pernah mengedit migration yang sudah di-apply — selalu buat migration baru.
- Tidak ada plaintext sensitif di DB: link terenkripsi, token HMAC, password PBKDF2, IP di-hash (PLAN 5.1).
- `event_log` append-only; purge > 90 hari via Cron Trigger mingguan (1 trigger, hemat kuota).
- Kuota harian D1 = 100.000 tulisan/hari (ditegakkan sejak Sep 2026). Jangan tambah tulisan per heartbeat tanpa menghitung ulang kapasitas (PLAN 4).

---

## 8. Desain UI (singkat)

- Basis: struktur/komponen/typography **Vercel DESIGN.md**; WARNA diganti palet biru PLAN 12.2 (palet menang saat konflik).
- Semua layar ikut peta layar PLAN 7.1 (S1–S8) dan layar admin PLAN 11.1.
- Popup: copy **PERSIS** Lampiran PLAN 18.1 — jangan parafrase, jangan terjemahkan ulang.
- Logo: konsep "Kunci + layar HP", gradasi `#2563EB → #1D4ED8` (PLAN 12.5).
- Tanpa dark mode, tanpa animasi berat (HP siswa lawas), tanpa dekorasi tambahan.

---

## 9. Definition of Done (per fitur — PLAN 14.7 #26)

Fitur dianggap selesai HANYA jika SEMUA ini terpenuhi:

- [ ] Fungsi sesuai spesifikasi bagian PLAN terkait.
- [ ] Checklist pengujian terkait lulus (PLAN 16: mobile 25 item / admin 10 item / server 7 item).
- [ ] Tidak ada error di log (worker console + device log).
- [ ] Semua teks UI Indonesia, popup persis PLAN 18.1.
- [ ] Angka kuota sesuai: heartbeat 90 dtk, monitor agregat 15 dtk.
- [ ] Event yang relevan tercatat di `event_log` dengan tipe yang benar.
- [ ] `server_time` ada di setiap response baru.
- [ ] Typecheck lulus (strict, tanpa `any`).
- [ ] Audit cepat: `grep -rni "TODO\|FIXME\|XXX\|placeholder" apps worker packages` → 0 hasil.

---

## 10. Pengujian — minimal sebelum klaim "selesai"

| Area | Uji minimal |
|---|---|
| Worker | `wrangler dev` + skrip curl per endpoint baru; validasi error code; `server_time` ada |
| Kripto | Payload diubah 1 byte → verifikasi Ed25519 gagal; token salah/replay → ditolak (PLAN 16.3) |
| Admin SPA | Render di 360px; login perangkat kedua memutus sesi pertama |
| Mobile | HP fisik Android 10+; emulator DITOLAK; jangan klaim fitur native lulus hanya dari Expo Go (butuh dev build / APK) |

---

## 11. Disiplin build EAS (uang & waktu nyata)

- Free tier = **15 build/bulan**. Roadmap butuh 8 (PLAN 15). Sisa 7 = cadangan bug M7 + pasca rilis.
- Iterasi UI harian: **Expo Go / dev client** — DILARANG rebuild APK untuk perubahan JS murni (PLAN 14.6 #23).
- Build APK hanya saat milestone menyebutkannya. Sebelum build: `eas build:list` untuk cek sisa kuota bulan berjalan.
- `eas.json`: profil `preview` = APK release + Hermes + ProGuard; `production` = APK final (PLAN 14.6 #25).
- Pasca v1.0.0: perbaikan UI/logika via **EAS Update** (OTA, gratis), bukan build baru.

---

## 12. Roadmap ringkas (detail acceptance criteria: PLAN 15)

| Milestone | Isi singkat | Build |
|---|---|---|
| M0 | Monorepo + akun Cloudflare + D1 migrations + Worker hello + SPA shell | 0 |
| M1 | Admin: login/auto-logout, CRUD jurusan/kelas/siswa, CSV import, CRUD ujian, generate token, kartu token | 0 |
| M2 | Mobile: S1–S3 + `ujianku-core` awal (dev client) | 1 |
| M3 | Mobile: S4–S5 preflight lengkap + claim + kripto envelope | 2 |
| M4 | Mobile: S6 panel ujian, heartbeat, popup, TERKUNCI + token cadangan | 2 |
| M5 | Admin: monitor realtime, backup token, ekstra waktu, ekspor CSV, berita acara | 0 |
| M6 | Hardening: NSC, ProGuard, signature check, offline queue, grace submit | 1 |
| M7 | Uji lapangan 1 kelas, bugfix, rilis v1.0.0 | 2 |

**Kerjakan milestone BERURUTAN.** Jangan melompat; tiap milestone harus lulus acceptance criteria sebelum lanjut.

---

## 13. Ketika dokumen tidak mengatur sesuatu (PLAN 14.7 #27)

1. Pilih opsi **paling sederhana** yang tetap **server-authoritative**.
2. Catat keputusan ke `DECISIONS.md` dengan format:

```markdown
## YYYY-MM-DD — <judul keputusan>
- Konteks: <masalah>
- Pilihan: <apa yang dipilih>
- Alternatif yang ditolak: <opsi lain>
- Alasan: <kenapa>
```

3. Jangan tanyakan ke pemilik proyek untuk hal kecil; kumpulkan saja di DECISIONS.md untuk direview.

---

## 14. Hal yang dilarang keras (anti-pattern umum agent)

- DILARANG mengganti nama produk, endpoint, event type, atau error code karena "lebih rapi".
- DILARANG menambah layanan pihak ketiga (analytics, crash reporting berbayar, CDN eksternal).
- DILARANG menaikkan versi major dependensi tanpa alasan + dicatat di DECISIONS.md.
- DILARANG membuat file dokumentasi baru selain DECISIONS.md tanpa diminta.
- DILARANG menyimpan kredensial/secret di kode atau commit — semua secret via `wrangler secret put` / EAS secrets.
- DILARANG mempercantik UI di luar spesifikasi PLAN 12 (mis. gradient, glassmorphism, dark mode).
- DILARANG menyimpan `ends_at` versi client sebagai kebenaran — server yang menghitung dan memutus.
- DILARANG membuat fitur "bonus" yang tidak ada di PLAN (scope creep = bug gratis).

---

## 15. Ringkasan satu paragraf

Bangun UjianKu (Expo) + AdminUjian (Vite/React) di atas Cloudflare Worker (Hono + D1) persis mengikuti PLAN-UjianKu-AdminUjian.md: server-authoritative, waktu dari server, tanpa rahasia di APK, kripto sesuai PLAN 10, hemat kuota free tier (heartbeat 90 dtk, monitor agregat, tanpa WebSocket/DO), UI Indonesia mengikuti DESIGN.md + palet biru PLAN 12.2, TypeScript strict tanpa placeholder, build EAS hanya di milestone (budget 15/bulan), setiap fitur lulus checklist PLAN 16 sebelum disebut selesai, dan keputusan di luar dokumen dicatat di DECISIONS.md. **Kalau ragu: buka PLAN, bagian terkait menang.**
