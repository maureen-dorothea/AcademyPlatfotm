import crypto from 'crypto';
import type { Request } from 'express';

export type QrTokenType = 'CHECKIN' | 'EXIT';

export const QR_CHECKIN_DELAY_MS = 10 * 60 * 1000; // 10 minutes

function getQrSecret(): string {
  const secret = process.env.QR_HMAC_SECRET || process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.includes('CHANGE_ME'))) {
    throw new Error('FATAL: QR_HMAC_SECRET (or JWT_SECRET) must be set in production.');
  }
  return secret || 'ikpp-td-dev-qr-hmac-secret-do-not-use-in-prod';
}

/**
 * Return current Date, honoring X-Test-Clock header ONLY when NODE_ENV !== 'production'.
 */
export function getNow(req?: Pick<Request, 'header'>): Date {
  if (req && process.env.NODE_ENV !== 'production') {
    const testClock = req.header('X-Test-Clock');
    if (testClock) {
      const parsed = Date.parse(testClock);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed);
      }
    }
  }
  return new Date();
}

/**
 * Sign a purpose-bound HMAC-SHA256 session QR token for a given eventId and token type.
 * Format: base64url(payloadJson) + '.' + base64url(hmacSha256)
 */
export function signQrToken(eventId: number, type: QrTokenType, secret?: string): string {
  const payload = JSON.stringify({
    event_id: Number(eventId),
    type,
    v: 1,
  });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret ?? getQrSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

/**
 * Verify a purpose-bound HMAC-SHA256 session QR token using constant-time comparison.
 */
export function verifyQrToken(
  token: string,
  expectedEventId: number,
  expectedType: QrTokenType,
  secret?: string
): boolean {
  if (typeof token !== 'string' || !token.includes('.')) {
    return false;
  }
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret ?? getQrSecret())
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  if (!crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      event_id?: unknown;
      type?: unknown;
    };
    return Number(parsed.event_id) === Number(expectedEventId) && parsed.type === expectedType;
  } catch {
    return false;
  }
}

/**
 * Compute unlock timestamp (started_at + 10 minutes) and evaluate whether Check-In QR is active.
 */
export function evaluateCheckinQrGate(
  startedAtIso: string,
  now: Date
): { allowed: boolean; unlocksAt: string } {
  const startedMs = Date.parse(startedAtIso);
  const unlocksMs = startedMs + QR_CHECKIN_DELAY_MS;
  const unlocksAt = new Date(unlocksMs).toISOString();
  return {
    allowed: now.getTime() >= unlocksMs,
    unlocksAt,
  };
}
