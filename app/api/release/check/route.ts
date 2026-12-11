import { NextResponse } from 'next/server';
import { APP_VERSION, UPSTREAM, compareVersions } from '@/lib/release';
import { checkApiKey } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * فحص الإصدار: هل فيه نسخة أحدث من الريبو الأصلي؟
 *
 * بيقرا آخر Release منشور من GitHub (الريبو public، مفيش مفتاح)، ويقارنه
 * بـ APP_VERSION اللي شغالة. مبيعملش أي تحديث بنفسه — التطبيق بيتم في البناء
 * (scripts/update.mjs) لأن ملفات الكود مش بتتكتب وقت التشغيل على Vercel.
 *
 * الحماية: CRON_SECRET (الكرون اليومي) أو أي مفتاح من مفاتيح اللوحة.
 */
export async function GET(req: Request) {
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  const okCron = Boolean(secret) && bearer === `Bearer ${secret}`;
  const okKey = checkApiKey(req.headers.get('x-api-key'));
  if (!okCron && !okKey) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let latest = '';
  let publishedAt: string | null = null;
  let notes = '';
  try {
    const res = await fetch(UPSTREAM.releasesApi, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'lucy936-board' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`github ${res.status}`);
    const rel: any = await res.json();
    latest = String(rel?.tag_name || '');
    publishedAt = rel?.published_at || null;
    notes = String(rel?.body || '').slice(0, 2000);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, current: APP_VERSION, error: `مش عارفة أوصل للريبو الأصلي: ${String(err?.message || err)}` },
      { status: 502 },
    );
  }

  const updateAvailable = Boolean(latest) && compareVersions(latest, APP_VERSION) > 0;
  return NextResponse.json({
    ok: true,
    current: APP_VERSION,
    latest,
    updateAvailable,
    publishedAt,
    notes,
    how: updateAvailable
      ? 'التحديث بيتم في البناء: شغّل scripts/update.mjs أو خلي النشر التالي يسحبه، وبعدها أعد النشر.'
      : 'اللوحة على آخر إصدار.',
  });
}
