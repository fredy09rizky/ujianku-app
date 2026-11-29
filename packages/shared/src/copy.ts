/**
 * Final popup copy — must match PLAN section 18.1 verbatim.
 * Never paraphrase or translate these strings.
 */
export const POPUP_COPY = {
  timeWarning: {
    title: "Waktu hampir habis!",
    body: "Sisa waktumu 60 detik. Segera kirim jawabanmu di form sekarang. Aplikasi akan menutup ulangan otomatis saat waktu habis.",
    button: "Mengerti",
  },
  finishConfirm: {
    title: "Yakin sudah selesai?",
    body: "Pastikan jawabanmu SUDAH dikirim di form. Setelah keluar, kamu tidak bisa masuk lagi ke ulangan ini kecuali pengawas memberi token cadangan.",
    cancel: "Periksa jawaban dulu",
    confirm: "Ya, saya sudah selesai",
  },
  forcedExit: {
    title: "Keluar paksa tercatat",
    body: (n: number): string =>
      `Kamu keluar dari aplikasi saat ulangan berjalan. Tercatat ${n} dari 3 kali. Setelah 3 kali, ulanganmu terkunci dan hanya bisa dilanjutkan dengan token cadangan dari pengawas.`,
    button: "Lanjutkan ulangan",
  },
  offline: {
    title: "Koneksi terputus",
    body: (x: number, toleransi: number): string =>
      `Waktu ulangan TETAP BERJALAN. Periksa Wi-Fi atau paket datamu lewat tombol Jaringan. Ulanganmu akan dilanjutkan otomatis saat koneksi kembali.\nMemeriksa ulang dalam ${x} detik. Batas toleransi: ${toleransi} menit.`,
  },
  locked: {
    title: "Ujian terkunci",
    body: "Kamu telah keluar paksa 3 kali. Minta TOKEN CADANGAN dari pengawas, lalu masukkan di bawah ini.",
    inputLabel: "Token cadangan",
    button: "Lanjutkan Ujian",
  },
  timeUp: {
    title: "Waktu habis",
    body: "Waktu ulangan sudah berakhir dan aplikasi menutup form. Jika jawabanmu sudah terkirim, tidak ada yang perlu dikhawatirkan.",
  },
  preflight: {
    emulator:
      "Aplikasi terdeteksi berjalan di emulator/VM. Ulangan hanya boleh diikuti dari HP asli. Perangkatmu juga sudah dicatat di server.",
    ca: "Terdeteksi sertifikat keamanan pihak ketiga (mis. aplikasi perekam jaringan) di HP-mu. Lepas dulu, lalu ulangi pemeriksaan. Kejadian ini dicatat di server.",
    root: "HP-mu terdeteksi dalam kondisi rooted. Untuk menjaga kejujuran ulangan, kamu tidak bisa mengikuti ulangan dari HP ini.",
    signature: "APK terdeteksi tidak asli atau telah dimodifikasi. Minta pengawas membagikan APK resmi.",
    module:
      "Pemeriksaan perangkat tidak tersedia. Jalankan aplikasi dari APK resmi UjianKu yang dibagikan pengawas.",
    multiWindow: "Tutup mode split-screen. Ulangan harus dijalankan satu layar penuh.",
    battery:
      "Baterai terlalu rendah untuk memulai ulangan. Sambungkan charger terlebih dahulu, lalu periksa ulang.",
  },
  lowBattery: (persen: number): string =>
    `Baterai ${persen}%. Sebaiknya sambungkan charger sekarang. Waktu tetap berjalan saat HP mati.`,
  extraTime: (menit: number): string =>
    `Pengawas memberi tambahan ${menit} menit. Gunakan dengan baik.`,
  graceSubmit: {
    title: "Waktu habis — menyelamatkan jawaban",
    body: (grace: number): string =>
      `Menunggu pengiriman jawaban terakhir (maksimal ${grace} detik). Jangan tutup aplikasi.`,
  },
  submittedDetected: "Sistem mendeteksi jawabanmu terkirim",
  backBlocked: "Gunakan tombol Selesai bila sudah selesai",
  keepInside: "Jangan keluar aplikasi; keluar paksa 3x = terkunci",
} as const;
