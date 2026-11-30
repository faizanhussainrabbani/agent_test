/**
 * One-time codes (TOTP, RFC 6238) as authenticator apps make them: HMAC-SHA1 over 30-second steps,
 * 6 digits, from the account's base32 secret. Only `auth.ts` calls this.
 */
import { createHmac } from 'node:crypto';

export const STEP_S = 30;
const DIGITS = 6;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(secret: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of secret.replace(/[\s=-]/g, '').toUpperCase()) {
    const index = BASE32.indexOf(char);
    // The message never quotes the secret or its characters.
    if (index === -1) throw new Error('The one-time-code secret is not base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** The code of `secret` (base32) at `at` (milliseconds since the epoch). */
export function totp(secret: string, at: number = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / STEP_S)));
  const mac = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS).padStart(DIGITS, '0');
}
