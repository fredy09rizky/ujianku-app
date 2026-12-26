export const ERROR_CODES = [
  "VALIDASI_GAGAL",
  "LOGIN_GAGAL",
  "SESI_KEDALUARSA",
  "SESI_DIPAKAI_PERANGKAT_LAIN",
  "SESI_UJIAN_TIDAK_DITEMUKAN",
  "PASSWORD_LAMA_SALAH",
  "TOKEN_SALAH",
  "TOKEN_SUDAH_DIPAKAI",
  "DI_LUAR_JADWAL",
  "SESIBERJALAN_DI_PERANGKAT_LAIN",
  "TERKUNCI",
  "PEMERIKSAAN_PERANGKAT_DIPERLUKAN",
  "EMULATOR_DITOLAK",
  "CA_USER_DITOLAK",
  "ROOT_DITOLAK",
  "RATE_LIMIT",
  "KUOTA_HARIAN",
  "AKUN_SEDANG_UJIAN",
  "TIDAK_DIIZINKAN",
  "VERSI_APLIKASI_KEDALUARSA",
  "INTEGRITAS_PERANGKAT_GAGAL",
  "INTEGRITAS_TIDAK_TERSEDIA",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDASI_GAGAL: "Data yang dikirim tidak valid.",
  LOGIN_GAGAL: "Username atau password salah.",
  SESI_KEDALUARSA: "Sesi kamu sudah berakhir. Silakan masuk kembali.",
  SESI_DIPAKAI_PERANGKAT_LAIN: "Akunmu dipakai di perangkat lain. Silakan masuk kembali.",
  SESI_UJIAN_TIDAK_DITEMUKAN:
    "Sesi ujian tidak ditemukan. Kembali ke Beranda untuk memeriksa status ujianmu.",
  PASSWORD_LAMA_SALAH: "Password lama tidak cocok.",
  TOKEN_SALAH: "Token tidak valid.",
  TOKEN_SUDAH_DIPAKAI: "Token sudah pernah digunakan.",
  DI_LUAR_JADWAL: "Ujian sedang di luar jadwal.",
  SESIBERJALAN_DI_PERANGKAT_LAIN: "Sesi ujian sedang berjalan di perangkat lain.",
  TERKUNCI: "Ujian terkunci.",
  PEMERIKSAAN_PERANGKAT_DIPERLUKAN:
    "Pemeriksaan perangkat belum dilakukan atau sudah kedaluwarsa. Ulangi pemeriksaan perangkat.",
  EMULATOR_DITOLAK: "Perangkat emulator tidak diizinkan.",
  CA_USER_DITOLAK: "Sertifikat pengguna terdeteksi di perangkat.",
  ROOT_DITOLAK: "Perangkat rooted tidak diizinkan.",
  RATE_LIMIT: "Terlalu banyak percobaan. Coba lagi nanti.",
  KUOTA_HARIAN: "Server sedang penuh. Coba lagi nanti.",
  AKUN_SEDANG_UJIAN: "Siswa sedang mengerjakan ujian. Tunggu sampai ujiannya selesai.",
  TIDAK_DIIZINKAN: "Kamu tidak berhak melakukan tindakan ini.",
  VERSI_APLIKASI_KEDALUARSA:
    "Versi aplikasi UjianKu terlalu lama. Minta APK terbaru kepada pengawas lalu pasang ulang.",
  INTEGRITAS_PERANGKAT_GAGAL:
    "HP ini tidak lolos pemeriksaan keamanan perangkat. Ujian tidak dapat dimulai dari HP ini.",
  INTEGRITAS_TIDAK_TERSEDIA:
    "Pemeriksaan keamanan perangkat sedang tidak tersedia. Coba lagi beberapa saat lagi.",
  INTERNAL: "Terjadi kesalahan pada server.",
};

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDASI_GAGAL: 400,
  LOGIN_GAGAL: 401,
  SESI_KEDALUARSA: 401,
  SESI_DIPAKAI_PERANGKAT_LAIN: 401,
  SESI_UJIAN_TIDAK_DITEMUKAN: 404,
  PASSWORD_LAMA_SALAH: 403,
  TOKEN_SALAH: 400,
  TOKEN_SUDAH_DIPAKAI: 409,
  DI_LUAR_JADWAL: 409,
  SESIBERJALAN_DI_PERANGKAT_LAIN: 409,
  TERKUNCI: 423,
  PEMERIKSAAN_PERANGKAT_DIPERLUKAN: 409,
  EMULATOR_DITOLAK: 403,
  CA_USER_DITOLAK: 403,
  ROOT_DITOLAK: 403,
  RATE_LIMIT: 429,
  KUOTA_HARIAN: 503,
  AKUN_SEDANG_UJIAN: 409,
  TIDAK_DIIZINKAN: 403,
  VERSI_APLIKASI_KEDALUARSA: 426,
  INTEGRITAS_PERANGKAT_GAGAL: 403,
  INTEGRITAS_TIDAK_TERSEDIA: 503,
  INTERNAL: 500,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly serverTime: string | undefined;

  constructor(code: ErrorCode, message?: string, status?: number, serverTime?: string) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = "ApiError";
    this.code = code;
    this.status = status ?? ERROR_HTTP_STATUS[code];
    this.serverTime = serverTime;
  }
}

export function isErrorCode(value: string): value is ErrorCode {
  return (ERROR_CODES as readonly string[]).includes(value);
}
