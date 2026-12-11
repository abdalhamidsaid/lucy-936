import { NextResponse } from 'next/server';
import {
  checkRecoveryCode,
  consumeResetToken,
  getAuth,
  sessionValue,
  setPassword,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

// A wrong recovery code has to cost the same as a wrong password. The code is
// compared cheaply (no scrypt), so without a limit it can be guessed at full
// speed; the login route has the same limiter for the same reason.
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW = 10 * 60 * 1000;
const MAX = 10;

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  const rec = attempts.get(ip);
  if (rec && now - rec.first < WINDOW && rec.count >= MAX) {
    return NextResponse.json({ error: 'too many attempts' }, { status: 429 });
  }
  if (!(await getAuth())) return NextResponse.json({ error: 'not set up' }, { status: 409 });
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const password = String(body?.password ?? '');
  const token = String(body?.token ?? '');
  const recovery = String(body?.recoveryCode ?? '');
  if (password.length < 8) return NextResponse.json({ error: 'password too short' }, { status: 400 });

  const allowed = token ? await consumeResetToken(token) : checkRecoveryCode(recovery);
  if (!allowed) {
    const cur = attempts.get(ip);
    if (!cur || now - cur.first >= WINDOW) attempts.set(ip, { count: 1, first: now });
    else cur.count += 1;
    return NextResponse.json({ error: 'not allowed' }, { status: 401 });
  }
  attempts.delete(ip);

  await setPassword(password);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await sessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
