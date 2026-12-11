import { NextResponse } from 'next/server';
import { loadState } from '@/lib/store';
import { apiKeyRole } from '@/lib/auth';
import { staleProjects } from '@/lib/audit';
import { STALE_AFTER_HOURS, seedFolders } from '@/lib/drive-seed';

export const dynamic = 'force-dynamic';

/**
 * One call for the refresh job: which project listings need re-listing from Drive, and where.
 *
 * Stable shape (safe to poll daily):
 *   projects[]     stale AND has a Drive folder id -> the only ones worth acting on
 *   needsFolder[]  stale but no folder id -> nothing to list until a folder is linked; never retry these
 *   untracked[]    no folder and no files -> not a Drive project at all; never retry these
 * A project with no Drive folder therefore never appears in projects[].
 */
export async function GET(req: Request) {
  if (!apiKeyRole(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const board = await loadState();
  if (!board) {
    return NextResponse.json({
      count: 0,
      thresholdHours: STALE_AFTER_HOURS,
      lastAudit: null,
      projects: [],
      needsFolder: [],
      untracked: [],
    });
  }

  const at = new Date();
  const stale = staleProjects(board, at);
  const projects = stale.filter((s) => s.folderId);
  const needsFolder = stale.filter((s) => !s.folderId);
  const untracked = (board.projects || [])
    .filter((p: any) => !(p.files && p.files.length) && !(p.driveFolderId || seedFolders[p.id]))
    .map((p: any) => ({ id: p.id, name: p.name?.v ?? p.id }));

  return NextResponse.json({
    count: projects.length,
    thresholdHours: STALE_AFTER_HOURS,
    lastAudit: board.refreshAudit || null,
    projects,
    needsFolder,
    untracked,
  });
}

