'use client';

/**
 * Goals, drawn from the goal store. Nothing here invents a number: a synced
 * goal shows the counts its source pushed with the time it was read, and a
 * goal only moves when a real check-in lands.
 */
import { useState } from 'react';
import type { Goal, GoalView, Priority } from '@/lib/goals';

const AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const KIND_LABEL: Record<string, string> = { number: 'رقم', cadence: 'بشكل متكرر', date: 'تاريخ' };
const CAD_LABEL: Record<string, string> = { daily: 'كل يوم', weekly: 'كل أسبوع', monthly: 'كل شهر' };

function dateText(iso?: string | null) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + AR_MONTH[m - 1] + ' ' + y;
}

function stampText(iso?: string | null) {
  if (!iso) return 'لسه مفيش';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'لسه مفيش';
  const d = new Date(t);
  return d.getDate() + ' ' + AR_MONTH[d.getMonth()] + '، ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function pctOf(v: GoalView) {
  return Math.round(Math.max(0, Math.min(1, v.pct)) * 100);
}

/** the one-line progress that rides on a project card */
export function GoalStrip({ g, v }: { g: Goal; v: GoalView }) {
  const pct = pctOf(v);
  return (
    <span className="tg-strip">
      <span className="tg-strip-top">
        <span className="tg-strip-label">{g.name}</span>
        <span className="tg-strip-num mono">
          {v.current.toLocaleString('en-US')}
          {v.target !== null ? ' / ' + v.target.toLocaleString('en-US') : ''} {g.unit || ''}
        </span>
      </span>
      <span className="tg-bar">
        <i style={{ width: pct + '%' }} />
      </span>
      <span className="tg-strip-foot">
        {v.state}
        {g.dueDate ? ' · لحد ' + dateText(g.dueDate) : ''}
        {v.stale ? ' · محتاج تحديث' : ''}
      </span>
    </span>
  );
}

/** one goal, as a card. Check-in is the only way it moves by hand. */
export function GoalTile({
  g,
  v,
  projectName,
  onCheckin,
  busy,
}: {
  g: Goal;
  v: GoalView;
  projectName?: string;
  onCheckin?: (goalId: string, value?: number) => void;
  busy?: boolean;
}) {
  const pct = pctOf(v);
  const [draft, setDraft] = useState('');
  const needsValue = g.kind === 'number' && (g.stages || []).length === 0;
  const kindLine =
    g.kind === 'cadence'
      ? CAD_LABEL[g.cadence || 'daily'] + (g.endDate ? ' · لحد ' + dateText(g.endDate) : '')
      : g.kind === 'date'
        ? (g.dueDate ? 'ميعاد ' + dateText(g.dueDate) : 'مفيش ميعاد')
        : (g.unit ? g.unit : 'رقم');
  return (
    <div className={'glass gl-tile' + (v.due ? ' due' : '')}>
      <div className="gl-top">
        <span className="gl-name">{g.name}</span>
        <span className={'gl-kind mono'}>{KIND_LABEL[g.kind] || g.kind}</span>
      </div>
      <div className="gl-meta">
        <span>{kindLine}</span>
        {projectName ? <span className="gl-proj">· {projectName}</span> : null}
      </div>

      {g.kind === 'number' && v.target === null ? (
        <div className="gl-num mono">
          {v.current.toLocaleString('en-US')} <span className="gl-of">{g.unit || ''}</span>
        </div>
      ) : null}

      {g.kind === 'number' && v.target !== null ? (
        <>
          <div className="gl-num mono">
            {v.current.toLocaleString('en-US')} <span className="gl-of">/ {v.target.toLocaleString('en-US')}</span>
          </div>
          <div className="tg-bar big"><i style={{ width: pct + '%' }} /></div>
        </>
      ) : null}

      <div className="gl-state">{v.state}</div>

      {g.kind === 'cadence' && v.streak > 1 ? <div className="gl-streak mono">streak {v.streak}</div> : null}

      {g.kind === 'number' && (g.stages || []).length > 0 ? (
        <div className="gl-stages">
          {(g.stages || []).map((s) => (
            <span className="gl-stage" key={s.key} title={s.basis || undefined}>
              <span className="gl-stage-l">{s.label}</span>
              <span className="mono gl-stage-n">{s.count.toLocaleString('en-US')}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="gl-foot">
        <span className="gl-src">
          {g.kind === 'number'
            ? 'المصدر: ' + (g.source || 'لسه مفيش') + ' · آخر قراءة ' + stampText(g.asOf)
            : v.lastCheckinAt
              ? 'آخر تسجيل ' + stampText(v.lastCheckinAt)
              : 'لسه مفيش تسجيل'}
          {v.stale ? ' · قديم' : ''}
        </span>
        {onCheckin && v.due && !(g.kind === 'number' && (g.stages || []).length > 0) ? (
          <span className="gl-check-wrap">
            {needsValue ? (
              <input
                className="gl-input mono"
                dir="ltr"
                inputMode="decimal"
                placeholder="0"
                value={draft}
                onChange={(e) => setDraft(e.target.value.replace(/[^0-9.]/g, ''))}
                aria-label={'قيمة تسجيل ' + g.name}
              />
            ) : null}
            <button
              className="btn-sm gl-check"
              disabled={busy || (needsValue && draft === '')}
              onClick={() => {
                onCheckin(g.id, needsValue ? Number(draft) : undefined);
                setDraft('');
              }}
            >
              {g.kind === 'cadence' ? 'اتعمل' : g.kind === 'date' ? 'خلص' : 'سجّل'}
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** the panel inside a project: every goal that belongs to it */
export default function GoalPanel({
  goals,
  views,
  onCheckin,
  busyId,
}: {
  goals: Goal[];
  views: Record<string, GoalView>;
  onCheckin?: (goalId: string, value?: number) => void;
  busyId?: string | null;
}) {
  if (!goals.length) return null;
  return (
    <div className="xp-card gl-panel">
      <div className="gl-panel-head">
        <span className="xp-card-label">أهداف المشروع</span>
        <span className="gl-panel-count mono">{goals.length}</span>
      </div>
      <div className="gl-grid">
        {goals.map((g) => (
          <GoalTile key={g.id} g={g} v={views[g.id]} onCheckin={onCheckin} busy={busyId === g.id} />
        ))}
      </div>
    </div>
  );
}

/** the dashboard section: personal goals and project goals, one place, due first */
export function GoalsSection({
  goals,
  views,
  projectName,
  onCheckin,
  busyId,
}: {
  goals: Goal[];
  views: Record<string, GoalView>;
  projectName: (id: string) => string;
  onCheckin?: (goalId: string, value?: number) => void;
  busyId?: string | null;
}) {
  const live = goals.filter((g) => views[g.id]);
  const due = live.filter((g) => views[g.id].due);
  const personal = live.filter((g) => !g.projectId);
  const project = live.filter((g) => g.projectId);
  const none = live.length === 0;
  return (
    <section className="gl-section">
      <div className="gl-sec-head">
        <h2>الأهداف</h2>
        <div className="rule" />
        <span className="gl-sec-count mono">{live.length}</span>
      </div>
      <p className="gl-sec-sub">
        أهدافك وأهداف المشاريع في مكان واحد. كل هدف بيتحرك بتسجيل حقيقي، مش بنسبة بتتكتب. اللي جاي من مصدر خارجي
        بيظهر بوقت آخر قراءة.
      </p>

      {none ? (
        <p className="hint">
          لسه مفيش أهداف مسجلة. تقدر تقولي «زوديلي هدف …» وأنا أسجله، وبيتحسب من تسجيلاتك مش من رقم بتكتبه.
        </p>
      ) : null}

      {due.length > 0 ? (
        <div className="gl-due">
          <span className="gl-due-label">مستني منك دلوقتي</span>
          <div className="gl-grid">
            {due.map((g) => (
              <GoalTile key={'d-' + g.id} g={g} v={views[g.id]} projectName={g.projectId ? projectName(g.projectId) : undefined} onCheckin={onCheckin} busy={busyId === g.id} />
            ))}
          </div>
        </div>
      ) : null}

      {personal.length > 0 ? (
        <div className="gl-group">
          <span className="gl-group-label">أهدافي</span>
          <div className="gl-grid">
            {personal.map((g) => (
              <GoalTile key={g.id} g={g} v={views[g.id]} onCheckin={onCheckin} busy={busyId === g.id} />
            ))}
          </div>
        </div>
      ) : null}

      {project.length > 0 ? (
        <div className="gl-group">
          <span className="gl-group-label">أهداف المشاريع</span>
          <div className="gl-grid">
            {project.map((g) => (
              <GoalTile key={g.id} g={g} v={views[g.id]} projectName={projectName(g.projectId!)} onCheckin={onCheckin} busy={busyId === g.id} />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** the fixed root goal: no number, no date. It sits above everything and stays. */
export function RootBand({ goals }: { goals: Goal[] }) {
  if (!goals.length) return null;
  return (
    <div className="root-band" role="note" aria-label="الهدف الأساسي">
      <span className="root-mark" aria-hidden="true">✦</span>
      <span className="root-lines">
        {goals.map((g) => (
          <span className="root-text" key={g.id}>{g.name}</span>
        ))}
      </span>
      {goals[0].tag ? <span className="root-tag mono">{goals[0].tag}</span> : null}
    </div>
  );
}

/** priorities: one-off things to close, checked off, not measured */
export function PrioritiesSection({
  items,
  onToggle,
  busyId,
}: {
  items: Priority[];
  onToggle?: (id: string, done: boolean) => void;
  busyId?: string | null;
}) {
  const [showDone, setShowDone] = useState(false);
  const open = items.filter((x) => !x.done);
  const done = items.filter((x) => x.done);
  return (
    <section className="gl-section pr-section">
      <div className="gl-sec-head">
        <h2>أولوياتي الحالية</h2>
        <div className="rule" />
        <span className="gl-sec-count mono">{open.length} مفتوحة</span>
      </div>
      <p className="gl-sec-sub">حاجات بتتقفل. مش أهداف ومش أرقام: تخلص وتشيل علامة، وخلاص.</p>
      {items.length === 0 ? <p className="hint">لسه مفيش أولويات مسجلة.</p> : null}
      <div className="pr-list">
        {open.map((x) => (
          <div className="pr-row" key={x.id}>
            <button
              className={'pr-box' + (busyId === x.id ? ' busy' : '')}
              aria-label={'اقفل ' + x.text}
              disabled={!onToggle || busyId === x.id}
              onClick={() => onToggle && onToggle(x.id, true)}
            />
            <span className="pr-text">{x.text}</span>
          </div>
        ))}
      </div>
      {done.length > 0 ? (
        <div className="pr-done-wrap">
          <button className="ghostbtn pr-done-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
            خلصوا <span className="mono">{done.length}</span> {showDone ? '▲' : '▼'}
          </button>
          {showDone ? (
            <div className="pr-list">
              {done.map((x) => (
                <div className="pr-row done" key={x.id}>
                  <button
                    className="pr-box on"
                    aria-label={'رجّع ' + x.text}
                    disabled={!onToggle || busyId === x.id}
                    onClick={() => onToggle && onToggle(x.id, false)}
                  >
                    ✓
                  </button>
                  <span className="pr-text">{x.text}</span>
                  {x.doneAt ? <span className="pr-at mono">{stampText(x.doneAt)}</span> : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

