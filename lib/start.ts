import type { Board, Project } from '@/lib/types';
import { val } from '@/lib/types';
import { BOARD_TZ, DEFAULT_OWNER } from '@/lib/board-config';

/**
 * «ابدأ من هنا» — one pick, one rule, no judgement calls.
 *
 * Ready means, from the board's own fields:
 *   status is not_started or in_progress  (not blocked, not waiting, not done)
 *   and the task is the board owner's     (owner = the name entered at setup; a task
 *                                          waiting on Lucy or on anyone outside is not theirs to start)
 *
 * Smallest, in this order:
 *   1. a due date beats no due date, earliest first
 *   2. already started beats not started   (a step in motion is the shortest to close)
 *   3. the project with the fewest open tasks (the one closest to finishing)
 *   4. oldest createdAt, then id — so the same board always gives the same answer
 */
export type StartPick = {
  projectId: string;
  projectName: string;
  stepId: string;
  stepName: string;
  taskId: string;
  title: string;
  status: string;
  due: string;
  reason: string;
  /** how many ready tasks the rule chose between */
  candidates: number;
};

const OPEN = new Set(['not_started', 'in_progress']);

/** The example board carries this instead of a name, so a brand-new board has a first task. */
const OWNER_PLACEHOLDER = 'صاحب اللوحة';

function todayLocal(): string {
  const now = new Date();
  const cairo = new Date(now.toLocaleString('en-US', { timeZone: BOARD_TZ }));
  return `${cairo.getFullYear()}-${String(cairo.getMonth() + 1).padStart(2, '0')}-${String(cairo.getDate()).padStart(2, '0')}`;
}

export function pickStart(board: Board, owner: string = DEFAULT_OWNER): StartPick | null {
  const today = todayLocal();
  type Row = StartPick & { createdAt: string; openInProject: number; started: boolean };
  const rows: Row[] = [];

  for (const p of board.projects as Project[]) {
    if (p.kind === 'parked') continue;
    const openInProject = (p.steps || []).reduce(
      (a, s) => a + (s.tasks || []).filter((t) => OPEN.has(val(t.status))).length,
      0,
    );
    for (const s of p.steps || []) {
      for (const t of s.tasks || []) {
        const status = val(t.status);
        if (!OPEN.has(status)) continue;
        const taskOwner = val(t.owner);
        if (taskOwner !== owner && taskOwner !== OWNER_PLACEHOLDER) continue;
        const due = val(t.due);
        const started = status === 'in_progress';
        const title = val(t.title);
        let reason: string;
        if (due && due <= today) reason = started ? 'مستحق النهاردة وبدأت فيه خلاص' : 'مستحق النهاردة';
        else if (due) reason = `أقرب تاريخ مستحق: ${due}`;
        else if (started) reason = 'بدأت فيه خلاص — أقرب حاجة تخلصها';
        else reason = `أصغر خطوة فاضلة في مشروع فاضل فيه ${openInProject} تاسك`;
        rows.push({
          projectId: p.id,
          projectName: val(p.name),
          stepId: s.id,
          stepName: val(s.name),
          taskId: t.id,
          title,
          status,
          due,
          reason,
          candidates: 0,
          createdAt: String(t.createdAt || ''),
          openInProject,
          started,
        });
      }
    }
  }

  if (!rows.length) return null;

  rows.sort((a, b) => {
    const ad = a.due ? 0 : 1;
    const bd = b.due ? 0 : 1;
    if (ad !== bd) return ad - bd;
    if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
    if (a.started !== b.started) return a.started ? -1 : 1;
    if (a.openInProject !== b.openInProject) return a.openInProject - b.openInProject;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.taskId < b.taskId ? -1 : 1;
  });

  const best = rows[0];
  return { ...best, candidates: rows.length };
}

