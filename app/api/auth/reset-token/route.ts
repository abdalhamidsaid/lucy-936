import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { sessionValid, SESSION_COOKIE, createResetToken, getAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!(await sessionValid((await cookies()).get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!(await getAuth())) return NextResponse.json({ error: 'not set up' }, { status: 409 });
  const { token, exp } = await createResetToken();
  const origin = process.env.SITE_URL || new URL(req.url).origin;
  return NextResponse.json({
    ok: true,
    url: `${origin}/reset?t=${token}`,
    expiresAt: new Date(exp).toISOString(),
    singleUse: true,
  });
}

