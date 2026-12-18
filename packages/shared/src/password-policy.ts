/**
 * Password policy for owner and teacher accounts. Student accounts keep the
 * shorter classroom-friendly rule; an admin account can read every class.
 */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_PASSWORD_MAX_LENGTH = 128;

/**
 * Small local list of passwords that are common regardless of the year suffix.
 * This is deliberately offline: no password or hash prefix leaves the Worker.
 */
const COMMON_PASSWORDS = new Set([
  "123456789012",
  "1234567890123",
  "12345678901234",
  "123456789012345",
  "1234567890123456",
  "111111111111",
  "000000000000",
  "123123123123",
  "qwertyqwerty",
  "qwertyuiop12",
  "qwertyuiop123",
  "qwertyuiop1234",
  "password1234",
  "password12345",
  "password123456",
  "password1234567",
  "password12345678",
  "administrator",
  "administrator1",
  "administrator123",
  "adminadmin12",
  "adminadmin123",
  "admin1234567",
  "admin12345678",
  "admin123456789",
  "letmein12345",
  "welcome12345",
  "welcome123456",
  "iloveyou1234",
  "iloveyou12345",
  "rahasia12345",
  "rahasia123456",
  "katasandi123",
  "katasandi1234",
  "katasandi12345",
  "passwordpassword",
  "qazwsxedcrfv",
  "1q2w3e4r5t6y",
  "1qaz2wsx3edc",
  "abc123456789",
  "abcdefghijkl",
  "abcdefghijklm",
  "ujianku12345",
  "ujianku123456",
  "sekolah12345",
  "sekolah123456",
]);

/** Returns an Indonesian error message, or null when the password is accepted. */
export function adminPasswordProblem(password: string, username?: string): string | null {
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return `Password minimal ${ADMIN_PASSWORD_MIN_LENGTH} karakter.`;
  }
  if (password.length > ADMIN_PASSWORD_MAX_LENGTH) {
    return `Password maksimal ${ADMIN_PASSWORD_MAX_LENGTH} karakter.`;
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    return "Password terlalu umum. Gunakan frasa sandi yang lebih unik.";
  }
  const normalizedUser = username?.trim().toLowerCase() ?? "";
  if (normalizedUser.length >= 3 && lower.includes(normalizedUser)) {
    return "Password tidak boleh memuat username.";
  }
  return null;
}
