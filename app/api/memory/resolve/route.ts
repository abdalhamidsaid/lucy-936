import { NextResponse } from 'next/server';
import { updateBoard } from '@/lib/store';
import { checkApiKey } from '@/lib/auth';
import { f } from '@/lib/types';

export const dynamic = 'force-dynamic';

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
  const correctionId = String(body?.correctionId || '');
  const action = body?.action;
  if (!correctionId || (action !== 'applied' && action !== 'rejected')) {
    return NextResponse.json({ error: 'need correctionId and action=applied|rejected' }, { status: 400 });
  }
  let done = false;
  let already: string | null = null;
  await updateBoard((board) => {
  done = false;
  already = null;
  for (const card of board.memories || []) {
    const c = (card.corrections || []).find((x: any) => x.id === correctionId);
    if (!c) continue;
    if (c.status !== 'pending') {
      already = String(c.status);
      done = false;
      return;
    }
    if (action === 'applied') {
      if (c.type === 'edit' || c.type === 'add') {
        card.text = { ...f(String(c.text ?? ''), 'sync'), at: new Date().toISOString() };
      }
      if (c.type === 'delete') {
        board.memories = board.memories.filter((m: any) => m.id !== card.id);
      }
    } else if (c.type === 'add') {
      board.memories = board.memories.filter((m: any) => m.id !== card.id);
    }
    c.status = action;
    c.resolvedAt = new Date().toISOString();
    if (typeof body?.note === 'string') c.note = body.note;
    done = true;
    break;
  }
  if (!done) return;
  board.updatedAt = new Date().toISOString();
  });
  if (already) return NextResponse.json({ error: 'already resolved', status: already }, { status: 409 });
  if (!done) return NextResponse.json({ error: 'correction not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

