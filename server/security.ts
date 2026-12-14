import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// Ephemeral fallback key if SESSION_SECRET is unset (never hardcoded, never logged)
const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

function getSigningKey(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SIGNING_KEY;
}

// -----------------------------------------------------------------------------
// 1. Input Sanitization & Validation
// -----------------------------------------------------------------------------

export function sanitizeText(value: unknown, maxLength = 400): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function isValidIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone);
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

export function getTodayIstDateString(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffsetMs);
  return istDate.toISOString().slice(0, 10);
}

export function isValidBookingDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (parsed.toISOString().slice(0, 10) !== dateStr) return false;

  const today = getTodayIstDateString();
  const maxDate = new Date(`${today}T00:00:00Z`);
  maxDate.setUTCDate(maxDate.getUTCDate() + 30);
  const maxStr = maxDate.toISOString().slice(0, 10);

  return dateStr >= today && dateStr <= maxStr;
}

// -----------------------------------------------------------------------------
// 2. Magic-Byte Image Validation (JPEG / PNG / WEBP only, <= 3 MB)
// -----------------------------------------------------------------------------

export const MAX_REVIEW_IMAGE_BYTES = 3 * 1024 * 1024;

export interface VerifiedImageResult {
  valid: boolean;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  extension?: 'jpg' | 'png' | 'webp';
  error?: string;
}

export function verifyImageMagicBytes(
  buffer: Buffer,
  declaredMime?: string
): VerifiedImageResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_REVIEW_IMAGE_BYTES) {
    return { valid: false, error: 'Image size must be 3 MB or smaller.' };
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    if (declaredMime && declaredMime !== 'image/jpeg' && declaredMime !== 'image/jpg') {
      return { valid: false, error: 'Image content does not match declared JPEG type.' };
    }
    return { valid: true, mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    if (declaredMime && declaredMime !== 'image/png') {
      return { valid: false, error: 'Image content does not match declared PNG type.' };
    }
    return { valid: true, mimeType: 'image/png', extension: 'png' };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    if (declaredMime && declaredMime !== 'image/webp') {
      return { valid: false, error: 'Image content does not match declared WebP type.' };
    }
    return { valid: true, mimeType: 'image/webp', extension: 'webp' };
  }

  return {
    valid: false,
    error: 'Unsupported image format. Please upload a valid JPG, PNG, or WebP photo.',
  };
}

// -----------------------------------------------------------------------------
// 3. Sliding-Window Rate Limiter
// -----------------------------------------------------------------------------

interface RateEntry {
  timestamps: number[];
  blockedUntil?: number;
}

const rateBuckets = new Map<string, RateEntry>();

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(options: {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  blockDurationMs?: number;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key) || { timestamps: [] };

    if (existing.blockedUntil && existing.blockedUntil > now) {
      const retrySec = Math.ceil((existing.blockedUntil - now) / 1000);
      res.status(429).json({
        error: `Too many requests. Please try again in ${retrySec} seconds.`,
      });
      return;
    }

    existing.timestamps = existing.timestamps.filter((ts) => now - ts < options.windowMs);
    if (existing.timestamps.length >= options.maxRequests) {
      if (options.blockDurationMs) {
        existing.blockedUntil = now + options.blockDurationMs;
      }
      rateBuckets.set(key, existing);
      res.status(429).json({
        error: 'Rate limit exceeded for your network. Please wait a few minutes and try again.',
      });
      return;
    }

    existing.timestamps.push(now);
    rateBuckets.set(key, existing);
    next();
  };
}

// -----------------------------------------------------------------------------
// 4. Anti-Spam Challenge & Optional Turnstile Verification
// -----------------------------------------------------------------------------

const usedChallengeNonces = new Map<string, number>();

function cleanupExpiredNonces(): void {
  const now = Date.now();
  for (const [nonce, exp] of usedChallengeNonces.entries()) {
    if (exp < now) usedChallengeNonces.delete(nonce);
  }
}

export interface SignedChallenge {
  question: string;
  token: string;
}

export function generateAntiSpamChallenge(): SignedChallenge {
  cleanupExpiredNonces();
  const a = crypto.randomInt(2, 12);
  const b = crypto.randomInt(1, 10);
  const answer = a + b;
  const nonce = crypto.randomBytes(12).toString('hex');
  const issuedAt = Date.now();
  const expiresAt = issuedAt + 15 * 60 * 1000;

  const payload = Buffer.from(
    JSON.stringify({ answer, nonce, issuedAt, expiresAt })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');

  return {
    question: `What is ${a} + ${b}?`,
    token: `${payload}.${sig}`,
  };
}

export async function verifyAntiSpamSubmission(params: {
  challengeToken?: string;
  challengeAnswer?: string;
  honeypot?: string;
  turnstileToken?: string;
  remoteIp: string;
}): Promise<{ ok: boolean; error?: string }> {
  // Honeypot trap for automated bots
  if (params.honeypot && params.honeypot.trim().length > 0) {
    return { ok: false, error: 'Submission rejected by spam protection.' };
  }

  // If Cloudflare Turnstile is configured, verify it server-side
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  if (turnstileSecret && params.turnstileToken) {
    try {
      const body = new URLSearchParams({
        secret: turnstileSecret,
        response: params.turnstileToken,
        remoteip: params.remoteIp,
      });
      const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body,
      });
      const data = (await resp.json()) as { success?: boolean };
      if (!data.success) {
        return { ok: false, error: 'CAPTCHA verification failed. Please retry.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to verify CAPTCHA right now. Please try again.' };
    }
  }

  // Built-in server-signed anti-spam challenge
  const token = params.challengeToken || '';
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Please complete the human verification challenge.' };
  }
  const [payloadB64, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, error: 'Verification token invalid. Please refresh the challenge.' };
  }

  let parsed: { answer: number; nonce: string; issuedAt: number; expiresAt: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Verification token malformed.' };
  }

  const now = Date.now();
  if (now > parsed.expiresAt) {
    return { ok: false, error: 'Verification challenge expired. Please try again.' };
  }
  if (now - parsed.issuedAt < 800) {
    return { ok: false, error: 'Submission was too fast. Please review your details and retry.' };
  }
  if (usedChallengeNonces.has(parsed.nonce)) {
    return { ok: false, error: 'Verification challenge already used. Please refresh.' };
  }

  const numericAnswer = Number.parseInt(String(params.challengeAnswer || '').trim(), 10);
  if (!Number.isFinite(numericAnswer) || numericAnswer !== parsed.answer) {
    return { ok: false, error: 'Incorrect verification answer. Please check the math question.' };
  }

  usedChallengeNonces.set(parsed.nonce, parsed.expiresAt);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// 5. Password Policy, Scrypt Hashing & RFC 6238 TOTP MFA
// -----------------------------------------------------------------------------

export function validateStrongPassword(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 12) {
    return { valid: false, error: 'Password must be at least 12 characters long.' };
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include uppercase, lowercase, a number, and a special character.',
    };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hexHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function computeHotp(secret: string, counter: number): string {
  const key = decodeBase32(secret);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string): boolean {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const step = Math.floor(Date.now() / 30_000);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = computeHotp(secret, step + delta);
    if (crypto.timingSafeEqual(Buffer.from(cleanCode), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

export function buildTotpUri(email: string, secret: string): string {
  const label = encodeURIComponent(`MR ENGINEER:${email}`);
  const issuer = encodeURIComponent('MR ENGINEER');
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

// -----------------------------------------------------------------------------
// 6. Admin Bearer Session Tokens (Signed HMAC-SHA256)
// -----------------------------------------------------------------------------

export interface AdminTokenPayload {
  email: string;
  role: 'owner';
  mode: 'supabase' | 'local_preview';
  mfaVerified: boolean;
  supabaseUserId?: string;
  exp: number;
}

export function issueAdminSessionToken(payload: Omit<AdminTokenPayload, 'exp'>): string {
  const fullPayload: AdminTokenPayload = {
    ...payload,
    exp: Date.now() + 8 * 60 * 60 * 1000, // 8-hour owner session
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!parsed || parsed.role !== 'owner' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// 7. Express Security Headers
// -----------------------------------------------------------------------------

export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}
