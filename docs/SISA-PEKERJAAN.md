# SISA PEKERJAAN — UjianKu / AdminUjian

> **Status: AKTIF — antrean kerja + catatan sesi terakhir, bukan arsip.**
> Fakta proyek & kontrak: `README.md` · aturan kerja: `AGENTS.md` · deploy: `PANDUAN-DEPLOY.md`.
> **Terakhir diperbarui: 26 Desember 2026** (audit + perbaikan; bug token `65V8DD` diperbaiki di
> APK v20; keputusan D1–D5 dikerjakan; Worker `abf6ed3c` dideploy; APK v21 FINISHED 17.49 WIB, artefak terunduh; belum uji HP).

---

## 0. Status sekarang

| Hal | Kondisi nyata |
|---|---|
| Kode | 26 Des 2026: perbaikan audit `8e57f5f`, `7ba9ad3`, `e67e304`, `e466869`, `4174738`, `2a8fc56`, `c2c35e7`, `4fb60fd`, `71e73c4`, `2e4cd26`; keputusan pemilik D1–D5: `339a5ca` (D1 `ada_sesi`), `1fb222a` (D2 `SESI_UJIAN_TIDAK_DITEMUKAN`), `f445bd1` (D3 migrasi `0014`), `89668bb` (D4 wrangler 4.177/expo 58.1.5/minimatch 11.0.27), `452de23` (versionCode 21) + dokumen ini. Lulus `typecheck` 4 workspace, `test:logic`, `test:envelope`, `test:smoke` penuh (termasuk D1/D2), `test:ui` 360/1024, `build:admin`; `npm audit` **0**. |
| Worker produksi | **`abf6ed3c-1ca7-44b3-a47a-2c7a7c599cfe`** (dideploy 26 Des 2026): gate **19**, memuat D1 (`ada_sesi`), D2 (`SESI_UJIAN_TIDAK_DITEMUKAN` + klien tidak logout), `2a8fc56` (login ulang HP sama saat ujian), `c2c35e7` (tutup otomatis menghormati ekstra waktu + audit `WAKTU_HABIS`), `4fb60fd` (reservasi token), `71e73c4` (peringatan CRL), T1–T4, CRL Cron 6 jam. Diverifikasi pasca-deploy: `/health` 200; gate build 18 → 426; build 19/21 tanpa auth → 401; admin SPA bundle baru tersaji; migrasi remote `0014` diterapkan. |
| DB produksi | Migrasi **`0014`** diterapkan 26 Des: `preflight_lulus` dibangun ulang (5 kolom) + view guard `preflight_lulus_v2`; pass preflight 10 menit direset saat deploy. **Data bisnis (ujian/token/siswa/sesi/event) tidak diubah/diperiksa sesi ini.** Catatan 24 Des: pemilik meminta pembersihan tanpa backup baru; backup pra-reset 19 Des: `ujianku-backups/ujianku-prod-preaudit-20261219-173416.sql`. |
| APK FINISHED sebelumnya | **v20** — EAS `23f86567-5a28-4edb-8686-ebd1de0549a5`, versionCode 20, commit `fd18b6a`, FINISHED 26 Des 16.22 WIB; artefak `ujianku-v20-arm.apk` 58.830.389 byte, SHA-256 `D24169CF…B6BC3`, sudah diunduh; belum diuji HP. **v19** `902dbbfa`/`ff4fea5` (belum diuji HP), **v18** `842a0b31`/`4d81929` (belum diuji HP), **v17** `cab6a38f`/`78a59a7` (teruji sebagian), **v15** teruji HP 16–17 Des. |
| APK v21 | **FINISHED 26 Des 2026 17.49 WIB** — EAS `bc59ee54-6aae-4aa7-8de9-a82a211636bf`, versionCode 21, commit `452de23`, profil `preview`; artefak `ujianku-v21-arm.apk` **58.831.965 byte**, SHA-256 `155A27732B577B7334661A19ECE886251A72232B82484F1392FC6FE81536E46D`, sudah diunduh & checksum cocok; belum diverifikasi sertifikat/ABI dan belum diuji HP. Membawa D1, D2, D4. Log: `https://expo.dev/accounts/fredy09rizky/projects/ujianku/builds/bc59ee54-6aae-4aa7-8de9-a82a211636bf`. |
| Kuota EAS | Akun lama `fredyyusufrizky`: 0 (reset 1 Jan 2027). Akun aktif `fredy09rizky` project `@fredy09rizky/ujianku` (`3a62b468-f189-4ff4-8094-a896db58ba02`): v17–v21 selesai = **5 dari 15** build Des 2026; sisa 10. Keystore remote `Default` (sertifikat lama `6490a63a…74b4`). |
| Blocker | v21 sudah FINISHED dan artefak sudah diunduh/checksum cocok, tetapi **belum diverifikasi sertifikat/ABI dan belum diuji HP**; v20 juga belum diuji HP. Gate tetap **19** sampai APK terverifikasi + dibagikan. Tidak ada keputusan pemilik yang menunggu; tindak lanjut ada di §3. |

---

## 1. Uji HP & regresi APK

| Item | Status |
|---|---|
| v15: keluar paksa, split-screen, floating, panggilan, volume, label "Mode senyap (Opsional)", Muat ulang 10 dtk, Jaringan di overlay | ✅ 16–17 Des (HP fisik) |
| v17: claim `integrity:TEE`, kiosk, `SELESAI_MANUAL`; resume setelah app dibunuh OS (`RETURN_KE_APLIKASI` `via:"RESUME"`); VMOS+/Virtual Master ditolak preflight | ✅ 19–23 Des (bukti di log git/DB sebelumnya) |
| v17 sisa: resume setelah HP restart, QR/kamera, split-screen/floating, panggilan/volume, panel S6, cleanup WebView | ⏳ belum |
| **v20 artefak**: unduh dari EAS, catat ukuran + SHA-256 | ✅ 26 Des — `ujianku-v20-arm.apk` 58.830.389 byte, SHA-256 `D24169CF…B6BC3`, cocok; file di folder kerja (ignored) |
| **v21 artefak**: unduh dari EAS, catat ukuran + SHA-256 | ✅ 26 Des — `ujianku-v21-arm.apk`, 58.831.965 byte, SHA-256 `155A2773…36E46D`, cocok; file di folder kerja (ignored) |
| **v21 pasang**: verifikasi sertifikat `6490a63a…74b4`, `versionCode 21`, 2 ABI → pasang di atas v20 | ⏳ belum |
| **v20/v21**: login siswa → token valid (termasuk `65V8DD` bila masih berlaku) → preflight → claim → kiosk → selesai manual; tidak ada "Sesi kamu sudah berakhir" saat login sah | ⏳ wajib HP fisik |
| **v21** D1: token terpakai **dengan sesi** → arahan lanjut Beranda/token cadangan; token terpakai **tanpa sesi** → arahan minta guru terbitkan token baru | ⏳ wajib HP fisik |
| **v21** D2: `sesi_id` basi pada heartbeat/finish/resume → pesan "Sesi ujian tidak ditemukan", kembali ke Beranda, **tidak logout**; login tetap sah | ⏳ wajib HP fisik |
| **v21** setelah deploy: login ulang HP sama saat ujian → masuk sesi yang sama; ekstra waktu melewati `window_end`; sesi terkunci habis → `WAKTU_HABIS/LOCKED` + event; kartu token admin 360px menampilkan tombol "Terbitkan token baru" | ⏳ wajib HP fisik (Worker sudah aktif) |
| `test:smoke` + `test:ui` lokal | ✅ 26 Des — smoke termasuk D1/D2; UI 10 halaman 360px & 1024px |

Prosedur singkat uji resume/HP: siapkan ujian AKTIF + token belum terpakai; login → preflight → "Saya siap"
sampai S6 dan tunggu ≥90 dtk; simulasikan gangguan involunter (restart HP atau `adb shell am force-stop
id.smk.ujianku`, bukan Settings → Force stop); buka lagi → harus kembali ke sesi yang sama.
Jangan menandai lulus dari typecheck/Expo Go. Perubahan native/Kotlin hanya sah setelah build EAS + HP.

---

## 2. Audit 26 Des 2026 — verifikasi, perbaikan, dan keputusan pemilik

Dua subagent read-only + verifikasi langsung. **Akar bug token `65V8DD`:** `token.tsx` memanggil
`POST /app/exam/token/check` tanpa token sesi; Worker membalas 401 `SESI_KEDALUARSA`, handler logout
tidak terpicu, pesan hanya tampil di layar token. Akun tetap login; logout/login mengulang kesalahan.
Server tidak salah menolak token.

| Temuan audit | Tingkat | Status |
|---|---|---|
| Token check tanpa `Authorization` → semua siswa gagal di layar token | BLOCKER | ✅ `8e57f5f` — kirim `token`; overload TypeScript mewajibkan token untuk `/app/*` selain login |
| `closeExpiredExams` memotong ekstra waktu + tanpa `finish_mode`/event `WAKTU_HABIS` | MAJOR | ✅ `c2c35e7` — sesi kedaluwarsa hanya bila `sesi_ujian.ends_at <= now`; `EXPIRED`/`LOCKED` + event per sesi |
| Login ulang HP sama saat ujian ditolak 409 | MAJOR | ✅ `2a8fc56` — pakai `active_session_id` yang ada tanpa rotasi; HP kedua tetap 409 |
| `SecurityError` envelope tertutup error generik | MAJOR | ✅ `7ba9ad3` — `describeError` meneruskan pesan; layar terkunci tidak menimpanya |
| Kartu token admin <768px tanpa badge `tanpa_sesi` + tombol T4 | MAJOR | ✅ `e67e304` — aksi sama dipakai tabel desktop & kartu mobile |
| `smoke.mjs` hardcode build 17 → 426 setelah gate 19 | MAJOR | ✅ `4174738` — baca `APP_BUILD_CODE` + `MIN_APP_BUILD` |
| Gate/rilis/dokumen usang, batas ukuran, rujukan salah | MAJOR/MINOR | ✅ `01f0cc0`, `0d82826` — README ≤450, SISA ≤180, gate 19, v19/v20, `RETURN_KE_APLIKASI` |
| "Periksa koneksi" salah menyalahkan Wi-Fi; bahasa UI tidak konsisten | MINOR | ✅ `7ba9ad3`, `e466869` |
| `releaseTokenClaim` no-op sebelum reservasi; CRL kosong tanpa peringatan | MINOR | ✅ `4fb60fd`, `71e73c4` |
| `test:ui` menunggu label lama "Dashboard"/"Monitor" | MINOR | ✅ `2e4cd26` — disesuaikan ke "Beranda"/"Pemantauan"; `test:ui` lulus |

### Tindak lanjut keputusan pemilik (26 Des 2026: **D1 A, D2 A, D3 B, D4 A, D5 A**)

| Kode | Implementasi | Bukti |
|---|---|---|
| **D1 A** | `TokenCheckData.ada_sesi`; handler token check menghitung `EXISTS sesi_ujian` untuk token terpakai; layar token memberi dua pesan berbeda; smoke dua kondisi (dengan sesi & tanpa sesi) | `339a5ca`; smoke bagian "Token check membedakan… (D1)" lulus; butuh v21 |
| **D2 A** | Kode baru `SESI_UJIAN_TIDAK_DITEMUKAN` (404) untuk `loadOwnedSesi`/unlock; klien tidak menghapus login: heartbeat/finish → pesan + refresh profil + Beranda; resume Beranda → pesan + refresh; layar terkunci → pesan; `SESI_KEDALUARSA` tetap untuk auth invalid; smoke heartbeat/finish/resume basi + profile tetap sah | `1fb222a`; smoke bagian "Sesi ujian basi… (D2 A)" lulus; butuh v21 |
| **D3 B** | Migrasi `0014`: rebuild `preflight_lulus` kanonik (pass 10 menit sengaja direset; data hilang tak bisa direkonstruksi) + view guard `preflight_lulus_v2`; reapply `0006` sekarang gagal `SQLITE_ERROR` sebelum DROP | `f445bd1`; diuji lokal: reapply 0006 gagal & tabel tetap 5 kolom; simulasi tabel rusak 3 kolom berhasil diperbaiki; diterapkan remote |
| **D4 A** | wrangler 4.177.0 (miniflare 5.20261217.1, ws 8.23.4), expo 58.1.5, minimatch 11.0.27 (devDependency pin `11.0.27` + overrides `$minimatch`; override bertingkat tidak diterapkan npm); `npm audit` 3 high + 3 moderate → **0** | `89668bb`; `npm ls` deduped 11.0.27; `createFingerprintAsync` berhasil; dev worker 4.177; semua tes lulus; butuh v21 |
| **D5 A** | Migrasi `0014` remote lalu `npm run deploy:worker`; Worker **`abf6ed3c-1ca7-44b3-a47a-2c7a7c599cfe`** aktif; gate tetap 19; tidak ada migrasi tertunda | Deploy 26 Des; `/health` 200; build 18 → 426; build 19/21 tanpa auth → 401; SPA baru tersaji; schema remote table + view terpasang |

**Tidak ada temuan audit yang menunggu keputusan.** Catatan kompatibilitas D2: APK v20 (dan v19) belum
mengenal kode baru sehingga memetakannya ke `INTERNAL`, tetapi pesan server tetap tampil dan token login
tidak dihapus; perilaku penuh (refresh + kembali ke Beranda) baru ada di v21. D1 (`ada_sesi`) hanya
dibaca v21; v20 mengabaikan field tambahan.

---

## 3. Antrean berikutnya (urut)

1. **v21 sudah FINISHED & artefak terunduh/checksum cocok** (`ujianku-v21-arm.apk`, 58.831.965 byte,
   SHA-256 `155A2773…36E46D`): verifikasi sertifikat/versionCode 21/2 ABI, pasang di atas v20, lalu uji HP §1.
2. Setelah APK yang dibagikan (v20 atau v21) terverifikasi + terpasang: naikkan `MIN_APP_BUILD` ke
   versionCode APK itu (20/21), deploy, catat bukti. Jangan menaikkan gate sebelum terpasang.
3. Pantau produksi pasca-deploy: log Worker (`wrangler tail`) untuk `SESI_UJIAN_TIDAK_DITEMUKAN`,
   peringatan CRL, dan error 5xx; `/health`; pastikan login/token siswa normal.
4. Sisa checklist HP v17/v20/v21: resume setelah HP restart, QR/kamera, split-screen/floating,
   panggilan/volume, panel S6, cleanup WebView, serta skenario D1/D2 di §1.
5. Sebelum ujian nyata: isi data sekolah, buat akun guru/siswa, cetak kartu, geladi, monitor kuota.
6. Jalankan `test:ui` setelah perubahan UI berikutnya (sudah lulus 10 halaman 360px & 1024px pada 26 Des).

---

## 4. Log sesi (terbaru di atas — maksimal 5 entri; riwayat lengkap di git log)

- **26 Des 2026 (audit, v20, keputusan D1–D5, v21)** — Audit 2 subagent + verifikasi: bug token `65V8DD` = token check tanpa header sesi; `8e57f5f` + guard tipe; `7ba9ad3`, `e67e304`, `e466869`, `4174738`, `2a8fc56`, `c2c35e7`, `4fb60fd`, `71e73c4`, `2e4cd26`.
  v20 `fd18b6a` FINISHED 16.22 WIB (58.830.389 byte, SHA-256 `D24169CF…B6BC3`, diunduh). D1–D5: `339a5ca`, `1fb222a`, `f445bd1`, `89668bb` (audit 0), `452de23` (versionCode 21).
  D5: migrasi `0014` remote + deploy Worker `abf6ed3c-1ca7-44b3-a47a-2c7a7c599cfe` (gate 19); health 200, gate 18→426, 19/21→401 tanpa auth, DB preflight + guard view terpasang.
  v21 `bc59ee54` (commit `452de23`) FINISHED 17.49 WIB; `ujianku-v21-arm.apk` 58.831.965 byte, SHA-256 `155A2773…36E46D`, sudah diunduh. Semua tes lokal lulus (typecheck, logic, envelope, smoke penuh, UI 360/1024, build admin); belum uji HP.
- **24 Des 2026 (delivery)** — Build **v19 FINISHED** (EAS `902dbbfa`); `MIN_APP_BUILD` 17 → 19 dideploy
  (Worker `e4e82021`); diverifikasi produksi: build 17/18 → 426, build 19 lolos. DB produksi dibersihkan
  atas permintaan pemilik tanpa backup: ujian/token/sesi/`event_log`/preflight/nonce = 0.
- **24 Des 2026 (lanjutan)** — Keputusan T1–T4: `7d8a7a0` validasi token sebelum preflight + pelepasan
  token pada penolakan, `20bad8e` preflight membawa token, `80a94fa` tombol "Terbitkan token baru"
  (`reissue` + `tanpa_sesi`), `bf1cef0` smoke T1–T4. `test:smoke` lulus penuh; APK v19 dibangun.
- **24 Des 2026** — Keputusan audit 23 Des: `fb11ad4` ujian tutup otomatis (`TUTUP_OTOMATIS_UJIAN`),
  `ec6bf29` login HP kedua saat ujian 409 tanpa rotasi, K4 Aktivitas dibatasi kelas, K5 label
  "Beranda"/"Pemantauan", K6 `hono` 4.13.28; K3 ditunda lalu dikerjakan T3; K7 tetap.
- **23 Des 2026** — Audit penuh: `c3a6630` ubah ujian hanya DRAF (server 409 + UI terkunci), `252d96c`
  perbaikan admin UI (toast ubah password, timer popup, a11y), `2ca9111` dokumen. Uji resume setelah app
  dibunuh OS lulus (`RETURN_KE_APLIKASI`, `via:"RESUME"`, `integrity:"TEE"`).

---

## 5. Saran fitur — DITUNDA (jangan dikerjakan tanpa persetujuan pemilik)

1. Papan pengumuman pengawas untuk siswa yang sedang ujian.
2. Mode latihan (ujian tanpa token & audit).
3. Notifikasi push ke guru saat beberapa siswa TERKUNCI sekaligus.
4. Statistik pasca-ujian (distribusi waktu keluar, durasi).
5. Multi-sekolah (`sekolah_id` di semua tabel).
6. Tampilkan detail `via` (SPLIT/FLOATING) per kejadian di kartu monitor.
7. OTA update JS APK (saat ini APK-only).

---

## 6. Keputusan pemilik

**Tidak ada keputusan yang tertunda.** Keputusan 26 Des 2026 sudah dijawab pemilik dan seluruhnya
dikerjakan: **D1 A, D2 A, D3 B, D4 A, D5 A** (rincian implementasi + bukti di §2). Tindak lanjut
berikutnya bersifat operasional (uji HP v21, unduh artefak, naikkan gate setelah distribusi) dan
tercantum di §3.
