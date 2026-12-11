import { NextResponse } from 'next/server';
import { loadState } from '@/lib/store';
import { checkApiKey } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!checkApiKey(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const board = await loadState();
  if (!board) return NextResponse.json({ pending: [] });
  const pending: any[] = [];
  for (const card of board.memories || []) {
    for (const c of card.corrections || []) {
      if (c.status !== 'pending') continue;
      pending.push({
        correctionId: c.id,
        cardId: card.id,
        type: c.type,
        proposedText: c.text ?? null,
        currentText: card.text?.v ?? '',
        kind: card.kind,
        group: card.group,
        source: card.source,
        sourceDate: card.sourceDate,
        createdAt: c.createdAt,
      });
    }
  }
  return NextResponse.json({ count: pending.length, pending });
}

