import { NextResponse } from 'next/server';
import { demoMode } from '@/lib/demo';
import { updateBoard } from '@/lib/store';
import { setPassword, checkPassword } from '@/lib/auth';
import { DEFAULT_OWNER } from '@/lib/board-config';
import seed from '@/demo/seed.json';
import { writeDemoDocs } from '@/lib/demo-seed';

export const dynamic = 'force-dynamic';

/**
 * إعادة تصفير الديمو: اللوحة بترجع لنسخة ثابتة (demo/seed.json) بكلمة سر منشورة.
 *
 * محمي بالـCRON_SECRET، وشغال في وضع الديمو بس. الكرون اليومي أو
 * `node scripts/seed-demo.mjs` بيناديه.
 *
 * كلمة السر بتتحط مرة واحدة: لو `DEMO_PASSWORD` متظبط والكلمة الحالية مختلفة
 * عنه، بتتغيّر. كده إعادة التصفير اليومية مش بتطرد الزوار من الجلسات.
 */
async function reset(req: Request) {
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  if (!secret || bearer !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!demoMode()) {
    return NextResponse.json({ error: 'not a demo', detail: 'DEMO_MODE مش متظبط على true.' }, { status: 409 });
  }

  const owner = String(process.env.DEMO_OWNER || DEFAULT_OWNER).trim() || DEFAULT_OWNER;
  const snapshot: any = JSON.parse(JSON.stringify(seed));
  snapshot.updatedAt = new Date().toISOString();

  try {
    await updateBoard(
      (working: any) => {
        for (const key of Object.keys(working)) delete working[key];
        Object.assign(working, snapshot);
      },
      () => snapshot,
    );
  } catch (err: any) {
    return NextResponse.json({ error: 'reset failed', detail: String(err?.message || err) }, { status: 500 });
  }

  // الأهداف والمصاريف مستندات لوحدها، والتصفير القديم كان بيسيبها زي ما هي —
  // يعني بيانات صاحب اللوحة الحقيقية كانت بتفضل ظاهرة في الديمو.
  let docs = { goals: false, ledger: false };
  try {
    docs = await writeDemoDocs(snapshot);
  } catch (err: any) {
    return NextResponse.json({ error: 'demo docs failed', detail: String(err?.message || err) }, { status: 500 });
  }

  const password = process.env.DEMO_PASSWORD || '';
  let passwordSet = false;
  if (password) {
    if (!(await checkPassword(password).catch(() => false))) {
      await setPassword(password, owner);
      passwordSet = true;
    }
  }

  return NextResponse.json({ ok: true, projects: (snapshot.projects || []).length, owner, passwordSet, docs });
}

export const GET = reset;
export const POST = reset;
