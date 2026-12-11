import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sessionValid, SESSION_COOKIE } from '@/lib/auth';
import { updateGoals } from '@/lib/goals';

export const dynamic = 'force-dynamic';

/** Closing or reopening a priority from the board. A priority is done or open, nothing in between. */
export async function POST(req: Request) {
  const jar = await cookies();
  if (!(await sessionValid(jar.get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad-json' }, { status: 400 });
  }
  const id = String(body?.id || '');
  if (!id) return NextResponse.json({ error: 'no-id' }, { status: 400 });
  const done = body?.done !== false;
  const at = new Date().toISOString();
  const store = await updateGoals((s) => {
    const x = (s.priorities || []).find((y) => y.id === id);
    if (!x) return;
    x.done = done;
    x.doneAt = done ? at : undefined;
  });
  const saved = (store.priorities || []).find((y) => y.id === id);
  if (!saved) return NextResponse.json({ error: 'not-found' }, { status: 404 });
  return NextResponse.json({ ok: true, priority: saved });
}

