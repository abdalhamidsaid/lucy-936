import { NextResponse } from 'next/server';
import { loadState, readBlob, writeBlob, storageMode } from '@/lib/store';
import { mongoMode, forceDocMongo, forceStateMongo, loadDocMongo } from '@/lib/store-mongo';
import { APP_VERSION } from '@/lib/release';
import { checkApiKey } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * «خد نسخة دلوقتي» — نسخة احتياطية بطلب، غير النسخة التلقائية اللي
 * /api/release/apply بيعملها قبل أي تحديث.
 *
 * النسخة بتتحفظ (مستند backup:manual:<time> في Mongo، أو ملف تحت
 * board/backups/ في Blob/القرص) و**بترجع كمان كاملة في الرد**، فهي في إيدك
 * على طول ومش محتاجة مسار تاني تقراها بيه. الاسترجاع منها:
 * POST {"action":"restore","id":"<id>"} — بيرجّع اللوحة للحالة اللي في النسخة.
 *
 * الحماية: مفتاح اللوحة (x-api-key) أو CRON_SECRET كـBearer.
 */
async function authed(req: Request): Promise<boolean> {
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  if (secret && bearer === `Bearer ${secret}`) return true;
  return checkApiKey(req.headers.get('x-api-key'));
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

function counts(state: any) {
  const projects = Array.isArray(state?.projects) ? state.projects : [];
  let steps = 0;
  let tasks = 0;
  for (const p of projects) {
    const st = Array.isArray(p?.steps) ? p.steps : [];
    steps += st.length;
    for (const s of st) tasks += Array.isArray(s?.tasks) ? s.tasks.length : 0;
  }
  return {
    projects: projects.length,
    steps,
    tasks,
    memories: Array.isArray(state?.memories) ? state.memories.length : 0,
  };
}

async function saveSnapshot(id: string, payload: any) {
  if (mongoMode()) {
    await forceDocMongo(id, payload);
    return;
  }
  const key = `board/backups/${id.replace(/^backup:manual:/, 'manual-')}.json`;
  await writeBlob(key, payload);
}

async function loadSnapshot(id: string): Promise<any | null> {
  if (mongoMode()) {
    const doc = await loadDocMongo(id);
    return doc?.state || null;
  }
  const key = `board/backups/${id.replace(/^backup:manual:/, 'manual-')}.json`;
  return readBlob<any>(key);
}

/** نسخة بطلب: بتحفظ وترجع اللوحة كاملة. */
export async function POST(req: Request) {
  if (!(await authed(req))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: any = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    body = {};
  }
  const action = String(body?.action || 'create');

  if (action === 'restore') {
    const id = String(body?.id || body?.backup || '');
    if (!id) return NextResponse.json({ error: 'حدد النسخة: {"action":"restore","id":"..."}' }, { status: 400 });
    const snap = await loadSnapshot(id).catch(() => null);
    if (!snap || !snap.state || !Array.isArray(snap.state.projects)) {
      return NextResponse.json({ error: 'النسخة دي مش موجودة أو مش سليمة', id }, { status: 404 });
    }
    if (mongoMode()) await forceStateMongo(snap.state);
    else await writeBlob('board/state.json', snap.state);
    return NextResponse.json({
      ok: true,
      restored: { id, at: snap.at ?? null, version: snap.version ?? null },
      counts: counts(snap.state),
      storage: storageMode(),
    });
  }

  if (action !== 'create') {
    return NextResponse.json({ error: 'action مش معروف — create أو restore' }, { status: 400 });
  }

  const state = await loadState().catch(() => null);
  if (!state || !Array.isArray(state.projects)) {
    return NextResponse.json({ error: 'مفيش لوحة محفوظة أعمل منها نسخة' }, { status: 404 });
  }
  const at = new Date().toISOString();
  const id = `backup:manual:${stamp()}`;
  const payload = {
    state,
    version: APP_VERSION,
    at,
    reason: 'manual — خد نسخة دلوقتي',
  };
  try {
    await saveSnapshot(id, payload);
  } catch (err: any) {
    return NextResponse.json({ error: `النسخة فشلت: ${String(err?.message || err)}` }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    id,
    at,
    version: APP_VERSION,
    storage: storageMode(),
    counts: counts(state),
    restore: `POST /api/backup {"action":"restore","id":"${id}"}`,
    state,
  });
}

/** قراءة نسخة محفوظة بالـid — للاسترجاع أو للمراجعة. */
export async function GET(req: Request) {
  if (!(await authed(req))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const id = String(url.searchParams.get('id') || '');
  if (!id) {
    return NextResponse.json({
      error: 'حدد النسخة: /api/backup?id=<id>',
      hint: 'خد نسخة جديدة: POST /api/backup (من غير جسم)',
      storage: storageMode(),
    }, { status: 400 });
  }
  const snap = await loadSnapshot(id).catch(() => null);
  if (!snap) return NextResponse.json({ error: 'النسخة دي مش موجودة', id }, { status: 404 });
  return NextResponse.json({ ok: true, id, at: snap.at ?? null, version: snap.version ?? null, counts: counts(snap.state), state: snap.state });
}
