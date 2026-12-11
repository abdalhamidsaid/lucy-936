import { NextResponse } from 'next/server';
import { loadState, saveState } from '@/lib/store';
import { checkApiKey } from '@/lib/auth';
import { freshSeed } from '@/lib/seed';
import { getOwnerName } from '@/lib/owner';
import { staleProjects } from '@/lib/audit';
import { STALE_AFTER_HOURS, seedFolders } from '@/lib/drive-seed';

export const dynamic = 'force-dynamic';

/**
 * Daily freshness check for the Drive listings.
 * Vercel cron calls this with `Authorization: Bearer $CRON_SECRET`;
 * a manual or Lucy-triggered run may use the x-api-key header instead.
 * The app holds no Drive credentials, so it cannot re-list Drive by itself: it
 * records what has gone stale so the board says so and Lucy knows what to re-list.
 */
export async function GET(req: Request) {
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  const okCron = Boolean(secret) && bearer === `Bearer ${secret}`;
  const okKey = checkApiKey(req.headers.get('x-api-key'));
  if (!okCron && !okKey) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const stored = await loadState();
  const board = stored || freshSeed(await getOwnerName());
  const at = new Date();
  const atIso = at.toISOString();
  const prev = board.refreshAudit;

  // backfill the root folder id for boards stored before it existed
  for (const p of board.projects || []) {
    if (!p.driveFolderId && seedFolders[p.id]) p.driveFolderId = seedFolders[p.id];
  }

  try {
    const stale = staleProjects(board, at);
    board.refreshAudit = {
      lastRunAt: atIso,
      lastOkAt: atIso,
      ok: true,
      checked: (board.projects || []).length,
      stale: stale.map((s) => s.id),
      staleDetail: stale,
      thresholdHours: STALE_AFTER_HOURS,
    };
    board.updatedAt = atIso;
    await saveState(board, stored);
    return NextResponse.json({
      ok: true,
      ranAt: atIso,
      checked: board.refreshAudit.checked,
      staleCount: stale.length,
      stale,
      thresholdHours: STALE_AFTER_HOURS,
    });
  } catch (err) {
    console.error('refresh audit failed', err);
    board.refreshAudit = {
      lastRunAt: atIso,
      lastOkAt: prev?.lastOkAt,
      ok: false,
      checked: 0,
      stale: prev?.stale || [],
      staleDetail: prev?.staleDetail || [],
      thresholdHours: STALE_AFTER_HOURS,
      error: 'refresh audit failed',
    };
    try {
      await saveState(board, stored);
    } catch {
      /* could not even record the failure; the board then shows the last successful run */
    }
    return NextResponse.json({ ok: false, ranAt: atIso, error: 'refresh audit failed' }, { status: 500 });
  }
}

