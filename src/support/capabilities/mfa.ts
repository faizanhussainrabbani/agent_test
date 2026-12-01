/**
 * @copyright 2026 Syed Azfar Hussain — Principal Test Consultant
 * @project   AgenticTestAutomation — Playwright E2E Test Framework
 * @licence   Proprietary — internal use only
 * @created   2026-07-18
 */

/**
 * src/support/capabilities/mfa.ts — optional `mfa` capability (analysis §8.2).
 *
 * Extracted from a prior production login flow. Needed in TWO places — Playwright
 * global-setup AND the planner's live walk — so code generation lives here, not inside any one
 * login flow. The `type` field allows future variants (`email-otp`, `sms-stub`); only `totp` is
 * implemented today and validate() says so explicitly rather than failing at 2 a.m.
 *
 * TOTP is RFC 6238 over pure node:crypto (HMAC-SHA1, 30s step, 6 digits) — deliberately
 * dependency-free; the original's otplib usage would be this framework's only use of it.
 *
 * Battle-tested behaviour preserved: the near-expiry guard — codes generated with <5s left
 * in the window fail intermittently, so callers use `timeUntilRotation()` and wait for the next
 * window when it runs short (`OTP_MIN_WINDOW_S`).
 */

import crypto from 'node:crypto';

import type { Persona, TenantContext } from '../tenant-context';
import type { TenantCapability } from './types';

export interface MfaConfig {
  type: 'totp' | 'email-otp' | 'sms-stub';
  secretEnv: string;
}

const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

/** Codes generated with less than this many seconds left in the window are unreliable. */
export const OTP_MIN_WINDOW_S = 5;

// RFC 4648 base32 (the alphabet authenticator secrets use), whitespace/padding tolerant.
function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = input.replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index === -1) {
      throw new Error(`[mfa] TOTP secret contains a non-base32 character "${char}".`);
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** RFC 6238 TOTP for the given base32 secret at the given time (defaults to now). */
export function generateTotp(secret: string, atMs: number = Date.now()): string {
  const counter = Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return String(code % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

/** Seconds until the current TOTP window rotates. */
export function timeUntilRotation(atMs: number = Date.now()): number {
  const seconds = Math.floor(atMs / 1000);
  return TOTP_STEP_SECONDS - (seconds % TOTP_STEP_SECONDS);
}

/**
 * Generate a login OTP, waiting out a near-expired window first. This is the entry point a sign-in
 * page object calls — it never touches the secret itself.
 *
 * Whose secret: the persona's own (`totpSecretEnv`) when it has one, because each account has its
 * own authenticator; otherwise the tenant-wide `capabilities.mfa.secretEnv`, which is what a tenant
 * with one MFA account has always used. `Persona.totpSecret` was resolved and never read before.
 */
export async function generateOtp(
  ctx: TenantContext,
  cfg: MfaConfig | undefined,
  persona?: Persona,
): Promise<string> {
  const secret = persona?.totpSecret || (cfg ? ctx.secret(cfg.secretEnv) : undefined);
  if (!secret) {
    throw new Error(
      `[mfa] no TOTP secret for ${persona ? `persona "${persona.name}"` : 'this sign-in'} in ` +
        `tenant "${ctx.tenantId}" — add the account's MFA secret (Settings → Accounts), or set ` +
        `${cfg?.secretEnv ?? 'capabilities.mfa.secretEnv'} in the tenant's env file.`,
    );
  }
  return freshCode(secret);
}

/**
 * The code for one account's own authenticator — what a tenant's `sign-in.page.ts` calls, since it
 * has the persona and not the tenant context. Throws when the account has no MFA secret.
 */
export async function generateOtpFor(persona: Persona): Promise<string> {
  if (!persona.totpSecret) {
    throw new Error(
      `[mfa] the "${persona.name}" account has no MFA secret — add it in Settings → Accounts.`,
    );
  }
  return freshCode(persona.totpSecret);
}

async function freshCode(secret: string): Promise<string> {
  const remaining = timeUntilRotation();
  if (remaining < OTP_MIN_WINDOW_S) {
    await new Promise((resolve) => setTimeout(resolve, (remaining + 1) * 1000));
  }
  return generateTotp(secret);
}

export const mfaCapability: TenantCapability<MfaConfig> = {
  name: 'mfa',
  validate(cfg, ctx) {
    const errors: string[] = [];
    if (cfg.type !== 'totp') {
      errors.push(
        `mfa.type "${cfg.type}" is declared but only "totp" is implemented — implement it in ` +
          'src/support/capabilities/mfa.ts before enabling it for a tenant',
      );
    }
    if (!ctx.secret(cfg.secretEnv)) {
      errors.push(
        `mfa.secretEnv ${cfg.secretEnv} resolves to no value for tenant "${ctx.tenantId}" — ` +
          'bad credentials must fail at onboarding, not mid-walk at 2 a.m. (§8.4)',
      );
    }
    return errors;
  },
  // No setup/wire hooks: mfa is a provider capability — login flows pull generateOtp() on demand.
};
