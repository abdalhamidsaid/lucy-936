'use client';

import type { Board } from '@/lib/types';
import { val } from '@/lib/types';

export type PlanetId = 'goals' | 'projects' | 'expenses' | 'memory' | 'files' | 'governance' | 'agents' | 'providers' | 'tools' | 'devices' | 'accounts';

export const PLANETS: Array<{ id: PlanetId; name: string; en: string; glyph: string }> = [
  { id: 'goals', name: 'الأهداف', en: 'goals', glyph: '✦' },
  { id: 'projects', name: 'المشاريع', en: 'projects', glyph: '◍' },
  { id: 'expenses', name: 'المصاريف', en: 'expenses', glyph: '◇' },
  { id: 'memory', name: 'الذاكرة', en: 'memory', glyph: '◌' },
  { id: 'files', name: 'الملفات', en: 'files', glyph: '▤' },
  { id: 'governance', name: 'الحُكم والملاحظات', en: 'governance', glyph: '◈' },
  { id: 'agents', name: 'الوكلاء', en: 'agents', glyph: '◎' },
  { id: 'providers', name: 'المزوّدين', en: 'providers', glyph: '◉' },
  { id: 'tools', name: 'الأدوات', en: 'tools', glyph: '⌘' },
  { id: 'accounts', name: 'الحسابات', en: 'accounts', glyph: '⚿' },
  { id: 'devices', name: 'الأجهزة', en: 'devices', glyph: '▢' },
];

const RADII = [34, 52, 70];

export function Orbits({ wired }: { wired: boolean[] }) {
  const dots = PLANETS.map((p, i) => {
    const r = RADII[i % 3];
    const a = (-90 + i * (360 / PLANETS.length)) * (Math.PI / 180);
    const x = 84 + Math.cos(a) * r;
    const y = 84 + Math.sin(a) * r;
    const on = wired[i];
    return { id: p.id, x, y, on };
  });
  return (
    <div className="orbits" aria-hidden="true">
      <svg width="168" height="168" viewBox="0 0 168 168">
        <defs>
          <radialGradient id="coreGrad" cx="34%" cy="30%" r="76%">
            <stop offset="0%" stopColor="#f6d6c1" />
            <stop offset="52%" stopColor="#dcae95" />
            <stop offset="100%" stopColor="#a97fc0" />
          </radialGradient>
        </defs>
        {RADII.map((r) => (
          <circle key={r} cx="84" cy="84" r={r} fill="none" stroke="rgba(226,196,210,0.13)" strokeWidth="1" />
        ))}
        <circle className="core-dot" cx="84" cy="84" r="13" fill="url(#coreGrad)" opacity="0.95" />
        <circle cx="84" cy="84" r="17" fill="none" stroke="rgba(220,174,149,0.35)" strokeWidth="1" />
        {dots.map((d) => (
          <circle
            key={d.id}
            cx={d.x}
            cy={d.y}
            r={d.on ? 4 : 3}
            fill={d.on ? '#dcae95' : 'rgba(226,196,210,0.22)'}
            stroke={d.on ? 'rgba(255,232,216,0.5)' : 'none'}
            strokeWidth="1"
          />
        ))}
      </svg>
    </div>
  );
}

export type CosmosStats = {
  open: number;
  blocked: number;
  onOwner: number;
  done: number;
  notesOpen: number;
  memPending: number;
  filesCount: number;
  staleCount: number;
  /** this month's spend and limit, so the rail and the cosmos tile can say it */
  spendMonth?: number | null;
  spendLimit?: number | null;
  spendPct?: number | null;
  /** how many goals stand open, and how many are waiting on him now */
  goalsCount?: number;
  goalsDue?: number;
  spendWarn?: 'ok' | 'warn' | 'high' | 'over' | null;
};

export function planetStat(id: PlanetId, board: Board, s: CosmosStats): { stat: string; wired: boolean } {
  switch (id) {
    case 'goals':
      return {
        stat: `${s.goalsCount ?? 0} هدف${s.goalsDue ? ` · ${s.goalsDue} مستني منك دلوقتي` : ''}`,
        wired: (s.goalsCount ?? 0) > 0,
      };
    case 'projects':
      return { stat: `${board.projects.length} مشروع · ${s.open} تاسك شغال`, wired: true };
    case 'expenses': {
      const total = s.spendMonth ?? 0;
      const pct = s.spendPct ?? null;
      const warn = s.spendWarn ?? null;
      const money = `${total.toLocaleString('en-US', { maximumFractionDigits: 0 })} ج.م الشهر ده`;
      const tail = warn === 'over' ? ' · عدّيت' : warn === 'high' ? ' · قربت أوي' : warn === 'warn' ? ' · قربت' : '';
      const stat =
        s.spendLimit === null || s.spendLimit === undefined
          ? `${money} · الحد مش متحدد`
          : `${money} · ${pct}% من الحد${tail}`;
      return { stat, wired: true };
    }
    case 'memory':
      return { stat: `${board.memories.length} ذكرى${s.memPending ? ` · ${s.memPending} تعديل مستني` : ''}`, wired: true };
    case 'files':
      return {
        stat: `${s.filesCount} ملف Drive${s.staleCount ? ` · ${s.staleCount} لستة قديمة` : ''}`,
        wired: s.filesCount > 0,
      };
    case 'governance':
      return { stat: `${s.notesOpen} ملاحظة مستنية · ${s.memPending} تصحيح`, wired: true };
    case 'agents':
      return { stat: board.agents?.lucy?.lastSeenAt ? 'لوسي ظهرت آخر مرة' : 'لسه مفيش نداء مسجل', wired: Boolean(board.agents?.lucy?.lastSeenAt) };
    case 'providers':
      return { stat: 'Vercel + Blob + Drive (عن طريق لوسي)', wired: true };
    case 'tools':
      return { stat: '10 endpoints حقيقية للوحة', wired: true };
    case 'devices':
      return { stat: 'مش موصولة لسه', wired: false };
    case 'accounts':
      return { stat: `${(board.accounts || []).length + 4} خدمة · لوجينات في الـvault`, wired: true };
  }
}

export function CosmosView({ board, stats, onOpen, owner }: { board: Board; stats: CosmosStats; onOpen: (id: PlanetId) => void; owner: string }) {
  const wired = PLANETS.map((p) => planetStat(p.id, board, stats).wired);
  const projects = board.projects || [];
  return (
    <>
      <section className="glass core-band">
        <div className="band-copy">
          <h2>الكوزموس — المركز لوسي</h2>
          <p>
            اللوحة دي شباك وكنترول: بتوريك اللي لوسي عارفاه واللي شغال عليه واللي مستني منك، وبتسجّل اللي بتقوله.
            التفكير والتنفيذ بيحصل عند لوسي برة اللوحة — التطبيق نفسه مش بيفكر ومش بيرد.
          </p>
          <div className="core-readout">
            <div className="kv"><b className="mono">{stats.open}</b><span>تاسك شغال</span></div>
            <div className="kv"><b className="mono">{stats.onOwner}</b><span>مستني {owner}</span></div>
            <div className="kv"><b className="mono">{stats.notesOpen}</b><span>ملاحظة مستنية</span></div>
            <div className="kv"><b className="mono">{stats.staleCount}</b><span>لستة ملفات قديمة</span></div>
          </div>
        </div>
        <Orbits wired={wired} />
      </section>

      <div className="planet-grid">
        {PLANETS.map((p, i) => {
          const info = planetStat(p.id, board, stats);
          return (
            <button key={p.id} className={`glass planet ${info.wired ? '' : 'closed'}`} onClick={() => onOpen(p.id)}>
              <span className="p-glyph">{p.glyph}</span>
              <span className="p-name">{p.name}</span>
              <span className="p-en mono">{p.en}</span>
              <span className="p-stat">{info.stat}</span>
              {!info.wired && <span className="p-flag">مش موصولة</span>}
            </button>
          );
        })}
      </div>
      <p className="hint" style={{ marginTop: 12 }}>
        {projects.length} مشروع على اللوحة. اضغط على أي كوكب تشوف اللي جواه. الكواكب اللي مش موصولة بتقول كده بدل ما تعرض
        نشاط مش حقيقي.
      </p>
    </>
  );
}

