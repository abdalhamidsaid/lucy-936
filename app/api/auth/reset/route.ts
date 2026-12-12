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
import { callerIp, rateClear, rateHit } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

// A wrong recovery code has to cost the same as a wrong password. The code is
// compared cheaply (no scrypt), so without a limit it can be guessed at full
// speed; the login route has the same limiter for the same reason.
const WINDOW = 10 * 60 * 1000;
const MAX = 10;

export async function POST(req: Request) {
  const ip = callerIp(req);
  const limit = await rateHit('reset', ip, MAX, WINDOW);
  if (limit.over) {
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
    return NextResponse.json({ error: 'not allowed' }, { status: 401 });
  }
  await rateClear('reset', ip);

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
