import { NextResponse } from 'next/server';
import { readBlob, writeBlob } from '@/lib/store';
import { mongoMode, readAdoptions } from '@/lib/store-mongo';

export const dynamic = 'force-dynamic';

const KEY = 'board/adoptions.json';

/**
 * عدّاد التركيبات — بيشتغل على اللوحة الأصلية بس.
 *
 * كل لوحة جديدة بتبعتله إشارة واحدة أول ما تتعمل: رقم النسخة، وخلاص. مفيش
 * أي بيانات شخصية، ولا اسم، ولا إيميل، ولا عنوان اللوحة. العدد ده هو اللي
 * بيتعرض على صفحة التعريف، ومكتوب عليها إن الإشارة دي بتتبعت.
 */
async function bump(version: string): Promise<number> {
  if (mongoMode()) {
    const { incrAdoption } = await import('@/lib/store-mongo');
    return incrAdoption(version);
  }
  const cur: any = (await readBlob<any>(KEY)) || { n: 0, versions: {} };
  const next: { n: number; versions: Record<string, number>; at?: string } = {
    n: Number(cur.n || 0) + 1,
    versions: { ...(cur.versions || {}) },
  };
  next.versions[version || 'unknown'] = Number(next.versions[version || 'unknown'] || 0) + 1;
  next.at = new Date().toISOString();
  await writeBlob(KEY, next);
  return next.n;
}

export async function POST(req: Request) {
  let version = '';
  try {
    const body: any = await req.json();
    version = String(body?.v || '').slice(0, 20);
  } catch {
    version = '';
  }
  try {
    const n = await bump(version);
    return NextResponse.json({ ok: true, n });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

/** نفس المخزن اللي العدّاد بيكتب فيه: Mongo لو شغال، وإلا Blob/ملف. */
export async function GET() {
  try {
    if (mongoMode()) {
      const cur = await readAdoptions();
      return NextResponse.json({ n: cur.n, versions: cur.versions }, { headers: { 'cache-control': 'no-store' } });
    }
    const cur: any = (await readBlob<any>(KEY).catch(() => null)) || { n: 0, versions: {} };
    return NextResponse.json({ n: Number(cur.n || 0), versions: cur.versions || {} });
  } catch {
    return NextResponse.json({ n: 0, versions: {} });
  }
}
