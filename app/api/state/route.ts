import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { loadState, updateBoard, storageMode } from '@/lib/store';
import { sessionValid, SESSION_COOKIE } from '@/lib/auth';
import { freshSeed } from '@/lib/seed';
import { getOwnerName } from '@/lib/owner';
import { mergeClientBoard } from '@/lib/merge';

export const dynamic = 'force-dynamic';

async function authed() {
  const jar = await cookies();
  return sessionValid(jar.get(SESSION_COOKIE)?.value);
}

export async function GET() {
  if (!(await authed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let stored = await loadState();
  if (!stored || !Array.isArray(stored.projects)) {
    const owner = await getOwnerName();
    stored = await updateBoard(() => {}, () => freshSeed(owner));
  }
  return NextResponse.json({ state: stored, storage: storageMode() });
}

export async function POST(req: Request) {
  if (!(await authed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const incoming = body?.state;
  if (!incoming || !Array.isArray(incoming.projects)) {
    return NextResponse.json({ error: 'bad state' }, { status: 400 });
  }
  if (JSON.stringify(incoming).length > 3_000_000) {
    return NextResponse.json({ error: 'too large' }, { status: 413 });
  }
  const seedOwner = await getOwnerName();
  const deleted: string[] = Array.isArray(body?.deleted) ? body.deleted.map(String).slice(0, 200) : [];
  let merged: any = null;
  try {
    merged = await updateBoard(
      (board) => {
        const next: any = mergeClientBoard(board, incoming);
        if (deleted.length) {
          const drop = new Set(deleted);
          const at = new Date().toISOString();
          const gone: any[] = [];
          for (const p of next.projects || []) {
            const pn = String(p?.name?.v ?? p?.id ?? '');
            if (drop.has(p.id)) gone.push({ id: p.id, kind: 'project', label: pn, at });
            for (const s of p.steps || []) {
              const sn = String(s?.name?.v ?? s?.id ?? '');
              if (drop.has(s.id)) gone.push({ id: s.id, kind: 'step', label: `${pn} / ${sn}`, at });
              for (const t of s.tasks || []) {
                if (drop.has(t.id)) gone.push({ id: t.id, kind: 'task', label: `${pn} / ${sn} / ${String(t?.title?.v ?? t?.id ?? '')}`, at });
              }
            }
          }
          (next as any).deletions = [...(((next as any).deletions) || []), ...gone].slice(-200);
          next.projects = (next.projects || [])
            .filter((p: any) => !drop.has(p.id))
            .map((p: any) => ({
              ...p,
              steps: (p.steps || [])
                .filter((s: any) => !drop.has(s.id))
                .map((s: any) => ({ ...s, tasks: (s.tasks || []).filter((t: any) => !drop.has(t.id)) })),
            }));
          next.memories = (next.memories || []).filter((m: any) => !drop.has(m.id));
        }
        for (const key of Object.keys(next)) board[key] = next[key];
        merged = board;
      },
      () => freshSeed(seedOwner),
    );
  } catch (err) {
    console.error('save failed', err);
    return NextResponse.json({ error: 'save failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, updatedAt: merged.updatedAt });
}

