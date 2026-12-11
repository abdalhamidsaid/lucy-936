import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { checkApiKey, expenseKeyValid, sessionValid, SESSION_COOKIE } from '@/lib/auth';
import { getGoals, updateGoals, goalView, newGoalId, newPriorityId, cairoDate, type Goal, type GoalStage, type GoalKind, type Cadence, type Priority } from '@/lib/goals';

export const dynamic = 'force-dynamic';

/** Goals: read them, create them, check them in. GET needs the board session or the board's API key. */
export async function GET(req: Request) {
  // The goals page is his, not the internet's: a signed-in board session or the
  // board's own API key, and nothing else. The client fetches same-origin, so it
  // still sends the cookie.
  const jar = await cookies();
  const bySession = await sessionValid(jar.get(SESSION_COOKIE)?.value);
  if (!bySession && !checkApiKey(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const store = await getGoals();
  const goals = store.goals;
  const priorities = (store.priorities || []).filter((x) => !x.archived);
  const now = Date.now();
  const views: Record<string, ReturnType<typeof goalView>> = {};
  for (const g of goals) views[g.id] = goalView(g, now);
  const live = goals.filter((g) => !g.archived);
  const due = live.filter((g) => views[g.id].due);
  const brief = (g: Goal) => ({ id: g.id, projectId: g.projectId, name: g.name, kind: g.kind, state: views[g.id].state, nextDueAt: views[g.id].nextDueAt });
  return NextResponse.json(
    {
      root: live.filter((g) => g.kind === 'root'),
      goals: live.filter((g) => g.kind !== 'root'),
      priorities,
      views,
      dueNow: { personal: due.filter((g) => !g.projectId).map(brief), project: due.filter((g) => g.projectId).map(brief) },
      today: cairoDate(now),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}

const KINDS: GoalKind[] = ['root', 'number', 'cadence', 'date'];
const CADENCES: Cadence[] = ['daily', 'weekly', 'monthly'];
const isDate = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export async function POST(req: Request) {
  const key = req.headers.get('x-api-key') || '';
  if (!expenseKeyValid(key)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad-json' }, { status: 400 });
  }
  const action = String(body?.action || 'upsert');

  if (action === 'checkin') {
    const goalId = String(body?.goalId || '');
    if (!goalId) return NextResponse.json({ error: 'no-goal' }, { status: 400 });
    const at = body.at && !Number.isNaN(Date.parse(body.at)) ? new Date(body.at).toISOString() : new Date().toISOString();
    const store = await updateGoals((s) => {
      const g = s.goals.find((x) => x.id === goalId);
      if (!g) return;
      g.checkins = Array.isArray(g.checkins) ? g.checkins : [];
      g.checkins.push({ at, value: Number.isFinite(Number(body.value)) ? Number(body.value) : undefined, note: body.note ? String(body.note) : undefined });
      g.checkins.sort((a, b) => a.at.localeCompare(b.at));
      g.updatedAt = new Date().toISOString();
    });
    const g = store.goals.find((x) => x.id === goalId);
    if (!g) return NextResponse.json({ error: 'not-found' }, { status: 404 });
    return NextResponse.json({ ok: true, goal: g, view: goalView(g) });
  }

  if (action === 'stages') {
    const goalId = String(body?.goalId || '');
    const stages: GoalStage[] = Array.isArray(body?.stages)
      ? body.stages
          .filter((s: any) => s && typeof s.key === 'string')
          .map((s: any) => ({
            key: String(s.key),
            label: String(s.label || s.key),
            count: Number.isFinite(Number(s.count)) ? Math.max(0, Math.round(Number(s.count))) : 0,
            basis: s.basis ? String(s.basis) : undefined,
          }))
      : [];
    if (!goalId || !stages.length) return NextResponse.json({ error: 'bad-stages' }, { status: 400 });
    const store = await updateGoals((s) => {
      const g = s.goals.find((x) => x.id === goalId);
      if (!g) return;
      g.stages = stages;
      if (body.reachKey) g.reachKey = String(body.reachKey);
      g.asOf = body.asOf && !Number.isNaN(Date.parse(body.asOf)) ? new Date(body.asOf).toISOString() : new Date().toISOString();
      if (body.source) g.source = String(body.source);
      if (Array.isArray(body.warm)) g.warm = body.warm.filter((w: any) => w && w.name).map((w: any) => ({ name: String(w.name), state: String(w.state || '') }));
      if (Array.isArray(body.openQuestions)) g.openQuestions = body.openQuestions.map((q: any) => String(q)).filter(Boolean);
      g.updatedAt = new Date().toISOString();
    });
    const g = store.goals.find((x) => x.id === goalId);
    if (!g) return NextResponse.json({ error: 'not-found' }, { status: 404 });
    return NextResponse.json({ ok: true, goal: g, view: goalView(g) });
  }

  if (action === 'archive') {
    const goalId = String(body?.goalId || '');
    const store = await updateGoals((s) => {
      const g = s.goals.find((x) => x.id === goalId);
      if (g) {
        g.archived = body.archived !== false;
        g.updatedAt = new Date().toISOString();
      }
    });
    const g = store.goals.find((x) => x.id === goalId);
    if (!g) return NextResponse.json({ error: 'not-found' }, { status: 404 });
    return NextResponse.json({ ok: true, goal: g });
  }

  if (action === 'priority') {
    const text = String(body?.text || '').trim();
    if (!text) return NextResponse.json({ error: 'need-text' }, { status: 400 });
    let pid = String(body?.id || '');
    const store2 = await updateGoals((s) => {
      s.priorities = Array.isArray(s.priorities) ? s.priorities : [];
      let x: Priority | undefined = pid ? s.priorities.find((y) => y.id === pid) : undefined;
      if (!x) x = s.priorities.find((y) => !y.archived && y.text.trim() === text);
      if (!x) {
        pid = newPriorityId();
        x = { id: pid, text, done: false, createdAt: new Date().toISOString(), createdBy: body.createdBy === 'board' ? 'board' : body.createdBy === 'chat' ? 'chat' : 'sync', source: body.source ? String(body.source) : undefined };
        s.priorities.push(x);
      }
      x.text = text;
      if (body.source) x.source = String(body.source);
      if (body.done === true) {
        x.done = true;
        x.doneAt = x.doneAt || new Date().toISOString();
      }
      if (body.done === false) {
        x.done = false;
        x.doneAt = undefined;
      }
      return;
    });
    const saved = (store2.priorities || []).find((y) => y.id === pid);
    return NextResponse.json({ ok: true, priority: saved || null });
  }

  const name = String(body?.name || '').trim();
  const kind = KINDS.includes(body?.kind) ? (body.kind as GoalKind) : null;
  if (!name || !kind) return NextResponse.json({ error: 'need-name-and-kind' }, { status: 400 });
  let savedId = String(body?.id || '');
  const store = await updateGoals((s) => {
    let g = savedId ? s.goals.find((x) => x.id === savedId) : undefined;
    if (!g && !savedId) {
      const pid = body.projectId ? String(body.projectId) : null;
      g = s.goals.find((x) => !x.archived && x.name.trim() === name && (x.projectId || null) === pid);
    }
    if (!g) {
      savedId = newGoalId();
      const fresh: Goal = {
        id: savedId,
        name,
        kind,
        projectId: body.projectId ? String(body.projectId) : null,
        checkins: [],
        warm: [],
        openQuestions: [],
        source: String(body.source || ''),
        asOf: null,
        createdBy: body.createdBy === 'chat' ? 'chat' : body.createdBy === 'board' ? 'board' : 'sync',
        createdAt: new Date().toISOString(),
      };
      s.goals.push(fresh);
      g = fresh;
    }
    g.name = name;
    g.kind = kind;
    if (body.projectId !== undefined) g.projectId = body.projectId ? String(body.projectId) : null;
    if (body.target !== undefined) g.target = Number.isFinite(Number(body.target)) ? Number(body.target) : undefined;
    if (body.unit !== undefined) g.unit = body.unit ? String(body.unit) : undefined;
    if (body.cadence !== undefined) g.cadence = CADENCES.includes(body.cadence) ? (body.cadence as Cadence) : undefined;
    if (body.endDate !== undefined) g.endDate = isDate(body.endDate) ? String(body.endDate) : undefined;
    if (body.dueDate !== undefined) g.dueDate = isDate(body.dueDate) ? String(body.dueDate) : undefined;
    if (body.reachKey !== undefined) g.reachKey = body.reachKey ? String(body.reachKey) : undefined;
    if (body.source !== undefined) g.source = String(body.source || '');
    if (body.tag !== undefined) g.tag = String(body.tag || '').trim() || undefined;
    if (body.asOf !== undefined) g.asOf = body.asOf && !Number.isNaN(Date.parse(body.asOf)) ? new Date(body.asOf).toISOString() : null;
    if (Array.isArray(body.stages)) {
      g.stages = body.stages
        .filter((x: any) => x && typeof x.key === 'string')
        .map((x: any) => ({
          key: String(x.key),
          label: String(x.label || x.key),
          count: Number.isFinite(Number(x.count)) ? Math.max(0, Math.round(Number(x.count))) : 0,
          basis: x.basis ? String(x.basis) : undefined,
        }));
      const st = g.stages || [];
      if (!g.reachKey && st.length) g.reachKey = st[st.length - 1].key;
    }
    if (Array.isArray(body.warm)) g.warm = body.warm.filter((w: any) => w && w.name).map((w: any) => ({ name: String(w.name), state: String(w.state || '') }));
    if (Array.isArray(body.openQuestions)) g.openQuestions = body.openQuestions.map((q: any) => String(q)).filter(Boolean);
    g.archived = false;
    g.updatedAt = new Date().toISOString();
  });
  const g = store.goals.find((x) => x.id === savedId);
  return NextResponse.json({ ok: true, goal: g, view: g ? goalView(g) : null });
}
