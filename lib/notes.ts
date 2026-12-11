import type { Board, Note, NoteTarget } from './types';

export function noteTargetLabel(board: Board, t: NoteTarget): string {
  if (t.kind === 'board') return 'ملاحظة عامة';
  const proj = board.projects?.find((p) => p.id === t.projectId);
  const projName = proj?.name?.v || t.projectId || '';
  if (t.kind === 'project') return `مشروع: ${projName}`;
  const step = proj?.steps?.find((s) => s.id === t.stepId);
  const stepName = step?.name?.v || t.stepId || '';
  if (t.kind === 'step') return `${projName} / ${stepName}`;
  const task = step?.tasks?.find((x) => x.id === t.taskId);
  if (t.kind === 'task') return `${projName} / ${stepName} / ${task?.title?.v || t.taskId || ''}`;
  const mem = board.memories?.find((m) => m.id === t.memoryId);
  return `ذاكرة: ${(mem?.text?.v || t.memoryId || '').slice(0, 60)}`;
}

export function openNotes(board: Board): Note[] {
  return (board.notes || []).filter((n) => n.status === 'open');
}

/** Board saves from the browser never touch notes or agent sightings: Lucy owns those. */
export function keepServerOwned(stored: Board, merged: Board): Board {
  return {
    ...merged,
    notes: stored.notes || [],
    agents: stored.agents,
    refreshAudit: stored.refreshAudit,
    providers: stored.providers,
    snapshot: stored.snapshot,
    deletions: (stored as any).deletions || [],
    accounts: (stored as any).accounts || [],
  };
}

