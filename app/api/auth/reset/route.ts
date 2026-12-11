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

export async function POST(req: Request) {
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
  if (!allowed) return NextResponse.json({ error: 'not allowed' }, { status: 401 });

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

