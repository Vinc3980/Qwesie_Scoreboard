import crypto from 'crypto';
import { env } from '../config/env.js';

/**
 * Capability tokens for universal broadcast outputs.
 *
 * - 32 random bytes (256 bits) are handed to the URL once.
 * - Only a SHA-256 hash is used for lookup, so a database dump alone cannot be
 *   replayed.
 * - A sealed copy is kept so the authenticated console can display/copy the URL
 *   again. Sealing uses AES-256-GCM with a key derived from JWT_SECRET, so the
 *   copy is not readable without the server secret.
 */

export function generateOutputToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashOutputToken(token: string): string {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function outputTokenPrefix(token: string): string {
  return String(token).slice(0, 8);
}

function sealKey(): Buffer {
  return crypto.createHash('sha256').update(`${env.JWT_SECRET}:broadcast-output-v1`).digest();
}

export function sealOutputToken(token: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sealKey(), iv);
  const enc = Buffer.concat([cipher.update(String(token), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64url');
}

export function openOutputToken(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  try {
    const raw = Buffer.from(String(sealed), 'base64url');
    if (raw.length < 12 + 16 + 1) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', sealKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
