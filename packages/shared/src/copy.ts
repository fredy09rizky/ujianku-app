/**
 * Final popup copy — must match PLAN section 18.1 verbatim.
 * Never paraphrase or translate these strings.
 */
export const POPUP_COPY = {
  timeWarning: {
    title: "Waktu hampir habis!",
    body: "Sisa waktumu 60 detik. Segera kirim jawabanmu di form, lalu tekan tombol Selesai. Ujian berakhir saat waktu habis.",
    button: "Mengerti",
  },
  finishConfirm: {
    title: "Yakin sudah selesai?",
    body: "Pastikan jawabanmu SUDAH dikirim di form. Setelah keluar, kamu tidak bisa masuk lagi ke ujian ini kecuali pengawas memberi token cadangan.",
    cancel: "Periksa jawaban dulu",
    confirm: "Ya, saya sudah selesai",
  },
  forcedExit: {
    title: "Keluar paksa tercatat",
    body: (n: number, max: number): string =>
      `Kamu keluar dari aplikasi saat ujian berjalan. Tercatat ${n} dari ${max} kali. Setelah ${max} kali, ujianmu terkunci dan hanya bisa dilanjutkan dengan token cadangan dari pengawas.`,
    button: "Lanjutkan ujian",
  },
  offline: {
    title: "Koneksi terputus",
    body: (x: number, toleransi: number): string =>
      `Waktu ujian TETAP BERJALAN. Periksa Wi-Fi atau paket datamu lewat tombol Jaringan. Ujianmu akan dilanjutkan otomatis saat koneksi kembali.\nMemeriksa ulang dalam ${x} detik. Batas toleransi: ${toleransi} menit.`,
  },
  locked: {
    title: "Ujian terkunci",
    body: (max = 3): string =>
      `Kamu telah keluar paksa ${max} kali. Minta TOKEN CADANGAN dari pengawas, lalu masukkan di bawah ini.`,
    /**
     * Summary screen has no token input, so it needs its own sentence instead of
     * paraphrasing `body` in JSX (single source for the lock explanation).
     */
    bodySummary: (max = 3): string =>
      `Ujianmu terkunci karena kamu keluar aplikasi ${max} kali. Minta token cadangan kepada pengawas bila ujian perlu dilanjutkan.`,
    inputLabel: "Token cadangan",
    button: "Lanjutkan Ujian",
  },
  timeUp: {
    title: "Waktu habis",
    body: "Waktu ujian sudah berakhir dan aplikasi menutup form. Jika jawabanmu sudah terkirim, tidak ada yang perlu dikhawatirkan.",
  },
  preflight: {
    emulator:
      "Aplikasi terdeteksi berjalan di emulator/VM. Ujian hanya boleh diikuti dari HP asli. Perangkatmu juga sudah dicatat di server.",
    ca: "Terdeteksi sertifikat keamanan pihak ketiga (mis. aplikasi perekam jaringan) di HP-mu. Lepas dulu, lalu ulangi pemeriksaan. Kejadian ini dicatat di server.",
    /**
     * LONGGAR mode: a user CA only produces a warning (no block, no audit event),
     * so the blocking sentence above ("dicatat di server") would be untrue.
     */
    caWarning:
      "Terdeteksi sertifikat keamanan pihak ketiga (mis. aplikasi perekam jaringan) di HP-mu. Lepas dulu agar pemeriksaan bersih.",
    root: "HP-mu terdeteksi dalam kondisi rooted. Untuk menjaga kejujuran ujian, kamu tidak bisa mengikuti ujian dari HP ini.",
    signature: "APK terdeteksi tidak asli atau telah dimodifikasi. Minta pengawas membagikan APK resmi.",
    module:
      "Pemeriksaan perangkat tidak tersedia. Jalankan aplikasi dari APK resmi UjianKu yang dibagikan pengawas.",
    multiWindow: "Tutup mode split-screen. Ujian harus dijalankan satu layar penuh.",
    battery:
      "Baterai terlalu rendah untuk memulai ujian. Sambungkan charger terlebih dahulu, lalu periksa ulang.",
    /**
     * Shown when the server flagged the device as suspicious but still lets the
     * student start (APK v11+). Not a block and not one of the PLAN 18.1 popups.
     */
    suspicious:
      "Beberapa hasil pemeriksaan perangkat tidak wajar dan sudah dicatat untuk pengawas. Pastikan kamu memakai HP sendiri dan mengerjakan ujian dengan jujur.",
  },
  integrity: {
    unavailable:
      "Pemeriksaan keamanan perangkat tidak dapat dilakukan di HP ini. Pastikan HP memakai Android resmi dengan dukungan hardware keystore, lalu coba lagi. HP yang tidak mendukung tidak dapat mengikuti ujian.",
    blocked:
      "HP ini tidak lolos pemeriksaan keamanan perangkat (mis. root, emulator, atau sistem dimodifikasi). Ujian tidak dapat dimulai dari HP ini. Hubungi pengawas.",
    checkFailed:
      "Pemeriksaan keamanan perangkat gagal. Tekan Saya siap untuk mencoba lagi, atau hubungi pengawas bila terus gagal.",
  },
  /**
   * Split-screen / floating-app guard on the exam screen. `split` is a hard
   * lock (server locks immediately); `floating` is the 3-strike rule.
   */
  windowGuard: {
    title: "Layar ujian ditutup sementara",
    split:
      "Ujian harus berjalan di satu layar penuh. Tutup mode split-screen (tarik pembatas layar), lalu kembali ke aplikasi ini.",
    floating:
      "Ada aplikasi lain di atas layar ujian. Tutup aplikasi mengambang atau jendela kecil itu, lalu kembali ke aplikasi ini.",
    finishBlocked:
      "Kamu belum bisa menekan Selesai selama layar ujian tidak dalam satu layar penuh. Tutup split-screen atau aplikasi mengambang, lalu coba lagi.",
    stillRunning: "Waktu ujian tetap berjalan.",
  },
  lowBattery: (persen: number): string =>
    `Baterai ${persen}%. Sebaiknya sambungkan charger sekarang. Waktu tetap berjalan saat HP mati.`,
  extraTime: (menit: number): string =>
    `Pengawas memberi tambahan ${menit} menit. Gunakan dengan baik.`,
  /**
   * QR token scanner on the token screen (PLAN 18.1 #13). Keep the three strings
   * verbatim; only the hint/invalid/denied state ever reaches the student.
   */
  qrScanner: {
    hint: "Arahkan kamera ke QR di kartu token.",
    invalid: "QR bukan token UjianKu.",
    cameraDenied: "Izin kamera belum diberikan. Buka pengaturan untuk mengizinkan kamera.",
  },
  backBlocked: "Gunakan tombol Selesai bila sudah selesai",
  keepInside: (max = 3): string => `Jangan keluar aplikasi; keluar paksa ${max}x = terkunci`,
  /**
   * Do Not Disturb access onboarding on the device-check screen (APK v9 opsi A).
   * Android only lets an app silence calls/notifications with this special,
   * user-granted access; without it the app falls back to lowering volumes.
   * Optional: the student can start the exam without granting it.
   */
  notificationSilence: {
    body: "Opsional. Izinkan Jangan Ganggu agar panggilan/notifikasi tidak mengganggu; setelan HP dipulihkan setelah ujian.",
    grant: "Buka izin Jangan Ganggu",
    granted: "Izin Jangan Ganggu sudah aktif.",
    denied: "Belum diizinkan — panggilan/notifikasi masih bisa berbunyi.",
  },
  /**
   * "Muat ulang" button on the exam screen. Reloading the form is a last resort,
   * so it asks first (unsubmitted answers in the form may be lost) and then
   * locks itself for 10 seconds to stop repeated taps.
   */
  refreshForm: {
    title: "Muat ulang halaman ujian?",
    body: "Halaman form dimuat ulang dari awal. Jawaban yang belum dikirim di form bisa hilang, jadi gunakan hanya bila halaman macet.",
    cancel: "Batal",
    confirm: "Ya, muat ulang",
  },
} as const;
