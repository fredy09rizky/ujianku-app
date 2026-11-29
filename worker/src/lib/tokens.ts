import { BACKUP_TOKEN_LENGTH, TOKEN_LENGTH } from "@ujianku/shared";
import {
  decryptTokenForReprint,
  encryptTokenForReprint,
  generateToken,
  tokenHmac,
} from "./crypto";

export async function createExamToken(
  pepper: string,
): Promise<{ token: string; tokenHmac: string }> {
  const token = generateToken(TOKEN_LENGTH);
  return { token, tokenHmac: await tokenHmac(token, pepper) };
}

export async function createBackupToken(
  pepper: string,
): Promise<{ token: string; tokenHmac: string }> {
  const token = generateToken(BACKUP_TOKEN_LENGTH);
  return { token, tokenHmac: await tokenHmac(token, pepper) };
}

export async function protectTokenForReprint(masterKey: string, token: string): Promise<string> {
  return encryptTokenForReprint(masterKey, token);
}

export async function revealTokenForReprint(
  masterKey: string,
  stored: string | null,
): Promise<string | null> {
  if (!stored) {
    return null;
  }
  try {
    return await decryptTokenForReprint(masterKey, stored);
  } catch {
    return null;
  }
}
