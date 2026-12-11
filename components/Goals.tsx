'use client';

/**
 * The goals tab: everything about a goal, written from the board.
 * Adding, editing and deleting is his; the progress is never typed.
 */
import { useMemo, useState } from 'react';
import { PlanetHead } from './Planets';
import type { Board, Project } from '@/lib/types';
import type { Goal, GoalKind, GoalView, Cadence, Priority } from '@/lib/goals';

const AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const KIND_LABEL: Record<string, string> = { root: 'أساسي', number: 'رقم', cadence: 'متكرر', date: 'تاريخ' };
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

type Draft = { name: string; kind: GoalKind; unit: string; target: string; cadence: Cadence; dueDate: string; projectId: string; tag: string };
const emptyDraft = (): Draft => ({ name: '', kind: 'number', unit: '', target: '', cadence: 'daily', dueDate: '', projectId: '', tag: '' });
const draftOf = (g: Goal): Draft => ({
  name: g.name,
  kind: g.kind,
  unit: g.unit || '',
  target: g.target ? String(g.target) : '',
  cadence: g.cadence || 'daily',
  dueDate: g.dueDate || '',
  projectId: g.projectId || '',
  tag: g.tag || '',
});

export default function GoalsPlanet({
  board,
  goals,
  rootGoals,
  priorities,
  views,
  onChanged,
  onCheckin,
  onBack,
}: {
  board: Board;
  goals: Goal[];
  rootGoals: Goal[];
  priorities: Priority[];
  views: Record<string, GoalView>;
  onChanged: () => void;
  onCheckin: (id: string, value?: number) => void;
  onBack: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [newPriority, setNewPriority] = useState('');
  const [priEdit, setPriEdit] = useState<string | null>(null);
  const [priText, setPriText] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [rootDraft, setRootDraft] = useState<{ name: string; tag: string } | null>(null);

  const projects = useMemo(() => board.projects || [], [board]);
  const root = rootGoals[0] || null;
  const openPri = priorities.filter((x) => !x.done);
  const donePri = priorities.filter((x) => x.done);

  async function send(body: any) {
    setBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/goals/manage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'مش اتحفظ');
      onChanged();
      return true;
    } catch (e: any) {
      setErr(String(e?.message || e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveGoal() {
    if (!draft.name.trim()) {
      setErr('الهدف محتاج اسم');
      return;
    }
    const payload: any = {
      action: 'goal',
      op: editing && editing !== 'new' ? 'update' : 'add',
      id: editing && editing !== 'new' ? editing : undefined,
      name: draft.name.trim(),
      kind: draft.kind,
      unit: draft.unit,
      target: draft.target,
      cadence: draft.cadence,
      dueDate: draft.dueDate || undefined,
      projectId: draft.projectId || null,
      tag: draft.tag,
    };
    const ok = await send(payload);
    if (ok) {
      setEditing(null);
      setDraft(emptyDraft());
    }
  }

  function formCard(title: string) {
    return (
      <div className="glass gl-form">
        <div className="gl-form-head">
          <span className="gl-form-title">{title}</span>
          <button className="ghostbtn" onClick={() => { setEditing(null); setDraft(emptyDraft()); }}>إلغاء</button>
        </div>
        <div className="gl-fields">
          <label className="gl-field gl-field-wide">
            <span>الاسم</span>
            <input dir="auto" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="اكتب اسم الهدف" />
          </label>
          <label className="gl-field">
            <span>النوع</span>
            <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as GoalKind })}>
              <option value="number">رقم أوصل له</option>
              <option value="cadence">حاجة متكررة</option>
              <option value="date">تاريخ</option>
              <option value="root">هدف أساسي ثابت</option>
            </select>
          </label>
          <label className="gl-field">
            <span>المشروع</span>
            <select value={draft.projectId} onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}>
              <option value="">شخصي (من غير مشروع)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{String((p.name as any)?.v ?? p.name)}</option>
              ))}
            </select>
          </label>
          {draft.kind === 'number' ? (
            <>
              <label className="gl-field">
                <span>الهدف الرقم</span>
                <input dir="ltr" inputMode="numeric" value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="6" />
              </label>
              <label className="gl-field">
                <span>الوحدة</span>
                <input dir="auto" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} placeholder="عميل، كيلو، فيديو" />
              </label>
            </>
          ) : null}
          {draft.kind === 'cadence' ? (
            <>
              <label className="gl-field">
                <span>كل قد إيه</span>
                <select value={draft.cadence} onChange={(e) => setDraft({ ...draft, cadence: e.target.value as Cadence })}>
                  <option value="daily">كل يوم</option>
                  <option value="weekly">كل أسبوع</option>
                  <option value="monthly">كل شهر</option>
                </select>
              </label>
              <label className="gl-field">
                <span>لحد تاريخ (اختياري)</span>
                <input dir="ltr" type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
              </label>
            </>
          ) : null}
          {draft.kind === 'date' ? (
            <label className="gl-field">
              <span>الميعاد</span>
              <input dir="ltr" type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
            </label>
          ) : null}
          {draft.kind === 'root' ? (
            <label className="gl-field">
              <span>التاج</span>
              <input dir="auto" value={draft.tag} onChange={(e) => setDraft({ ...draft, tag: e.target.value })} placeholder="ثابت" />
            </label>
          ) : null}
        </div>
        <div className="gl-form-foot">
          <button className="btn-sm primary" disabled={busy} onClick={saveGoal}>{editing && editing !== 'new' ? 'حفظ التعديل' : 'ضيف الهدف'}</button>
          {err ? <span className="gl-err">{err}</span> : null}
        </div>
      </div>
    );
  }

  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  function goalCard(g: Goal) {
    const v = views[g.id];
    const pct = v ? Math.round(Math.max(0, Math.min(1, v.pct)) * 100) : 0;
    const project = g.projectId ? projects.find((p) => p.id === g.projectId) : null;
    const staged = g.kind === 'number' && (g.stages || []).length > 0;
    return (
      <div className={'glass gl-tile' + (v?.due ? ' due' : '')} key={g.id}>
        <div className="gl-top">
          <span className="gl-name">{g.name}</span>
          <span className="gl-kind mono">{KIND_LABEL[g.kind] || g.kind}</span>
        </div>
        <div className="gl-meta">
          <span>
            {g.kind === 'cadence' ? CAD_LABEL[g.cadence || 'daily'] + (g.endDate ? ' · لحد ' + dateText(g.endDate) : '')
              : g.kind === 'date' ? (g.dueDate ? 'ميعاد ' + dateText(g.dueDate) : 'مفيش ميعاد')
              : (g.unit || 'رقم')}
          </span>
          {project ? <span className="gl-proj">· {String((project.name as any)?.v ?? project.name)}</span> : <span className="gl-proj">· شخصي</span>}
        </div>
        {g.kind === 'number' && v ? (
          <>
            <div className="gl-num mono">
              {v.current.toLocaleString('en-US')}
              {v.target !== null ? <span className="gl-of"> / {v.target.toLocaleString('en-US')}</span> : null} <span className="gl-of">{g.unit || ''}</span>
            </div>
            {v.target !== null ? <div className="tg-bar big"><i style={{ width: pct + '%' }} /></div> : null}
          </>
        ) : null}
        {v ? <div className="gl-state">{v.state}</div> : null}
        {staged ? (
          <div className="gl-stages">
            {(g.stages || []).map((s) => (
              <span className="gl-stage" key={s.key} title={s.basis || undefined}>
                <span className="gl-stage-l">{s.label}</span>
                <span className="mono gl-stage-n">{s.count.toLocaleString('en-US')}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div className="gl-src">
          {g.kind === 'number' ? 'المصدر: ' + (g.source || 'لسه مفيش') + ' · آخر قراءة ' + stampText(g.asOf) : v?.lastCheckinAt ? 'آخر تسجيل ' + stampText(v.lastCheckinAt) : 'لسه مفيش تسجيل'}
          {v?.stale ? ' · قديم' : ''}
        </div>
        <div className="gl-actions">
          {v?.due && !staged ? (
            <button className="btn-sm" disabled={busy} onClick={() => onCheckin(g.id)}>
              {g.kind === 'cadence' ? 'اتعمل' : g.kind === 'date' ? 'خلص' : 'سجّل'}
            </button>
          ) : null}
          <button className="btn-sm" onClick={() => { setEditing(g.id); setDraft(draftOf(g)); setErr(''); }}>تعديل</button>
          {confirmDel === g.id ? (
            <>
              <button className="btn-sm danger" disabled={busy} onClick={async () => { const ok = await send({ action: 'goal', op: 'delete', id: g.id }); if (ok) setConfirmDel(null); }}>متأكد؟ امسح</button>
              <button className="btn-sm" onClick={() => setConfirmDel(null)}>إلغاء</button>
            </>
          ) : (
            <button className="btn-sm" onClick={() => setConfirmDel(g.id)}>مسح</button>
          )}
        </div>
        {editing === g.id ? formCard('تعديل: ' + g.name) : null}
      </div>
    );
  }

  const rootForm = rootDraft ?? (root ? { name: root.name, tag: root.tag || '' } : { name: '', tag: '' });

  return (
    <>
      <PlanetHead
        title="الأهداف"
        en="goals"
        sub="كل هدف هنا من عندك: تضيفه وتعدّله وتمسحه. التقدم بيتحرك بتسجيل حقيقي أو بعدّاد مسحوب من مصدر، مش بنسبة بتتكتب."
        onBack={onBack}
      />

      {err && !editing ? <div className="banner">{err}</div> : null}

      <section className="gl-section">
        <div className="gl-sec-head">
          <h2>الهدف الأساسي</h2>
          <div className="rule" />
        </div>
        {root ? (
          <div className="glass gl-root-edit">
            <label className="gl-field gl-field-wide">
              <span>النص</span>
              <input dir="auto" value={rootForm.name} onChange={(e) => setRootDraft({ ...rootForm, name: e.target.value })} />
            </label>
            <label className="gl-field">
              <span>التاج</span>
              <input dir="auto" value={rootForm.tag} onChange={(e) => setRootDraft({ ...rootForm, tag: e.target.value })} placeholder="ثابت" />
            </label>
            <div className="gl-form-foot">
              <button
                className="btn-sm primary"
                disabled={busy}
                onClick={async () => {
                  const ok = await send({ action: 'goal', op: 'update', id: root.id, name: rootForm.name, tag: rootForm.tag });
                  if (ok) setRootDraft(null);
                }}
              >
                حفظ
              </button>
              {confirmDel === root.id ? (
                <>
                  <button className="btn-sm danger" disabled={busy} onClick={async () => { const ok = await send({ action: 'goal', op: 'delete', id: root.id }); if (ok) setConfirmDel(null); }}>متأكد؟ امسح</button>
                  <button className="btn-sm" onClick={() => setConfirmDel(null)}>إلغاء</button>
                </>
              ) : (
                <button className="btn-sm" onClick={() => setConfirmDel(root.id)}>مسح</button>
              )}
            </div>
          </div>
        ) : editing === 'new-root' ? (
          <div className="glass gl-form">
            <div className="gl-form-head">
              <span className="gl-form-title">هدف أساسي جديد</span>
              <button className="ghostbtn" onClick={() => setEditing(null)}>إلغاء</button>
            </div>
            <div className="gl-fields">
              <label className="gl-field gl-field-wide">
                <span>النص</span>
                <input dir="auto" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label className="gl-field">
                <span>التاج</span>
                <input dir="auto" value={draft.tag} onChange={(e) => setDraft({ ...draft, tag: e.target.value })} placeholder="ثابت" />
              </label>
            </div>
            <div className="gl-form-foot">
              <button className="btn-sm primary" disabled={busy} onClick={async () => {
                if (!draft.name.trim()) { setErr('اكتب نص الهدف'); return; }
                const ok = await send({ action: 'goal', op: 'add', kind: 'root', name: draft.name.trim(), tag: draft.tag });
                if (ok) { setEditing(null); setDraft(emptyDraft()); }
              }}>ضيف</button>
              {err ? <span className="gl-err">{err}</span> : null}
            </div>
          </div>
        ) : (
          <p className="hint">
            لسه مفيش هدف أساسي.{' '}
            <button className="btn-sm" onClick={() => { setEditing('new-root'); setDraft({ ...emptyDraft(), kind: 'root' }); }}>ضيف واحد</button>
          </p>
        )}
      </section>

      <section className="gl-section">
        <div className="gl-sec-head">
          <h2>أولوياتي الحالية</h2>
          <div className="rule" />
          <span className="gl-sec-count mono">{openPri.length} مفتوحة</span>
        </div>
        <p className="gl-sec-sub">حاجات بتتقفل. مش أهداف ومش أرقام.</p>
        <div className="pr-list">
          {openPri.map((x) => (
            <div className="pr-row" key={x.id}>
              <button className="pr-box" aria-label={'اقفل ' + x.text} disabled={busy} onClick={() => send({ action: 'priority', op: 'toggle', id: x.id, done: true })} />
              {priEdit === x.id ? (
                <>
                  <input className="gl-input pr-input" dir="auto" value={priText} onChange={(e) => setPriText(e.target.value)} />
                  <button className="btn-sm" disabled={busy} onClick={async () => { const ok = await send({ action: 'priority', op: 'update', id: x.id, text: priText }); if (ok) setPriEdit(null); }}>حفظ</button>
                  <button className="btn-sm" onClick={() => setPriEdit(null)}>إلغاء</button>
                </>
              ) : (
                <>
                  <span className="pr-text">{x.text}</span>
                  <span className="pr-actions">
                    <button className="btn-sm" onClick={() => { setPriEdit(x.id); setPriText(x.text); }}>تعديل</button>
                    <button className="btn-sm" disabled={busy} onClick={() => send({ action: 'priority', op: 'delete', id: x.id })}>مسح</button>
                  </span>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="pr-add">
          <input className="gl-input pr-input" dir="auto" placeholder="أولوية جديدة" value={newPriority} onChange={(e) => setNewPriority(e.target.value)} />
          <button className="btn-sm primary" disabled={busy || !newPriority.trim()} onClick={async () => {
            const ok = await send({ action: 'priority', op: 'add', text: newPriority });
            if (ok) setNewPriority('');
          }}>ضيف</button>
        </div>
        {donePri.length > 0 ? (
          <div className="pr-done-wrap">
            <button className="ghostbtn pr-done-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
              خلصوا <span className="mono">{donePri.length}</span> {showDone ? '▲' : '▼'}
            </button>
            {showDone ? (
              <div className="pr-list">
                {donePri.map((x) => (
                  <div className="pr-row done" key={x.id}>
                    <button className="pr-box on" aria-label={'رجّع ' + x.text} disabled={busy} onClick={() => send({ action: 'priority', op: 'toggle', id: x.id, done: false })}>✓</button>
                    <span className="pr-text">{x.text}</span>
                    {x.doneAt ? <span className="pr-at mono">{stampText(x.doneAt)}</span> : null}
                    <button className="btn-sm" disabled={busy} onClick={() => send({ action: 'priority', op: 'delete', id: x.id })}>مسح</button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="gl-section">
        <div className="gl-sec-head">
          <h2>الأهداف</h2>
          <div className="rule" />
          <span className="gl-sec-count mono">{goals.length}</span>
          <button className="btn-sm primary" onClick={() => { setEditing('new'); setDraft(emptyDraft()); setErr(''); }}>+ هدف</button>
        </div>
        {editing === 'new' ? formCard('هدف جديد') : null}
        {goals.length === 0 && editing !== 'new' ? <p className="hint">لسه مفيش أهداف. اضغط «+ هدف».</p> : null}
        <div className="gl-grid">
          {goals.map((g) => goalCard(g))}
        </div>
      </section>
    </>
  );
}

