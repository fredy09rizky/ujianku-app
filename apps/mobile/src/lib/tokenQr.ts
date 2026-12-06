import { TOKEN_ALPHABET, TOKEN_LENGTH, tokenSchema } from "@ujianku/shared";

/**
 * Extract an UjianKu exam token from scanned QR text.
 *
 * Accepts either the raw 6-character token or any text that contains the token
 * as a standalone word (e.g. "TOKEN: ABC234" or ".../token/ABC234"). The shared
 * `tokenSchema` is the single validator, so the alphabet can never drift.
 */
export function extractTokenFromQr(raw: string): string | null {
  const text = raw.trim().toUpperCase();
  if (text.length === 0) {
    return null;
  }
  const direct = tokenSchema.safeParse(text);
  if (direct.success) {
    return direct.data;
  }
  const embedded = new RegExp(
    `(?:^|[^${TOKEN_ALPHABET}])([${TOKEN_ALPHABET}]{${TOKEN_LENGTH}})(?:$|[^${TOKEN_ALPHABET}])`,
  );
  const match = embedded.exec(text);
  const candidate = match?.[1];
  if (!candidate) {
    return null;
  }
  const parsed = tokenSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
