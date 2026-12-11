import type { Board, Project } from './types';
import { STALE_AFTER_HOURS, seedFolders } from './drive-seed';

export type StaleProject = {
  id: string;
  name: string;
  folderId: string;
  refreshedAt: string | null;
  ageHours: number | null;
};

export function ageHours(iso: string | null | undefined, at: Date = new Date()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, (at.getTime() - t) / 3_600_000);
}

/** Projects whose Drive listing is missing or older than the threshold. */
export function staleProjects(board: Board, at: Date = new Date()): StaleProject[] {
  const out: StaleProject[] = [];
  for (const p of board.projects || []) {
    const tracked = (p.files && p.files.length > 0) || Boolean(p.driveFolderId);
    if (!tracked) continue;
    const age = ageHours(p.filesRefreshedAt, at);
    if (age === null || age > STALE_AFTER_HOURS) {
      out.push({
        id: p.id,
        name: p.name?.v ?? p.id,
        folderId: p.driveFolderId || seedFolders[p.id] || '',
        refreshedAt: p.filesRefreshedAt || null,
        ageHours: age === null ? null : Math.round(age),
      });
    }
  }
  return out;
}

