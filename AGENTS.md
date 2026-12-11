# AGENTS.md — Aturan Operasional untuk AI Eksekutor

> **Wajib dibaca agent coding (Claude Code / Cursor / Codex / lainnya) SEBELUM menulis kode.**
> Aturan di sini LEBIH KUAT daripada preferensi agent. Spesifikasi lengkap ada di
> `docs/PLAN-UjianKu-AdminUjian.md` (disebut "PLAN" + nomor bagian). **Kalau ragu: lihat hierarki di bawah.**

## 0. Hierarki sumber kebenaran

1. **Kode + `DECISIONS.md`** — kenyataan yang sudah berjalan dan keputusan bertanggal. Menang atas dokumen mana pun bila berbeda, karena kode adalah yang benar-benar dipakai.
2. **AGENTS.md** (file ini) — ringkasan aturan + cheat sheet harian.
3. **PLAN** (`docs/PLAN-UjianKu-AdminUjian.md`) — spesifikasi asli 29 Nov 2026. Tetap sah untuk detail yang belum digantikan keputusan lebih baru (kontrak API, kripto, model data, checklist uji). Nomor bagiannya masih dirujuk di banyak tempat.
4. `docs/SISA-PEKERJAAN.md` — **antrean kerja aktif**, bukan arsip. Berisi temuan terbuka + kewajiban uji HP fisik.
5. `README.md`, `PANDUAN-DEPLOY.md` — untuk manusia, bukan acuan aturan.

Catatan: `docs/DESIGN.md` sudah **dihapus**. Prinsip layout/tipografi ada di PLAN 12.3. Warna mengikat
hanya di `apps/admin/src/index.css` (`@theme`) dan `apps/mobile/src/theme.ts`.

## 1. Konteks proyek (30 detik)

| Hal | Nilai |
|---|---|
| Produk | **UjianKu** (APK Android, Expo SDK 58/RN 0.88) + **AdminUjian** (Vite + React SPA) |
| Fungsi | Akun siswa + token unik per ujian → WebView membuka Google/Microsoft Form → server mencatat kehadiran, waktu, audit |
| Server | Cloudflare Workers **free tier** (Hono + D1). Tanpa WebSocket, Durable Objects, layanan berbayar |
| Build | EAS Build **free tier** = 15 build Android/bulan; per 11 Des 2026 dipakai 13 (v1–v13; v13 build `a04e97c2`, IN_PROGRESS 11 Des — belum FINISHED), sisa ±2. Selalu cek `eas build:list` |
| Node.js | **26** (batas `engines` paket: expo 58 `^22.13‖^24.3‖^26‖>=27`, vite 8 `^20.19‖>=22.12`, wrangler `>=22.12`) |
| Pengguna | 1 sekolah, ±300 siswa, 1 pemilik + beberapa guru (role `ADMIN`) |
| Akun | Tepat 1 `OWNER`; guru dibatasi kelas yang ditugaskan (`admin_kelas`) dan tidak boleh membuka Pengaturan/Akun |
| Distribusi | APK manual via guru, TIDAK masuk Play Store |
| Desain | Linear light product UI + standar "nuansa"; palet PLAN 12.2 |
| Bahasa | **SEMUA teks UI = Bahasa Indonesia** (popup persis PLAN 18.1). Kode/komentar = Inggris |

Struktur repo (jangan diubah): `apps/mobile/`, `apps/admin/`, `worker/`, `packages/shared/`, `docs/`.

## 2. Perintah penting

```bash
npm install && npm run typecheck          # pasang + cek tipe semua workspace
npm run dev:worker                        # worker + admin di http://127.0.0.1:8787
npm run dev:admin                         # Vite saja di :5173
npm run db:migrate:local                  # migrasi D1 lokal
npm run db:migrate:remote                 # migrasi D1 produksi
npm run deploy:worker                     # build admin + deploy worker
cd apps/mobile && npx expo start          # iterasi harian (Expo Go / dev client)
```

## 3. Aturan keras P0 (pelanggaran = gagal review)

**Arsitektur**
- [ ] **Server-authoritative.** Semua keputusan (valid token, mulai/habis waktu, kunci, counter keluar paksa, ekstra waktu) dihitung di Worker. Client hanya melapor & menampilkan (PLAN 14.2 #4).
- [ ] **Nol rahasia di APK.** Konstanta tertanam hanya: public verify key Ed25519 + hash tanda tangan APK (PLAN 14.2 #5).
- [ ] **Jangan pernah log** plaintext token, password, link form, kunci kripto, atau IP mentah. IP disimpan sebagai HMAC (PLAN 14.2 #6, PLAN 6.5).
- [ ] **Server = satu-satunya sumber waktu.** Simpan UTC, tampil WIB, `server_time` di SETIAP response, timer client selalu re-sync (PLAN 14.2 #7).
- [ ] **Hemat kuota:** heartbeat 90 dtk ±10% jitter (60–180), event dibatch, monitor 1 request agregat (`B9`). DILARANG WebSocket, Durable Objects, KV untuk tulisan rutin, API berbayar (PLAN 14.2 #8–9).
- [ ] **Dependensi hanya dari PLAN 13.** Tambahan butuh alasan kuat + gratis + dicatat di DECISIONS.md (PLAN 14.2 #10).

**Batasan platform Android (jangan lawan OS)**
- [ ] DILARANG `WifiManager.setWifiEnabled` / toggle data → pakai `Settings.Panel.ACTION_INTERNET_CONNECTIVITY` (PLAN 14.3 #11).
- [ ] DILARANG memblokir tombol home paksa → pakai deteksi `AppState` + counter keluar paksa + screen pinning (PLAN 14.3 #12).
- [ ] DILARANG **Device Owner / MDM / kiosk penuh** yang tidak bisa dibatalkan siswa (PLAN 14.3 #13). YANG DIIZINKAN: `startLockTask()` untuk **screen pinning yang dikonfirmasi pengguna** — selalu didampingi deteksi keluar + audit (`KIOSK_PINNED` / `KIOSK_NOT_SUPPORTED` / `KIOSK_EXIT_ATTEMPT`). Implementasi: `UjiankuCoreModule.startExamKiosk()` via `apps/mobile/src/lib/kiosk.ts`, dipanggil layar S6.
- [ ] Screenshot/recording dicegah via FLAG_SECURE (`expo-screen-capture`). Di perangkat root, screen-record sistem tidak bisa diblokir total — terima batasan ini (PLAN 14.3 #14).
- [ ] Split-screen/aplikasi mengambang: pakai window guard native (`onWindowState`) + blokir form + event `MULTI_WINDOW`; SPLIT = server langsung TERKUNCI, FLOATING = strike bertahap (PLAN 9.4). Jangan mengklaim overlay aplikasi lain terdeteksi 100% — Android tidak menyediakannya; sebut sebagai deteksi best-effort di dokumen.
- [ ] Pemeriksaan perangkat (APK v11+; v13+ menambah properti sistem/`os.version`): APK hanya **mengumpulkan sinyal mentah tri-state**; **bobot/ambang skor HANYA di server** (`worker/src/lib/scoring.ts`), tidak boleh ada di APK. Bukti kuat boleh memblokir (termasuk spoof `Build.*` vs properti sistem dan nama properti khas VM), sinyal lemah hanya menandai (`PERANGKAT_MENCURIGAKAN`). **`signals` WAJIB** di `/app/preflight`; APK lama tanpa sinyal ditolak (jangan tambahkan jalur boolean lama kembali). Jangan klaim deteksi VM/root 100% (VMOS/VPhoneOS/Magisk DenyList/cloud phone bisa lolos) — tertulis di PLAN 9.3/17.
- [ ] `<queries>` eksplisit + `REQUIRE_SECURE_ENV` di manifest adalah bagian dari deteksi perangkat; jangan diganti `QUERY_ALL_PACKAGES` tanpa keputusan pemilik. DILARANG menambahkan HMAC/secret baru di APK untuk "menandatangani telemetri" — laporan memakai sesi siswa yang sudah terautentikasi.
- [ ] Volume/panggilan: saat S6 turunkan volume media/notifikasi/dering (best effort) lalu pulihkan; **panggilan masuk tidak boleh dihitung pelanggaran atau mengunci sesi** (PLAN 9.4a). APK v9: opsi A disetujui pemilik — minta izin **Do Not Disturb access** sekali di layar pemeriksaan (opsional/non-blocking), aktifkan filter NONE selama S6 bila diizinkan dan pulihkan setelahnya; tombol volume fisik ditelan selama S6. Tetap DILARANG mengklaim bisa memblokir panggilan.

**Akun, role, dan sesi**
- [ ] Tepat satu akun `OWNER` (indeks unik parsial `idx_admin_single_owner`); role tidak bisa diubah dari UI, akun pemilik tidak bisa dihapus, ubah password sendiri wajib password lama lalu logout.
- [ ] Guru (`ADMIN`) hanya mengelola kelas yang ditugaskan (`admin_kelas`), tanpa Pengaturan/Akun; **melihat/memantau ujian untuk kelasnya (termasuk buatan pemilik)**, tetapi **mengubah/menghapus/membuat token hanya ujian buatannya**; **data siswa (monitor, kartu token, ekspor, berita acara) dibatasi kelasnya**; pelanggaran cakupan → 403.
- [ ] Satu akun = satu sesi aktif. Reset password/nonaktifkan akun memutus sesi. Siswa dengan sesi ujian aktif tidak boleh dihapus/dinonaktifkan/reset password/diubah nama/kelas (`AKUN_SEDANG_UJIAN`).
- [ ] **Satu siswa = satu sesi ujian aktif**: claim ujian lain saat masih ada sesi `BERJALAN/TERPUTUS/TERKUNCI` ditolak `SESIBERJALAN_DI_PERANGKAT_LAIN` (409) dan profil menampilkan `bisa_claim=false` (keputusan pemilik 9 Des 2026).
- [ ] Token ujian dibuat otomatis saat ujian DRAF→AKTIF; tombol manual hanya untuk siswa baru.

**Kripto (ikuti PLAN 10 PERSIS)**
- [ ] Claim: ECDH P-256 ephemeral → HKDF-SHA256 (salt=nonce, info=`"ujianku-link-v1"`) → AES-256-GCM → tanda tangan Ed25519 atas `server_pub ‖ client_pub ‖ token_id ‖ iat` (PLAN 10.2).
- [ ] Nonce/IV selalu baru dari CSPRNG, tidak pernah dipakai 2x dengan key sama (PLAN 10.4 #1).
- [ ] `aes_key` hanya di memori, dinolkan setelah pakai; TIDAK PERNAH di response/log/error/persisten (PLAN 10.4 #2–3).
- [ ] Token & token cadangan disimpan `HMAC-SHA256(token + TOKEN_PEPPER)`. Plaintext token hanya muncul 1x di response generate + kartu token cetak (PLAN 14.4 #17).
- [ ] Server: `crypto.subtle` bawaan Workers. Aplikasi: `@noble/curves` + `@noble/hashes` + `@noble/ciphers` + `react-native-get-random-values`.

**Kualitas kode**
- [ ] TypeScript strict, **tanpa `any`**; validasi input server pakai zod; error konsisten dengan PLAN 6.1 (PLAN 14.5 #18).
- [ ] D1 migration terurut & idempotent; tabel/indeks setara PLAN 5 (PLAN 14.5 #19).
- [ ] UI ikut prinsip PLAN 12.3–12.4 + palet PLAN 12.2 **beserta token turunannya** (bagian 4). Tanpa framework CSS lain, tanpa dark mode (PLAN 14.5 #20).
- [ ] AdminUjian **mobile-first**: wajib teruji di 360px; tabel jadi kartu di <768px (PLAN 14.5 #21).
- [ ] **Tanpa placeholder, TODO tertinggal, atau stub palsu.** Fitur belum jadi TIDAK BOLEH muncul di UI (PLAN 14.5 #22).
- [ ] Password PBKDF2; link form di DB terenkripsi AES-256-GCM; `event_log` append-only (PLAN 5.1).

## 4. Cheat sheet konstanta

| Konstanta | Nilai |
|---|---|
| Token ujian | 6 karakter, `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (tanpa 0,O,1,I) |
| Token cadangan | 8 karakter, alfabet sama |
| Penyimpanan token | `HMAC-SHA256(token + TOKEN_PEPPER)` |
| Keluar paksa | 3x (bawaan; settings **1–3**) → TERKUNCI → wajib token cadangan → counter reset |
| Heartbeat | 90 dtk ±10% jitter (settings 60–180) |
| Monitor guru | Polling 15 dtk, 1 request agregat |
| Popup T-60 | Tombol "Mengerti" nonaktif 5 dtk lalu aktif |
| Offline tolerance | 5 menit; grace submit offline 120 dtk |
| Ekstra waktu | +1..3 menit, maks 1x per sesi (boleh melewati jadwal tutup) |
| Deadline ujian | **`ends_at` = `window_end` ujian**; tidak ada input durasi. Sisa waktu siswa = selisih mulai ke jadwal tutup |
| Token ujian | Dibuat otomatis saat ujian DRAF→AKTIF; tombol manual untuk siswa baru; batas token cadangan **1–3** (bawaan 3) |
| Rate limit | 5 kegagalan per IP-hash per 10 menit, terpisah LOGIN vs CLAIM → `RATE_LIMIT` (429) |
| Sesi | exp 12 jam (admin) / 8 jam (siswa); tanpa refresh token; satu sesi per akun |
| Pemeriksaan perangkat | APK v11+: sinyal mentah tri-state → skor risiko di server. Mode `device_check_mode` = Longgar/Seimbang (bawaan)/Ketat, diubah OWNER di Pengaturan. **`signals` WAJIB**; APK lama tanpa sinyal ditolak 409 (`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`) |
| Clock tamper | offset > 90 dtk → `CLOCK_TAMPER` |
| Session states | BELUM_MULAI (turunan) → BERJALAN → SELESAI / WAKTU_HABIS / TERKUNCI |
| Auth header | `Authorization: Bearer <session-token>` (HMAC atas `{uid,sid,role,exp}`) |
| Response envelope | `{ok, data|error:{code,message}, server_time}` — `server_time` WAJIB |

**Kode error** (PLAN 6.1 + `INTERNAL`): `VALIDASI_GAGAL`, `LOGIN_GAGAL`, `SESI_KEDALUARSA`, `SESI_DIPAKAI_PERANGKAT_LAIN`, `PASSWORD_LAMA_SALAH`, `TOKEN_SALAH`, `TOKEN_SUDAH_DIPAKAI`, `DI_LUAR_JADWAL`, `SESIBERJALAN_DI_PERANGKAT_LAIN`, `TERKUNCI`, `PEMERIKSAAN_PERANGKAT_DIPERLUKAN`, `EMULATOR_DITOLAK`, `CA_USER_DITOLAK`, `ROOT_DITOLAK`, `RATE_LIMIT`, `KUOTA_HARIAN`, `AKUN_SEDANG_UJIAN`, `INTERNAL`. Otoritatif: `packages/shared/src/errors.ts`.

**Event log types** (append-only): `LOGIN_SISWA`, `LOGIN_GANTI_PERANGKAT`, `LOGIN_DITOLAK_SESI_AKTIF`, `CLAIM_SUCCESS`, `CLAIM_GAGAL`, `EXIT_FORCED`, `RETURN_KE_APLIKASI`, `MULTI_WINDOW`, `SCREENSHOT_ATTEMPT`, `EMULATOR_BLOKIR`, `ROOT_BLOKIR`, `USER_CA_BLOKIR`, `SIGNATURE_BLOKIR`, `PREFLIGHT_TAK_LENGKAP`, `PERANGKAT_MENCURIGAKAN`, `CLOCK_TAMPER`, `OFFLINE_MULAI`, `OFFLINE_SELESAI`, `GRACE_SUBMIT_OFFLINE`, `KIOSK_PINNED`, `KIOSK_NOT_SUPPORTED`, `KIOSK_EXIT_ATTEMPT`, `EXTRA_TIME_DIBERIKAN`, `BACKUP_DITERBITKAN`, `BACKUP_DIGUNAKAN`, `SELESAI_MANUAL`, `SELESAI_AUTO`, `WAKTU_HABIS`, `TERKUNCI`, `ADMIN_CANCEL`, `ADMIN_ACTION`, `HEARTBEAT_MISS`. Otoritatif: `packages/shared/src/events.ts`.

**Palet** (PLAN 12.2 + token turunan resmi): bg `#FFFFFF`, surface `#FAFAFA`, border `#E4E4E7`, text `#0A0A0A`, primary `#2563EB` (hover `#1D4ED8`), success `#16A34A`, warning `#D97706`, danger `#DC2626`.

Token turunan juga **resmi** dan wajib dipakai untuk pasangan latar/teks badge & banner (jangan pakai kelas Tailwind acak seperti `text-red-800` atau `bg-zinc-100`): `primary-subtle`, `primary-border`, `danger-text`, `danger-border`, `danger-strong-border`, `danger-hover`, `success-text`, `success-border`, `warning-text`, `warning-border`, `offline-bg`, `offline-border`, `border-strong`, `on-primary`, `overlay`, `focus-ring`, `surface-2` (`#F4F4F5`, latar hover — disahkan 9 Des 2026). Sumber kebenaran: blok `@theme` di `apps/admin/src/index.css` + `colors` di `apps/mobile/src/theme.ts`.

Font Inter + JetBrains Mono (token/waktu). Radius 8/12/16, grid 4px.

## 5. Alur kerja per fitur

Baca bagian PLAN relevan (API = 6, mobile = 7–9, kripto = 10, admin = 11, desain = 12) →
ubah `packages/shared` dulu bila kontrak API berubah → implement server dulu, lalu client →
`npm run typecheck` + uji lokal → cek Definition of Done (bagian 7). **Jangan commit** kecuali diminta.

## 6. Aturan D1 & build EAS

- Migration bernomor urut (`0001_init.sql`), idempotent bila memungkinkan, TIDAK pernah mengedit yang sudah di-apply. Pengecualian terdokumentasi (jangan diedit): `0005` (`ALTER TABLE ADD COLUMN`) dan `0007` (rebuild tabel `ujian`, wajib setelah data bisnis kosong) — lihat `docs/SISA-PEKERJAAN.md` §2. Tidak ada plaintext sensitif di DB (PLAN 5.1).
- `event_log` append-only, purge > 90 hari via 1 Cron Trigger mingguan. Kuota D1 = 100.000 tulisan/hari (ditegakkan sejak Sep 2026) — hitung ulang bila menambah tulisan per heartbeat.
- **Iterasi UI harian: Expo Go / dev client.** DILARANG rebuild APK untuk perubahan JS murni (PLAN 14.6 #23). Build APK hanya saat milestone; cek `eas build:list` dulu (PLAN 14.6 #24–25).
- Roadmap M0–M7 (PLAN 15) dikerjakan **BERURUTAN**; jangan lompat sebelum acceptance criteria lulus. Langkah deploy: `PANDUAN-DEPLOY.md`.

## 7. Definition of Done + pengujian minimal (PLAN 14.7 #26)

Fitur selesai HANYA jika semua ini terpenuhi:

- [ ] Fungsi sesuai bagian PLAN terkait; checklist PLAN 16 lulus (mobile 32 / admin 14 / server 7).
- [ ] Tidak ada error di log (worker console + device log).
- [ ] Semua teks UI Indonesia; popup persis PLAN 18.1.
- [ ] Angka kuota sesuai (heartbeat 90 dtk, monitor agregat 15 dtk); `server_time` ada di setiap response baru.
- [ ] Event yang relevan tercatat di `event_log` dengan tipe benar.
- [ ] Typecheck lulus (strict, tanpa `any`) untuk 4 workspace; smoke/envelope/logic lulus.
- [ ] `grep -rni "TODO\|FIXME\|XXX\|placeholder" apps worker packages` → 0 hasil.
- [ ] Bila memperbaiki temuan audit: perbarui baris terkait di `docs/SISA-PEKERJAAN.md`.

**Penting:** untuk perubahan yang menyentuh `apps/mobile`, "selesai" belum sah tanpa uji HP fisik.
Lihat `docs/SISA-PEKERJAAN.md` §1 (U1–U25). Jangan menyatakan fitur native lulus hanya karena
typecheck hijau atau karena berjalan di Expo Go.

| Area | Uji minimal |
|---|---|
| Worker | `wrangler dev` + curl per endpoint baru; validasi error code; `server_time` ada |
| Kripto | Payload diubah 1 byte → verifikasi Ed25519 gagal; token salah/replay → ditolak (PLAN 16.3) |
| Admin SPA | Render di 360px; login perangkat kedua memutus sesi pertama; guru tidak bisa membuka Pengaturan/Akun |
| Mobile | HP fisik Android 10+; emulator DITOLAK; jangan klaim fitur native lulus dari Expo Go saja |

## 8. Desain UI (ringkas)

Basis: **Linear light product UI** (hairline 1px, ritme 4px, tabel teknis padat, satu aksen biru,
monospace untuk token/waktu) + standar "nuansa" (sedikit teks, sejajar, hierarki jelas, state
kosong/loading/error lengkap, target 44px). Prinsip layout/komponen/tipografi: PLAN 12.1/12.3–12.4.
**WARNA pakai palet PLAN 12.2 + token turunan di bagian 4** (satu sumber: `index.css` `@theme` dan
`apps/mobile/src/theme.ts`). Layar ikut PLAN 7.1 (S1–S8) dan PLAN 11.1. Popup: copy PERSIS PLAN 18.1 —
jangan parafrase. Tanpa dark mode, animasi berat, gradient/glassmorphism, atau dekorasi ekstra.

## 9. Ketika dokumen tidak mengatur (PLAN 14.7 #27)

1. Pilih opsi **paling sederhana** yang tetap **server-authoritative**.
2. Catat ke `DECISIONS.md`: `## YYYY-MM-DD — <judul>` lalu baris `- Konteks:`, `- Pilihan:`, `- Alternatif ditolak:`, `- Alasan:`.
3. Jangan tanya pemilik untuk hal kecil; kumpulkan di DECISIONS.md.

## 10. Dilarang keras

- DILARANG mengganti nama produk, endpoint, event type, atau error code karena "lebih rapi".
- DILARANG menambah layanan pihak ketiga (analytics, crash reporting, CDN eksternal).
- DILARANG menaikkan versi major dependensi tanpa alasan + catatan di DECISIONS.md.
- DILARANG membuat file dokumentasi baru. Dokumentasi resmi HANYA: `README.md`, `AGENTS.md`, `PANDUAN-DEPLOY.md`, `DECISIONS.md` (root), `docs/PLAN-UjianKu-AdminUjian.md`, dan `docs/SISA-PEKERJAAN.md`.
- DILARANG menyimpan kredensial di kode/commit — pakai `wrangler secret put` / EAS secrets.
- DILARANG menyimpan `ends_at` versi client sebagai kebenaran — server yang memutus.
- DILARANG membuat fitur "bonus" di luar PLAN (scope creep = bug gratis).

---

**Intinya:** server-authoritative, waktu dari server, tanpa rahasia di APK, kripto sesuai PLAN 10,
hemat kuota free tier, UI Indonesia palet PLAN 12.2, TypeScript strict tanpa placeholder, build EAS
hanya di milestone, lulus checklist PLAN 16 sebelum "selesai", keputusan baru dicatat di
`DECISIONS.md`, antrean kerja di `docs/SISA-PEKERJAAN.md`.
**Kalau ragu: kode + `DECISIONS.md` menang; detail teknis menyusul di `docs/PLAN-UjianKu-AdminUjian.md`.**

