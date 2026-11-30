/**
 * Zero-dependency Multi-User Authentication & Signed Session Cookies.
 *
 * Uses Node's built-in `crypto.scryptSync` for salted password hashing and
 * HMAC-SHA256 signed HTTP-only cookies so multi-user isolation works out of
 * the box in local dev, Docker, and cloud production without third-party keys.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'rozhisaab_session';
export const DEMO_COOKIE_NAME = 'rozhisaab_demo';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const DEMO_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSigningSecret(): string {
  return process.env.AUTH_SECRET || process.env.DATABASE_URL || 'rozhisaab-local-dev-secret-v1';
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export function signSessionToken(accountId: string): string {
  const issuedAt = Math.floor(Date.now() / 1000).toString(36);
  const payload = `${accountId}.${issuedAt}`;
  const sig = createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [accountId, issuedAt, providedSig] = parts;
  if (!accountId || !issuedAt || !providedSig) return null;

  const expectedSig = createHmac('sha256', getSigningSecret())
    .update(`${accountId}.${issuedAt}`)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return accountId;
}

/**
 * Reads the authenticated Account ID from Next.js request cookies.
 * Returns `null` for unauthenticated guest/demo sessions or outside a request context.
 */
export async function getCurrentAccountId(): Promise<string | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

/**
 * Checks whether the current visitor explicitly opted into Live Demo Mode.
 */
export async function isDemoModeActive(): Promise<boolean> {
  try {
    const store = await cookies();
    return store.get(DEMO_COOKIE_NAME)?.value === '1';
  } catch {
    return false;
  }
}

/**
 * Strict server-side gate: returns true only for a valid signed Account session
 * or an explicit opt-in Demo Mode cookie.
 */
export async function hasWorkspaceAccess(): Promise<{
  allowed: boolean;
  accountId: string | null;
  isDemo: boolean;
}> {
  const accountId = await getCurrentAccountId();
  if (accountId) return { allowed: true, accountId, isDemo: false };
  const isDemo = await isDemoModeActive();
  return { allowed: isDemo, accountId: null, isDemo };
}

function shouldUseSecureCookie(req?: NextRequest): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  if (req) {
    const forwardedProto = req.headers.get('x-forwarded-proto');
    if (forwardedProto) return forwardedProto.split(',')[0].trim() === 'https';
    return req.url.startsWith('https://');
  }
  return false;
}

export function attachSessionCookie(res: NextResponse, accountId: string, req?: NextRequest): void {
  const secure = shouldUseSecureCookie(req);
  res.cookies.set(SESSION_COOKIE_NAME, signSessionToken(accountId), {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  // Clear Demo cookie atomically when signing into a private account
  res.cookies.set(DEMO_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
}

export function attachDemoCookie(res: NextResponse, req?: NextRequest): void {
  const secure = shouldUseSecureCookie(req);
  res.cookies.set(DEMO_COOKIE_NAME, '1', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: DEMO_MAX_AGE_SECONDS,
  });
  // Clear real account cookie if entering Demo Mode explicitly
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest): void {
  const secure = shouldUseSecureCookie(req);
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
  res.cookies.set(DEMO_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
}
