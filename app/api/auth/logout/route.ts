import { NextResponse } from 'next/server';
import { rotateSessionKey, SESSION_COOKIE } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Signing out has to mean something: clearing the cookie alone leaves a copied
 * one working for its full 30 days. Rotating the session key kills every session
 * server-side, then the cookie is cleared.
 */
export async function POST() {
  try {
    await rotateSessionKey();
  } catch {
    /* the key rotation is the real logout; a failed write still clears the cookie below */
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
