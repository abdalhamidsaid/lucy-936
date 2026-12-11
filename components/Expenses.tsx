'use client';

import { useMemo, useState } from 'react';
import { GOLD_TONE, VIOLET_TONE } from '@/lib/colors';
import {
  type Ledger,
  type Expense,
  type Income,
  type AccountView,
  monthSummary,
  rangeReport,
  accountsSummary,
  goalProgress,
  todayCairo,
  monthOf,
  addDays,
  warnLevel,
} from '@/lib/ledger-core';

const egp = (n: number | null | undefined, dash = '—') =>
  n === null || n === undefined || !Number.isFinite(n)
    ? dash
    : `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;

const pctText = (n: number | null) => (n === null ? '—' : `${n}%`);

const WARN_LABEL: Record<string, string> = {
  ok: 'في الحد',
  warn: 'وصلت 70%',
  high: 'وصلت 90%',
  over: 'عدّيت الحد',
};

const SOURCE_LABEL: Record<string, string> = {
  manual: 'بإيدك',
  chat: 'من الشات',
  receipt: 'صورة فاتورة',
  recurring: 'بند شهري',
};

const KIND_LABEL: Record<string, string> = {
  cash: 'كاش',
  bank: 'بنك',
  wallet: 'محفظة',
  card: 'كريدت كارد',
};

function dayLabel(d: string) {
  const [, m, day] = d.split('-');
  return `${Number(day)}/${Number(m)}`;
}

export default function ExpensesPlanet({ ledger, onChanged }: { ledger: Ledger; onChanged: () => void }) {
  const [tab, setTab] = useState<'month' | 'income' | 'accounts' | 'reports' | 'limits'>('month');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const today = todayCairo();
  const month = monthOf(today);
  const summary = useMemo(() => monthSummary(ledger, month), [ledger, month]);
  const accs = useMemo(() => accountsSummary(ledger), [ledger]);
  // categories and income sources are rows the user creates, so nothing is pre-picked
  const catDefault = ledger.categories[0]?.id || '';
  const srcDefault = ledger.incomeSources[0]?.id || '';

  const [draft, setDraft] = useState({ amount: '', category: '', note: '', merchant: '', date: today, account: '' });
  const [incDraft, setIncDraft] = useState({ amount: '', source: '', note: '', date: today, account: '' });
  const [newSource, setNewSource] = useState('');
  const [newAcc, setNewAcc] = useState({
    name: '',
    kind: 'bank' as AccountView['kind'],
    balance: '',
    limit: '',
    dueDate: '',
  });
  const [balDraft, setBalDraft] = useState<Record<string, string>>({});
  const [editAcc, setEditAcc] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'range'>('month');
  const [range, setRange] = useState({ from: addDays(today, -6), to: today });
  const [limitDraft, setLimitDraft] = useState(summary.limit === null ? '' : String(summary.limit));
  const [catLimit, setCatLimit] = useState<Record<string, string>>({});
  const [newGoal, setNewGoal] = useState({ name: '', target: '' });
  const [contribute, setContribute] = useState<Record<string, string>>({});
  const [recEdit, setRecEdit] = useState<string | null>(null);
  const [recDraft, setRecDraft] = useState({ name: '', amount: '', variable: false, category: '', day: '1' });
  const [newRec, setNewRec] = useState({ name: '', amount: '', variable: false, category: '', day: '1' });
  const [billDraft, setBillDraft] = useState<Record<string, string>>({});
  const [newCat, setNewCat] = useState('');

  async function send(body: any) {
    setBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'مش اتحفظ');
      onChanged();
      return j;
    } catch (e: any) {
      setErr(String(e?.message || e));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function addCategory() {
    if (!newCat.trim()) return;
    const ok = await send({ action: 'category', op: 'add', name: newCat.trim() });
    if (ok) setNewCat('');
  }

  async function addExpense() {
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setErr('اكتب مبلغ أكبر من صفر');
      return;
    }
    const ok = await send({
      action: 'add',
      amount,
      category: draft.category || catDefault,
      note: draft.note,
      merchant: draft.merchant,
      date: draft.date || today,
      account: draft.account || undefined,
      source: 'manual',
    });
    if (ok) setDraft({ amount: '', category: draft.category, note: '', merchant: '', date: today, account: draft.account });
  }

  async function addIncome() {
    const amount = Number(incDraft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setErr('اكتب مبلغ أكبر من صفر');
      return;
    }
    const ok = await send({
      action: 'income-add',
      amount,
      source: incDraft.source || srcDefault,
      note: incDraft.note,
      date: incDraft.date || today,
      account: incDraft.account || undefined,
    });
    if (ok) setIncDraft({ amount: '', source: incDraft.source, note: '', date: today, account: incDraft.account });
  }

  const report = useMemo(() => {
    if (period === 'day') return rangeReport(ledger, today, today);
    if (period === 'week') return rangeReport(ledger, addDays(today, -6), today);
    if (period === 'month') {
      const { start, end } = monthSummary(ledger, month);
      return rangeReport(ledger, start, end > today ? today : end);
    }
    return rangeReport(ledger, range.from, range.to);
  }, [ledger, period, range, today, month]);

  const maxDay = Math.max(1, ...report.byDay.map((d) => d.total));
  const activeDays = report.byDay.filter((d) => d.total > 0);
  // one or two days of data do not need a tall empty chart
  const compactChart = activeDays.length <= 2;
  const monthExpenses = (ledger.expenses || [])
    .filter((e) => e.date >= summary.start && e.date <= summary.end)
    .slice()
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  const monthIncomes = (ledger.incomes || [])
    .filter((e) => e.date >= summary.start && e.date <= summary.end)
    .slice()
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));

  const warn = summary.warn;
  const warnChip = warn === 'over' || warn === 'high' ? 'chip red' : warn === 'warn' ? 'chip amber' : 'chip green';

  return (
    <div className="xp-panel">
      <div className="xp-cards">
        <div className="xp-card xp-card-head">
          <span className="xp-card-label">صرفت الشهر ده</span>
          <b className="xp-card-value mono" dir="ltr">{egp(summary.total)}</b>
          <span className="xp-card-sub">
            {summary.count === 0
              ? 'مفيش مصاريف مدفوعة مسجلة الشهر ده'
              : `${summary.count} بند مدفوع · منهم ${summary.manualCount} بإيدك`}
          </span>
        </div>
        <div className="xp-card">
          <span className="xp-card-label">لسه مستحق</span>
          <b className="xp-card-value mono xp-duev" dir="ltr">{summary.dueCount === 0 ? '—' : egp(summary.dueTotal)}</b>
          <span className="xp-card-sub">
            {summary.dueCount === 0
              ? ledger.recurring.length === 0
                ? 'مفيش بنود شهرية'
                : 'كله مدفوع الشهر ده'
              : `${summary.dueCount} بند${summary.dueUnknown > 0 ? ` · ${summary.dueUnknown} من غير مبلغ` : ''}${summary.dueOverdue > 0 ? ` · ${summary.dueOverdue} فات معاده` : ''}`}
          </span>
        </div>
        <div className="xp-card">
          <span className="xp-card-label">دخل الشهر ده</span>
          <b className="xp-card-value mono" dir="ltr">{egp(summary.income)}</b>
          <span className="xp-card-sub">{summary.incomeCount === 0 ? 'مفيش دخل مسجل' : `${summary.incomeCount} دخل مسجل`}</span>
        </div>
        <div className="xp-card">
          <span className="xp-card-label">الفرق (دخل − صرف)</span>
          <b className={`xp-card-value mono ${summary.gap < 0 ? 'xp-neg' : 'xp-pos'}`} dir="ltr">
            {summary.incomeCount === 0 && summary.total === 0 ? '—' : egp(summary.gap)}
          </b>
          <span className="xp-card-sub">
            {summary.incomeCount === 0
              ? 'لسه مفيش دخل مسجل'
              : summary.gap < 0
                ? 'الشهر بيصرف أكتر مما بيجيب'
                : 'الشهر لسه موجب'}
          </span>
        </div>
        <div className="xp-card">
          <span className="xp-card-label">فاضل من الحد</span>
          {summary.limit === null ? (
            <>
              <b className="xp-card-value xp-unset">مش متحدد</b>
              <button className="xp-link" onClick={() => setTab('limits')}>حدده من هنا</button>
            </>
          ) : (
            <>
              <b className="xp-card-value mono" dir="ltr">{egp(summary.remaining)}</b>
              <span className="xp-card-sub">
                من {egp(summary.limit)} · {pctText(summary.pct)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="xp-chips">
        <span className="xp-muted">
          أكبر فئة:{' '}
          {summary.largest.length === 0 ? (
            'لسه مفيش صرف'
          ) : (
            <>
              <b>{summary.largest[0].name}</b> <span className="mono" dir="ltr">{egp(summary.largest[0].total)}</span>
            </>
          )}
        </span>
        <span className="xp-muted">
          في البنوك والمحافظ: <span className="mono" dir="ltr">{egp(accs.cash)}</span> · على الكروت:{' '}
          <span className="mono" dir="ltr">{egp(accs.cardsOwed)}</span>
        </span>
        {warn && warn !== 'ok' && (
          <span className={warnChip}>
            <b className="mono">{pctText(summary.pct)}</b> {WARN_LABEL[warn]}
          </span>
        )}
      </div>

      <div className="viewswitch xp-tabs" role="tablist" aria-label="أقسام المصاريف">
        {([
          ['month', 'الشهر'],
          ['income', 'الدخل'],
          ['accounts', 'الحسابات'],
          ['reports', 'التقارير'],
          ['limits', 'الحدود'],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`vsbtn ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {err && <p className="xp-err">{err}</p>}

      {tab === 'month' && (
        <>
          {ledger.categories.length === 0 ? (
            <div className="glass xp-add">
              <b className="xp-emptytitle">أول حاجة: ضيف فئة</b>
              <p className="xp-note">المصاريف بتتقسم على فئات، والفئات بتاعتك انت. مفيش فئات جاهزة هنا.</p>
              <div className="xp-add-row">
                <input
                  className="g-input"
                  placeholder="اسم الفئة (مثلاً سكن أو مواصلات)"
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value)}
                />
                <button className="addbtn xp-submit" disabled={busy || !newCat.trim()} onClick={addCategory}>
                  + ضيف فئة
                </button>
              </div>
            </div>
          ) : (
            <div className="glass xp-add">
              <div className="xp-add-title">سجّل مصروف مدفوع</div>
              <div className="xp-fields">
                <label className="xp-field">
                  <span className="xp-label">المبلغ</span>
                  <span className="xp-amountbox">
                    <input
                      className="xp-input"
                      inputMode="decimal"
                      placeholder="0"
                      dir="ltr"
                      value={draft.amount}
                      onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                    />
                    <span className="xp-cur">ج.م</span>
                  </span>
                </label>
                <label className="xp-field">
                  <span className="xp-label">الفئة</span>
                  <select className="xp-input" value={draft.category || catDefault} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                    {ledger.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label className="xp-field">
                  <span className="xp-label">التاريخ</span>
                  <input className="xp-input" type="date" dir="ltr" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
                </label>
                <label className="xp-field">
                  <span className="xp-label">ملاحظة</span>
                  <input className="xp-input" placeholder="مثلاً عشاء أو بنزين" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
                </label>
                <label className="xp-field">
                  <span className="xp-label">التاجر أو المصدر</span>
                  <input className="xp-input" placeholder="اسم المكان" value={draft.merchant} onChange={(e) => setDraft({ ...draft, merchant: e.target.value })} />
                </label>
                <label className="xp-field">
                  <span className="xp-label">الحساب</span>
                  <select className="xp-input" value={draft.account} onChange={(e) => setDraft({ ...draft, account: e.target.value })}>
                    <option value="">بدون حساب</option>
                    {ledger.accounts.map((a2) => (
                      <option key={a2.id} value={a2.id}>{a2.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="xp-actions">
                <button className="addbtn xp-submit" disabled={busy} onClick={addExpense}>+ سجّل مصروف مدفوع</button>
              </div>
            </div>
          )}

          <div className="xp-due">
            <div className="xp-due-head">
              <span>مستحق الشهر ده — مش مدفوع</span>
              <span className="mono xp-muted">
                {summary.dueCount === 0
                  ? 'مفيش'
                  : `${summary.dueCount} بند${summary.dueUnknown > 0 ? ` · ${summary.dueUnknown} من غير مبلغ` : ''}`}
              </span>
            </div>
            {summary.dueOpen.length === 0 ? (
              <div className="xp-due-empty">
                {ledger.recurring.length === 0
                  ? 'مفيش بنود شهرية لسه. ضيف أول بند تحت (إيجار، كهربا، أي حاجة بتتكرر كل شهر).'
                  : 'مفيش حاجة مستحقة الشهر ده — كل البنود مدفوعة.'}
              </div>
            ) : (
              summary.dueOpen.map((d) => (
                <div key={d.key} className={`xp-due-row${d.overdue ? ' over' : ''}`}>
                  <span className="xp-due-name">
                    {d.name}
                    <span className="xp-due-meta">
                      {d.categoryName}
                      {d.day ? ` · يوم ${d.day}` : ' · اليوم مش محدد'}
                      {d.variable ? ' · المبلغ بيتغير' : ''}
                      {d.overdue ? ' · فات معاده' : ''}
                    </span>
                  </span>
                  <span className="xp-due-amt mono" dir="ltr">
                    {d.amount === null ? (
                      <em className="xp-unset-amt">{d.variable ? 'مبلغ الفاتورة' : 'مش متحدد'}</em>
                    ) : (
                      <>{d.approx ? '≈ ' : ''}{egp(d.amount)}</>
                    )}
                  </span>
                  <span className="xp-due-acts">
                    {d.amount === null ? (
                      <>
                        <input
                          className="g-input xp-mini"
                          inputMode="decimal"
                          dir="ltr"
                          placeholder="مبلغ الفاتورة"
                          value={billDraft[d.key] ?? ''}
                          onChange={(e) => setBillDraft({ ...billDraft, [d.key]: e.target.value })}
                        />
                        <button
                          className="btn-sm primary"
                          disabled={busy || !(Number(billDraft[d.key]) > 0)}
                          onClick={async () => {
                            const ok = await send({ action: 'due-paid', id: d.recurringId, amount: Number(billDraft[d.key]) });
                            if (ok) setBillDraft((b) => { const n = { ...b }; delete n[d.key]; return n; });
                          }}
                        >
                          دفعت
                        </button>
                      </>
                    ) : (
                      <button className="btn-sm primary" disabled={busy} onClick={() => send({ action: 'due-paid', id: d.recurringId })}>
                        دفعت
                      </button>
                    )}
                  </span>
                </div>
              ))
            )}
            {summary.duePaid.length > 0 && (
              <div className="xp-due-paid">
                <span className="xp-muted">اتدفع:</span>
                {summary.duePaid.map((d) => (
                  <span key={d.key} className="xp-due-paiditem">
                    {d.name} <span className="mono" dir="ltr">{egp(d.amount)}</span>
                    <button className="xp-link" disabled={busy} onClick={() => send({ action: 'due-unpay', id: d.recurringId })}>
                      رجّع
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="xp-fixed">
            <div className="xp-fixed-head">
              <span>بنود شهرية — انت اللي بتضيفها وتعدّلها</span>
              <span className="mono xp-muted">{ledger.recurring.length} بند</span>
            </div>
            {ledger.recurring.length === 0 && (
              <div className="xp-due-empty">
                مفيش بنود لسه. أي بند تكتبه هنا بيظهر مستحق كل شهر، وبيتحسب في المصاريف أول ما تقول «دفعت».
              </div>
            )}
            {ledger.recurring.map((r) => {
              const cat = ledger.categories.find((c) => c.id === r.category);
              const due = summary.dueItems.find((d) => d.recurringId === r.id);
              return (
                <div key={r.id} className="xp-fixed-row">
                  <span className="xp-fixed-name">
                    {r.name}
                    <span className="xp-fixed-cat">
                      {cat?.name || r.category} · {r.day ? `يوم ${r.day}` : 'اليوم مش محدد'}
                      {r.variable ? ' · مبلغ متغيّر' : ''}
                      {due?.paid ? ' · مدفوع الشهر ده' : ''}
                    </span>
                  </span>
                  <span className="xp-fixed-amt mono" dir="ltr">
                    {r.variable ? (
                      <em className="xp-unset-amt">بيتغير</em>
                    ) : r.amount === null ? (
                      <em className="xp-unset-amt">مش متحدد</em>
                    ) : (
                      <>{r.approx ? '≈ ' : ''}{egp(r.amount)}</>
                    )}
                  </span>
                  <span className="xp-fixed-acts">
                    <button
                      className="btn-sm"
                      onClick={() => {
                        setRecEdit(recEdit === r.id ? null : r.id);
                        setRecDraft({
                          name: r.name,
                          amount: r.amount === null ? '' : String(r.amount),
                          variable: Boolean(r.variable),
                          category: r.category,
                          day: r.day ? String(r.day) : '0',
                        });
                      }}
                    >
                      {recEdit === r.id ? 'اقفل' : 'تعديل'}
                    </button>
                    <button
                      className="btn-sm danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`تشيل البند «${r.name}»؟ اللي اتدفع في شهور فاتت بيفضل زي ما هو.`)) {
                          send({ action: 'recurring', op: 'delete', id: r.id });
                        }
                      }}
                    >
                      حذف
                    </button>
                  </span>
                </div>
              );
            })}
            {ledger.recurring
              .filter((r) => r.id === recEdit)
              .map((r) => (
                <div key={'edit-' + r.id} className="xp-rec-edit">
                  <div className="xp-add-row">
                    <input className="g-input" placeholder="الاسم" value={recDraft.name} onChange={(e) => setRecDraft({ ...recDraft, name: e.target.value })} />
                    {!recDraft.variable && (
                      <input
                        className="g-input xp-mini"
                        inputMode="decimal"
                        dir="ltr"
                        placeholder="المبلغ"
                        value={recDraft.amount}
                        onChange={(e) => setRecDraft({ ...recDraft, amount: e.target.value })}
                      />
                    )}
                    <select className="g-input" value={recDraft.category} onChange={(e) => setRecDraft({ ...recDraft, category: e.target.value })}>
                      {ledger.categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                    <select className="g-input xp-day" value={recDraft.day} onChange={(e) => setRecDraft({ ...recDraft, day: e.target.value })}>
                      <option value="0">اليوم مش محدد</option>
                      {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={String(d)}>يوم {d}</option>
                      ))}
                    </select>
                  </div>
                  <div className="xp-add-row">
                    <label className="xp-check">
                      <input
                        type="checkbox"
                        checked={recDraft.variable}
                        onChange={(e) => setRecDraft({ ...recDraft, variable: e.target.checked })}
                      />
                      <span>المبلغ بيتغير كل شهر (مياه، كهربا، خدمات)</span>
                    </label>
                    <button
                      className="btn-sm primary"
                      disabled={busy || !recDraft.name.trim()}
                      onClick={async () => {
                        const ok = await send({
                          action: 'recurring',
                          op: 'update',
                          id: r.id,
                          name: recDraft.name,
                          variable: recDraft.variable,
                          amount: recDraft.variable ? null : recDraft.amount === '' ? null : Number(recDraft.amount),
                          category: recDraft.category,
                          day: Number(recDraft.day) || null,
                        });
                        if (ok) setRecEdit(null);
                      }}
                    >
                      احفظ
                    </button>
                  </div>
                </div>
              ))}
            <div className="xp-add-title">ضيف بند شهري</div>
            <div className="xp-fields">
              <label className="xp-field">
                <span className="xp-label">اسم البند</span>
                <input className="xp-input" placeholder="مثلاً إيجار أو اشتراك" value={newRec.name} onChange={(e) => setNewRec({ ...newRec, name: e.target.value })} />
              </label>
              {!newRec.variable && (
                <label className="xp-field">
                  <span className="xp-label">المبلغ</span>
                  <span className="xp-amountbox">
                    <input
                      className="xp-input"
                      inputMode="decimal"
                      placeholder="0"
                      dir="ltr"
                      value={newRec.amount}
                      onChange={(e) => setNewRec({ ...newRec, amount: e.target.value })}
                    />
                    <span className="xp-cur">ج.م</span>
                  </span>
                </label>
              )}
              <label className="xp-field">
                <span className="xp-label">الفئة</span>
                <select className="xp-input" value={newRec.category || catDefault} onChange={(e) => setNewRec({ ...newRec, category: e.target.value })}>
                  {ledger.categories.length === 0 && <option value="">ضيف فئة الأول</option>}
                  {ledger.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className="xp-field">
                <span className="xp-label">يوم الاستحقاق</span>
                <select className="xp-input" value={newRec.day} onChange={(e) => setNewRec({ ...newRec, day: e.target.value })}>
                  <option value="0">مش محدد</option>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={String(d)}>يوم {d}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="xp-check">
              <input type="checkbox" checked={newRec.variable} onChange={(e) => setNewRec({ ...newRec, variable: e.target.checked })} />
              <span>المبلغ بيتغير كل شهر (مياه، كهربا، خدمات) — بتكتب مبلغ الفاتورة وقت الدفع</span>
            </label>
            <div className="xp-actions">
              <button
                className="addbtn xp-submit"
                disabled={busy || !newRec.name.trim() || (!newRec.variable && !(Number(newRec.amount) > 0))}
                onClick={async () => {
                  const ok = await send({
                    action: 'recurring',
                    op: 'add',
                    name: newRec.name,
                    variable: newRec.variable,
                    amount: newRec.variable ? null : Number(newRec.amount),
                    category: newRec.category || catDefault,
                    day: Number(newRec.day) || null,
                  });
                  if (ok) setNewRec({ name: '', amount: '', variable: false, category: '', day: '1' });
                }}
              >
                + ضيف بند
              </button>
            </div>
            <p className="xp-note">
              البند مش بيتحسب في مصاريف الشهر غير لما تقول «دفعت». وقتها بيتسجل بتاريخ الدفع ويدخل في الإجمالي وفئة البند، وتقدر
              ترجّعه. المتغيّر بتكتب مبلغه وقت الدفع.
            </p>
          </div>

          <div className="section-title">مصاريف الشهر — مدفوعة</div>
          {monthExpenses.length === 0 && (
            <div className="empty">مفيش مصاريف مدفوعة مسجلة الشهر ده لسه — أول مبلغ تكتبه فوق هيظهر هنا.</div>
          )}
          {monthExpenses.map((e) => (
            <ExpenseRow key={e.id} e={e} ledger={ledger} busy={busy} onDelete={() => send({ action: 'delete', id: e.id })} />
          ))}
        </>
      )}

      {tab === 'income' && (
        <>
          {ledger.incomeSources.length === 0 ? (
            <div className="glass xp-add">
              <b className="xp-emptytitle">ضيف مصدر دخل الأول</b>
              <p className="xp-note">الدخل بيتسجل بمصدره، والمصادر بتاعتك انت. مفيش مصادر جاهزة هنا.</p>
              <div className="xp-add-row">
                <input className="g-input" placeholder="اسم المصدر (مثلاً راتب أو شغل حر)" value={newSource} onChange={(e) => setNewSource(e.target.value)} />
                <button
                  className="addbtn xp-submit"
                  disabled={busy || !newSource.trim()}
                  onClick={async () => {
                    const ok = await send({ action: 'source', op: 'add', name: newSource });
                    if (ok) setNewSource('');
                  }}
                >
                  + ضيف مصدر
                </button>
              </div>
            </div>
          ) : (
            <div className="glass xp-add">
              <div className="xp-add-title">سجّل دخل</div>
              <div className="xp-fields">
                <label className="xp-field">
                  <span className="xp-label">المبلغ</span>
                  <span className="xp-amountbox">
                    <input
                      className="xp-input"
                      inputMode="decimal"
                      placeholder="0"
                      dir="ltr"
                      value={incDraft.amount}
                      onChange={(e) => setIncDraft({ ...incDraft, amount: e.target.value })}
                    />
                    <span className="xp-cur">ج.م</span>
                  </span>
                </label>
                <label className="xp-field">
                  <span className="xp-label">المصدر</span>
                  <select className="xp-input" value={incDraft.source || srcDefault} onChange={(e) => setIncDraft({ ...incDraft, source: e.target.value })}>
                    {ledger.incomeSources.map((src) => (
                      <option key={src.id} value={src.id}>{src.name}</option>
                    ))}
                  </select>
                </label>
                <label className="xp-field">
                  <span className="xp-label">التاريخ</span>
                  <input className="xp-input" type="date" dir="ltr" value={incDraft.date} onChange={(e) => setIncDraft({ ...incDraft, date: e.target.value })} />
                </label>
                <label className="xp-field">
                  <span className="xp-label">ملاحظة</span>
                  <input className="xp-input" placeholder="مثلاً مرتب شهر كذا" value={incDraft.note} onChange={(e) => setIncDraft({ ...incDraft, note: e.target.value })} />
                </label>
                <label className="xp-field">
                  <span className="xp-label">الحساب</span>
                  <select className="xp-input" value={incDraft.account} onChange={(e) => setIncDraft({ ...incDraft, account: e.target.value })}>
                    <option value="">بدون حساب</option>
                    {ledger.accounts.map((a2) => (
                      <option key={a2.id} value={a2.id}>{a2.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="xp-actions">
                <button className="addbtn xp-submit" disabled={busy} onClick={addIncome}>+ سجّل دخل</button>
              </div>
            </div>
          )}

          <div className="xp-cards xp-cards-3">
            <div className="xp-card">
              <span className="xp-card-label">دخل الشهر</span>
              <b className="xp-card-value mono" dir="ltr">{egp(summary.income)}</b>
              <span className="xp-card-sub">{summary.incomeCount === 0 ? 'مفيش دخل مسجل' : `${summary.incomeCount} دخل مسجل`}</span>
            </div>
            <div className="xp-card">
              <span className="xp-card-label">الصرف</span>
              <b className="xp-card-value mono" dir="ltr">{egp(summary.total)}</b>
              <span className="xp-card-sub">{summary.count === 0 ? 'مفيش صرف مسجل' : `${summary.count} بند مدفوع`}</span>
            </div>
            <div className="xp-card">
              <span className="xp-card-label">الفرق</span>
              <b className={`xp-card-value mono ${summary.gap < 0 ? 'xp-neg' : 'xp-pos'}`} dir="ltr">{egp(summary.gap)}</b>
              <span className="xp-card-sub">{summary.gap < 0 ? 'الشهر بيصرف أكتر مما بيجيب' : 'الشهر لسه موجب'}</span>
            </div>
          </div>

          {summary.bySource.length > 0 && (
            <>
              <div className="section-title">الدخل بالمصدر</div>
              {summary.bySource.map((s) => (
                <div key={s.id} className="xp-catrow">
                  <span className="xp-catname">{s.name}</span>
                  <span className="xp-catbar">
                    <i style={{ width: `${summary.income > 0 ? (s.total / summary.income) * 100 : 0}%`, background: GOLD_TONE }} />
                  </span>
                  <span className="mono xp-catamt" dir="ltr">{egp(s.total)}</span>
                  <span className="mono xp-catpct">{s.count}</span>
                </div>
              ))}
            </>
          )}

          <div className="section-title">دخل الشهر</div>
          {monthIncomes.length === 0 && <div className="empty">مفيش دخل مسجل الشهر ده لسه.</div>}
          {monthIncomes.map((i) => (
            <IncomeRow key={i.id} i={i} ledger={ledger} busy={busy} onDelete={() => send({ action: 'income-delete', id: i.id })} />
          ))}

          <div className="xp-add-row" style={{ marginTop: 9 }}>
            <input className="g-input" placeholder="مصدر دخل جديد" value={newSource} onChange={(e) => setNewSource(e.target.value)} />
            <button
              className="btn-sm"
              disabled={busy || !newSource.trim()}
              onClick={async () => {
                const ok = await send({ action: 'source', op: 'add', name: newSource });
                if (ok) setNewSource('');
              }}
            >
              + مصدر
            </button>
          </div>
        </>
      )}

      {tab === 'accounts' && (
        <>
          <div className="xp-cards xp-cards-3">
            <div className="xp-card">
              <span className="xp-card-label">في البنوك والمحافظ</span>
              <b className="xp-card-value mono" dir="ltr">{egp(accs.cash)}</b>
              <span className="xp-card-sub">بنك + محفظة</span>
            </div>
            <div className="xp-card">
              <span className="xp-card-label">على الكروت</span>
              <b className={`xp-card-value mono ${accs.cardsOwed > 0 ? 'xp-neg' : ''}`} dir="ltr">{egp(accs.cardsOwed)}</b>
              <span className="xp-card-sub">المستخدم على الكروت</span>
            </div>
            <div className="xp-card">
              <span className="xp-card-label">الصافي</span>
              <b className={`xp-card-value mono ${accs.net < 0 ? 'xp-neg' : 'xp-pos'}`} dir="ltr">{egp(accs.net)}</b>
              <span className="xp-card-sub">
                {accs.next ? `أقرب استحقاق كارت ${dayLabel(accs.next.dueDate)}` : 'مفيش استحقاق كارت مسجل'}
              </span>
            </div>
          </div>

          {accs.views.length === 0 && <div className="empty">مفيش حسابات لسه. ضيف أول حساب تحت.</div>}
          {accs.views.map((a) => (
            <div key={a.id} className="glass xp-acc">
              <div className="xp-acc-head">
                <span className="xp-acc-name">
                  {a.name}
                  <span className="xp-tag xp-tag-kind">{KIND_LABEL[a.kind]}</span>
                </span>
                <span className="mono xp-acc-bal" dir="ltr">{egp(a.balance)}</span>
              </div>
              <div className="xp-acc-meta">
                {a.kind === 'card' && a.limit !== null && a.limit !== undefined && (
                  <>
                    <span>الحد: <span className="mono" dir="ltr">{egp(a.limit)}</span></span>
                    <span>المتاح: <span className="mono" dir="ltr">{egp(a.available)}</span></span>
                  </>
                )}
                {a.kind === 'card' && (
                  <span>الاستحقاق: <span className="mono">{a.dueDate ? dayLabel(a.dueDate) : 'مش متحدد'}</span></span>
                )}
                <span className="xp-muted">
                  {a.entries === 0 ? 'مفيش حركات — الرقم اللي كتبته هو الرصيد' : `${a.entries} حركة مرتبطة`}
                </span>
              </div>
              <div className="xp-add-row xp-balrow">
                <input
                  className="g-input xp-mini"
                  inputMode="decimal"
                  dir="ltr"
                  placeholder={a.kind === 'card' ? 'المستخدم دلوقتي' : 'الرصيد دلوقتي'}
                  value={balDraft[a.id] ?? ''}
                  onChange={(e) => setBalDraft({ ...balDraft, [a.id]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && balDraft[a.id] !== '' && balDraft[a.id] !== undefined) {
                      send({ action: 'account', op: 'balance', id: a.id, balance: Number(balDraft[a.id]) }).then((ok) => {
                        if (ok) setBalDraft((d) => { const n = { ...d }; delete n[a.id]; return n; });
                      });
                    }
                  }}
                />
                <button
                  className="btn-sm primary"
                  disabled={busy || balDraft[a.id] === '' || balDraft[a.id] === undefined || !Number.isFinite(Number(balDraft[a.id]))}
                  onClick={async () => {
                    const ok = await send({ action: 'account', op: 'balance', id: a.id, balance: Number(balDraft[a.id]) });
                    if (ok) setBalDraft((d) => { const n = { ...d }; delete n[a.id]; return n; });
                  }}
                >
                  حدّث الرصيد
                </button>
                {a.kind === 'card' && (
                  <button className="btn-sm" onClick={() => { setEditAcc(editAcc === a.id ? null : a.id); setEditDraft({}); }}>
                    {editAcc === a.id ? 'اقفل' : 'حد وموعد'}
                  </button>
                )}
                <button
                  className="btn-sm danger"
                  disabled={busy}
                  onClick={() => { if (confirm(`تحذف حساب «${a.name}»؟ الحركات بتفضل زي ما هي.`)) send({ action: 'account', op: 'delete', id: a.id }); }}
                >
                  حذف
                </button>
              </div>
              {editAcc === a.id && (
                <div className="xp-acc-edit">
                  <div className="xp-add-row">
                    <label className="xp-field">
                      <span>حد الكارت</span>
                      <input
                        className="g-input xp-mini"
                        inputMode="decimal"
                        dir="ltr"
                        placeholder={a.limit === null || a.limit === undefined ? 'مش متحدد' : String(a.limit)}
                        value={editDraft[a.id + ':limit'] ?? ''}
                        onChange={(e) => setEditDraft({ ...editDraft, [a.id + ':limit']: e.target.value })}
                      />
                    </label>
                    <label className="xp-field">
                      <span>تاريخ الاستحقاق</span>
                      <input
                        className="g-input xp-mini"
                        type="date"
                        dir="ltr"
                        value={editDraft[a.id + ':dueDate'] ?? a.dueDate ?? ''}
                        onChange={(e) => setEditDraft({ ...editDraft, [a.id + ':dueDate']: e.target.value })}
                      />
                    </label>
                  </div>
                  <button
                    className="btn-sm primary"
                    disabled={busy}
                    onClick={async () => {
                      const payload: any = { action: 'account', op: 'update', id: a.id };
                      if (editDraft[a.id + ':limit'] !== undefined && editDraft[a.id + ':limit'] !== '') payload.limit = Number(editDraft[a.id + ':limit']);
                      if (editDraft[a.id + ':dueDate']) payload.dueDate = editDraft[a.id + ':dueDate'];
                      const ok = await send(payload);
                      if (ok) { setEditAcc(null); setEditDraft({}); }
                    }}
                  >
                    احفظ
                  </button>
                </div>
              )}
            </div>
          ))}

          <div className="glass xp-add">
            <div className="xp-add-title">حساب جديد</div>
            <div className="xp-add-row">
              <input className="g-input" placeholder="اسم الحساب" value={newAcc.name} onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })} />
              <select className="g-input" value={newAcc.kind} onChange={(e) => setNewAcc({ ...newAcc, kind: e.target.value as AccountView['kind'] })}>
                <option value="bank">بنك</option>
                <option value="wallet">محفظة</option>
                <option value="card">كريدت كارد</option>
              </select>
              <input
                className="g-input xp-mini"
                inputMode="decimal"
                dir="ltr"
                placeholder={newAcc.kind === 'card' ? 'المستخدم على الكارت' : 'المبلغ اللي فيه'}
                value={newAcc.balance}
                onChange={(e) => setNewAcc({ ...newAcc, balance: e.target.value })}
              />
            </div>
            {newAcc.kind === 'card' && (
              <div className="xp-add-row">
                <input className="g-input xp-mini" inputMode="decimal" dir="ltr" placeholder="حد الكارت (اختياري)" value={newAcc.limit} onChange={(e) => setNewAcc({ ...newAcc, limit: e.target.value })} />
                <label className="xp-field">
                  <span>تاريخ الاستحقاق (اختياري)</span>
                  <input className="g-input xp-mini" type="date" dir="ltr" value={newAcc.dueDate} onChange={(e) => setNewAcc({ ...newAcc, dueDate: e.target.value })} />
                </label>
              </div>
            )}
            <div className="xp-add-row">
              <button
                className="addbtn xp-submit"
                disabled={busy || !newAcc.name.trim()}
                onClick={async () => {
                  const ok = await send({
                    action: 'account',
                    op: 'add',
                    name: newAcc.name,
                    kind: newAcc.kind,
                    balance: newAcc.balance === '' ? 0 : Number(newAcc.balance),
                    limit: newAcc.limit === '' ? null : Number(newAcc.limit),
                    dueDate: newAcc.dueDate || undefined,
                  });
                  if (ok) setNewAcc({ name: '', kind: 'bank', balance: '', limit: '', dueDate: '' });
                }}
              >
                + ضيف الحساب
              </button>
            </div>
            <p className="xp-note">
              الحساب اسمه والمبلغ اللي فيه بس. المبلغ هو اللي بتقوله، وبيتحرك كمان لما تربط مصروف أو دخل بالحساب. اللوحة مش بتحفظ
              رقم كارت ولا تاريخ انتهاء ولا CVV — مفيش خانة ليهم أصلاً.
            </p>
          </div>
        </>
      )}

      {tab === 'reports' && (
        <>
          <div className="viewswitch xp-tabs" role="tablist" aria-label="مدة التقرير">
            {([
              ['day', 'يوم'],
              ['week', 'أسبوع'],
              ['month', 'شهر'],
              ['range', 'مدى'],
            ] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={period === id} className={`vsbtn ${period === id ? 'on' : ''}`} onClick={() => setPeriod(id)}>
                {label}
              </button>
            ))}
          </div>
          {period === 'range' && (
            <div className="xp-add-row" style={{ marginBottom: 9 }}>
              <input className="g-input" type="date" dir="ltr" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} />
              <input className="g-input" type="date" dir="ltr" value={range.to} min={range.from} max={today} onChange={(e) => setRange({ ...range, to: e.target.value })} />
            </div>
          )}

          <div className="glass xp-rep-head">
            <div className="xp-rep-main">
              <span className="xp-card-label">صرف الفترة</span>
              <b className="xp-card-value mono" dir="ltr">{egp(report.total)}</b>
              <span className="xp-rep-period">
                {report.from === report.to ? `يوم ${dayLabel(report.from)}` : `${dayLabel(report.from)} → ${dayLabel(report.to)}`}
              </span>
            </div>
            <div className="xp-rep-figs">
              <div className="xp-rep-fig">
                <span className="xp-card-label">دخل الفترة</span>
                <b className="mono" dir="ltr">{egp(report.income)}</b>
              </div>
              <div className="xp-rep-fig">
                <span className="xp-card-label">الفرق</span>
                <b className={`mono ${report.gap < 0 ? 'xp-neg' : 'xp-pos'}`} dir="ltr">{egp(report.gap)}</b>
              </div>
              <div className="xp-rep-fig">
                <span className="xp-card-label">مقابل الفترة اللي فاتت</span>
                {report.prev.total === 0 && report.total === 0 ? (
                  <b className="xp-muted">مفيش مقارنة</b>
                ) : report.prev.total === 0 ? (
                  <b className="xp-muted">مفيش صرف قبل كده</b>
                ) : (
                  <b className={report.delta !== null && report.delta > 0 ? 'xp-up' : 'xp-down'} dir="ltr">
                    <span className="mono">{report.delta !== null && report.delta > 0 ? '+' : ''}{report.delta}%</span>
                    <span className="xp-rep-prev mono"> من {egp(report.prev.total)}</span>
                  </b>
                )}
              </div>
            </div>
          </div>

          {report.total === 0 && report.count === 0 ? (
            <div className="glass xp-empty">
              <b>مفيش صرف مسجل في الفترة دي</b>
              <span>الرسم والتفصيل بيظهروا أول ما يبقى فيه مصروف واحد على الأقل. مفيش أرقام على الفاضي.</span>
            </div>
          ) : (
            <>
              {compactChart ? (
                <div className="glass xp-chart xp-chart-compact">
                  {activeDays.map((d) => (
                    <div key={d.date} className="xp-chart-line">
                      <span className="mono xp-muted xp-chart-day">{dayLabel(d.date)}</span>
                      <span className="xp-chart-mini">
                        <i style={{ width: `${Math.max(4, (d.total / maxDay) * 100)}%`, background: GOLD_TONE }} />
                      </span>
                      <span className="mono xp-chart-amt" dir="ltr">{egp(d.total)}</span>
                    </div>
                  ))}
                  <div className="xp-chart-foot">
                    <span className="mono xp-muted">
                      {report.from === report.to ? dayLabel(report.from) : `${dayLabel(report.from)} → ${dayLabel(report.to)}`}
                    </span>
                    <span className="mono xp-muted">أعلى يوم <span dir="ltr">{egp(maxDay)}</span></span>
                  </div>
                </div>
              ) : (
                <div className="glass xp-chart">
                  <div className="xp-chart-bars">
                    {report.byDay.map((d) => (
                      <div key={d.date} className="xp-bar-col" title={`${dayLabel(d.date)} — ${egp(d.total)}`}>
                        <span className="xp-bar" style={{ height: `${Math.max(d.total > 0 ? 3 : 0, (d.total / maxDay) * 100)}%`, background: GOLD_TONE }} />
                      </div>
                    ))}
                  </div>
                  <div className="xp-chart-foot">
                    <span className="mono">{dayLabel(report.from)}</span>
                    <span className="mono xp-muted">أعلى يوم <span dir="ltr">{egp(maxDay)}</span></span>
                    <span className="mono">{dayLabel(report.to)}</span>
                  </div>
                </div>
              )}

              <div className="section-title">التفصيل بالفئة</div>
              {report.byCategory.map((c) => (
                <div key={c.id} className="xp-catrow">
                  <span className="xp-catname">{c.name}</span>
                  <span className="xp-catbar">
                    <i style={{ width: `${(c.total / report.total) * 100}%`, background: VIOLET_TONE }} />
                  </span>
                  <span className="mono xp-catamt" dir="ltr">{egp(c.total)}</span>
                  <span className="mono xp-catpct">{Math.round((c.total / report.total) * 100)}%</span>
                </div>
              ))}

              <div className="section-title">آخر بنود الفترة</div>
              {report.expenses.slice(0, 8).map((e) => (
                <div key={e.id} className="xp-line">
                  <span className="mono xp-muted">{dayLabel(e.date)}</span>
                  <span className="xp-line-name">{e.note || e.merchant || ledger.categories.find((c) => c.id === e.category)?.name}</span>
                  <span className="mono" dir="ltr">{egp(e.amount)}</span>
                </div>
              ))}
              {report.expenses.length > 8 && <p className="xp-note">وفي {report.expenses.length - 8} بند كمان في الفترة دي.</p>}
            </>
          )}
        </>
      )}

      {tab === 'limits' && (
        <>
          <div className="glass xp-limits">
            <div className="xp-fixed-head">
              <span>الحد الشهري</span>
              <span className="xp-muted">تحذير عند 70% · 90% · 100%</span>
            </div>
            <div className="xp-add-row">
              <input className="g-input xp-mini" inputMode="decimal" placeholder="مثلاً 15000" dir="ltr" value={limitDraft} onChange={(e) => setLimitDraft(e.target.value)} />
              <button className="btn-sm primary" disabled={busy} onClick={() => send({ action: 'limit', monthly: limitDraft === '' ? null : Number(limitDraft) })}>
                احفظ
              </button>
              {summary.limit !== null && (
                <button className="btn-sm" disabled={busy} onClick={() => { setLimitDraft(''); send({ action: 'limit', monthly: null }); }}>
                  شيل الحد
                </button>
              )}
            </div>
            {summary.limit === null ? (
              <p className="xp-note">الحد الشهري مش متحدد، فمفيش نسبة ولا تحذير. حدده وبيبدأ يعد على طول.</p>
            ) : (
              <div className="xp-progress">
                <i style={{ width: `${Math.min(100, summary.pct || 0)}%`, background: warn === 'over' ? '#c8808b' : warn === 'high' || warn === 'warn' ? GOLD_TONE : VIOLET_TONE }} />
              </div>
            )}
            {summary.limit !== null && (
              <p className="xp-note">
                صرفت <span className="mono" dir="ltr">{egp(summary.total)}</span> من <span className="mono" dir="ltr">{egp(summary.limit)}</span> — {pctText(summary.pct)}
                {warn && warn !== 'ok' ? ` · ${WARN_LABEL[warn]}` : ''}
              </p>
            )}
          </div>

          <div className="xp-strip2 xp-duehint">
            <span className="xp-muted">
              النسبة والتحذير على المدفوع بس: <span className="mono" dir="ltr">{egp(summary.total)}</span> · لسه مستحق{' '}
              <span className="mono" dir="ltr">{summary.dueCount === 0 ? '—' : egp(summary.dueTotal)}</span>
            </span>
          </div>

          <div className="section-title">الفئات</div>
          {ledger.categories.length === 0 && <div className="empty">مفيش فئات لسه — ضيف أول فئة تحت.</div>}
          {ledger.categories.map((c) => (
            <div key={c.id} className="xp-line">
              <span className="xp-line-name">{c.name}</span>
              <button
                className="btn-sm danger"
                disabled={busy}
                onClick={() => send({ action: 'category', op: 'delete', id: c.id })}
              >
                حذف
              </button>
            </div>
          ))}
          <div className="xp-add-row" style={{ marginBottom: 9 }}>
            <input className="g-input" placeholder="فئة جديدة" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <button className="btn-sm" disabled={busy || !newCat.trim()} onClick={addCategory}>
              + ضيف فئة
            </button>
          </div>

          <div className="section-title">حد لكل فئة</div>
          <div className="xp-catlimits">
            {ledger.categories.map((c) => {
              const row = summary.byCategory.find((x) => x.id === c.id);
              const cur = ledger.limits.perCategory?.[c.id] ?? null;
              const w = warnLevel(row?.pct ?? null);
              return (
                <div key={c.id} className="xp-catlimit">
                  <span className="xp-catlimit-name">{c.name}</span>
                  <input
                    className="g-input xp-mini"
                    inputMode="decimal"
                    placeholder={cur === null ? 'بدون حد' : String(cur)}
                    dir="ltr"
                    value={catLimit[c.id] ?? ''}
                    onChange={(e) => setCatLimit({ ...catLimit, [c.id]: e.target.value })}
                    onBlur={() => {
                      const raw = catLimit[c.id];
                      if (raw === undefined || raw === '') return;
                      send({ action: 'limit', perCategory: { [c.id]: raw === '-' ? null : Number(raw) } }).then(() =>
                        setCatLimit((s) => { const n = { ...s }; delete n[c.id]; return n; }),
                      );
                    }}
                  />
                  <span className="mono xp-catlimit-now" dir="ltr">
                    {row && row.total > 0 ? egp(row.total) : '—'}
                    {w && w !== 'ok' ? <em className={`xp-dot ${w}`} title={WARN_LABEL[w]} /> : null}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="section-title">أهداف التوفير</div>
          {ledger.goals.length === 0 && <div className="empty">مفيش أهداف لسه. ضيف هدف تحت.</div>}
          {ledger.goals.map((g) => {
            const p = goalProgress(g);
            return (
              <div key={g.id} className="glass xp-goal">
                <div className="xp-goal-head">
                  <b>{g.name}</b>
                  <span className="mono" dir="ltr">
                    {egp(p.saved)}{g.target !== null ? ` / ${egp(g.target)}` : ''}
                  </span>
                </div>
                {g.target === null ? (
                  <div className="xp-add-row" style={{ marginTop: 6 }}>
                    <input
                      className="g-input xp-mini"
                      inputMode="decimal"
                      placeholder="حدد المبلغ المطلوب"
                      dir="ltr"
                      value={contribute['t-' + g.id] ?? ''}
                      onChange={(e) => setContribute({ ...contribute, ['t-' + g.id]: e.target.value })}
                    />
                    <button
                      className="btn-sm"
                      disabled={busy || !(Number(contribute['t-' + g.id]) > 0)}
                      onClick={async () => {
                        const ok = await send({ action: 'goal', op: 'target', id: g.id, target: Number(contribute['t-' + g.id]) });
                        if (ok) setContribute({ ...contribute, ['t-' + g.id]: '' });
                      }}
                    >
                      احفظ الهدف
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="xp-progress">
                      <i style={{ width: `${Math.min(100, p.pct || 0)}%`, background: GOLD_TONE }} />
                    </div>
                    <p className="xp-note">
                      {pctText(p.pct)} · فاضل <span className="mono" dir="ltr">{egp(p.remaining)}</span>
                      {g.contributions.length > 0 ? ` · ${g.contributions.length} دفعة` : ' · لسه مفيش دفعات'}
                    </p>
                  </>
                )}
                <div className="xp-add-row" style={{ marginTop: 6 }}>
                  <input
                    className="g-input xp-mini"
                    inputMode="decimal"
                    placeholder="ضيف مبلغ للهدف"
                    dir="ltr"
                    value={contribute[g.id] ?? ''}
                    onChange={(e) => setContribute({ ...contribute, [g.id]: e.target.value })}
                  />
                  <button
                    className="btn-sm primary"
                    disabled={busy || !(Number(contribute[g.id]) > 0)}
                    onClick={async () => {
                      const ok = await send({ action: 'goal', op: 'contribute', id: g.id, amount: Number(contribute[g.id]) });
                      if (ok) setContribute({ ...contribute, [g.id]: '' });
                    }}
                  >
                    + ضيف
                  </button>
                  <button className="btn-sm danger" disabled={busy} onClick={() => { if (confirm(`تحذف هدف «${g.name}»؟`)) send({ action: 'goal', op: 'delete', id: g.id }); }}>
                    حذف
                  </button>
                </div>
              </div>
            );
          })}
          <div className="glass xp-goal">
            <div className="xp-add-row">
              <input className="g-input" placeholder="اسم الهدف" value={newGoal.name} onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })} />
              <input className="g-input xp-mini" inputMode="decimal" placeholder="المبلغ (اختياري)" dir="ltr" value={newGoal.target} onChange={(e) => setNewGoal({ ...newGoal, target: e.target.value })} />
              <button
                className="btn-sm"
                disabled={busy || !newGoal.name.trim()}
                onClick={async () => {
                  const ok = await send({ action: 'goal', op: 'add', name: newGoal.name, target: newGoal.target === '' ? null : Number(newGoal.target) });
                  if (ok) setNewGoal({ name: '', target: '' });
                }}
              >
                + هدف
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ExpenseRow({ e, ledger, busy, onDelete }: { e: Expense; ledger: Ledger; busy: boolean; onDelete: () => void }) {
  const cat = ledger.categories.find((c) => c.id === e.category);
  const acc = ledger.accounts.find((a) => a.id === e.accountId);
  const name = e.note || e.merchant || cat?.name || e.category;
  return (
    <div className="xp-row">
      <span className="mono xp-row-date">{dayLabel(e.date)}</span>
      <span className="xp-row-main">
        <span className="xp-row-name">{name}</span>
        <span className="xp-row-meta">
          {cat?.name || e.category}
          {e.merchant && e.note ? ` · ${e.merchant}` : ''}
          {` · ${SOURCE_LABEL[e.source] || e.source}`}
          {acc ? ` · ${acc.name}` : ''}
          {e.approx ? ' · حوالي' : ''}
          {e.receiptUrl ? (
            <>
              {' · '}
              <a href={e.receiptUrl} target="_blank" rel="noopener noreferrer">الفاتورة</a>
            </>
          ) : null}
        </span>
      </span>
      <span className="mono xp-row-amt" dir="ltr">{egp(e.amount)}</span>
      <button className="iconbtn xp-row-del" title="احذف البند" disabled={busy} onClick={() => { if (confirm('تحذف البند ده؟')) onDelete(); }}>
        ×
      </button>
    </div>
  );
}

function IncomeRow({ i, ledger, busy, onDelete }: { i: Income; ledger: Ledger; busy: boolean; onDelete: () => void }) {
  const src = ledger.incomeSources.find((s) => s.id === i.source);
  const acc = ledger.accounts.find((a) => a.id === i.accountId);
  return (
    <div className="xp-row">
      <span className="mono xp-row-date">{dayLabel(i.date)}</span>
      <span className="xp-row-main">
        <span className="xp-row-name">{i.note || src?.name || i.source}</span>
        <span className="xp-row-meta">
          {src?.name || i.source}
          {acc ? ` · ${acc.name}` : ''}
        </span>
      </span>
      <span className="mono xp-row-amt xp-pos" dir="ltr">{egp(i.amount)}</span>
      <button className="iconbtn xp-row-del" title="احذف الدخل" disabled={busy} onClick={() => { if (confirm('تحذف الدخل ده؟')) onDelete(); }}>
        ×
      </button>
    </div>
  );
}

