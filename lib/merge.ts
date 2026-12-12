import { toField, normalizeProject, type Board, type Project, type Step, type Task, type MemoryCard, type Provider, type Snapshot, type AgentLive } from './types';
import { keepServerOwned } from './notes';

const now = () => new Date().toISOString();

function unionById<T extends { id: string }>(base: T[], extra: T[], preferExtra: boolean): T[] {
  const map = new Map<string, T>();
  for (const b of base) map.set(b.id, b);
  for (const e of extra) {
    const cur = map.get(e.id);
    map.set(e.id, cur && !preferExtra ? cur : e);
  }
  return [...map.values()];
}

/**
 * بطاقات الذاكرة اللي اتشالت بالـAPI.
 *
 * المسح بيسيب علامة في deletions (نفس طريقة المشاريع والخطوات والتاسكات)،
 * والعلامة دي هي اللي بتمنع الدمج إنه يرجّع البطاقة: لا من تاب قديم في المتصفح
 * لسه شايلها، ولا من push sync بيبعت البطاقة تاني. من غير العلامة دي المسح
 * كان بيختفي مع أول كتابة.
 */
export function deletedMemoryIds(board: any): Set<string> {
  const dead = new Set<string>();
  for (const g of (board as any)?.deletions || []) {
    if (g && g.kind === 'memory' && g.id) dead.add(String(g.id));
  }
  return dead;
}

/** Field-level merge for a browser save. A stale tab must never undo a newer edit. */
function mergeField(st: any, inc: any): any {
  if (!inc) return st;
  if (!st) return inc;
  if (st.src === 'manual' && inc.src !== 'manual') return st;
  if (st.src === 'manual' && inc.src === 'manual') return (inc.at || '') > (st.at || '') ? inc : st;
  if (inc.src === 'manual') return inc;
  return st; // both sync-owned: the server copy is the truth
}

/**
 * First-seen stamp. `createdAt` is written once, the first time an item appears
 * in a write, and copied forward unchanged on every later write.
 *
 * It is never backfilled and never guessed: items that were on the board before
 * this field existed keep no value at all, so the board can say "we started
 * counting on this date" instead of inventing an earlier one.
 */
export const CREATED_AT = 'createdAt';

/** stored wins; nothing is invented for an item that has no stamp yet */
function keepCreated<T extends { createdAt?: string }>(target: T, stored: { createdAt?: string }): T {
  if (stored && typeof stored.createdAt === 'string' && stored.createdAt) target.createdAt = stored.createdAt;
  else delete (target as any).createdAt;
  return target;
}

function stampNewProject(p: Project, at: string): Project {
  const out: Project = {
    ...p,
    createdAt: at,
    steps: (p.steps || []).map((s) => ({
      ...s,
      createdAt: at,
      tasks: (s.tasks || []).map((t) => ({ ...t, createdAt: at })),
    })),
  };
  return out;
}

function mergeFields<T extends Record<string, any>>(st: T, inc: T, keys: readonly string[]): T {
  const out: any = { ...inc };
  for (const k of keys) out[k] = mergeField((st as any)[k], (inc as any)[k]);
  return out;
}

/** Why survives a browser save: per key, a manual value he typed wins, otherwise the stored one stays. */
function mergeWhyClient(st: any, inc: any): any | undefined {
  if (!st && !inc) return undefined;
  const out: any = {};
  for (const k of ['decision', 'reason', 'rejected', 'unsure', 'next', 'confidence'] as const) {
    const m = mergeField(st?.[k], inc?.[k]);
    if (m) out[k] = m;
  }
  return Object.keys(out).length ? out : undefined;
}

export function mergeClientBoard(stored: Board, incoming: Board): Board {
  const at = now();
  const projects = unionById(stored.projects || [], incoming.projects || [], true).map((p) => {
    const fs = (stored.projects || []).find((x) => x.id === p.id);
    const fi = (incoming.projects || []).find((x) => x.id === p.id);
    // a project that first appears in this write is stamped now
    if (!fs) return stampNewProject(p, at);
    if (!fi) return p;
    const base: any = mergeFields(fs as any, fi as any, ['name', 'goal', 'owner', 'status', 'note']);
    keepCreated(base, fs as any);
    base.files = fs.files;
    base.filesRefreshedAt = fs.filesRefreshedAt;
    base.driveFolderId = fs.driveFolderId || fi.driveFolderId;
    const whyP = mergeWhyClient((fs as any).why, (fi as any).why);
    if (whyP) base.why = whyP;
    base.steps = unionById(fs.steps || [], fi.steps || [], true).map((s) => {
      const st = (fs.steps || []).find((x) => x.id === s.id);
      const inc = (fi.steps || []).find((x) => x.id === s.id);
      if (!st) return { ...s, createdAt: at, tasks: (s.tasks || []).map((t) => ({ ...t, createdAt: at })) };
      if (!inc) return s;
      const sm: any = mergeFields(st as any, inc as any, ['name', 'status', 'owner', 'nextCheck', 'note']);
      keepCreated(sm, st as any);
      const whyS = mergeWhyClient((st as any).why, (inc as any).why);
      if (whyS) sm.why = whyS;
      sm.tasks = unionById(st.tasks || [], inc.tasks || [], true).map((t) => {
        const ts = (st.tasks || []).find((x) => x.id === t.id);
        const ti = (inc.tasks || []).find((x) => x.id === t.id);
        if (!ts) return { ...t, createdAt: at };
        if (!ti) return t;
        const tm: any = mergeFields(ts as any, ti as any, ['title', 'status', 'owner', 'due', 'note']);
        keepCreated(tm, ts as any);
        const whyT = mergeWhyClient((ts as any).why, (ti as any).why);
        if (whyT) tm.why = whyT;
        return tm;
      });
      return sm;
    });
    return base;
  });

  const deadMemories = deletedMemoryIds(stored);
  const memories = unionById(stored.memories || [], incoming.memories || [], true)
    .filter((m) => !deadMemories.has(m.id))
    .map((m) => {
      const st = (stored.memories || []).find((x) => x.id === m.id);
      const inc = (incoming.memories || []).find((x) => x.id === m.id);
      if (!st || !inc) return m;
      return { ...inc, text: mergeField(st.text, inc.text) } as MemoryCard;
    });

  return keepServerOwned(stored, {
    version: 4,
    updatedAt: now(),
    projects,
    memories,
    settings: incoming.settings || stored.settings || { hiddenKinds: [] },
    refreshAudit: stored.refreshAudit,
  });
}

type SyncPayload = {
  projects?: any[];
  memories?: any[];
  accounts?: any[];
  providers?: any[];
  snapshot?: any;
  decisions?: any[];
  agentsLive?: any[];
};

const WHY_KEYS = ['decision', 'reason', 'rejected', 'unsure', 'next', 'confidence'] as const;

/**
 * A why field he edited by hand is never overwritten by a push.
 * A push can retract its own claim: why.clear = true drops the keys this push owns,
 * {key: {clear: true}} drops one key, and neither touches a manual key.
 * why.reset = true drops the whole block including manual keys, for when he asks for it.
 */
function mergeWhy(prev: any, incoming: any): any | undefined {
  if (incoming?.reset === true) return undefined;
  if (incoming?.clear === true) {
    const kept: any = {};
    for (const k of WHY_KEYS) if (prev?.[k]?.src === 'manual') kept[k] = prev[k];
    return Object.keys(kept).length ? kept : undefined;
  }
  const out: any = { ...(prev || {}) };
  for (const k of WHY_KEYS) {
    const raw = incoming?.[k];
    if (raw && typeof raw === 'object' && (raw as any).clear === true) {
      if (out[k]?.src !== 'manual') delete out[k];
      continue;
    }
    if (raw === undefined || raw === null || raw === '') continue;
    if (out[k]?.src === 'manual') continue;
    out[k] = { ...toField(raw), at: now() };
  }
  return Object.keys(out).length ? out : undefined;
}

function mergeDecisions(prev: any[], incoming: any[]): any[] {
  const byId = new Map<string, any>(prev.map((d: any) => [String(d.id), d]));
  for (const raw of incoming) {
    if (!raw || !raw.id) continue;
    const id = String(raw.id);
    // A decision can be retracted: {id, remove: true} drops it from the log.
    if (raw.remove === true || raw.deleted === true) { byId.delete(id); continue; }
    const cur = byId.get(id);
    const next: any = cur ? { ...cur } : { id, at: String(raw.at || now()) };
    for (const k of ['title', 'decision', 'reason', 'rejected', 'unsure', 'next', 'confidence'] as const) {
      const v = raw[k];
      if (v === undefined || v === null || v === '') continue;
      if (next[k]?.src === 'manual') continue;
      next[k] = { ...toField(v), at: next[k]?.at || now() };
    }
    if (raw.projectId !== undefined) next.projectId = String(raw.projectId);
    if (!cur) next.at = String(raw.at || now());
    byId.set(id, next);
  }
  return [...byId.values()]
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    .slice(0, 200);
}

function str(x: any, max = 400): string {
  const s = String(x ?? '').trim();
  return s.length > max ? s.slice(0, max) : s;
}

function normalizeProviders(raw: any[]): Provider[] {
  return raw
    .filter((p) => p && p.id)
    .slice(0, 40)
    .map((p) => ({
      id: str(p.id, 60),
      name: str(p.name, 80) || str(p.id, 60),
      en: str(p.en, 40),
      state: p.state === 'connected' || p.state === 'disconnected' ? p.state : 'unknown',
      account: p.account ? str(p.account, 120) : undefined,
      grants: Array.isArray(p.grants)
        ? p.grants
            .filter((g: any) => g && g.label && g.href)
            .slice(0, 12)
            .map((g: any) => ({ label: str(g.label, 80), href: str(g.href, 400), note: g.note ? str(g.note, 120) : undefined }))
        : [],
      connectUrl: p.connectUrl ? str(p.connectUrl, 400) : undefined,
      checkedAt: p.checkedAt ? str(p.checkedAt, 40) : undefined,
      detail: p.detail ? str(p.detail, 300) : undefined,
    }));
}

function normalizeSnapshot(raw: any, at: string): Snapshot {
  const mail = Array.isArray(raw.mail)
    ? raw.mail.filter((m: any) => m && m.id).slice(0, 25).map((m: any) => {
        const body = str(m.body, 4000);
        return {
          id: str(m.id, 80),
          threadId: str(m.threadId, 80),
          from: str(m.from, 160),
          fromName: m.fromName ? str(m.fromName, 120) : undefined,
          subject: str(m.subject, 300),
          at: str(m.at, 40),
          unread: Boolean(m.unread),
          body,
          bodyTruncated: Boolean(m.bodyTruncated) || String(m.body ?? '').length > 4000,
          url: str(m.url, 600),
        };
      })
    : [];
  const calendar = Array.isArray(raw.calendar)
    ? raw.calendar.filter((e: any) => e && e.id).slice(0, 50).map((e: any) => ({
        id: str(e.id, 120),
        title: str(e.title, 200),
        start: str(e.start, 40),
        end: str(e.end, 40),
        allDay: Boolean(e.allDay),
        url: str(e.url, 600),
      }))
    : [];
  const files = Array.isArray(raw.files)
    ? raw.files.filter((f: any) => f && f.id).slice(0, 25).map((f: any) => ({
        id: str(f.id, 120),
        name: str(f.name, 200),
        mimeType: str(f.mimeType, 120),
        modified: str(f.modified, 40),
        url: str(f.url, 600),
      }))
    : [];
  return {
    pushedAt: str(raw.pushedAt, 40) || at,
    by: raw.by ? str(raw.by, 40) : undefined,
    calendarDay: raw.calendarDay ? str(raw.calendarDay, 20) : undefined,
    mail,
    calendar,
    files,
  };
}

/** Lucy's sync: never overwrites a field the human edited by hand. */
/** A pushed agent row, kept only if it says who it is and when it last moved. */
function normalizeAgentLive(raw: any): AgentLive | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const lastAt = raw.lastAt ? new Date(raw.lastAt) : null;
  if (!id || !lastAt || Number.isNaN(lastAt.getTime())) return null;
  const state = raw.state === 'running' || raw.state === 'waiting' ? raw.state : 'idle';
  return {
    id,
    name: String(raw.name || id).slice(0, 80),
    doing: String(raw.doing || '').slice(0, 240),
    state,
    lastAt: lastAt.toISOString(),
    startedAt: raw.startedAt && !Number.isNaN(new Date(raw.startedAt).getTime()) ? new Date(raw.startedAt).toISOString() : undefined,
  };
}

export function applySync(stored: Board, payload: SyncPayload) {
  const at = now();
  const board: Board = JSON.parse(JSON.stringify(stored));
  let applied = 0;
  const skipped: string[] = [];

  for (const rawP of payload.projects || []) {
    if (!rawP?.id) continue;
    let proj = board.projects.find((p) => p.id === rawP.id);
    if (!proj) {
      proj = normalizeProject({ ...rawP, steps: [] });
      proj.createdAt = at;
      board.projects.push(proj);
      applied++;
    }
    for (const key of ['name', 'goal', 'owner', 'status', 'note'] as const) {
      if (rawP[key] === undefined) continue;
      const cur = (proj as any)[key];
      if (cur?.src === 'manual') {
        skipped.push(`${proj.id}.${key}`);
        continue;
      }
      (proj as any)[key] = { ...toField(rawP[key]), at: now() };
      applied++;
    }
    if (rawP.kind === 'active' || rawP.kind === 'parked') proj.kind = rawP.kind;
    if (rawP.why && typeof rawP.why === 'object') {
      const w = mergeWhy(proj.why, rawP.why);
      if (w) proj.why = w; else delete (proj as any).why;
      applied++;
    }

    for (const rawS of rawP.steps || []) {
      if (!rawS?.id) continue;
      let step = proj.steps.find((s) => s.id === rawS.id);
      if (!step) {
        step = {
          id: String(rawS.id),
          createdAt: at,
          name: toField(rawS.name),
          status: toField(rawS.status, toField('not_started')),
          owner: toField(rawS.owner, toField('لوسي')),
          nextCheck: toField(rawS.nextCheck),
          note: toField(rawS.note),
          tasks: [],
        } as Step;
        proj.steps.push(step);
        applied++;
      }
      for (const key of ['name', 'status', 'owner', 'nextCheck', 'note'] as const) {
        if (rawS[key] === undefined) continue;
        const cur = (step as any)[key];
        if (cur?.src === 'manual') {
          skipped.push(`${proj.id}/${step.id}.${key}`);
          continue;
        }
        (step as any)[key] = { ...toField(rawS[key]), at: now() };
        applied++;
      }
      if (rawS.why && typeof rawS.why === 'object') {
        const w = mergeWhy(step.why, rawS.why);
        if (w) step.why = w; else delete (step as any).why;
        applied++;
      }
      for (const rawT of rawS.tasks || []) {
        if (!rawT?.id) continue;
        let task = step.tasks.find((t) => t.id === rawT.id);
        if (!task) {
          task = {
            id: String(rawT.id),
            createdAt: at,
            title: toField(rawT.title),
            status: toField(rawT.status, toField('not_started')),
            owner: toField(rawT.owner, toField('لوسي')),
            due: toField(rawT.due),
            note: toField(rawT.note),
          } as Task;
          step.tasks.push(task);
          applied++;
        }
        for (const key of ['title', 'status', 'owner', 'due', 'note'] as const) {
          if (rawT[key] === undefined) continue;
          const cur = (task as any)[key];
          if (cur?.src === 'manual') {
            skipped.push(`${proj.id}/${step.id}/${task.id}.${key}`);
            continue;
          }
          (task as any)[key] = { ...toField(rawT[key]), at: now() };
          applied++;
        }
        if (rawT.why && typeof rawT.why === 'object') {
          const w = mergeWhy(task.why, rawT.why);
          if (w) task.why = w; else delete (task as any).why;
          applied++;
        }
      }
    }
  }

  const deadMemories = deletedMemoryIds(board);
  for (const rawM of payload.memories || []) {
    if (!rawM?.id) continue;
    // البطاقة دي اتشالت بإيد صاحب اللوحة من الـAPI: push جديد مش بيرجّعها،
    // والسبب بيرجع في skipped بدل ما الرد يبان نجاح من غير أثر
    if (deadMemories.has(String(rawM.id))) {
      skipped.push(`memory:${String(rawM.id)}.deleted`);
      continue;
    }
    let card = board.memories.find((m) => m.id === rawM.id);
    if (!card) {
      card = {
        id: String(rawM.id),
        kind: rawM.kind || 'work',
        group: rawM.group === 'personal' ? 'personal' : 'work',
        text: toField(rawM.text),
        source: String(rawM.source || ''),
        sourceDate: String(rawM.sourceDate || ''),
        corrections: [],
      } as MemoryCard;
      board.memories.push(card);
      applied++;
      continue;
    }
    if (card.text.src === 'manual') {
      skipped.push(`memory:${card.id}.text`);
    } else if (rawM.text !== undefined) {
      card.text = { ...toField(rawM.text), at: now() };
      applied++;
    }
    if (rawM.kind) card.kind = rawM.kind;
    if (rawM.group) card.group = rawM.group;
    if (rawM.source !== undefined) card.source = String(rawM.source);
    if (rawM.sourceDate !== undefined) card.sourceDate = String(rawM.sourceDate);
  }

  if (Array.isArray(payload.decisions)) {
    board.decisions = mergeDecisions(board.decisions || [], payload.decisions);
    applied++;
  }
  if (Array.isArray(payload.accounts)) {
    const ok = ['connected', 'saved', 'exists', 'none'];
    board.accounts = payload.accounts
      .filter((a: any) => a && a.id && a.service)
      .slice(0, 60)
      .map((a: any) => ({
        id: str(a.id, 60),
        service: str(a.service, 80),
        serviceEn: a.serviceEn ? str(a.serviceEn, 40) : undefined,
        account: a.account ? str(a.account, 120) : undefined,
        state: (ok.includes(String(a.state)) ? String(a.state) : 'none') as any,
      }));
    applied++;
  }
  if (Array.isArray(payload.providers)) {
    board.providers = normalizeProviders(payload.providers);
    applied++;
  }
  if (payload.snapshot && typeof payload.snapshot === 'object') {
    board.snapshot = normalizeSnapshot(payload.snapshot, now());
    applied++;
  }

  board.updatedAt = now();
  // the live agent picture is sync-only: it is replaced whole, never edited by hand
  if (Array.isArray(payload.agentsLive)) {
    const rows = payload.agentsLive.map(normalizeAgentLive).filter(Boolean) as AgentLive[];
    board.agentsLive = rows.slice(0, 40);
    board.agentsLiveAt = at;
    applied++;
  }

  return { board, applied, skipped };
}

