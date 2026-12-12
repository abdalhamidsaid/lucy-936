import { NextResponse } from 'next/server';
import { updateBoard } from '@/lib/store';
import { checkApiKey } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * مسح بطاقة ذاكرة — بالمفتاح، زي باقي مسارات الذاكرة.
 *
 * المسح حقيقي: البطاقة بتتشال من memories في اللوحة المحفوظة، وبتتسجل علامة
 * في deletions (نفس اللي بيحصل في المشاريع والخطوات والتاسكات). العلامة هي اللي
 * بتمنع الدمج إنه يرجّع البطاقة من تاب قديم أو من push sync، وبتظهر في
 * /api/changes كـdeleted.
 *
 * الجسم: {"id":"m1"} أو {"cardId":"m1"} أو {"ids":["m1","m2"]}
 */
export async function POST(req: Request) {
  if (!checkApiKey(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const raw = [body?.id, body?.cardId, body?.memoryId].filter((v: any) => typeof v === 'string' && v.trim());
  const list = Array.isArray(body?.ids) ? body.ids.filter((v: any) => typeof v === 'string' && v.trim()) : [];
  const wanted = [...new Set([...raw, ...list].map((v: string) => v.trim()))].slice(0, 50);
  if (!wanted.length) {
    return NextResponse.json({ error: 'need id — {"id":"m1"} أو {"ids":["m1"]}' }, { status: 400 });
  }

  const deleted: string[] = [];
  const missing: string[] = [];
  let remaining = 0;
  await updateBoard((board) => {
    deleted.length = 0;
    missing.length = 0;
    const cards = Array.isArray(board.memories) ? board.memories : [];
    const at = new Date().toISOString();
    const tombstones: any[] = [];
    for (const id of wanted) {
      const card = cards.find((m: any) => m.id === id);
      if (!card) {
        missing.push(id);
        continue;
      }
      deleted.push(id);
      tombstones.push({
        id,
        kind: 'memory',
        label: String(card?.text?.v ?? id).slice(0, 120),
        at,
      });
    }
    if (!deleted.length) return;
    board.memories = cards.filter((m: any) => !deleted.includes(m.id));
    board.deletions = [...((board as any).deletions || []), ...tombstones].slice(-200);
    board.updatedAt = at;
    remaining = board.memories.length;
  });

  if (!deleted.length) {
    return NextResponse.json({ error: 'بطاقة الذاكرة مش موجودة', missing }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deleted, missing, remaining });
}
