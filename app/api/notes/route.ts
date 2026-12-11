import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { loadState, updateBoard } from '@/lib/store';
import { freshSeed } from '@/lib/seed';
import { getOwnerName } from '@/lib/owner';
import { sessionValid, SESSION_COOKIE, checkApiKey } from '@/lib/auth';
import { noteTargetLabel } from '@/lib/notes';
import type { Note, NoteTarget } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function authed() {
  const jar = await cookies();
  return sessionValid(jar.get(SESSION_COOKIE)?.value);
}

/** His side: every note he writes, from anywhere on the board, lands in one queue. */
export async function POST(req: Request) {
  if (!(await authed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const text = String(body?.text || '').trim();
  const target = body?.target as NoteTarget | undefined;
  if (!text) return NextResponse.json({ error: 'empty note' }, { status: 400 });
  if (!target || !target.kind) return NextResponse.json({ error: 'need target' }, { status: 400 });

  const note: Note = {
    id: 'n-' + Math.random().toString(36).slice(2, 10),
    target,
    text,
    createdAt: new Date().toISOString(),
    author: 'owner',
    status: 'open',
  };
  const seedOwner = await getOwnerName();
  try {
    await updateBoard(
      (board) => {
        const notes: Note[] = board.notes || [];
        if (notes.some((n) => n.id === note.id)) return;
        board.notes = [...notes, note];
        board.updatedAt = note.createdAt;
      },
      () => freshSeed(seedOwner),
    );
  } catch (err) {
    console.error('note save failed', err);
    return NextResponse.json({ error: 'note not saved' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, note });
}

export async function GET(req: Request) {
  const byKey = checkApiKey(req.headers.get('x-api-key'));
  if (!byKey && !(await authed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const board = await loadState();
  if (!board) return NextResponse.json({ notes: [] });
  const notes: Note[] = board.notes || [];
  if (!byKey) return NextResponse.json({ notes });
  const open = notes.filter((n) => n.status === 'open');
  return NextResponse.json({
    count: open.length,
    notes: open.map((n) => ({ id: n.id, text: n.text, createdAt: n.createdAt, where: noteTargetLabel(board, n.target), target: n.target })),
    resolved: notes.filter((n) => n.status === 'answered').length,
  });
}

