import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { mongoMode, loadDocMongo, saveDocMongo, forceDocMongo } from './store-mongo';
import { BOARD_TZ } from './board-config';

/**
 * Goals, of every kind, in one shape.
 *
 * A goal is either a number to reach, a thing to do on a cadence, or a date to hit.
 * It belongs to a project or stands on its own as a personal goal. Progress always
 * comes from real events: a sync push for a number that a source can count, or a
 * check-in for something only he can confirm. The board never stores a percentage
 * somebody typed.
 */

export type GoalKind = 'root' | 'number' | 'cadence' | 'date';
export type Cadence = 'daily' | 'weekly' | 'monthly';

export type GoalStage = { key: string; label: string; count: number; basis?: string };
export type Checkin = { at: string; value?: number; note?: string };

export type Goal = {
  id: string;
  name: string;
  kind: GoalKind;
  /** a short label he can edit, shown on the root band */
  tag?: string;
  /** number goals */
  target?: number;
  unit?: string;
  stages?: GoalStage[];
  /** which stage counts toward the target; defaults to the last one */
  reachKey?: string;
  /** cadence goals */
  cadence?: Cadence;
  endDate?: string;
  /** date goals */
  dueDate?: string;
  /** null means a personal goal */
  projectId: string | null;
  checkins: Checkin[];
  warm: Array<{ name: string; state: string }>;
  openQuestions: string[];
  source: string;
  /** when a sync last read the source; null for goals fed only by check-ins */
  asOf: string | null;
  createdBy: 'sync' | 'chat' | 'board';
  createdAt: string;
  updatedAt?: string;
  archived?: boolean;
};

/**
 * A priority is a one-off thing to close, not a goal: it has no target, no
 * cadence and no progress bar. It is done or it is open.
 */
export type Priority = {
  id: string;
  text: string;
  done: boolean;
  doneAt?: string;
  createdAt: string;
  source?: string;
  createdBy: 'sync' | 'chat' | 'board';
  archived?: boolean;
};

type Store = { goals: Goal[]; priorities?: Priority[] };

const emptyStore = (): Store => ({ goals: [], priorities: [] });

function norm(s: any): Store {
  const out: Store = s && Array.isArray(s.goals) ? (s as Store) : emptyStore();
  out.goals = Array.isArray(out.goals) ? out.goals : [];
  out.priorities = Array.isArray(out.priorities) ? out.priorities : [];
  return out;
}

const DOC_ID = 'goals';
const LOCAL_FILE = '.data/goals.json';
const TZ = BOARD_TZ;

async function readLocal(): Promise<Store | null> {
  try {
    const raw = await fs.readFile(LOCAL_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.goals) ? (parsed as Store) : null;
  } catch {
    return null;
  }
}

async function writeLocal(s: Store): Promise<void> {
  await fs.mkdir('.data', { recursive: true });
  await fs.writeFile(LOCAL_FILE, JSON.stringify(s), 'utf8');
}

export async function getGoals(): Promise<Store> {
  if (mongoMode()) {
    const doc = await loadDocMongo(DOC_ID);
    return doc ? norm(doc.state) : emptyStore();
  }
  return norm(await readLocal());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function updateGoals(mutate: (s: Store) => void): Promise<Store> {
  for (let attempt = 0; attempt < 4; attempt++) {
    let stored: Store | null = null;
    let rev = 0;
    if (mongoMode()) {
      const doc = await loadDocMongo(DOC_ID);
      stored = doc ? (doc.state as Store) : null;
      rev = doc ? doc.rev : 0;
    } else {
      stored = await readLocal();
    }
    const working: Store = JSON.parse(JSON.stringify(norm(stored)));
    working.goals = Array.isArray(working.goals) ? working.goals : [];
    working.priorities = Array.isArray(working.priorities) ? working.priorities : [];
    mutate(working);
    try {
      if (mongoMode()) {
        if (!stored) {
          await forceDocMongo(DOC_ID, working);
          return working;
        }
        const ok = await saveDocMongo(DOC_ID, working, rev);
        if (!ok) throw new Error('goals revision changed');
      } else {
        await writeLocal(working);
      }
      return working;
    } catch (err: any) {
      if (!/revision changed/.test(String(err?.message || ''))) throw err;
      await sleep(60 * (attempt + 1));
    }
  }
  const stored = await getGoals();
  const working: Store = JSON.parse(JSON.stringify(norm(stored)));
  working.goals = Array.isArray(working.goals) ? working.goals : [];
  working.priorities = Array.isArray(working.priorities) ? working.priorities : [];
  mutate(working);
  if (mongoMode()) await forceDocMongo(DOC_ID, working);
  else await writeLocal(working);
  return working;
}

/* ---------- periods, in his own timezone ---------- */

/** the calendar date (yyyy-mm-dd) of an instant, on the board's timezone */
export function cairoDate(at: Date | number = Date.now()): string {
  const d = new Date(at);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** the first day of the period a date falls in: the day itself, its Monday, or its month */
export function periodStart(date: string, cadence: Cadence): string {
  if (cadence === 'daily') return date;
  const [y, m, d] = date.split('-').map(Number);
  if (cadence === 'monthly') return `${y}-${String(m).padStart(2, '0')}-01`;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7; // Monday = 0
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

/** the first day of the period after the one a date falls in */
export function nextPeriodStart(date: string, cadence: Cadence): string {
  const start = periodStart(date, cadence);
  const [y, m, d] = start.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (cadence === 'daily') dt.setUTCDate(dt.getUTCDate() + 1);
  else if (cadence === 'weekly') dt.setUTCDate(dt.getUTCDate() + 7);
  else dt.setUTCMonth(dt.getUTCMonth() + 1);
  return dt.toISOString().slice(0, 10);
}

export type GoalView = {
  /** the number reached, or how many check-ins landed in the current period */
  current: number;
  target: number | null;
  remaining: number | null;
  /** 0..1 for number goals; 1 when the current period already has a check-in */
  pct: number;
  /** due right now, for the card and for reminders */
  due: boolean;
  /** when it next becomes due, if it can be known */
  nextDueAt: string | null;
  /** consecutive periods done, most recent first */
  streak: number;
  lastCheckinAt: string | null;
  /** days left for a date goal, negative when late */
  daysLeft: number | null;
  ageHours: number | null;
  stale: boolean;
  empty: boolean;
  /** a short plain statement of where it stands */
  state: string;
};

const DAY = 86400000;

export function goalView(g: Goal, now: number = Date.now()): GoalView {
  const today = cairoDate(now);
  const last = g.checkins.length ? g.checkins[g.checkins.length - 1].at : null;
  const ageHours = g.asOf ? Math.max(0, Math.round(((now - Date.parse(g.asOf)) / 3600000) * 10) / 10) : null;
  const base = { lastCheckinAt: last, ageHours, stale: ageHours !== null && ageHours > 24, empty: false };

  if (g.kind === 'root') {
    // the fixed one: no number, no date, no progress. It stays where it is.
    return { ...base, current: 0, target: null, remaining: null, pct: 0, due: false, nextDueAt: null, streak: 0, daysLeft: null, state: '' };
  }

  if (g.kind === 'number') {
    const target = g.target && g.target > 0 ? g.target : null;
    const fromStages = (g.stages || []).find((s) => s.key === (g.reachKey || g.stages?.[g.stages.length - 1]?.key))?.count;
    const current = typeof fromStages === 'number' ? fromStages : g.checkins.reduce((a, c) => a + (Number(c.value) || 0), 0);
    const remaining = target === null ? null : Math.max(0, target - current);
    const pct = target === null ? 0 : Math.min(1, current / target);
    const state =
      target === null
        ? `${current}${g.unit ? ' ' + g.unit : ''} — مفيش هدف رقمي محدد`
        : remaining === 0
          ? 'الهدف اتحقق'
          : `${current} من ${target}${g.unit ? ' ' + g.unit : ''}، فاضل ${remaining}`;
    return { ...base, current, target, remaining, pct, due: remaining !== null && remaining > 0, nextDueAt: null, streak: 0, daysLeft: null, state };
  }

  if (g.kind === 'date') {
    const due = /^\d{4}-\d{2}-\d{2}$/.test(g.dueDate || '') ? g.dueDate! : null;
    const daysLeft = due ? Math.round((Date.parse(due + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / DAY) : null;
    const done = g.checkins.length > 0;
    const state = done
      ? `اتعمل${g.dueDate ? ' · ' + g.dueDate : ''}`
      : daysLeft === null
        ? 'مفيش تاريخ'
        : daysLeft < 0
          ? `فات ب${Math.abs(daysLeft)} يوم`
          : daysLeft === 0
            ? 'النهارده'
            : `فاضل ${daysLeft} يوم`;
    return { ...base, current: done ? 1 : 0, target: 1, remaining: done ? 0 : 1, pct: done ? 1 : 0, due: !done && daysLeft !== null && daysLeft <= 7, nextDueAt: due ? due + 'T00:00:00Z' : null, streak: 0, daysLeft, state };
  }

  // cadence
  const cadence = (g.cadence || 'daily') as Cadence;
  const start = periodStart(today, cadence);
  const inPeriod = g.checkins.filter((c) => periodStart(cairoDate(Date.parse(c.at)), cadence) === start).length;
  const due = inPeriod === 0 && (!g.endDate || g.endDate >= today);
  const nextDue = due ? null : nextPeriodStart(today, cadence) + 'T00:00:00Z';
  // streak: how many periods back to back have a check-in, counting from the current one
  let streak = 0;
  let cursor = today;
  for (let i = 0; i < 400; i++) {
    const ps = periodStart(cursor, cadence);
    const hit = g.checkins.some((c) => periodStart(cairoDate(Date.parse(c.at)), cadence) === ps);
    if (hit) streak += 1;
    else if (i > 0) break;
    const [y, m, d] = ps.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (cadence === 'daily') dt.setUTCDate(dt.getUTCDate() - 1);
    else if (cadence === 'weekly') dt.setUTCDate(dt.getUTCDate() - 7);
    else dt.setUTCMonth(dt.getUTCMonth() - 1);
    cursor = dt.toISOString().slice(0, 10);
  }
  const label = cadence === 'daily' ? 'كل يوم' : cadence === 'weekly' ? 'كل أسبوع' : 'كل شهر';
  const state = due ? `${label} — لسه محصلش` : `${label} — اتعمل (${streak} ورا بعض)`;
  return { ...base, current: inPeriod, target: 1, remaining: due ? 1 : 0, pct: due ? 0 : 1, due, nextDueAt: nextDue, streak, daysLeft: null, state };
}

export function newPriorityId(): string {
  return 'pr-' + crypto.randomBytes(5).toString('hex');
}

export function newGoalId(): string {
  return 'g-' + crypto.randomBytes(6).toString('hex');
}

