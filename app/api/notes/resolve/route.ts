import { NextResponse } from 'next/server';
import { updateBoard } from '@/lib/store';
import { apiKeyRole } from '@/lib/auth';
import { stampAgent } from '@/lib/agents';
import type { Note } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Lucy's side: mark one note handled, with a short reply that shows on the item. */
export async function POST(req: Request) {
  const role = apiKeyRole(req.headers.get('x-api-key'));
  if (!role) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const noteId = String(body?.noteId || '');
  const reply = String(body?.reply || '').trim();
  if (!noteId) return NextResponse.json({ error: 'need noteId' }, { status: 400 });

  let found: Note | null = null;
  let alreadyAnswered: Note | null = null;
  await updateBoard((board) => {
    const notes: Note[] = board.notes || [];
    const note = notes.find((n) => n.id === noteId);
    if (!note) return;
    found = note;
    if (note.status === 'answered') {
      alreadyAnswered = note;
      return;
    }
    note.status = 'answered';
    note.reply = reply;
    note.repliedAt = new Date().toISOString();
    stampAgent(board, role);
    board.updatedAt = note.repliedAt;
  });
  if (!found) return NextResponse.json({ error: 'unknown note' }, { status: 404 });
  if (alreadyAnswered) return NextResponse.json({ error: 'already answered', note: alreadyAnswered }, { status: 409 });
  return NextResponse.json({ ok: true, note: found });
}

