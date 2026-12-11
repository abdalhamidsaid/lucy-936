'use client';

import { useMemo } from 'react';
import { val } from '@/lib/types';
import type { Board } from '@/lib/types';
import { BOARD_TZ } from '@/lib/board-config';

const DAY = 86_400_000;
const TZ = BOARD_TZ;

const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/**
 * The last 14 days, from timestamps the board really holds.
 *
 * Every field on the board carries `at` when it was written, so a task marked
 * «خلص» has a real completion time. Nothing on the board carries a creation
 * time, so there is no honest "added" series and this strip shows finished only.
 */
export default function Strip14({ board }: { board: Board }) {
  const data = useMemo(() => {
    const tasks = (board.projects || []).flatMap((p) => p.steps.flatMap((s) => s.tasks));
    const done = tasks.filter((t) => val(t.status) === 'done');
    const withAt = done.filter((t) => t.status.at);
    const without = done.length - withAt.length;
    const days: { key: string; label: string; n: number; today: boolean }[] = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getTime() - i * DAY);
      const key = dayKey(d);
      days.push({ key, label: new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit' }).format(d), n: 0, today: i === 0 });
    }
    const idx = new Map(days.map((d) => [d.key, d]));
    for (const t of withAt) {
      const k = dayKey(new Date(t.status.at as string));
      const row = idx.get(k);
      if (row) row.n += 1;
    }
    const total = days.reduce((a, d) => a + d.n, 0);
    const peak = days.reduce((a, d) => (d.n > a.n ? d : a), days[0]);
    const inWindow = withAt.filter((t) => {
      const k = dayKey(new Date(t.status.at as string));
      return idx.has(k);
    }).length;
    const older = withAt.length - inWindow;
    return { tasks: tasks.length, done: done.length, days, total, peak, without, older, max: Math.max(1, ...days.map((d) => d.n)) };
  }, [board]);

  const read = data.total === 0
    ? 'مفيش تاسك اتقفل في آخر 14 يوم.'
    : `أكتر يوم ${data.peak.label} — ${data.peak.n} ${data.peak.n === 1 ? 'تاسك' : 'تاسكات'} خلصوا فيه.`;

  return (
    <section className="glass strip14" aria-label="اللي خلص في آخر 14 يوم">
      <div className="s14-head">
        <h2>آخر 14 يوم <span className="mono">{data.total}</span> خلصوا</h2>
        <span className="s14-read">{read}</span>
      </div>
      <div className="s14-bars" role="img" aria-label={`${data.total} تاسك اتقفلوا في آخر 14 يوم`}>
        {data.days.map((d) => (
          <div key={d.key} className={`s14-col${d.today ? ' today' : ''}`} title={`${d.label} — ${d.n} خلصوا`}>
            <span className="s14-n mono">{d.n > 0 ? d.n : ''}</span>
            <span className="s14-bar" style={{ height: `${d.n === 0 ? 3 : Math.max(6, Math.round((d.n / data.max) * 100))}%` }} />
            <span className="s14-d mono">{d.label.slice(0, 2)}</span>
          </div>
        ))}
      </div>
      <p className="s14-note">
        من تواريخ حقيقية بس — مفيش تاريخ إنشاء على اللوحة، فمفيش عمود «اتضاف» بدل ما نخترع واحد
        {data.without > 0 ? ` (${data.without} من ${data.done} من غير وقت مسجل)` : ''}.
      </p>
    </section>
  );
}

