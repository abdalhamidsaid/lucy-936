import type { Board, Project, Step, Task } from './types';
import { BOARD_TZ, DEFAULT_OWNER } from './board-config';

/**
 * Which three tasks actually move the day.
 *
 * The pick is made from the board as it is: what waits on the owner first, then what
 * is stuck, then what is already moving. Nothing is added to the board and no
 * task is invented; if the board holds fewer than three open tasks, fewer are
 * shown and the card says so.
 */

export type Pick = {
  projectId: string;
  projectName: string;
  stepId: string;
  stepName: string;
  taskId: string;
  title: string;
  status: string;
  owner: string;
  due: string;
  /** why this one is on today's card */
  reason: string;
  score: number;
};

const v = (f: any) => String(f?.v ?? '');
const at = (f: any) => (typeof f?.at === 'string' ? f.at : '');

function ageDays(iso: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / 86400000;
}

export function openTasks(board: Board, owner: string = DEFAULT_OWNER): Pick[] {
  const out: Pick[] = [];
  for (const p of board.projects || []) {
    if (p.kind === 'parked') continue;
    for (const s of p.steps || []) {
      for (const t of s.tasks || []) {
        const status = v(t.status);
        if (status === 'done') continue;
        const own = v(t.owner);
        const due = v(t.due);
        let score = 0;
        let reason = 'شغال';
        if (own === owner || status === 'waiting') {
          score = 100;
          reason = 'مستني منك';
        } else if (status === 'blocked') {
          score = 70;
          reason = 'متوقف';
        } else if (status === 'in_progress') {
          score = 45;
          reason = 'شغال عليه';
        } else {
          score = 20;
          reason = 'لسه مفتوح';
        }
        // a due date that is close or gone pulls it up; a task nobody touched for a while does too
        if (due) {
          const d = Date.parse(due + 'T00:00:00Z');
          if (!Number.isNaN(d)) {
            const days = (d - Date.now()) / 86400000;
            if (days < 0) score += 30;
            else if (days <= 2) score += 18;
            else if (days <= 7) score += 8;
          }
        }
        const touched = ageDays(at(t.status) || at(t.owner) || at(t.title) || t.createdAt || '');
        if (touched !== null && touched > 7) score += 6;
        out.push({
          projectId: p.id,
          projectName: v(p.name),
          stepId: s.id,
          stepName: v(s.name),
          taskId: t.id,
          title: v(t.title),
          status,
          owner,
          due,
          reason,
          score,
        });
      }
    }
  }
  out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'ar'));
  return out;
}

export function pickToday(board: Board, n = 3, owner: string = DEFAULT_OWNER): { picks: Pick[]; total: number } {
  const all = openTasks(board, owner);
  return { picks: all.slice(0, n), total: all.length };
}

/** one task per project at most, so the card is not three lines of the same project */
export function pickTodaySpread(board: Board, n = 3, owner: string = DEFAULT_OWNER): { picks: Pick[]; total: number } {
  const all = openTasks(board, owner);
  const seen = new Set<string>();
  const picks: Pick[] = [];
  for (const p of all) {
    if (seen.has(p.projectId)) continue;
    seen.add(p.projectId);
    picks.push(p);
    if (picks.length === n) break;
  }
  for (const p of all) {
    if (picks.length === n) break;
    if (picks.some((x) => x.taskId === p.taskId)) continue;
    picks.push(p);
  }
  return { picks, total: all.length };
}

/**
 * The mix he agreed to: one waiting on him, one stuck, one already moving,
 * falling back to the nearest bucket when a bucket has nothing in it.
 * Still at most one task per project.
 */
export function pickTodayMix(board: Board, n = 3, owner: string = DEFAULT_OWNER): { picks: Pick[]; total: number; missing: string[] } {
  const all = openTasks(board, owner);
  const usedProjects = new Set<string>();
  const picks: Pick[] = [];
  const missing: string[] = [];
  const buckets: Array<{ label: string; test: (p: Pick) => boolean }> = [
    { label: 'مستني منك', test: (p) => p.reason === 'مستني منك' },
    { label: 'متوقف', test: (p) => p.status === 'blocked' },
    { label: 'شغال', test: (p) => p.status === 'in_progress' },
  ];
  for (const b of buckets) {
    if (picks.length >= n) break;
    const hit = all.find((p) => b.test(p) && !usedProjects.has(p.projectId));
    if (hit) {
      // the chip says why it is on the card, not what the board calls it
      picks.push({ ...hit, reason: b.label });
      usedProjects.add(hit.projectId);
    } else {
      missing.push(b.label);
    }
  }
  for (const p of all) {
    if (picks.length >= n) break;
    if (picks.some((x) => x.taskId === p.taskId)) continue;
    if (usedProjects.has(p.projectId)) continue;
    picks.push(p);
    usedProjects.add(p.projectId);
  }
  return { picks, total: all.length, missing };
}

export type WeekReview = {
  doneThisWeek: number;
  movedThisWeek: number;
  stuck: number;
  waitingOnHim: number;
  doneTitles: string[];
  stuckTitles: string[];
  nextPick: Pick | null;
};

/** what moved and what stood still since the last seven days */
export function weekReview(board: Board): WeekReview {
  const since = Date.now() - 7 * 86400000;
  let doneThisWeek = 0;
  let movedThisWeek = 0;
  const doneTitles: string[] = [];
  const stuckTitles: string[] = [];
  for (const p of board.projects || []) {
    for (const s of p.steps || []) {
      for (const t of s.tasks || []) {
        const status = v(t.status);
        const when = Date.parse(at(t.status) || '');
        if (status === 'done') {
          if (!Number.isNaN(when) && when >= since) {
            doneThisWeek += 1;
            doneTitles.push(v(t.title));
          }
        } else if (status === 'blocked') {
          stuckTitles.push(v(t.title));
        }
        for (const f of Object.values(t) as any[]) {
          const stamp = typeof f?.at === 'string' ? Date.parse(f.at) : NaN;
          if (!Number.isNaN(stamp) && stamp >= since) {
            movedThisWeek += 1;
            break;
          }
        }
      }
    }
  }
  const all = openTasks(board);
  return {
    doneThisWeek,
    movedThisWeek,
    stuck: all.filter((x) => x.status === 'blocked').length,
    waitingOnHim: all.filter((x) => x.reason === 'مستني منك').length,
    doneTitles: doneTitles.slice(0, 5),
    stuckTitles: stuckTitles.slice(0, 5),
    nextPick: all[0] || null,
  };
}

/** Board weekday: 0 = Sunday ... 5 = Friday */
export function cairoWeekday(): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: BOARD_TZ, weekday: 'short' }).format(new Date());
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name);
}

