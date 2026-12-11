import { NextResponse } from 'next/server';
import { loadState, storageMode, updateBoard } from '@/lib/store';
import { freshSeed } from '@/lib/seed';
import { getOwnerName } from '@/lib/owner';
import { applySync } from '@/lib/merge';
import { stampAgent } from '@/lib/agents';
import { apiKeyRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const role = apiKeyRole(req.headers.get('x-api-key'));
  // Any key the board issued may push a sync: the sync agent may hold the Lucy
  // key or the refresh key, and a push must not fail on which of the two it has.
  if (!role) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  // الشكل اللي المسار ده بيفهمه. أي JSON تاني كان بيرجع {ok:true, applied:0}
  // وكأنه نجح، وده كان بيخلي المنادي يفتكر إن المزامنة اشتغلت.
  const KNOWN = ['projects', 'memories', 'accounts', 'providers', 'snapshot', 'decisions', 'agentsLive'];
  const keys =
    payload && typeof payload === 'object' && !Array.isArray(payload) ? Object.keys(payload) : [];
  if (!keys.some((k) => KNOWN.includes(k))) {
    return NextResponse.json(
      {
        error: 'unrecognized payload',
        detail: `الـJSON مفيهوش أي حقل معروف. المتوقع واحد أو أكتر من: ${KNOWN.join(', ')}`,
      },
      { status: 400 },
    );
  }

  let applied = 0;
  const skipped: string[] = [];
  const seedOwner = await getOwnerName();

  try {
    const board = await updateBoard(
      (working) => {
        const res = applySync(working, payload);
        applied = res.applied;
        skipped.length = 0;
        skipped.push(...res.skipped);
        for (const key of Object.keys(working)) delete working[key];
        Object.assign(working, res.board);
        stampAgent(working, role);
        working.updatedAt = new Date().toISOString();
      },
      () => freshSeed(seedOwner),
    );
    if (applied === 0 && skipped.length === 0) {
      return NextResponse.json(
        {
          error: 'nothing applied',
          detail: 'الـJSON معروف الشكل بس مفيش أي حقل اتطبق — غالبًا العناصر من غير id.',
          applied,
          skipped,
        },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, applied, skipped, updatedAt: board.updatedAt });
  } catch (err: any) {
    console.error('sync failed', err);
    return NextResponse.json(
      { error: 'sync failed', detail: String(err?.message || err) },
      { status: 500 },
    );
  }
}

/**
 * Key-only read for the sync agent: the same x-api-key as POST, no session cookie.
 * Returns the full board with every field's stored {v, src, at}, so the sync side can
 * see which fields are manual and leave them alone. The board UI itself stays behind
 * the password; this route never opens the page.
 */
export async function GET(req: Request) {
  const role = apiKeyRole(req.headers.get('x-api-key'));
  if (!role) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let stored = await loadState();
  if (!stored || !Array.isArray(stored.projects)) {
    const owner = await getOwnerName();
    stored = await updateBoard(() => {}, () => freshSeed(owner));
  }
  return NextResponse.json({
    ok: true,
    storage: storageMode(),
    updatedAt: stored.updatedAt,
    state: stored,
  });
}

