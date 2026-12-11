'use client';

import { useMemo, useState } from 'react';
import type { AccountState, Board, Note, NoteTarget } from '@/lib/types';
import { MEMORY_KIND_LABEL, val } from '@/lib/types';
import { SURFACE } from '@/lib/surface';
import { BOARD_TZ } from '@/lib/board-config';

const when = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const shortDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 24);
  return new Intl.DateTimeFormat('en-CA', { timeZone: BOARD_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

export function PlanetHead({ title, en, sub, onBack }: { title: string; en: string; sub: string; onBack: () => void }) {
  return (
    <div className="planet-head">
      <button className="ghostbtn" onClick={onBack}>← الكوزموس</button>
      <div>
        <h2>{title} <span className="mono en">{en}</span></h2>
        <p className="hint">{sub}</p>
      </div>
    </div>
  );
}

export function FilesPlanet({ board }: { board: Board }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const groups = board.projects.filter((p) => (p.files || []).length > 0);
  const total = groups.reduce((a, p) => a + p.files.length, 0);
  const open = groups.find((p) => p.id === openId) || null;
  const refreshLine = (p: Board['projects'][number]) => {
    const hrs = p.filesRefreshedAt ? (Date.now() - new Date(p.filesRefreshedAt).getTime()) / 3_600_000 : null;
    return hrs === null || hrs > 72;
  };

  if (groups.length === 0) return <div className="empty">مفيش ملفات متسجلة على أي مشروع لسه.</div>;

  if (open) {
    const stale = refreshLine(open);
    return (
      <>
        <div className="detailbar">
          <button className="ghostbtn" onClick={() => setOpenId(null)}>← كل المشاريع</button>
          <span className="detailbar-name">{val(open.name)}</span>
        </div>
        <section className="glass settings">
          <h2>ملفات Drive — <span className="mono">{open.files.length}</span></h2>
          <p>
            {open.filesRefreshedAt ? <>آخر تحديث من Drive: <span className="mono">{when(open.filesRefreshedAt)}</span>.</> : <>مفيش وقت تحديث مسجل.</>}
            {stale && <span className="stale-chip">اللستة قديمة — محتاجة تحديث من لوسي</span>}
          </p>
          <div className="files" style={{ padding: 0, borderTop: 'none' }}>
            {open.files.map((f) => (
              <a key={f.id} className="filelink" href={f.url} target="_blank" rel="noopener noreferrer" title={f.name}>
                <span className="ico">{mimeIcon(f.mimeType)}</span>
                <span className="col">
                  <span className="nm">{f.name}</span>
                  {f.modified && <span className="dt mono">{shortDate(f.modified)}</span>}
                </span>
              </a>
            ))}
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <p className="hint" style={{ marginTop: 0 }}>
        <span className="mono">{groups.length}</span> مشاريع فيها ملفات · <span className="mono">{total}</span> ملف مسجل من Drive. افتح مشروع تشوف ملفاته لوحده.
      </p>
      <div className="cardgrid">
        {groups.map((p) => {
          const stale = refreshLine(p);
          return (
            <button key={p.id} className="pcard glass" onClick={() => setOpenId(p.id)} title={`افتح ملفات ${val(p.name)}`}>
              <span className="pc-top">
                <span className="pc-name">{val(p.name)}</span>
                <span className="pc-status"><span className="mono">{p.files.length}</span> ملف</span>
              </span>
              <span className="pc-foot">
                <span className="mono">
                  {p.filesRefreshedAt ? `آخر تحديث ${shortDate(p.filesRefreshedAt)}` : 'مفيش وقت تحديث'}
                </span>
                {stale && <span className="stale-chip">قديمة</span>}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function GovernancePlanet({
  board,
  openNotes,
  onNewNote,
}: {
  board: Board;
  openNotes: Note[];
  onNewNote: (t: NoteTarget) => void;
}) {
  const corrections = board.memories.flatMap((m) =>
    (m.corrections || [])
      .filter((c) => c.status === 'pending')
      .map((c) => ({ card: m, c })),
  );
  return (
    <>
      <section className="glass settings">
        <h2>ملاحظات مستنية لوسي</h2>
        <p>أي حاجة بتكتبها على مشروع أو خطوة أو تاسك أو ذكرى بتوصل هنا، ولوسي بتقفلها برد قصير بيظهر على العنصر نفسه.</p>
        <div className="dialog-foot" style={{ marginBottom: 12 }}>
          <button className="btn-sm primary" onClick={() => onNewNote({ kind: 'board', label: 'ملاحظة عامة — مش مربوطة بعنصر' })}>+ ملاحظة عامة</button>
        </div>
        {openNotes.length === 0 && <div className="empty">مفيش ملاحظات مستنية دلوقتي.</div>}
        <div className="notes-queue">
          {openNotes.map((n) => (
            <div key={n.id} className="queue-row">
              <div className="q-where">{n.target.label}</div>
              <div className="q-text">{n.text}</div>
              <div className="q-when mono">{when(n.createdAt)}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="glass settings">
        <h2>تصحيحات الذاكرة المستنية</h2>
        <p>تعديل أو إضافة أو حذف في الذاكرة بيتسجل هنا لحد ما لوسي تطبقه وتأكده، عشان اللوحة والذاكرة ميتناقضوش.</p>
        {corrections.length === 0 && <div className="empty">مفيش تصحيحات مستنية.</div>}
        {corrections.map(({ card, c }) => (
          <div key={c.id} className="queue-row" style={{ marginBottom: 6 }}>
            <div className="q-where">{MEMORY_KIND_LABEL[card.kind]} · {c.type === 'edit' ? 'تعديل' : c.type === 'add' ? 'إضافة' : 'حذف'}</div>
            <div className="q-text">{c.text || val(card.text)}</div>
            <div className="q-when mono">{when(c.createdAt)}</div>
          </div>
        ))}
      </section>
    </>
  );
}

const clock = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
};

const mimeIcon = (m?: string) =>
  m?.includes('folder') ? '▤' : m?.includes('spreadsheet') ? '▦' : m?.includes('presentation') ? '▥' : m?.includes('document') ? '▧' : m?.includes('video') ? '▶' : m?.includes('pdf') ? '▩' : '▧';

const PROVIDER_STATE_LABEL: Record<string, string> = { connected: 'موصول', disconnected: 'مش موصول', unknown: 'مش معروف' };

const ACCOUNT_STATE: Record<string, string> = { connected: 'موصول', saved: 'لوجين محفوظ', exists: 'حساب موجود', none: 'مفيش حاجة' };

const EXTRA_SERVICES = [
  { id: 'github', service: 'GitHub', serviceEn: 'github' },
  { id: 'vercel', service: 'Vercel', serviceEn: 'vercel' },
  { id: 'mongodb-atlas', service: 'MongoDB Atlas', serviceEn: 'atlas' },
  { id: 'google-cloud', service: 'Google Cloud', serviceEn: 'gcp' },
];

/**
 * الحسابات: what he might hand a login for. The board keeps the service name and
 * the account label only. Passwords live in the vault, never here.
 */
export function AccountsPlanet({ board }: { board: Board }) {
  const [sent, setSent] = useState<Record<string, 'sending' | 'done' | 'failed'>>({});

  const rows = useMemo(() => {
    const fromProviders = (board.providers || []).map((p) => ({
      id: p.id,
      service: p.name,
      serviceEn: p.id,
      account: p.account || '',
      state: (p.state === 'connected' ? 'connected' : p.state === 'unknown' ? 'none' : 'none') as AccountState,
    }));
    const extra = EXTRA_SERVICES.map((e) => {
      const saved = (board.accounts || []).find((a) => a.id === e.id);
      return { ...e, account: saved?.account || '', state: (saved?.state || 'none') as AccountState };
    });
    const more = (board.accounts || [])
      .filter((a) => !EXTRA_SERVICES.some((e) => e.id === a.id))
      .map((a) => ({ id: a.id, service: a.service, serviceEn: a.serviceEn || '', account: a.account || '', state: a.state }));
    return [...fromProviders, ...extra, ...more];
  }, [board.providers, board.accounts]);

  async function requestLogin(service: string, id: string) {
    setSent((s) => ({ ...s, [id]: 'sending' }));
    try {
      const r = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: `عايز لوجين لـ ${service}`,
          target: { kind: 'board', label: `حساب: ${service}` },
        }),
      });
      setSent((s) => ({ ...s, [id]: r.ok ? 'done' : 'failed' }));
    } catch {
      setSent((s) => ({ ...s, [id]: 'failed' }));
    }
  }

  return (
    <div className="glass" style={{ padding: 'var(--s4)' }}>
      <p className="hint" style={{ marginTop: 0 }}>
        الباسوردات بتتحفظ في الـvault ومش بتتحفظ في اللوحة أبداً. اللوحة بتعرف اسم الخدمة وحالتها بس.
      </p>
      <div className="acct-list" style={{ display: 'grid', gap: 6 }}>
        {rows.map((r) => {
          const st = sent[r.id];
          return (
            <div key={r.id} className="svc acct-row" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="svc-name" style={{ flex: '1 1 140px', fontSize: 13 }}>
                {r.service} {r.serviceEn ? <span className="mono" style={{ fontSize: 10, color: 'var(--muted-2)' }}>{r.serviceEn.toUpperCase()}</span> : null}
              </span>
              <span className="mono" style={{ flex: '1 1 140px', fontSize: 11.5, color: 'var(--muted)' }} dir="auto">
                {r.account || '—'}
              </span>
              <span className={`chip st-${r.state}`} style={{ fontSize: 11 }}>{ACCOUNT_STATE[r.state] || r.state}</span>
              <button className="btn-sm" disabled={st === 'sending' || st === 'done'} onClick={() => requestLogin(r.service, r.id)}>
                {st === 'done' ? 'اتبعت للوسي ✓' : st === 'sending' ? 'بيتبعت…' : st === 'failed' ? 'جرّب تاني' : 'ضيف لوجين'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProvidersPlanet({ board, onRefresh }: { board: Board; onRefresh?: () => void }) {
  const providers = board.providers || [];
  const snap = board.snapshot || null;
  const [open, setOpen] = useState<'services' | 'mail' | 'calendar' | 'drive' | 'infra' | null>(null);
  const [openMail, setOpenMail] = useState<string | null>(null);
  const [showAllMail, setShowAllMail] = useState(false);
  const [busy, setBusy] = useState(false);
  const account = providers.find((p) => p.account)?.account;
  const audit = board.refreshAudit;
  const refreshed = board.projects.map((p) => p.filesRefreshedAt).filter(Boolean).sort().pop();
  const unread = snap ? snap.mail.filter((m) => m.unread).length : 0;
  const connected = providers.filter((p) => p.state === 'connected').length;
  const unknown = providers.filter((p) => p.state === 'unknown').length;
  const mail = snap ? snap.mail : [];
  const mailShown = showAllMail ? mail : mail.slice(0, 5);

  const back = (title: string) => (
    <div className="detailbar">
      <button className="ghostbtn" onClick={() => setOpen(null)}>← المزوّدين</button>
      <span className="detailbar-name">{title}</span>
    </div>
  );

  const refreshBtn = (
    <button
      className="btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onRefresh?.();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? 'بيحدّث…' : 'تحديث'}
    </button>
  );

  if (open === 'services') {
    return (
      <>
        {back('الخدمات وحالتها')}
        <section className="glass settings">
          <h2>الخدمات وحالتها</h2>
          <p>
            الحالة دي من فحص حقيقي للحساب {account ? <span className="mono">{account}</span> : 'المتصل'}، مش تخمين. اللي مقدرناش
            نفحصه بيقول إنه مش معروف بدل ما نخمّن.
          </p>
          {providers.length === 0 && <div className="empty">لسه مفيش حالة خدمات مسجلة على اللوحة.</div>}
          {providers.map((pr) => (
            <div key={pr.id} className="svc">
              <div className="svc-head">
                <span className="svc-name">
                  {pr.name} <span className="mono en">{pr.en}</span>
                </span>
                <span className={`chip${pr.state === 'connected' ? ' green' : pr.state === 'disconnected' ? ' red' : ''}`}>
                  {PROVIDER_STATE_LABEL[pr.state]}
                </span>
                {pr.state === 'disconnected' && pr.connectUrl && (
                  <a className="btn-sm primary" href={pr.connectUrl} target="_blank" rel="noopener noreferrer">اربط الحساب</a>
                )}
              </div>
              {pr.state === 'connected' && pr.account && <div className="svc-account mono">{pr.account}</div>}
              {pr.grants.length > 0 && (
                <div className="svc-grants">
                  {pr.grants.map((g) => (
                    <a key={g.label + g.href} className="filelink" href={g.href} target="_blank" rel="noopener noreferrer" title={g.label}>
                      <span className="ico">↗</span>
                      <span className="col">
                        <span className="nm">{g.label}</span>
                        {g.note && <span className="dt">{g.note}</span>}
                      </span>
                    </a>
                  ))}
                </div>
              )}
              {pr.detail && <div className="svc-detail">{pr.detail}</div>}
            </div>
          ))}
        </section>
      </>
    );
  }

  if (open === 'mail') {
    return (
      <>
        {back('البريد')}
        <section className="glass settings">
          <div className="snap-head">
            <h2>البريد</h2>
            {refreshBtn}
          </div>
          <p>
            آخر سحب: <span className="mono">{snap ? when(snap.pushedAt) : 'لسه مفيش سحب'}</span>. السحب بيوصل اللوحة من لوسي
            مع كل مزامنة، واللوحة نفسها معندهاش توكن Google.
          </p>
          {!snap && <div className="empty">لسه مفيش سحب بيانات من Google.</div>}
          {snap && mail.length === 0 && <div className="empty">السحب الأخير مفيهوش رسائل.</div>}
          {snap && mail.length > 0 && (
            <>
              <div className="audit-row">
                <span>
                  آخر <span className="mono">{mail.length}</span> رسائل من الوارد
                </span>
                <span className="mono">{unread ? `${unread} غير مقروء` : 'كلهم مقروء'}</span>
              </div>
              <div className="mail-list">
                {mailShown.map((m) => (
                  <div key={m.id} className="mail-item">
                    <button className="mail-head" onClick={() => setOpenMail(openMail === m.id ? null : m.id)}>
                      <span className="mail-from">{m.fromName || m.from}</span>
                      <span className="mail-when mono">{when(m.at)}</span>
                      <span className="mail-subject">{m.subject || '(بدون موضوع)'}</span>
                      {m.unread ? <span className="mail-dot" title="غير مقروء" /> : <span />}
                    </button>
                    {openMail === m.id && (
                      <div className="mail-body">
                        <div className="mail-meta mono" dir="auto">{m.from}{m.fromName ? ` · ${m.fromName}` : ''}</div>
                        <p dir="auto">{m.body || 'الرسالة دي مفيهاش نص مقروء.'}</p>
                        {m.bodyTruncated && <div className="hint">النص مقتطع هنا. الأصل كامل في Gmail.</div>}
                        <a className="btn-sm" href={m.url} target="_blank" rel="noopener noreferrer">افتح في Gmail ↗</a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {mail.length > 5 && (
                <button className="ghostbtn" style={{ marginTop: 8 }} onClick={() => setShowAllMail((v) => !v)}>
                  {showAllMail ? 'اقفل الباقي' : `اعرض الباقي (${mail.length - 5})`}
                </button>
              )}
            </>
          )}
        </section>
      </>
    );
  }

  if (open === 'calendar') {
    return (
      <>
        {back('التقويم')}
        <section className="glass settings">
          <div className="snap-head">
            <h2>التقويم <span className="mono">{snap?.calendarDay || ''}</span></h2>
            {refreshBtn}
          </div>
          <p>أحداث اليوم اللي وصلت مع آخر سحب من لوسي. أي حدث بيفتح أصله في Google.</p>
          {!snap && <div className="empty">لسه مفيش سحب بيانات من Google.</div>}
          {snap && snap.calendar.length === 0 && <div className="empty">مفيش أحداث في اليوم ده.</div>}
          {snap && snap.calendar.map((e) => (
            <div key={e.id} className="audit-row">
              <span>
                {e.title}
                {e.allDay ? <span className="mono"> · اليوم كله</span> : <span className="mono"> · {clock(e.start)}–{clock(e.end)}</span>}
              </span>
              <a className="btn-sm" href={e.url} target="_blank" rel="noopener noreferrer">افتح ↗</a>
            </div>
          ))}
        </section>
      </>
    );
  }

  if (open === 'drive') {
    return (
      <>
        {back('ملفات Drive')}
        <section className="glass settings">
          <div className="snap-head">
            <h2>ملفات Drive <span className="mono">({snap ? snap.files.length : 0})</span></h2>
            {refreshBtn}
          </div>
          <p>آخر سحب: <span className="mono">{snap ? when(snap.pushedAt) : 'لسه مفيش سحب'}</span>.</p>
          {!snap && <div className="empty">لسه مفيش سحب بيانات من Google.</div>}
          {snap && snap.files.length === 0 && <div className="empty">السحب الأخير مفيهوش ملفات.</div>}
          {snap && snap.files.length > 0 && (
            <div className="files" style={{ padding: 0, borderTop: 'none' }}>
              {snap.files.map((f) => (
                <a key={f.id} className="filelink" href={f.url} target="_blank" rel="noopener noreferrer" title={f.name}>
                  <span className="ico">{mimeIcon(f.mimeType)}</span>
                  <span className="col">
                    <span className="nm">{f.name}</span>
                    <span className="dt mono">{when(f.modified)}</span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </section>
      </>
    );
  }

  if (open === 'infra') {
    return (
      <>
        {back('البنية')}
        <section className="glass settings">
          <h2>البنية</h2>
          <p>حالة التشغيل نفسها، من بيانات اللوحة. مفيش حاجة هنا مقروءة من غير مصدر.</p>
          <div className="audit-row">
            <span>Vercel — التطبيق</span>
            <span className="ok">موصول</span>
          </div>
          <div className="audit-row">
            <span>Vercel Blob — التخزين</span>
            <span className="ok">موصول</span>
          </div>
          <div className="audit-row">
            <span>Vercel cron — فحص الملفات</span>
            <span className={audit?.ok ? 'ok' : 'bad'}>
              {audit ? (audit.ok ? `آخر فحص تمام · ${when(audit.lastRunAt)}` : 'آخر فحص فشل') : 'لسه مفيش فحص'}
            </span>
          </div>
          <div className="audit-row">
            <span>GitHub</span>
            <span className="bad">مش موصول باللوحة</span>
          </div>
          <p style={{ marginTop: 12 }}>
            آخر كتابة على المخزن: <span className="mono">{when(board.updatedAt)}</span>. آخر تحديث لملفات Drive من لوسي:{' '}
            <span className="mono">{refreshed ? when(String(refreshed)) : 'لسه مفيش'}</span>.
          </p>
        </section>
      </>
    );
  }

  return (
    <div className="cardgrid">
      <button className="pcard glass" onClick={() => setOpen('services')} title="افتح الخدمات وحالتها">
        <span className="pc-top">
          <span className="pc-name">الخدمات وحالتها</span>
          <span className="pc-status"><span className="mono">{connected}</span> موصول</span>
        </span>
        <span className="pc-goal">
          {providers.length} خدمة · {unknown} مش معروفة
          {account ? <span className="mono"> · {account}</span> : null}
        </span>
        <span className="pc-foot"><span>من فحص حقيقي للحساب، مش تخمين</span></span>
      </button>

      <button className="pcard glass" onClick={() => setOpen('mail')} title="افتح البريد">
        <span className="pc-top">
          <span className="pc-name">البريد</span>
          <span className="pc-status"><span className="mono">{mail.length}</span> رسالة</span>
        </span>
        <span className="pc-goal">{snap ? (unread ? `${unread} منهم غير مقروء` : 'كلهم مقروء') : 'لسه مفيش سحب من Google'}</span>
        <span className="pc-foot"><span className="mono">{snap ? when(snap.pushedAt) : '—'}</span></span>
      </button>

      <button className="pcard glass" onClick={() => setOpen('calendar')} title="افتح التقويم">
        <span className="pc-top">
          <span className="pc-name">التقويم</span>
          <span className="pc-status"><span className="mono">{snap ? snap.calendar.length : 0}</span> حدث</span>
        </span>
        <span className="pc-goal">{snap?.calendarDay || 'لسه مفيش يوم مسجل'}</span>
        <span className="pc-foot"><span className="mono">{snap ? when(snap.pushedAt) : '—'}</span></span>
      </button>

      <button className="pcard glass" onClick={() => setOpen('drive')} title="افتح ملفات Drive">
        <span className="pc-top">
          <span className="pc-name">ملفات Drive</span>
          <span className="pc-status"><span className="mono">{snap ? snap.files.length : 0}</span> ملف</span>
        </span>
        <span className="pc-goal">آخر ملفات وصلت مع آخر سحب من لوسي</span>
        <span className="pc-foot"><span className="mono">{snap ? when(snap.pushedAt) : '—'}</span></span>
      </button>

      <button className="pcard glass" onClick={() => setOpen('infra')} title="افتح البنية">
        <span className="pc-top">
          <span className="pc-name">البنية</span>
          <span className={`pc-status ${audit?.ok ? 'ok' : 'bad'}`}>{audit ? (audit.ok ? 'تمام' : 'فشل') : 'لسه'}</span>
        </span>
        <span className="pc-goal">Vercel · Blob · cron · GitHub</span>
        <span className="pc-foot"><span className="mono">{audit ? when(audit.lastRunAt) : 'لسه مفيش فحص'}</span></span>
      </button>
    </div>
  );
}

function agoAr(sec: number | null): string {
  if (sec === null) return 'مفيش وقت';
  if (sec < 45) return 'دلوقتي';
  const m = Math.round(sec / 60);
  if (m < 60) return `من ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `من ${h} ساعة`;
  return `من ${Math.round(h / 24)} يوم`;
}

const AGENT_STATE_LABEL: Record<string, string> = { running: 'شغال', waiting: 'مستني', idle: 'مش شغال' };

export function AgentsPlanet({ board }: { board: Board }) {
  const lucy = board.agents?.lucy;
  const refresh = board.agents?.refresh;
  const live = board.agentsLive || [];
  const asOf = board.agentsLiveAt ? Date.parse(board.agentsLiveAt) : 0;
  const nowMs = Date.now();
  const asOfAge = asOf ? Math.round((nowMs - asOf) / 1000) : null;
  const stale = asOfAge === null || asOfAge > 600;
  // A row that has not reported for 150s is not still running: it reads idle.
  const rows = live.map((a) => {
    const last = Date.parse(a.lastAt);
    const ageS = Number.isNaN(last) ? null : Math.round((nowMs - last) / 1000);
    const state = a.state === 'running' && (ageS === null || ageS > 150) ? 'idle' : a.state;
    return { ...a, state, ageS };
  });
  return (
    <section className="glass settings">
      <h2>مين شغال دلوقتي</h2>
      <p>
        دي صورة الوكلايين اللي بيبعتوها للوحة. اللوحة مش بتسحب منهم بنفسها، فكل صف معاه وقت آخر نشاط،
        والصورة كلها معاها وقت وصولها.
      </p>
      <div className={`ag-asof${stale ? ' old' : ''}`}>
        {asOfAge === null
          ? 'لسه مفيش صورة حيّة وصلت للوحة'
          : `الصورة دي من ${agoAr(asOfAge)}${stale ? ' — قديمة، متعتمدهاش كحالة حالية' : ''}`}
      </div>
      {rows.length === 0 ? (
        <div className="ag-empty">
          مفيش وكيل بعت حالته. تحت آخر نداء مسجل على الـ endpoints، وده مش معناه إن حد شغال.
        </div>
      ) : (
        rows.map((a) => (
          <div className="ag-row" key={a.id}>
            <div className="ag-main">
              <div className="ag-name">{a.name}</div>
              <div className="ag-doing">{a.doing || 'مفيش حاجة مسجلة إنه شغال عليها'}</div>
            </div>
            <div className="ag-side">
              <span className={`ag-chip ${a.state}`}>{AGENT_STATE_LABEL[a.state]}</span>
              <span className="ag-when">{agoAr(a.ageS)}</span>
            </div>
          </div>
        ))
      )}
      <h2 style={{ marginTop: 18 }}>آخر نداء على اللوحة</h2>
      <p>اللوحة مش بتفكر ومش بترد. دي الأطراف اللي بتضرب على الـ endpoints، بوقت آخر نداء حقيقي.</p>
      <div className="audit-row">
        <span>لوسي — المزامنة والذاكرة والملاحظات</span>
        <span className={lucy ? 'ok' : 'bad'}>{lucy ? `آخر نداء ${when(lucy.lastSeenAt)}` : 'لسه مفيش نداء مسجل'}</span>
      </div>
      <div className="audit-row">
        <span>مهمة تحديث ملفات Drive</span>
        <span className={refresh ? 'ok' : 'bad'}>{refresh ? `آخر تحديث ${when(refresh.lastSeenAt)}` : 'لسه مفيش تحديث مسجل'}</span>
      </div>
      <div className="audit-row">
        <span>اللوحة نفسها</span>
        <span>شباك وكنترول — مش وكيل</span>
      </div>
    </section>
  );
}

export function ToolsPlanet() {
  return (
    <section className="glass settings">
      <h2>اللي اللوحة بتعرضه للنداء</h2>
      <p>دي الـ endpoints اللي موجودة فعلاً في التطبيق، وكلها بتحتاج مفتاح. مفيش أداة هنا مش متنفذة.</p>
      {SURFACE.map((s) => (
        <div key={s.method + s.path} className="audit-row">
          <span>
            <span className="mono" style={{ color: 'var(--rose)' }}>{s.method}</span>{' '}
            <span className="mono">{s.path}</span>
            <div style={{ fontSize: 11.5, color: 'var(--muted-2)' }}>{s.what}</div>
          </span>
          <span className="mono" style={{ fontSize: 11 }}>{s.who}</span>
        </div>
      ))}
    </section>
  );
}

export function DevicesPlanet() {
  return (
    <section className="glass settings closed-panel">
      <h2>الأجهزة — مقفولة</h2>
      <p>
        مفيش مصدر حقيقي لبيانات الأجهزة دلوقتي: اللوحة مش موصولة بأي جهاز ومفيش تليمتري بتوصلها. عشان كده الكوكب ده مقفول
        ومش بيعرض أي نشاط، بدل ما يبان حي وهو مش حي.
      </p>
      <p>لما يبقى فيه مصدر فعلي (أي جهاز بيبعت بيانات)، الكوكب ده يتفتح ببياناته الحقيقية.</p>
    </section>
  );
}

