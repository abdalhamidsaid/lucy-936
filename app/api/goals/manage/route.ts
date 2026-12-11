import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sessionValid, SESSION_COOKIE } from '@/lib/auth';
import { updateGoals, newGoalId, newPriorityId, type Goal, type GoalKind, type Cadence, type Priority } from '@/lib/goals';

export const dynamic = 'force-dynamic';

/**
 * Everything he does to a goal or a priority from the board: add, edit, delete.
 * Same idea as the ledger: the row is his, the board is where he writes it, and
 * nothing here is a fixed list in the code.
 */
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
  const action = String(body?.action || 'goal');
  const op = String(body?.op || '');
  const at = new Date().toISOString();
  const KINDS: GoalKind[] = ['root', 'number', 'cadence', 'date'];
  const CADENCES: Cadence[] = ['daily', 'weekly', 'monthly'];
  const isDate = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  const text = (v: any) => String(v ?? '').trim();

  if (action === 'priority') {
    const id = text(body?.id);
    if (op === 'add') {
      const t = text(body?.text);
      if (!t) return NextResponse.json({ error: 'اكتب الأولوية الأول' }, { status: 400 });
      let newId = '';
      await updateGoals((s) => {
        s.priorities = Array.isArray(s.priorities) ? s.priorities : [];
        newId = newPriorityId();
        const row: Priority = { id: newId, text: t, done: false, createdAt: at, createdBy: 'board' };
        s.priorities.push(row);
      });
      return NextResponse.json({ ok: true, id: newId });
    }
    if (!id) return NextResponse.json({ error: 'no-id' }, { status: 400 });
    if (op === 'delete') {
      await updateGoals((s) => {
        s.priorities = (s.priorities || []).filter((x) => x.id !== id);
      });
      return NextResponse.json({ ok: true });
    }
    if (op === 'update') {
      const t = text(body?.text);
      if (!t) return NextResponse.json({ error: 'اكتب الأولوية الأول' }, { status: 400 });
      await updateGoals((s) => {
        const x = (s.priorities || []).find((y) => y.id === id);
        if (x) x.text = t;
      });
      return NextResponse.json({ ok: true });
    }
    if (op === 'toggle') {
      const done = body?.done !== false;
      await updateGoals((s) => {
        const x = (s.priorities || []).find((y) => y.id === id);
        if (x) {
          x.done = done;
          x.doneAt = done ? at : undefined;
        }
      });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'bad-op' }, { status: 400 });
  }

  const id = text(body?.id);
  const name = text(body?.name);

  if (op === 'add') {
    const kind = KINDS.includes(body?.kind) ? (body.kind as GoalKind) : null;
    if (!name || !kind) return NextResponse.json({ error: 'الهدف محتاج اسم ونوع' }, { status: 400 });
    let newId = '';
    await updateGoals((s) => {
      newId = newGoalId();
      const g: Goal = {
        id: newId,
        name,
        kind,
        tag: kind === 'root' ? text(body?.tag) || undefined : undefined,
        projectId: body?.projectId ? String(body.projectId) : null,
        checkins: [],
        warm: [],
        openQuestions: [],
        source: 'اللوحة',
        asOf: null,
        createdBy: 'board',
        createdAt: at,
        updatedAt: at,
      };
      if (kind === 'number') {
        g.unit = text(body?.unit) || undefined;
        g.target = Number.isFinite(Number(body?.target)) && text(body?.target) !== '' ? Number(body.target) : undefined;
      }
      if (kind === 'cadence') {
        g.cadence = CADENCES.includes(body?.cadence) ? (body.cadence as Cadence) : 'daily';
        if (isDate(body?.endDate)) g.endDate = String(body.endDate);
      }
      if (kind === 'date' && isDate(body?.dueDate)) g.dueDate = String(body.dueDate);
      s.goals.push(g);
    });
    return NextResponse.json({ ok: true, id: newId });
  }

  if (!id) return NextResponse.json({ error: 'no-id' }, { status: 400 });

  if (op === 'delete') {
    await updateGoals((s) => {
      s.goals = s.goals.filter((g) => g.id !== id);
    });
    return NextResponse.json({ ok: true });
  }

  if (op === 'update') {
    let found = false;
    await updateGoals((s) => {
      const g = s.goals.find((x) => x.id === id);
      if (!g) return;
      found = true;
      if (name) g.name = name;
      if (body?.tag !== undefined) g.tag = text(body.tag) || undefined;
      if (body?.unit !== undefined) g.unit = text(body.unit) || undefined;
      if (body?.target !== undefined) {
        g.target = text(body.target) !== '' && Number.isFinite(Number(body.target)) ? Number(body.target) : undefined;
      }
      if (body?.cadence !== undefined && CADENCES.includes(body.cadence)) g.cadence = body.cadence as Cadence;
      if (body?.dueDate !== undefined) g.dueDate = isDate(body.dueDate) ? String(body.dueDate) : undefined;
      if (body?.endDate !== undefined) g.endDate = isDate(body.endDate) ? String(body.endDate) : undefined;
      if (body?.projectId !== undefined) g.projectId = body.projectId ? String(body.projectId) : null;
      g.updatedAt = at;
    });
    if (!found) return NextResponse.json({ error: 'not-found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'bad-op' }, { status: 400 });
}

