import { NextResponse } from 'next/server';
import { checkPassword, getAuth, sessionValue, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';

export const dynamic = 'force-dynamic';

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
    const cur = attempts.get(ip);
    if (!cur || now - cur.first >= WINDOW) attempts.set(ip, { count: 1, first: now });
    else cur.count += 1;
    return NextResponse.json({ error: 'wrong password' }, { status: 401 });
  }
  attempts.delete(ip);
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

