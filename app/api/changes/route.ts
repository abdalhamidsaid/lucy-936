import { NextResponse } from 'next/server';
import { loadState } from '@/lib/store';
import { apiKeyRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type Change = {
  kind: 'project' | 'step' | 'task' | 'memory' | 'deleted';
  item_kind?: string;
  projectId?: string;
  stepId?: string;
  taskId?: string;
  memoryId?: string;
  label: string;
  field: string;
  value: string;
  author: string;
  changed_at: string | null;
};

const FIELDS: Record<string, string[]> = {
  project: ['name', 'goal', 'owner', 'status', 'note'],
  step: ['name', 'status', 'owner', 'nextCheck', 'note'],
  task: ['title', 'status', 'owner', 'due', 'note'],
};

function push(out: Change[], base: Omit<Change, 'field' | 'value' | 'author' | 'changed_at'>, item: any, fields: string[]) {
  for (const f of fields) {
    const cell = item?.[f];
    if (!cell || typeof cell !== 'object') continue;
    if (cell.src !== 'manual') continue;
    out.push({
      ...base,
      field: f,
      value: String(cell.v ?? ''),
      author: 'owner',
      changed_at: typeof cell.at === 'string' ? cell.at : null,
    });
  }
}

/**
 * Every field a human changed by hand, newest first. Lucy calls this after each
 * push and applies the changes to her own todos. Manual fields are the only
 * source: sync-written fields are already hers.
 */
export async function GET(req: Request) {
  const role = apiKeyRole(req.headers.get('x-api-key'));
  if (!role) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const sinceRaw = url.searchParams.get('since');
  const sinceMs = sinceRaw ? Date.parse(sinceRaw) : NaN;
  const hasSince = Number.isFinite(sinceMs);

  const board = await loadState();
  if (!board) return NextResponse.json({ since: sinceRaw, board_updated_at: null, changes: [] });

  const out: Change[] = [];
  for (const p of board.projects || []) {
    const pLabel = String(p?.name?.v ?? p?.id ?? '');
    push(out, { kind: 'project', projectId: p.id, label: pLabel }, p, FIELDS.project);
    for (const s of p.steps || []) {
      push(out, { kind: 'step', projectId: p.id, stepId: s.id, label: `${pLabel} / ${s?.name?.v ?? s.id}` }, s, FIELDS.step);
      for (const t of s.tasks || []) {
        push(out, { kind: 'task', projectId: p.id, stepId: s.id, taskId: t.id, label: `${pLabel} / ${s?.name?.v ?? s.id} / ${t?.title?.v ?? t.id}` }, t, FIELDS.task);
      }
    }
  }
  for (const m of board.memories || []) {
    if (m?.text && typeof m.text === 'object' && m.text.src === 'manual') {
      out.push({ kind: 'memory', memoryId: m.id, label: String(m.text.v ?? '').slice(0, 80), field: 'text', value: String(m.text.v ?? ''), author: 'owner', changed_at: typeof m.text.at === 'string' ? m.text.at : null });
    }
  }

  // A field with no timestamp cannot be placed on the timeline: return it only on
  // a full read (no `since`), so Lucy reconciles it once instead of seeing it forever.
  for (const g of (board as any).deletions || []) {
    if (!g || !g.id) continue;
    out.push({ kind: 'deleted' as any, item_kind: g.kind, projectId: g.kind === 'project' ? g.id : undefined, label: String(g.label || g.id), field: 'deleted', value: String(g.kind || ''), author: 'owner', changed_at: typeof g.at === 'string' ? g.at : null } as any);
  }

  const changes = out
    .filter((c) => (hasSince ? c.changed_at !== null && Date.parse(c.changed_at) >= sinceMs : true))
    .sort((a, b) => (b.changed_at || '').localeCompare(a.changed_at || ''));

  return NextResponse.json({
    since: sinceRaw,
    board_updated_at: board.updatedAt ?? null,
    count: changes.length,
    untimed_total: out.filter((c) => c.changed_at === null).length,
    changes,
  });
}

