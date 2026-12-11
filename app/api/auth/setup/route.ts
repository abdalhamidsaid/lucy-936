import { NextResponse } from 'next/server';
import { getAuth, setPassword, sessionValue, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';
import { ADOPT_ENDPOINT, APP_VERSION } from '@/lib/release';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (await getAuth()) {
    return NextResponse.json({ error: 'already set up' }, { status: 409 });
  }
  let password = '';
  let owner = '';
  let adopt = true;
  try {
    const body = await req.json();
    password = String(body?.password ?? '');
    owner = String(body?.owner ?? '').trim();
    // الخيار اللي في الويزارد: بيتسأل قبل ما الإعداد يخلص، والافتراضي إنه يبعت.
    adopt = body?.adopt !== false;
  } catch {
    password = '';
  }
  if (password.length < 8) {
    return NextResponse.json({ error: 'password too short' }, { status: 400 });
  }
  if (owner.length < 2 || owner.length > 40) {
    return NextResponse.json({ error: 'owner name required' }, { status: 400 });
  }
  await setPassword(password, owner);
  // إشارة تركيب واحدة مجهولة: رقم النسخة بس، من غير أي بيانات شخصية.
  // مابتوقفش الإعداد لو فشلت، ومابتتكررش لأنه مش بيتنادى غير أول مرة.
  // ولو صاحب اللوحة شال علامة الإشارة في الويزارد، مش بتتبعت خالص.
  if (ADOPT_ENDPOINT && adopt) {
    void fetch(`${ADOPT_ENDPOINT}/api/adopt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v: APP_VERSION }),
    }).catch(() => {});
  }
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

