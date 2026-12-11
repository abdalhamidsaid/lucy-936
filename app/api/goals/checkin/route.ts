import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sessionValid, SESSION_COOKIE } from '@/lib/auth';
import { updateGoals, goalView } from '@/lib/goals';

export const dynamic = 'force-dynamic';

/** A check-in typed in the board by a signed-in person. This is the only hand move a goal accepts. */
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
  const goalId = String(body?.goalId || '');
  if (!goalId) return NextResponse.json({ error: 'no-goal' }, { status: 400 });
  const value = Number.isFinite(Number(body?.value)) && body?.value !== null && body?.value !== '' ? Number(body.value) : undefined;
  const note = body?.note ? String(body.note).slice(0, 280) : undefined;
  const at = new Date().toISOString();

  const store = await updateGoals((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    if (!g) return;
    g.checkins = Array.isArray(g.checkins) ? g.checkins : [];
    g.checkins.push({ at, value, note });
    g.checkins.sort((a, b) => a.at.localeCompare(b.at));
    g.updatedAt = at;
  });
  const g = store.goals.find((x) => x.id === goalId);
  if (!g) return NextResponse.json({ error: 'not-found' }, { status: 404 });
  return NextResponse.json({ ok: true, at, goal: g, view: goalView(g) });
}

