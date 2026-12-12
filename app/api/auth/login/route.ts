import { NextResponse } from 'next/server';
import { checkPassword, getAuth, sessionValue, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';
import { callerIp, rateClear, rateHit } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

const WINDOW = 10 * 60 * 1000;
const MAX = 10;

export async function POST(req: Request) {
  const ip = callerIp(req);
  const limit = await rateHit('login', ip, MAX, WINDOW);
  if (limit.over) {
    return NextResponse.json({ error: 'too many attempts' }, { status: 429 });
  }
  if (!(await getAuth())) {
    return NextResponse.json({ error: 'not set up' }, { status: 409 });
  }
  let password = '';
  try {
    password = String((await req.json())?.password ?? '');
  } catch {
    password = '';
  }
  const ok = password.length > 0 && (await checkPassword(password));
  if (!ok) {
    return NextResponse.json({ error: 'wrong password' }, { status: 401 });
  }
  await rateClear('login', ip);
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

