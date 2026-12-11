'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MEMORY_KINDS,
  MEMORY_KIND_LABEL,
  owners,
  STATUSES,
  STATUS_LABEL,
  isManual,
  val,
} from '@/lib/types';
import type { Board, MemoryCard, MemoryKind, Note, NoteTarget, Project, Status, Step, Task } from '@/lib/types';
import { PLANETS, planetStat, type PlanetId } from './Cosmos';
import { pickStart, type StartPick } from '@/lib/start';
import { AccountsPlanet, AgentsPlanet, DevicesPlanet, FilesPlanet, GovernancePlanet, PlanetHead, ProvidersPlanet, ToolsPlanet } from './Planets';
import { NoteButton, NoteDialog, NoteStrip } from './Notes';
import Cosmos3D, { type CosmosSel, type SpendView, EXPENSES_SEL_ID } from './Cosmos3D';
import GoalPanel, { GoalStrip, RootBand } from './GoalCard';
import GoalsPlanet from './Goals';
import TodayCard from './Today';
import ThemeToggle from './ThemeToggle';
import type { Pick } from '@/lib/today';
import type { Goal, GoalView, Priority } from '@/lib/goals';
import WelcomeVoice from './WelcomeVoice';
import Strip14 from './Strip14';
import ExpensesPlanet from './Expenses';
import type { Ledger } from '@/lib/ledger-core';
import { colorForProject, daysSince, ageLabel } from '@/lib/colors';
import { BOARD_TZ, CREDIT, creditLine } from '@/lib/board-config';

const uid = () => Math.random().toString(36).slice(2, 9);
const shortDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const stamp = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const CONF_LABEL: Record<string, string> = { low: 'ثقة قليلة', medium: 'ثقة متوسطة', high: 'ثقة عالية' };

function WhyPanel({
  why,
  label,
  onChange,
}: {
  why?: any;
  label?: string;
  onChange: (key: string, value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const conf = why?.confidence?.v as string | undefined;
  const rows: [string, string, any][] = [
    ['decision', 'القرار', why?.decision],
    ['reason', 'السبب', why?.reason],
    ['rejected', 'البديل اللي رفضته', why?.rejected],
    ['unsure', 'اللي مش متأكدة منه', why?.unsure],
    ['next', 'الخطوة الجاية', why?.next],
  ];
  const rowStyle = { display: 'grid', gridTemplateColumns: '104px minmax(0, 1fr)', gap: 8, fontSize: 12, alignItems: 'center' } as const;
  return (
    <div className="why">
      <button className="ghostbtn whybtn" onClick={() => setOpen((v) => !v)} title={label}>
        ليه؟ {conf ? <span className="conf mono">{CONF_LABEL[conf] || conf}</span> : null}
      </button>
      {open && (
        <div className="whybody" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px', marginTop: 6, display: 'grid', gap: 6 }}>
          {rows.map(([key, k, v]) => (
            <div key={key} style={rowStyle}>
              <span style={{ color: 'var(--muted-2)' }}>{k}</span>
              <input
                className={`g-input ${isManual(v) ? 'manual' : ''}`}
                style={{ fontSize: 12 }}
                placeholder="لسه فاضية"
                value={v?.v || ''}
                onChange={(e) => onChange(key, e.target.value)}
              />
            </div>
          ))}
          <div style={rowStyle}>
            <span style={{ color: 'var(--muted-2)' }}>الثقة</span>
            <select
              className={`g-input ${isManual(why?.confidence) ? 'manual' : ''}`}
              style={{ fontSize: 12 }}
              value={conf || ''}
              onChange={(e) => onChange('confidence', e.target.value)}
            >
              <option value="">لسه فاضية</option>
              <option value="low">ثقة قليلة</option>
              <option value="medium">ثقة متوسطة</option>
              <option value="high">ثقة عالية</option>
            </select>
          </div>
          {!why && <div className="hint">لسه لوسي ما كتبتش التفكير هنا. اللي تكتبه بإيدك بيفضل ملكك، ومزامنتها مش بتكتب فوقه.</div>}
        </div>
      )}
    </div>
  );
}

export default function Dashboard({ owner, demo = false }: { owner: string; demo?: boolean }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [save, setSave] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const hudRef = useRef<HTMLDivElement | null>(null);
  // the clock at the top of the HUD: board time, refreshed every half minute
  const [nowTick, setNowTick] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const clockTime = new Intl.DateTimeFormat('en-GB', { timeZone: BOARD_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(nowTick);
  const clockDate = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: BOARD_TZ, weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' }).format(nowTick);

  const [savedAt, setSavedAt] = useState('');
  const [view, setView] = useState<'cosmos' | PlanetId | 'settings'>('cosmos');
  // a view can be opened directly, so a link can land on مصاريف or any planet
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('view');
    if (wanted) setView(wanted as 'cosmos' | PlanetId | 'settings');
  }, []);
  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<Status[]>([]);
  const [ownerFilter, setOwnerFilter] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<MemoryKind[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [editingMem, setEditingMem] = useState<string | null>(null);
  const [memDraft, setMemDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [newMem, setNewMem] = useState({ kind: 'work' as MemoryKind, group: 'work' as 'work' | 'personal', text: '', source: '' });
  const [editVersion, setEditVersion] = useState(0);
  const [cosmosMode, setCosmosMode] = useState(false);
  const [cosmosSel, setCosmosSel] = useState<CosmosSel | null>(null);
  // one instrument in the HUD opens the system cards; it is a door, not a second column
  const [hudMenu, setHudMenu] = useState(false);
  // «ابدأ من هنا»: the one task the rule picked, and the line that says why
  const [startPick, setStartPick] = useState<StartPick | null>(null);
  const [startWhy, setStartWhy] = useState<string>('');
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  // a file moon, or a star of الذاكرة, was clicked in the cosmos
  const [fileOpen, setFileOpen] = useState<{ id: string; projectId: string } | null>(null);
  const [memOpen, setMemOpen] = useState<string | null>(null);
  // one project open at a time: the grid is the default, a card opens its own project
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [showDecisions, setShowDecisions] = useState(false);
  const [folded, setFolded] = useState<string[]>([]);
  // the expense ledger is its own document, so it is fetched separately from the board
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [expSummary, setExpSummary] = useState<any>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [rootGoals, setRootGoals] = useState<Goal[]>([]);
  const [priorities, setPriorities] = useState<Priority[]>([]);
  const [goalViews, setGoalViews] = useState<Record<string, GoalView>>({});
  const [goalBusy, setGoalBusy] = useState<string | null>(null);
  const [priBusy, setPriBusy] = useState<string | null>(null);
  const panelBodyRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<Board | null>(null);
  boardRef.current = board;
  const deletedRef = useRef<string[]>([]);
  function markDeleted(id: string) {
    if (!deletedRef.current.includes(id)) deletedRef.current.push(id);
  }

  // There is no top bar any more. What sits above the shell now is the root band,
  // so the shell takes the screen minus that band, and the sticky toolbar inside a
  // panel still lands at the shell's top edge.
  useEffect(() => {
    let raf = 0;
    let tries = 0;
    let ro: ResizeObserver | undefined;
    let set: (() => void) | undefined;
    const attach = () => {
      const el = document.querySelector('.root-band') as HTMLElement | null;
      if (!el) {
        if (tries++ < 120) raf = requestAnimationFrame(attach);
        else document.documentElement.style.setProperty('--topbar-h', '0px');
        return;
      }
      set = () => document.documentElement.style.setProperty('--topbar-h', `${Math.round(el.getBoundingClientRect().height)}px`);
      set();
      ro = new ResizeObserver(set);
      ro.observe(el);
      window.addEventListener('resize', set);
    };
    attach();
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      if (set) window.removeEventListener('resize', set);
    };
  }, [board]);

  // the dock at the top-right owns that corner, so the cards column starts under it
  useEffect(() => {
    let tries = 0;
    let raf = 0;
    let ro: ResizeObserver | undefined;
    let set: (() => void) | undefined;
    const attach = () => {
      const el = document.querySelector('.branddock') as HTMLElement | null;
      if (!el) {
        if (tries++ < 120) raf = requestAnimationFrame(attach);
        else document.documentElement.style.setProperty('--brandh', '0px');
        return;
      }
      set = () => document.documentElement.style.setProperty('--brandh', `${Math.round(el.getBoundingClientRect().height)}px`);
      set();
      ro = new ResizeObserver(set);
      ro.observe(el);
      window.addEventListener('resize', set);
    };
    attach();
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      if (set) window.removeEventListener('resize', set);
    };
  }, [board]);

  // the floating HUD owns the top-left of the canvas; panels start below it
  useEffect(() => {
    const el = hudRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--hud-h', `${Math.round(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener('resize', set);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', set);
    };
  }, [board]);

  // at 390 the cards sit above the cosmos, so the panel needs the rail's real height
  useEffect(() => {
    let raf = 0;
    let ro: ResizeObserver | undefined;
    let set: (() => void) | undefined;
    const attach = () => {
      const el = document.querySelector('.rail') as HTMLElement | null;
      if (!el) { raf = requestAnimationFrame(attach); return; }
      set = () => document.documentElement.style.setProperty('--rail-h', `${Math.round(el.getBoundingClientRect().height)}px`);
      set();
      ro = new ResizeObserver(set);
      ro.observe(el);
      window.addEventListener('resize', set);
    };
    attach();
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      if (set) window.removeEventListener('resize', set);
    };
  }, [board]);

  useEffect(() => {
    fetch('/api/state')
      .then((r) => {
        if (r.status === 401) { window.location.href = '/login'; throw new Error('unauth'); }
        return r.json();
      })
      .then((d) => { setBoard(d.state); setSavedAt(d.state?.updatedAt || ''); })
      .catch(() => setLoadErr(true));
  }, []);

  useEffect(() => {
    if (!editVersion) return;
    let active = true;
    setSave('saving');
    const t = setTimeout(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch('/api/state', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ state: boardRef.current, deleted: deletedRef.current }),
          });
          if (r.status === 401) { window.location.href = '/login'; return; }
          if (r.ok) {
            const result = await r.json();
            deletedRef.current = [];
            if (active) { setSave('saved'); setSavedAt(result.updatedAt); }
            return;
          }
        } catch {
          /* network hiccup: try again */
        }
        await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
      }
      if (active) setSave('error');
    }, 500);
    return () => { active = false; clearTimeout(t); };
  }, [editVersion]);

  function upd(fn: (b: Board) => void) {
    setEditVersion((v) => v + 1);
    setBoard((prev) => {
      if (!prev) return prev;
      const next: Board = JSON.parse(JSON.stringify(prev));
      fn(next);
      next.updatedAt = new Date().toISOString();
      return next;
    });
  }

  function notesAt(kind: NoteTarget['kind'], ids: Partial<NoteTarget> = {}): Note[] {
    const all = board?.notes || [];
    return all.filter(
      (n) =>
        n.target.kind === kind &&
        (ids.projectId ?? '') === (n.target.projectId ?? '') &&
        (ids.stepId ?? '') === (n.target.stepId ?? '') &&
        (ids.taskId ?? '') === (n.target.taskId ?? '') &&
        (ids.memoryId ?? '') === (n.target.memoryId ?? ''),
    );
  }

  async function sendNote(text: string) {
    if (!noteTarget) return;
    for (let attempt = 0; attempt < 3; attempt++) {
      let r: Response | null = null;
      try {
        r = await fetch('/api/notes', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text, target: noteTarget }),
        });
      } catch {
        r = null;
      }
      if (r?.ok) {
        const d = await r.json();
        setBoard((b) => b ? { ...b, notes: [...(b.notes || []).filter((n) => n.id !== d.note.id), d.note as Note] } : b);
        return;
      }
      if (r && r.status === 401) { window.location.href = '/login'; throw new Error('note failed'); }
      await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
    }
    throw new Error('note failed');
  }

  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const r = await fetch('/api/notes');
        if (!r.ok) return;
        const d = await r.json();
        setBoard((prev) => (prev ? { ...prev, notes: d.notes || [] } : prev));
      } catch {
        /* keep the last copy */
      }
    }, 60000);
    return () => clearInterval(t);
  }, []);

  async function refreshBoard() {
    try {
      const r = await fetch('/api/state');
      if (!r.ok) return;
      const d = await r.json();
      if (d?.state) setBoard(d.state);
    } catch {
      /* keep the copy on screen */
    }
  }

  useEffect(() => {
    try {
      setCosmosMode(window.localStorage.getItem('lb_projects_view') === 'cosmos');
    } catch {
      /* no storage: stay on the list */
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('lb_projects_view', cosmosMode ? 'cosmos' : 'list');
    } catch {
      /* ignore */
    }
  }, [cosmosMode]);

  useEffect(() => {
    if (!focusTaskId) return;
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`.panel-body [data-task-id="${focusTaskId}"]`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('cosmo-flash');
      setTimeout(() => el.classList.remove('cosmo-flash'), 2200);
      setFocusTaskId(null);
    }, 260);
    return () => clearTimeout(t);
  }, [focusTaskId]);

  useEffect(() => {
    if (!cosmosSel) return;
    const box = drawerRef.current;
    if (!box) return;
    const id = cosmosSel.taskId || cosmosSel.stepId;
    if (!id) return;
    const t = setTimeout(() => {
      const el = box.querySelector<HTMLElement>(`[data-task-id="${id}"], [data-step-id="${id}"]`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('cosmo-flash');
      setTimeout(() => el.classList.remove('cosmo-flash'), 1800);
    }, 120);
    return () => clearTimeout(t);
  }, [cosmosSel]);

  function setField<T>(select: (b: Board) => T | undefined, key: string, value: string) {
    upd((b) => {
      const obj = select(b);
      if (obj) (obj as any)[key] = { v: value, src: 'manual', at: new Date().toISOString() };
    });
  }

  /** A why key he typed himself: stored manual, so a later sync never overwrites it. */
  function setWhy(select: (b: Board) => any, key: string, value: string) {
    upd((b) => {
      const obj = select(b);
      if (!obj) return;
      obj.why = { ...(obj.why || {}), [key]: { v: value, src: 'manual', at: new Date().toISOString() } };
    });
  }

  // the expenses body draws the live ledger: paid this month, plus what is still due
  const spend = useMemo<SpendView | null>(() => {
    const sm = expSummary;
    if (!sm) return null;
    const cats = new Map<string, { id: string; name: string; total: number }>();
    for (const c of sm.byCategory || []) {
      if (c.total > 0) cats.set(c.id, { id: c.id, name: c.name, total: c.total });
    }
    for (const d of sm.dueOpen || []) {
      const id = d.category;
      if (!id) continue;
      const cur = cats.get(id) || { id, name: d.categoryName || id, total: 0 };
      if (typeof d.amount === 'number') cur.total += d.amount;
      cats.set(id, cur);
    }
    const categories = [...cats.values()].sort((a, b) => b.total - a.total);
    return {
      total: sm.total || 0,
      due: sm.dueTotal || 0,
      limit: sm.limit ?? null,
      pct: sm.pct ?? null,
      warn: sm.warn ?? null,
      categories,
      count: categories.length,
    };
  }, [expSummary]);

  // goals come from the goal store: a synced one carries its source and read time
  const loadGoals = useCallback(async () => {
    try {
      const res = await fetch('/api/goals', { cache: 'no-store' });
      if (!res.ok) return;
      const j = await res.json();
      setRootGoals(j.root || []);
      setGoals(j.goals || []);
      setPriorities(j.priorities || []);
      setGoalViews(j.views || {});
    } catch {
      /* the section says it has nothing yet */
    }
  }, []);

  const checkInGoal = useCallback(async (goalId: string, value?: number) => {
    setGoalBusy(goalId);
    try {
      const res = await fetch('/api/goals/checkin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ goalId, value }),
      });
      if (res.ok) await loadGoals();
    } catch {
      /* the button stays; nothing was recorded */
    } finally {
      setGoalBusy(null);
    }
  }, [loadGoals]);

  const togglePriority = useCallback(async (id: string, done: boolean) => {
    setPriBusy(id);
    try {
      const res = await fetch('/api/goals/priority', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, done }),
      });
      if (res.ok) await loadGoals();
    } catch {
      /* nothing changed */
    } finally {
      setPriBusy(null);
    }
  }, [loadGoals]);

  const loadLedger = useCallback(async () => {
    try {
      const res = await fetch('/api/expenses');
      if (!res.ok) return;
      const j = await res.json();
      setLedger(j.ledger || null);
      setExpSummary(j.summary || null);
    } catch {
      /* the board stays usable; the section says it has nothing yet */
    }
  }, []);
  useEffect(() => {
    loadLedger();
    loadGoals();
  }, [loadLedger, loadGoals]);
  // a tab left open keeps yesterday's numbers: pull the ledger again when it comes back
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') loadLedger();
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [loadLedger]);

  const stats = useMemo(() => {
    const all: Task[] = [];
    board?.projects.forEach((p) => p.steps.forEach((s) => s.tasks.forEach((t) => all.push(t))));
    return {
      open: all.filter((t) => val(t.status) !== 'done').length,
      blocked: all.filter((t) => val(t.status) === 'blocked').length,
      onOwner: all.filter((t) => val(t.status) === 'waiting' && val(t.owner) === owner).length,
      done: all.filter((t) => val(t.status) === 'done').length,
      pendingMem: (board?.memories || []).filter((m) => (m.corrections || []).some((c) => c.status === 'pending')).length,
      notesOpen: (board?.notes || []).filter((n) => n.status === 'open').length,
      filesCount: (board?.projects || []).reduce((acc, p) => acc + (p.files?.length || 0), 0),
      staleCount: (board?.projects || []).filter((p) => {
        if (!(p.files?.length)) return false;
        const h = p.filesRefreshedAt ? (Date.now() - new Date(p.filesRefreshedAt).getTime()) / 3_600_000 : null;
        return h === null || h > 72;
      }).length,
    };
  }, [board]);
  // opening a panel or a project always starts at the top, never mid-list
  useEffect(() => {
    const el = panelBodyRef.current;
    if (el) el.scrollTop = 0;
  }, [view, openProjectId, cosmosMode]);
  const railStats = {
    ...stats,
    memPending: stats.pendingMem,
    spendMonth: expSummary?.total ?? null,
    spendLimit: expSummary?.limit ?? null,
    spendPct: expSummary?.pct ?? null,
    spendWarn: expSummary?.warn ?? null,
    goalsCount: goals.length,
    goalsDue: goals.filter((g) => goalViews[g.id]?.due).length,
  };
  // the panel carries its own cosmos in cosmos mode, so the background one pauses then
  const showBgCosmos = !(view === 'projects' && cosmosMode);

  if (loadErr) {
    return <div className="wrap" style={{ paddingTop: 40 }}><div className="banner">مش عارفة أجيب البيانات دلوقتي. جرّب تحديث الصفحة.</div></div>;
  }
  if (!board) {
    return <div className="wrap" style={{ paddingTop: 40 }}><div className="hint">بتحمّل…</div></div>;
  }

  const active = statusFilter.length > 0 || ownerFilter.length > 0 || q.trim().length > 0;
  const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  function matchesTask(t: Task) {
    if (statusFilter.length && !statusFilter.includes(val(t.status) as Status)) return false;
    if (ownerFilter.length && !ownerFilter.includes(val(t.owner))) return false;
    if (q.trim()) {
      const hay = `${val(t.title)} ${val(t.note)} ${val(t.owner)}`.toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  }

  function visibleSteps(p: Project): Step[] {
    if (!active) return p.steps;
    return p.steps.filter((s) => {
      const hit =
        (!q.trim() || `${val(s.name)} ${val(s.note)}`.toLowerCase().includes(q.trim().toLowerCase())) &&
        (!statusFilter.length || statusFilter.includes(val(s.status) as Status)) &&
        (!ownerFilter.length || ownerFilter.includes(val(s.owner)));
      return hit || s.tasks.some(matchesTask);
    });
  }

  const visibleProjects = (list: Project[]) =>
    active
      ? list.filter((p) => visibleSteps(p).length > 0 || (q.trim() && `${val(p.name)} ${val(p.goal)}`.toLowerCase().includes(q.trim().toLowerCase())))
      : list;

  const actives = visibleProjects(board.projects.filter((p) => p.kind !== 'parked'));
  const parked = visibleProjects(board.projects.filter((p) => p.kind === 'parked'));
  const openProject = openProjectId ? board.projects.find((p) => p.id === openProjectId) || null : null;
  const openTasks = openProject ? openProject.steps.flatMap((st) => st.tasks) : [];
  const openDone = openTasks.filter((tk) => val(tk.status) === 'done').length;
  const decisions = (board as any).decisions || [];
  const hidden = board.settings?.hiddenKinds || [];
  const memKinds = MEMORY_KINDS.filter((k) => !hidden.includes(k));
  // the system cards keep their own cards in the column; this is only a second door
  const instruments: Array<{ id: PlanetId | 'settings'; name: string; glyph: string }> = [
    ...PLANETS.filter((p) => ['governance', 'agents', 'providers', 'tools', 'accounts', 'devices'].includes(p.id)),
    // الديمو مالوش إعدادات: اللي فاضل هو الخروج.
    ...(demo ? [] : [{ id: 'settings' as const, name: 'الإعدادات', glyph: '⚙' }]),
  ];
  // every Drive file the board knows, with the project that owns it (empty when none does)
  const fileIndex = (() => {
    const m = new Map<string, { name: string; url: string; mimeType: string; modified?: string; projectName: string }>();
    for (const p of board.projects) {
      for (const f of p.files || []) m.set(f.id, { name: f.name, url: f.url, mimeType: f.mimeType, modified: f.modified, projectName: val(p.name) });
    }
    for (const f of board.snapshot?.files || []) {
      if (!m.has(f.id)) m.set(f.id, { name: f.name, url: f.url, mimeType: f.mimeType, modified: f.modified, projectName: '' });
    }
    return m;
  })();

  // «ابدأ من هنا»: one click picks the smallest ready task and opens it where it lives
  function startHere() {
    const pick = board ? pickStart(board, owner) : null;
    if (!pick) {
      // nothing is ready: still open something real, so the card is never a dead click
      setStartPick(null);
      setStartWhy('مفيش تاسك جاهز عليك دلوقتي (كله متوقف أو مستني حد أو خلص) — فتحتلك المشاريع.');
      setCosmosMode(false);
      setCosmosSel(null);
      setView('projects');
      const openOnes = (board?.projects || []).filter((p) => p.kind !== 'parked');
      if (openOnes.length === 1) setOpenProjectId(openOnes[0].id);
      else if (openOnes.length > 1) setOpenProjectId(null);
      return;
    }
    setStartPick(pick);
    setStartWhy(pick.reason);
    setCosmosMode(false);
    setCosmosSel(null);
    setView('projects');
    setOpenProjectId(pick.projectId);
    setFocusTaskId(pick.taskId);
  }

  async function logout() {
    if (!confirm('تخرج من اللوحة؟')) return;
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.href = '/login';
    }
  }

  // the newest time the board holds for a task: any field it wrote, or its why block
  function lastTouched(t: Task): string | null {
    const stamps: string[] = [];
    for (const v of Object.values(t as any)) {
      if (v && typeof v === 'object') {
        if (typeof (v as any).at === 'string') stamps.push((v as any).at);
        else for (const inner of Object.values(v as any)) {
          if (inner && typeof inner === 'object' && typeof (inner as any).at === 'string') stamps.push((inner as any).at);
        }
      }
    }
    if (!stamps.length) return null;
    return stamps.sort().pop() || null;
  }

  /* ---------------- goals ---------------- */
  function goalsOf(projectId: string) {
    return goals.filter((g) => g.projectId === projectId && !g.archived && goalViews[g.id]);
  }
  function projectNameOf(id: string) {
    const p = (board?.projects || []).find((x) => x.id === id);
    return p ? val(p.name) : 'مشروع مش موجود';
  }

  /* ---------------- project card (the grid, before opening one) ---------------- */
  function projectCard(p: Project) {
    const tasks = p.steps.flatMap((s) => s.tasks);
    const done = tasks.filter((t) => val(t.status) === 'done').length;
    const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
    const conf = (p as any).why?.confidence?.v as string | undefined;
    const col = colorForProject(board?.projects || [], p.id);
    return (
      <button
        key={p.id}
        className={`pcard glass s-${val(p.status)}${p.kind === 'parked' ? ' parked' : ''}`}
        style={{ borderColor: col.edge, boxShadow: `0 18px 48px rgba(0,0,0,.42), inset 0 1px 0 rgba(255,236,226,.06), 0 0 0 1px ${col.glow}` }}
        onClick={() => { setOpenProjectId(p.id); setFocusId(null); }}
        title={`افتح ${val(p.name)}`}
      >
        <span className="pc-top">
          <span className="pc-name"><i className="pdot" style={{ background: col.hex, boxShadow: `0 0 8px ${col.edge}` }} />{val(p.name)}</span>
          <span className={`pc-status s-${val(p.status)}`}><i className={`dot ${val(p.status)}`} />{STATUS_LABEL[val(p.status)]}</span>
        </span>
        <span className="pc-goal">{val(p.goal) || 'لسه مفيش هدف مسجل'}</span>
        {goalsOf(p.id).filter((g) => g.kind === 'number').slice(0, 1).map((g) => (
          <GoalStrip key={g.id} g={g} v={goalViews[g.id]} />
        ))}
        <span className="pc-foot">
          <span className="mono">{p.steps.length} خطوة · {tasks.length} تاسك · {done} خلصوا</span>
          <span className="pc-why">ليه؟ {conf ? CONF_LABEL[conf] || conf : 'لسه مفيش'}</span>
        </span>
        <span className="bar"><i style={{ width: `${pct}%`, background: col.hex }} /></span>
      </button>
    );
  }

  /* ---------------- project block ---------------- */
  function renderProject({ p }: { p: Project }) {
    const tasks = p.steps.flatMap((s) => s.tasks);
    const done = tasks.filter((t) => val(t.status) === 'done').length;
    const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
    const steps = visibleSteps(p);
    const col = colorForProject(board?.projects || [], p.id);
    return (
      <section className={`glass project s-${val(p.status)} ${p.kind === 'parked' ? 'parked' : ''}`} style={{ borderColor: col.edge }}>
        <GoalPanel goals={goalsOf(p.id)} views={goalViews} onCheckin={checkInGoal} busyId={goalBusy} />
        <div className="p-head">
          <div className="p-title">
            <span className="p-title-row"><i className="pdot" style={{ background: col.hex, boxShadow: `0 0 8px ${col.edge}` }} />
            <input
              className={`g-input ${isManual(p.name) ? 'manual' : ''}`}
              dir="auto"
              style={{ fontSize: 16, fontWeight: 600 }}
              value={val(p.name)}
              autoFocus={focusId === p.id}
              onFocus={() => setFocusId(null)}
              onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id), 'name', e.target.value)}
            /></span>
            <input
              className={`g-input ${isManual(p.goal) ? 'manual' : ''}`}
              dir="auto"
              style={{ fontSize: 12, color: 'var(--muted)' }}
              placeholder="هدف المشروع…"
              value={val(p.goal)}
              onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id), 'goal', e.target.value)}
            />
          </div>
          <div className="p-meta">
            <select
              className="g-input status-sel"
              data-s={val(p.status)}
              style={{ width: 110, fontSize: 12 }}
              value={val(p.status)}
              onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id), 'status', e.target.value)}
            >
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
            <select
              className="g-input"
              style={{ width: 84, fontSize: 12, color: 'var(--muted)' }}
              value={val(p.owner)}
              onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id), 'owner', e.target.value)}
            >
              {owners(owner).map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <span className="chip"><b className="mono">{done}</b>/<span className="mono">{tasks.length}</span></span>
            {p.kind === 'parked' && <span className="parked-tag">مش شغال عليه دلوقتي</span>}
            <NoteButton
              count={notesAt('project', { projectId: p.id }).filter((n) => n.status === 'open').length}
              onClick={() => setNoteTarget({ kind: 'project', projectId: p.id, label: `مشروع: ${val(p.name)}` })}
            />
            <button
              className="iconbtn"
              title="امسح المشروع"
              onClick={() => { if (confirm(`نمسح "${val(p.name)}" وكل اللي جواه؟`)) { markDeleted(p.id); upd((b) => { b.projects = b.projects.filter((x) => x.id !== p.id); }); } }}
            >×</button>
          </div>
        </div>
        {tasks.length > 0 && <div className="bar"><i style={{ width: `${pct}%`, background: col.hex }} /></div>}
        <div className="p-note">
          <input
            className="g-input"
            style={{ fontSize: 11.5, color: 'var(--muted-2)' }}
            placeholder="ملاحظة على المشروع…"
            value={val(p.note)}
            onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id), 'note', e.target.value)}
          />
        </div>

        <WhyPanel
          why={(p as any).why}
          label={val(p.name)}
          onChange={(k, v) => setWhy((b) => b.projects.find((x) => x.id === p.id), k, v)}
        />

        <div className="files">
          <span className="files-label">ملفات Drive</span>
          {p.files.length === 0 && <span className="files-label">مفيش ملفات متسجلة للمشروع ده.</span>}
          {p.files.map((f) => (
            <a key={f.id} className="filelink" href={f.url} target="_blank" rel="noopener noreferrer" title={f.name}>
              <span className="ico">{f.mimeType?.includes('folder') ? '▤' : f.mimeType?.includes('spreadsheet') ? '▦' : f.mimeType?.includes('video') ? '▶' : '▧'}</span>
              <span className="col">
                <span className="nm">{f.name}</span>
                {f.modified && <span className="dt mono">{shortDate(f.modified)}</span>}
              </span>
            </a>
          ))}
          {(() => {
            const hrs = p.filesRefreshedAt ? (Date.now() - new Date(p.filesRefreshedAt).getTime()) / 3_600_000 : null;
            const stale = p.files.length > 0 && (hrs === null || hrs > 72);
            return (
              <>
                {p.filesRefreshedAt && (
                  <span className={`files-meta mono${stale ? ' stale' : ''}`}>آخر تحديث من Drive: {stamp(p.filesRefreshedAt)}</span>
                )}
                {stale && <span className="stale-chip">اللستة قديمة — محتاجة تحديث من لوسي</span>}
              </>
            );
          })()}
        </div>

        <NoteStrip notes={notesAt('project', { projectId: p.id })} />

        {steps.map((s) => (
          <div key={s.id} className={`step${folded.includes(s.id) ? ' folded' : ''}`} data-step-id={s.id}>
            <div className="step-head">
              <button
                className="iconbtn foldbtn"
                title={folded.includes(s.id) ? 'افتح الخطوة وتاسكاتها' : 'اقفل الخطوة'}
                onClick={() => setFolded((f) => (f.includes(s.id) ? f.filter((x) => x !== s.id) : [...f, s.id]))}
              >{folded.includes(s.id) ? '▸' : '▾'}</button>
              <input
                className={`g-input step-name ${isManual(s.name) ? 'manual' : ''}`}
                dir="auto"
                value={val(s.name)}
                onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id), 'name', e.target.value)}
              />
              <div className="step-meta">
                <select
                  className="g-input status-sel"
                  data-s={val(s.status)}
                  style={{ width: 106, fontSize: 11.5 }}
                  value={val(s.status)}
                  onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id), 'status', e.target.value)}
                >
                  {STATUSES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}
                </select>
                <select
                  className="g-input"
                  style={{ width: 80, fontSize: 11.5, color: 'var(--muted)' }}
                  value={val(s.owner)}
                  onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id), 'owner', e.target.value)}
                >
                  {owners(owner).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                <input
                  type="date"
                  data-empty={!val(s.nextCheck)}
                  className="g-input mono"
                  style={{ width: 128, fontSize: 11 }}
                  value={val(s.nextCheck)}
                  onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id), 'nextCheck', e.target.value)}
                />
                <NoteButton
                  count={notesAt('step', { projectId: p.id, stepId: s.id }).filter((n) => n.status === 'open').length}
                  onClick={() => setNoteTarget({ kind: 'step', projectId: p.id, stepId: s.id, label: `${val(p.name)} / ${val(s.name)}` })}
                />
                {folded.includes(s.id) && <span className="chip mono" title="عدد التاسكات">{s.tasks.length} تاسك</span>}
                <button
                  className="iconbtn"
                  title="امسح الخطوة"
                  onClick={() => { if (confirm(`نمسح الخطوة "${val(s.name)}"؟`)) { markDeleted(s.id); upd((b) => { const x = b.projects.find((y) => y.id === p.id); if (x) x.steps = x.steps.filter((y) => y.id !== s.id); }); } }}
                >×</button>
              </div>
            </div>
            {!folded.includes(s.id) && (<>
            <input
              className="g-input"
              style={{ fontSize: 11.5, color: 'var(--muted-2)' }}
              placeholder="ملاحظة على الخطوة…"
              value={val(s.note)}
              onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id), 'note', e.target.value)}
            />
            <NoteStrip notes={notesAt('step', { projectId: p.id, stepId: s.id })} />
            <WhyPanel
              why={(s as any).why}
              label={val(s.name)}
              onChange={(k, v) => setWhy((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id), k, v)}
            />
            <div className="tasks">
              {(active ? s.tasks.filter(matchesTask) : s.tasks).map((t) => (
                <div key={t.id} data-task-id={t.id} className={`task ${val(t.status) === 'done' ? 'done' : ''}`}>
                  <div className="t-status-wrap">
                    <select
                      className="g-input status-sel t-status"
                      data-s={val(t.status)}
                      style={{ fontSize: 11.5 }}
                      value={val(t.status)}
                      onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id)?.tasks.find((x) => x.id === t.id), 'status', e.target.value)}
                    >
                      {STATUSES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}
                    </select>
                    {(val(t.status) === 'blocked' || val(t.status) === 'waiting') && (() => {
                      const d = daysSince(lastTouched(t));
                      return (
                        <span className={`t-age mono${d === null ? ' unknown' : ''}`} title={d === null ? 'اللوحة مش حافظة وقت آخر حركة للتاسك ده' : `آخر حركة: ${ageLabel(d)}`}>
                          · {ageLabel(d)}
                        </span>
                      );
                    })()}
                  </div>
                  <textarea
                    className={`g-input t-title ${isManual(t.title) ? 'manual' : ''}`}
                    rows={1}
                    dir="auto"
                    value={val(t.title)}
                    autoFocus={focusId === t.id}
                    onFocus={() => setFocusId(null)}
                    ref={(el) => {
                      if (el) {
                        el.style.height = 'auto';
                        el.style.height = `${el.scrollHeight}px`;
                      }
                    }}
                    onInput={(e) => {
                      const el = e.currentTarget;
                      el.style.height = 'auto';
                      el.style.height = `${el.scrollHeight}px`;
                    }}
                    onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id)?.tasks.find((x) => x.id === t.id), 'title', e.target.value)}
                  />
                  <select
                    className="g-input t-owner"
                    style={{ fontSize: 11.5, color: 'var(--muted)' }}
                    value={val(t.owner)}
                    onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id)?.tasks.find((x) => x.id === t.id), 'owner', e.target.value)}
                  >
                    {owners(owner).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <input
                    type="date"
                    data-empty={!val(t.due)}
                    className="g-input t-due mono"
                    style={{ fontSize: 11 }}
                    value={val(t.due)}
                    onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id)?.tasks.find((x) => x.id === t.id), 'due', e.target.value)}
                  />
                  <div className="t-note-wrap">
                    <input
                      className="g-input t-note"
                      placeholder="آخر تحديث…"
                      value={val(t.note)}
                      onChange={(e) => setField((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id)?.tasks.find((x) => x.id === t.id), 'note', e.target.value)}
                    />
                    <NoteButton
                      count={notesAt('task', { projectId: p.id, stepId: s.id, taskId: t.id }).filter((n) => n.status === 'open').length}
                      onClick={() => setNoteTarget({ kind: 'task', projectId: p.id, stepId: s.id, taskId: t.id, label: `${val(p.name)} / ${val(s.name)} / ${val(t.title)}` })}
                    />
                  </div>
                  <button
                    className="iconbtn"
                    title="امسح التاسك"
                    onClick={() => { markDeleted(t.id); upd((b) => { const x = b.projects.find((y) => y.id === p.id)?.steps.find((y) => y.id === s.id); if (x) x.tasks = x.tasks.filter((y) => y.id !== t.id); }); }}
                  >×</button>
                  <NoteStrip notes={notesAt('task', { projectId: p.id, stepId: s.id, taskId: t.id })} />
                  <div style={{ gridColumn: '1 / -1' }}>
                    <WhyPanel
                      why={(t as any).why}
                      label={val(t.title)}
                      onChange={(k, v) => setWhy((b) => b.projects.find((x) => x.id === p.id)?.steps.find((x) => x.id === s.id)?.tasks.find((x) => x.id === t.id), k, v)}
                    />
                  </div>
                </div>
              ))}
              {s.tasks.length === 0 && <div className="empty">مفيش تاسكات تحت الخطوة دي.</div>}
            </div>
            <div style={{ marginTop: 6 }}>
              <button
                className="ghostbtn"
                onClick={() => upd((b) => {
                  const x = b.projects.find((y) => y.id === p.id)?.steps.find((y) => y.id === s.id);
                  if (!x) return;
                  const id = 't-' + uid();
                  x.tasks.push({ id, title: { v: 'تاسك جديد', src: 'manual' }, status: { v: 'not_started', src: 'manual' }, owner: { v: 'لوسي', src: 'manual' }, due: { v: '', src: 'manual' }, note: { v: '', src: 'manual' } });
                  setFocusId(id);
                })}
              >+ تاسك</button>
            </div>
            </>)}
          </div>
        ))}

        <div style={{ padding: '10px 15px 12px', borderTop: '1px solid var(--line)' }}>
          <button
            className="ghostbtn"
            onClick={() => upd((b) => {
              const x = b.projects.find((y) => y.id === p.id);
              if (!x) return;
              const id = 's-' + uid();
              x.steps.push({ id, name: { v: 'خطوة جديدة', src: 'manual' }, status: { v: 'not_started', src: 'manual' }, owner: { v: 'لوسي', src: 'manual' }, nextCheck: { v: '', src: 'manual' }, note: { v: '', src: 'manual' }, tasks: [] });
            })}
          >+ خطوة</button>
        </div>
      </section>
    );
  }

  /* ---------------- memory block ---------------- */
  function addCorrection(card: MemoryCard, type: 'edit' | 'add' | 'delete', text?: string) {
    upd((b) => {
      const c = b.memories.find((m) => m.id === card.id);
      if (!c) return;
      c.corrections = c.corrections || [];
      c.corrections.push({ id: 'c-' + uid(), type, text, createdAt: new Date().toISOString(), status: 'pending' });
    });
  }

  function renderMemory({ m }: { m: MemoryCard }) {
    const pending = (m.corrections || []).find((c) => c.status === 'pending');
    const editing = editingMem === m.id;
    return (
      <div className={`glass mem-card ${pending ? 'has-pending' : ''}`}>
        <div className="mem-top">
          <span className="mem-kind">{MEMORY_KIND_LABEL[m.kind]}</span>
          <span className="chip mono">{m.sourceDate}</span>
          <span className="chip">{m.group === 'personal' ? 'شخصي' : 'شغل'}</span>
        </div>
        <div className="mem-text">{val(m.text)}</div>
        <div className="mem-src">{m.source}</div>
        {pending && (
          <div className="mem-pending">
            {pending.type === 'edit' && <>تعديل مستني لوسي: «{pending.text}»</>}
            {pending.type === 'add' && <>إضافة مستنية لوسي تتأكد منها.</>}
            {pending.type === 'delete' && <>حذف مستني لوسي — هيتشال بعد ما تأكد.</>}
          </div>
        )}
        <NoteStrip notes={notesAt('memory', { memoryId: m.id })} />
        {editing ? (
          <div className="mem-edit">
            <textarea value={memDraft} onChange={(e) => setMemDraft(e.target.value)} />
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn-sm primary" onClick={() => {
                if (memDraft.trim()) addCorrection(m, 'edit', memDraft.trim());
                setEditingMem(null);
              }}>ابعت التصحيح</button>
              <button className="btn-sm" onClick={() => setEditingMem(null)}>إلغاء</button>
            </div>
          </div>
        ) : (
          <div className="mem-actions">
            <NoteButton
              count={notesAt('memory', { memoryId: m.id }).filter((n) => n.status === 'open').length}
              onClick={() => setNoteTarget({ kind: 'memory', memoryId: m.id, label: `ذاكرة: ${val(m.text).slice(0, 60)}` })}
            />
            {!pending && (
              <>
                <button className="btn-sm" onClick={() => { setEditingMem(m.id); setMemDraft(val(m.text)); }}>تعديل</button>
                <button className="btn-sm danger" onClick={() => { if (confirm('نبعت طلب حذف للذكرى دي؟')) addCorrection(m, 'delete'); }}>حذف</button>
              </>
            )}
            {pending && (
              <button className="btn-sm" onClick={() => upd((b) => {
                const c = b.memories.find((x) => x.id === m.id);
                if (c) c.corrections = (c.corrections || []).filter((x) => x.status !== 'pending');
              })}>الغِ الطلب</button>
            )}
          </div>
        )}
      </div>
    );
  }

  const memVisible = board.memories.filter((m) => memKinds.includes(m.kind) && (kindFilter.length === 0 || kindFilter.includes(m.kind)));

  return (
    <>
      <WelcomeVoice />
      <RootBand goals={rootGoals} />

      <div className={`shell${view === 'cosmos' ? ' bare' : ''}`}>
        {/* Top-right: the lockup and the theme, docked above the cards column and
            aligned to its width. Fixed, so panning the cosmos never moves them. */}
        <div className="branddock">
          <div className="brand">
            <img className="brand-mark" src="/brand/trident.png" alt="Lucy 936" width={26} height={51} />
            <div className="lockup">
              <div className="lockup-name">Lucy 936</div>
              <div className="lockup-line">Instinct Dashboard</div>
              <div className="lockup-line">بتاعت {owner}</div>
              <div className="lockup-line">By {CREDIT.author}</div>
            </div>
          </div>
          <ThemeToggle />
        </div>

        {/* Top-left: the clock, the counters and the way out, one above the other,
            on the same surface as the info box at the bottom-left. Outside the stage,
            so pan and zoom never move it. */}
        <div className="hud" ref={hudRef}>
          <div className="hud-clock">
            <b dir="ltr">{clockTime}</b>
            <span>{clockDate}</span>
          </div>
          <div className="hud-stats">
            <span className="chip"><b className="mono">{stats.open}</b> شغال</span>
            <span className="chip red"><b className="mono">{stats.blocked}</b> متوقف</span>
            <span className="chip amber"><b className="mono">{stats.onOwner}</b> مستني {owner}</span>
            <span className="chip green"><b className="mono">{stats.done}</b> خلص</span>
            {stats.pendingMem > 0 && <span className="chip purple"><b className="mono">{stats.pendingMem}</b> تعديل مستني لوسي</span>}
            {expSummary?.warn && expSummary.warn !== 'ok' && (
              <button
                type="button"
                className={`chip xp-topchip ${expSummary.warn === 'warn' ? 'amber' : 'red'}`}
                onClick={() => setView('expenses')}
                title="مصاريف الشهر مقابل الحد"
              >
                <b className="mono">{expSummary.pct}%</b> من حد المصاريف
              </button>
            )}
          </div>
          <span className={`hud-save save-state mono ${save === 'error' ? 'err' : ''}`}>
            {save === 'saving' ? 'بيتحفظ…' : save === 'error' ? 'مش اتحفظ' : savedAt ? `اتحفظ ${stamp(savedAt)}` : ''}
          </span>
          <button type="button" className="hud-exit" onClick={logout} title="خروج من اللوحة">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <path d="M10 17l-5-5 5-5" />
                <path d="M5 12h11" />
              </svg>
            <span>خروج</span>
          </button>
          <div className="hud-start">
            <button
              type="button"
              className="hud-start-btn"
              onClick={startHere}
              title="يختار أصغر حاجة جاهزة عليك دلوقتي ويفتحها"
            >
              <span className="hud-start-glyph">▶</span>
              <span>ابدأ من هنا</span>
            </button>
            {startWhy && (
              <span className={`hud-start-why${startPick ? '' : ' none'}`} aria-live="polite">
                {startPick ? `${startPick.title} — ${startWhy}` : startWhy}
              </span>
            )}
          </div>
          <div className="hud-instruments">
            {hudMenu && <div className="hud-menu-backdrop" onClick={() => setHudMenu(false)} />}
            <button
              type="button"
              className={`hud-tools-btn${hudMenu ? ' on' : ''}`}
              onClick={() => setHudMenu((v) => !v)}
              aria-expanded={hudMenu}
              aria-controls="hud-instruments"
              title="أدوات اللوحة — نفس الكروت اللي على اليمين، من هنا على طول"
            >
              <span className="hud-tools-glyph">⚙</span>
              <span>أدوات اللوحة</span>
              <span className="hud-tools-caret">▾</span>
            </button>
            {hudMenu && (
              <div className="hud-menu" id="hud-instruments" role="menu" aria-label="أدوات اللوحة">
                {instruments.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    role="menuitem"
                    className="hud-menu-item"
                    onClick={() => { setView(it.id); setHudMenu(false); }}
                  >
                    <span className="hud-menu-glyph">{it.glyph}</span>
                    <span>{it.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {showBgCosmos && (
          <div className="stage">
            <Cosmos3D
              board={board}
              sel={null}
              spend={spend}
              onMemory={(id) => setMemOpen(id)}
              onPick={(s2) => {
                if (!s2) return;
                if (s2.fileId) {
                  setFileOpen({ id: s2.fileId, projectId: s2.projectId });
                  return;
                }
                if (s2.projectId === EXPENSES_SEL_ID) {
                  setView('expenses');
                  return;
                }
                setOpenProjectId(s2.projectId);
                setCosmosMode(false);
                setView('projects');
              }}
            />
          </div>
        )}

        <nav className="rail" aria-label="أقسام اللوحة">
          {PLANETS.map((pl) => {
            const info = planetStat(pl.id, board, railStats);
            return (
              <button
                key={pl.id}
                className={`railcard glass${view === pl.id ? ' on' : ''}${info.wired ? '' : ' closed'}`}
                onClick={() => setView(pl.id)}
                aria-current={view === pl.id ? 'page' : undefined}
                title={`${pl.name} — ${info.stat}`}
              >
                <span className="rc-top"><span className="rc-glyph">{pl.glyph}</span><span className="rc-name">{pl.name}</span></span>
                <span className="rc-stat">{info.stat}</span>
              </button>
            );
          })}
          {!demo && (
            <button
              className={`railcard glass${view === 'settings' ? ' on' : ''}`}
              onClick={() => setView('settings')}
              aria-current={view === 'settings' ? 'page' : undefined}
              title="الإعدادات"
            >
              <span className="rc-top"><span className="rc-glyph">⚙</span><span className="rc-name">الإعدادات</span></span>
              <span className="rc-stat">الذاكرة والملفات والحساب</span>
            </button>
          )}
          <div className="rail-foot">
            <img className="foot-mark" src="/brand/trident.png" alt="" width={14} height={27} />
            <span>{creditLine(owner)}</span>
          </div>
        </nav>

        {view !== 'cosmos' && (
          <aside className="panel" role="region" aria-label={PLANETS.find((x) => x.id === view)?.name || 'الإعدادات'}>
            <div className="panel-bar">
              <button className="iconbtn" title="اقفل البانل وارجع للكوزموس" onClick={() => setView('cosmos')}>×</button>
              <span className="panel-title">{PLANETS.find((x) => x.id === view)?.name || 'الإعدادات'}</span>
            </div>
            <div className="panel-body" ref={panelBodyRef}>
        {save === 'error' && <div className="banner">آخر تعديل مش اتحفظ على السيرفر. <button className="btn-sm" onClick={() => setEditVersion((v) => v + 1)}>جرّب تحفظ تاني</button></div>}

        {view === 'files' && (
          <>
            <PlanetHead title="الملفات" en="files" sub="ملفات Drive المسجلة على المشاريع، بمصدرها ووقت آخر تحديث. اللوحة بتعرض اللي وصلها من لوسي، مش قراءة مباشرة من Drive." onBack={() => setView('cosmos')} />
            <FilesPlanet board={board} />
          </>
        )}

        {view === 'governance' && (
          <>
            <PlanetHead title="الحُكم والملاحظات" en="governance" sub="كل اللي مستني لوسي منك: الملاحظات وتصحيحات الذاكرة. الملاحظة بتتضاف ومش بتكتب فوق أي خانة، ولوسي بتقفلها برد قصير." onBack={() => setView('cosmos')} />
            <GovernancePlanet board={board} openNotes={(board.notes || []).filter((n) => n.status === 'open')} onNewNote={setNoteTarget} />
          </>
        )}

        {view === 'accounts' && (
          <>
            <PlanetHead title="الحسابات" en="accounts" sub="الخدمات اللي ممكن تسلّمني لوجين لها، وحالتها. الباسوردات في الـvault ومش بتتحفظ في اللوحة." onBack={() => setView('cosmos')} />
            <AccountsPlanet board={board} />
          </>
        )}

        {view === 'agents' && (
          <>
            <PlanetHead title="الوكلاء" en="agents" sub="مين بيتكلم مع اللوحة فعلاً، ووقت آخر نداء. اللوحة نفسها مش وكيل." onBack={() => setView('cosmos')} />
            <AgentsPlanet board={board} />
          </>
        )}

        {view === 'providers' && (
          <>
            <PlanetHead title="المزوّدين" en="providers" sub="كل خدمة بحالتها الحقيقية وحسابها، واللي وصل من Google: بريد وتقويم وملفات مقروءة جوه اللوحة، وكل حاجة بتفتح أصلها." onBack={() => setView('cosmos')} />
            <ProvidersPlanet board={board} onRefresh={refreshBoard} />
          </>
        )}

        {view === 'tools' && (
          <>
            <PlanetHead title="الأدوات" en="tools" sub="الـ endpoints اللي اللوحة بتعرضها فعلاً، ومين بيستخدمها." onBack={() => setView('cosmos')} />
            <ToolsPlanet />
          </>
        )}

        {view === 'devices' && (
          <>
            <PlanetHead title="الأجهزة" en="devices" sub="مفيش مصدر حقيقي لبيانات الأجهزة، فالكوكب مقفول." onBack={() => setView('cosmos')} />
            <DevicesPlanet />
          </>
        )}

        {view === 'goals' && (
          <GoalsPlanet
            board={board}
            goals={goals}
            rootGoals={rootGoals}
            priorities={priorities}
            views={goalViews}
            onChanged={loadGoals}
            onCheckin={checkInGoal}
            onBack={() => setView('cosmos')}
          />
        )}

        {view === 'projects' && (
          <>
            {!openProject && (
            <div className="viewswitch" role="tablist" aria-label="طريقة عرض المشاريع">
              <button
                role="tab"
                aria-selected={!cosmosMode}
                className={`vsbtn ${!cosmosMode ? 'on' : ''}`}
                onClick={() => { setCosmosMode(false); setCosmosSel(null); setOpenProjectId(null); }}
              >
                قائمة
              </button>
              <button
                role="tab"
                aria-selected={cosmosMode}
                className={`vsbtn ${cosmosMode ? 'on' : ''}`}
                onClick={() => { setCosmosMode(true); setOpenProjectId(null); }}
              >
                كوزموس المشاريع
              </button>
            </div>
            )}
            {cosmosMode ? (
              <Cosmos3D
                board={board}
                sel={cosmosSel}
                onMemory={(id) => setMemOpen(id)}
                onPick={(s2) => {
                  if (s2.fileId) {
                    setFileOpen({ id: s2.fileId, projectId: s2.projectId });
                    return;
                  }
                  setCosmosSel(s2);
                }}
                spend={spend}
                focusShiftX={cosmosSel?.projectId === EXPENSES_SEL_ID ? -270 : 0}
              />
            ) : (
            <>
            {!openProject && (
            <div className="toolbar">
              <input className="search" placeholder="دوّر على تاسك أو ملاحظة…" value={q} onChange={(e) => setQ(e.target.value)} />
              {STATUSES.map((s) => (
                <button key={s} className={`fbtn ${statusFilter.includes(s) ? 'on' : ''}`} onClick={() => setStatusFilter(toggle(statusFilter, s))}>
                  <i className={`dot ${s}`} /> {STATUS_LABEL[s]}
                </button>
              ))}
              {owners(owner).map((o) => (
                <button key={o} className={`fbtn ${ownerFilter.includes(o) ? 'on' : ''}`} onClick={() => setOwnerFilter(toggle(ownerFilter, o))}>{o}</button>
              ))}
              <button className="addbtn" onClick={() => upd((b) => {
                const id = 'p-' + uid();
                b.projects.unshift({
                  id,
                  name: { v: 'مشروع جديد', src: 'manual' },
                  goal: { v: '', src: 'manual' },
                  owner: { v: 'لوسي', src: 'manual' },
                  status: { v: 'not_started', src: 'manual' },
                  note: { v: '', src: 'manual' },
                  kind: 'active',
                  files: [],
                  steps: [],
                });
                setFocusId(id);
                setOpenProjectId(id);
              })}>+ مشروع</button>
            </div>
            )}

            {openProject && (
              <>
                <div className="psticky">
                  <button className="ghostbtn" onClick={() => setOpenProjectId(null)}>← كل المشاريع</button>
                  <div className="psticky-main">
                    <span className="psticky-name"><i className="pdot" style={{ background: colorForProject(board?.projects || [], openProject.id).hex }} />{val(openProject.name)}</span>
                    <span className="psticky-meta">
                      <span className={`pc-status s-${val(openProject.status)}`}><i className={`dot ${val(openProject.status)}`} />{STATUS_LABEL[val(openProject.status)]}</span>
                      <span className="mono">{openProject.steps.length} خطوة · {openTasks.length} تاسك · {openDone} خلصوا</span>
                      {(() => {
                        const c2 = (openProject as any).why?.confidence?.v as string | undefined;
                        return <span className="pc-why">ليه؟ {c2 ? CONF_LABEL[c2] || c2 : 'لسه مفيش'}</span>;
                      })()}
                    </span>
                  </div>
                </div>
                {renderProject({ p: openProject })}
              </>
            )}

            {!openProject && (
              <>
                {actives.length === 0 && parked.length === 0 && <div className="empty">مفيش نتايج للفلتر ده.</div>}
                <TodayCard
                  board={board}
                  owner={owner}
                  onDone={(t: Pick) => setField((b) => b.projects.find((x) => x.id === t.projectId)?.steps.find((x) => x.id === t.stepId)?.tasks.find((x) => x.id === t.taskId), 'status', 'done')}
                  onOpen={(projectId: string) => { setOpenProjectId(projectId); setFocusId(null); }}
                />
                <Strip14 board={board} />
                {actives.length > 0 && (
                  <div className="cardgrid">
                    {actives.map((p) => <Fragment key={p.id}>{projectCard(p)}</Fragment>)}
                  </div>
                )}

                {parked.length > 0 && (
                  <>
                    <div className="parked-head">
                      <h2>واقف / مؤجل</h2>
                      <div className="rule" />
                    </div>
                    <div className="cardgrid">
                      {parked.map((p) => <Fragment key={p.id}>{projectCard(p)}</Fragment>)}
                    </div>
                  </>
                )}

                <div className="decisionbar">
                  <button className="ghostbtn" onClick={() => setShowDecisions((v) => !v)} aria-expanded={showDecisions}>
                    سجل القرارات <span className="mono">{decisions.length}</span> {showDecisions ? '▲' : '▼'}
                  </button>
                </div>
              </>
            )}

            {showDecisions && !openProject && (<>
            {decisions.length === 0 && (
              <p className="hint">لسه مفيش قرارات مسجلة. أول ما لوسي تكتب قرار، هيظهر هنا بالسبب والتاريخ.</p>
            )}
            {decisions
              .slice()
              .sort((x: any, y: any) => String(y.at).localeCompare(String(x.at)))
              .map((d: any) => (
                <div key={d.id} className="glass" style={{ padding: '10px 14px', marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                    <b style={{ fontSize: 13.5 }}>{val(d.title)}</b>
                    <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexShrink: 0 }}>
                      {d.confidence?.v && (
                        <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted-2)', border: '1px solid var(--line)', borderRadius: 999, padding: '1px 7px', whiteSpace: 'nowrap' }}>
                          {CONF_LABEL[d.confidence.v] || d.confidence.v}
                        </span>
                      )}
                      <span className="mono" style={{ fontSize: 11, color: 'var(--muted-2)' }}>{stamp(d.at)}</span>
                    </span>
                  </div>
                  {d.decision?.v && (
                    <div style={{ fontSize: 12.5, marginTop: 6 }}>{d.decision.v}</div>
                  )}
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{val(d.reason)}</div>
                  <div style={{ display: 'grid', gap: 4, marginTop: 6, fontSize: 11.5 }}>
                    {d.rejected?.v && <span><span style={{ color: 'var(--muted-2)' }}>رفضت: </span>{d.rejected.v}</span>}
                    {d.unsure?.v && <span><span style={{ color: 'var(--muted-2)' }}>مش متأكدة من: </span>{d.unsure.v}</span>}
                    {d.next?.v && <span><span style={{ color: 'var(--muted-2)' }}>الجاي: </span>{d.next.v}</span>}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <NoteButton
                      count={notesAt('project', { projectId: d.projectId || '' }).filter((n) => n.status === 'open').length}
                      onClick={() => setNoteTarget({ kind: 'project', projectId: d.projectId || '', label: `قرار: ${val(d.title)}` })}
                    />
                  </div>
                </div>
              ))}
            <div className="section-title">ملاحظة</div>
            <p className="hint">
              كل حاجة هنا قابلة للتعديل: اضغط على أي اسم أو ملاحظة واكتب، وبتتحفظ لوحدها على السيرفر. أي خانة عدّلتها بإيدك
              بتتعلم بخط سفلي رمادي-ذهبي، ومزامنة لوسي مش بتكتب فوقها تاني.
            </p>
            </>
            )}
            </>
            )}
          </>
        )}

        {view === 'expenses' && (
          <>
            <PlanetHead
              title="المصاريف"
              en="expenses"
              sub="كل مبلغ بيتسجل بتاريخه وفئته. البند الشهري بيفضل مستحق لحد ما تقول دفعت، وساعتها بس بيتحسب في مصاريف الشهر. الحدود والأهداف بتتحفظ على السيرفر، والتحذير بيظهر على اللوحة نفسها عند 70% و90% و100%."
              onBack={() => setView('cosmos')}
            />
            {ledger ? (
              <ExpensesPlanet ledger={ledger} onChanged={loadLedger} />
            ) : (
              <div className="hint">بتحمّل المصاريف…</div>
            )}
          </>
        )}

        {view === 'memory' && (
          <>
            <div className="toolbar">
              {memKinds.map((k) => (
                <button key={k} className={`fbtn ${kindFilter.includes(k) ? 'on' : ''}`} onClick={() => setKindFilter(toggle(kindFilter, k))}>
                  {MEMORY_KIND_LABEL[k]}
                </button>
              ))}
              <button className="addbtn" onClick={() => setAdding((v) => !v)}>+ ذكرى</button>
            </div>

            <p className="hint">
              دي ذاكرة لوسي عنك وعن الشغل، وكل كارت معاه مصدره من الـvault. لو عدّلت أو ضفت أو شلت، الطلب بيتسجل
              «مستني لوسي» لحد ما تتأكد منه وتطبقه في ذاكرتها — عشان اللوحة والذاكرة ميتناقضوش.
            </p>

            {adding && (
              <div className="glass settings" style={{ marginBottom: 12 }}>
                <h2>ذكرى جديدة</h2>
                <p>اكتبها بسيطة، ولو تعرف مصدرها اكتبه.</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <select className="g-input" style={{ width: 120, border: '1px solid var(--line-2)' }} value={newMem.kind}
                    onChange={(e) => setNewMem({ ...newMem, kind: e.target.value as MemoryKind })}>
                    {memKinds.map((k) => <option key={k} value={k}>{MEMORY_KIND_LABEL[k]}</option>)}
                  </select>
                  <select className="g-input" style={{ width: 110, border: '1px solid var(--line-2)' }} value={newMem.group}
                    onChange={(e) => setNewMem({ ...newMem, group: e.target.value as 'work' | 'personal' })}>
                    <option value="work">شغل</option>
                    <option value="personal">شخصي</option>
                  </select>
                  <input className="g-input" style={{ flex: '1 1 200px', border: '1px solid var(--line-2)' }} placeholder="المصدر (اختياري)"
                    value={newMem.source} onChange={(e) => setNewMem({ ...newMem, source: e.target.value })} />
                </div>
                <textarea
                  style={{ width: '100%', minHeight: 70, background: 'rgba(6,9,26,.6)', border: '1px solid var(--line-2)', borderRadius: 9, padding: '8px 10px', outline: 'none' }}
                  placeholder="اللي لوسي المفروض تفتكره…"
                  value={newMem.text}
                  onChange={(e) => setNewMem({ ...newMem, text: e.target.value })}
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="btn-sm primary" onClick={() => {
                    const text = newMem.text.trim();
                    if (!text) return;
                    upd((b) => {
                      const id = 'm-' + uid();
                      b.memories.unshift({
                        id, kind: newMem.kind, group: newMem.group,
                        text: { v: text, src: 'manual' },
                        source: newMem.source || `أضافها ${owner} من اللوحة`,
                        sourceDate: new Date().toISOString().slice(0, 10),
                        corrections: [{ id: 'c-' + uid(), type: 'add', text, createdAt: new Date().toISOString(), status: 'pending' }],
                      });
                    });
                    setNewMem({ kind: 'work', group: 'work', text: '', source: '' });
                    setAdding(false);
                  }}>ابعت الإضافة</button>
                  <button className="btn-sm" onClick={() => setAdding(false)}>إلغاء</button>
                </div>
              </div>
            )}

            {memVisible.length === 0 && <div className="empty">مفيش كروت في الفئات دي.</div>}
            <div className="mem-grid">
              {memVisible.map((m) => <Fragment key={m.id}>{renderMemory({ m })}</Fragment>)}
            </div>
          </>
        )}

        {view === 'settings' && (
          <>
            <div className="glass settings" style={{ marginBottom: 12 }}>
              <h2>الفئات الظاهرة في الذاكرة</h2>
              <p>اقفل اللي مش عايزه يظهر. الإعداد بيتحفظ مع اللوحة.</p>
              {MEMORY_KINDS.map((k) => {
                const on = !hidden.includes(k);
                return (
                  <div key={k} className="toggle-row">
                    <span className="lbl">{MEMORY_KIND_LABEL[k]}</span>
                    <label className="switch">
                      <input type="checkbox" checked={on} onChange={() => upd((b) => {
                        const h = b.settings.hiddenKinds || [];
                        b.settings.hiddenKinds = on ? [...h, k] : h.filter((x) => x !== k);
                      })} />
                      <span className="slider" />
                    </label>
                  </div>
                );
              })}
            </div>

            <div className="glass settings" style={{ marginBottom: 12 }}>
              <h2>تحديث ملفات Drive</h2>
              <p>
                فحص آلي كل يوم 7 الصبح بتوقيت القاهرة بيسجّل أي مشروع ملفاته بقت قديمة. الفحص مش بيسحب من Drive
                لوحده — لوسي هي اللي بتحط اللستة الجديدة من خلال <span className="mono">POST /api/files/sync</span>،
                وبتلاقي اللي محتاج تحديث من <span className="mono">GET /api/files/stale</span>.
              </p>
              {(() => {
                const a = board.refreshAudit;
                if (!a) return <p className="mono" style={{ marginBottom: 0 }}>مفيش فحص اتسجل لسه.</p>;
                const okAge = a.lastOkAt ? (Date.now() - new Date(a.lastOkAt).getTime()) / 3_600_000 : null;
                const stopped = okAge === null || okAge > 48;
                const liveStale = (board.projects || [])
                  .filter((pr) => pr.files.length > 0)
                  .filter((pr) => {
                    const h = pr.filesRefreshedAt ? (Date.now() - new Date(pr.filesRefreshedAt).getTime()) / 3_600_000 : null;
                    return h === null || h > 72;
                  })
                  .map((pr) => ({
                    id: pr.id,
                    name: val(pr.name),
                    ageHours: pr.filesRefreshedAt
                      ? Math.round((Date.now() - new Date(pr.filesRefreshedAt).getTime()) / 3_600_000)
                      : null,
                  }));
                return (
                  <>
                    <div className="audit-row"><span>آخر فحص</span><span className="mono">{stamp(a.lastRunAt)}</span></div>
                    <div className="audit-row"><span>النتيجة</span><span className={a.ok ? 'ok' : 'bad'}>{a.ok ? 'تمام' : 'فشل'}</span></div>
                    <div className="audit-row"><span>آخر فحص ناجح</span><span className="mono">{a.lastOkAt ? stamp(a.lastOkAt) : '—'}</span></div>
                    <div className="audit-row"><span>مشاريع محتاجة تحديث دلوقتي</span><span className="mono">{liveStale.length}</span></div>
                    {liveStale.length > 0 && (
                      <ul className="audit-list">
                        {liveStale.map((sp) => (
                          <li key={sp.id}>
                            {sp.name}{' '}
                            <span className="mono">{sp.ageHours === null ? 'مفيش تاريخ' : `${sp.ageHours} ساعة`}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {stopped && <p className="stale-chip">الفحص الآلي واقف — آخر فحص ناجح أقدم من 48 ساعة.</p>}
                    {a.error && <p className="mono" style={{ color: 'var(--muted-2)' }}>{a.error}</p>}
                  </>
                );
              })()}
            </div>

            <div className="glass settings">
              <h2>الحساب</h2>
              <p>إنت الوحيد اللي بيدخل هنا. كلمة السر متخزنة مشفرة، ولوسي بتدخل بـ token منفصل للـ endpoints بس.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <a className="btn-sm" href="/reset">تغيير كلمة السر</a>
                <button className="btn-sm" onClick={logout}>خروج</button>
              </div>
              <p style={{ marginTop: 12, marginBottom: 0 }}>
                آخر حفظ: <span className="mono">{stamp(savedAt)}</span>
              </p>
            </div>
          </>
        )}
        <NoteDialog
          target={noteTarget}
          notes={noteTarget ? notesAt(noteTarget.kind, noteTarget) : []}
          onClose={() => setNoteTarget(null)}
          onSend={sendNote}
        />
            </div>
          </aside>
        )}
      </div>

      {cosmosMode && cosmosSel?.projectId === EXPENSES_SEL_ID && spend && (
        <div className="cosmos-drawer-wrap" onClick={(e) => { if (e.target === e.currentTarget) setCosmosSel(null); }}>
          <aside className="cosmos-drawer" role="dialog" aria-label="المصاريف من الكوزموس">
            <div className="cosmos-drawer-head">
              <span>المصاريف من الكوزموس</span>
              <button className="iconbtn" title="اقفل" onClick={() => setCosmosSel(null)}>×</button>
            </div>
            <div className="cosmos-drawer-body">
              <div className="xp-cards xp-cards-3">
                <div className="xp-card">
                  <span className="xp-card-label">مدفوع الشهر ده</span>
                  <span className="xp-card-value mono">{Math.round(spend.total).toLocaleString('en-US')}</span>
                  <span className="xp-card-sub">ج.م</span>
                </div>
                <div className="xp-card">
                  <span className="xp-card-label">لسه مستحق</span>
                  <span className="xp-card-value mono">{Math.round(spend.due).toLocaleString('en-US')}</span>
                  <span className="xp-card-sub">ج.م</span>
                </div>
                <div className="xp-card">
                  <span className="xp-card-label">من الحد الشهري</span>
                  <span className="xp-card-value mono">{spend.pct === null ? '—' : `${spend.pct}%`}</span>
                  <span className="xp-card-sub">{spend.limit === null ? 'مفيش حد محدد' : `${Math.round(spend.limit).toLocaleString('en-US')} ج.م`}</span>
                </div>
              </div>
              <div className="xp-card">
                <span className="xp-card-label">التصنيفات الشهر ده</span>
                {spend.categories.length === 0 ? (
                  <span className="xp-empty">مفيش مصاريف مسجلة الشهر ده</span>
                ) : (
                  spend.categories.map((c) => (
                    <div className="xp-line" key={c.id}>
                      <span className="xp-line-name">{c.name}</span>
                      <span className="xp-line-val mono">{Math.round(c.total).toLocaleString('en-US')}</span>
                    </div>
                  ))
                )}
              </div>
              <button className="btn-sm primary" type="button" onClick={() => { setCosmosSel(null); setView('expenses'); }}>
                افتح تاب المصاريف
              </button>
            </div>
          </aside>
        </div>
      )}

      {fileOpen && (() => {
        const f = fileIndex.get(fileOpen.id);
        if (!f) return null;
        const when = f.modified ? new Date(f.modified) : null;
        const whenText = when && !Number.isNaN(when.getTime())
          ? when.toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' })
          : '';
        return (
          <div className="cosmos-drawer-wrap" onClick={(e) => { if (e.target === e.currentTarget) setFileOpen(null); }}>
            <aside className="cosmos-drawer" role="dialog" aria-label="ملف من الكوزموس">
              <div className="cosmos-drawer-head">
                <span>ملف من الكوزموس</span>
                <button className="iconbtn" title="اقفل" onClick={() => setFileOpen(null)}>×</button>
              </div>
              <div className="cosmos-drawer-body">
                <div className="xp-card cd-card">
                  <span className="xp-card-label">الملف</span>
                  <span className="cd-file-name">{f.name}</span>
                  <span className="xp-card-sub">{f.mimeType || 'نوع مش معروف'}{whenText ? ` · اتعدّل ${whenText}` : ''}</span>
                </div>
                <div className="xp-card cd-card">
                  <span className="xp-card-label">تابع لمشروع</span>
                  <span className="cd-file-project">{f.projectName || 'من غير مشروع — وصل في لقطة Drive العامة ومش جوه فولدر أي مشروع'}</span>
                </div>
                {f.url ? (
                  <a className="btn-sm primary" href={f.url} target="_blank" rel="noreferrer">افتح الملف على Drive</a>
                ) : (
                  <span className="hint">مفيش لينك متسجل للملف ده.</span>
                )}
                <button className="btn-sm" type="button" onClick={() => { setFileOpen(null); setView('files'); }}>
                  افتح تاب الملفات
                </button>
              </div>
            </aside>
          </div>
        );
      })()}

      {memOpen && (() => {
        const m = board.memories.find((x) => x.id === memOpen);
        if (!m) return null;
        return (
          <div className="cosmos-drawer-wrap" onClick={(e) => { if (e.target === e.currentTarget) setMemOpen(null); }}>
            <aside className="cosmos-drawer" role="dialog" aria-label="ذكرى من الكوزموس">
              <div className="cosmos-drawer-head">
                <span>ذكرى من الكوزموس</span>
                <button className="iconbtn" title="اقفل" onClick={() => setMemOpen(null)}>×</button>
              </div>
              <div className="cosmos-drawer-body">
                <div className="xp-card cd-card">
                  <span className="xp-card-label">{MEMORY_KIND_LABEL[m.kind]}</span>
                  <span className="cd-mem-text">{val(m.text)}</span>
                  <span className="xp-card-sub">
                    {m.source ? `المصدر: ${m.source}` : 'مفيش مصدر متسجل'}
                    {m.sourceDate ? ` · ${m.sourceDate}` : ''}
                  </span>
                </div>
                {m.corrections.length > 0 && (
                  <span className="hint">{m.corrections.length} تعديل متسجل على الذكرى دي.</span>
                )}
                <button className="btn-sm primary" type="button" onClick={() => { setMemOpen(null); setView('memory'); }}>
                  افتح تاب الذاكرة
                </button>
              </div>
            </aside>
          </div>
        );
      })()}

      {view === 'projects' && cosmosMode && cosmosSel && (() => {
        const p = board.projects.find((x) => x.id === cosmosSel.projectId);
        if (!p) return null;
        return (
          <div className="cosmos-drawer-wrap" onClick={(e) => { if (e.target === e.currentTarget) setCosmosSel(null); }}>
            <aside className="cosmos-drawer" role="dialog" aria-label="تفاصيل من الكوزموس">
              <div className="cosmos-drawer-head">
                <span>
                  {cosmosSel.taskId ? 'تاسك من الكوزموس' : cosmosSel.stepId ? 'خطوة من الكوزموس' : 'مشروع من الكوزموس'}
                </span>
                <button className="iconbtn" title="اقفل" onClick={() => setCosmosSel(null)}>×</button>
              </div>
              <div className="cosmos-drawer-body" ref={drawerRef}>{renderProject({ p })}</div>
            </aside>
          </div>
        );
      })()}
    </>
  );
}

