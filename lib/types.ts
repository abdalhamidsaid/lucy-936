export type Src = 'sync' | 'manual';
export type F = { v: string; src: Src; at?: string };

export type Task = { id: string; createdAt?: string; title: F; status: F; owner: F; due: F; note: F; why?: Why };
export type Step = { id: string; createdAt?: string; name: F; status: F; owner: F; nextCheck: F; note: F; tasks: Task[]; why?: Why };
export type Project = {
  id: string;
  createdAt?: string;
  name: F;
  goal: F;
  owner: F;
  status: F;
  note: F;
  kind: 'active' | 'parked';
  files: DriveFile[];
  filesRefreshedAt?: string;
  driveFolderId?: string;
  steps: Step[];
  why?: Why;
};
export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  modified?: string;
};

export type ProviderState = 'connected' | 'disconnected' | 'unknown';
export type Grant = { label: string; href: string; note?: string };
export type Provider = {
  id: string;
  name: string;
  en: string;
  state: ProviderState;
  account?: string;
  grants: Grant[];
  connectUrl?: string;
  checkedAt?: string;
  detail?: string;
};
export type SnapMail = {
  id: string;
  threadId: string;
  from: string;
  fromName?: string;
  subject: string;
  at: string;
  unread: boolean;
  body: string;
  bodyTruncated?: boolean;
  url: string;
};
export type SnapEvent = { id: string; title: string; start: string; end: string; allDay?: boolean; url: string };
export type SnapFile = { id: string; name: string; mimeType: string; modified: string; url: string };
export type Snapshot = {
  pushedAt: string;
  by?: string;
  calendarDay?: string;
  mail: SnapMail[];
  calendar: SnapEvent[];
  files: SnapFile[];
};

export type Settings = {
  hiddenKinds: MemoryKind[];
};

export type StaleProject = {
  id: string;
  name: string;
  folderId: string;
  refreshedAt: string | null;
  ageHours: number | null;
};

export type RefreshAudit = {
  lastRunAt: string;
  lastOkAt?: string;
  ok: boolean;
  checked: number;
  stale: string[];
  staleDetail?: StaleProject[];
  thresholdHours?: number;
  error?: string;
};

/* ---------- notes: anything he wants Lucy to see or do ---------- */
export type NoteTargetKind = 'board' | 'project' | 'step' | 'task' | 'memory';

export type NoteTarget = {
  kind: NoteTargetKind;
  projectId?: string;
  stepId?: string;
  taskId?: string;
  memoryId?: string;
  label: string;
};

export type Note = {
  id: string;
  target: NoteTarget;
  text: string;
  createdAt: string;
  author?: 'owner';
  status: 'open' | 'answered';
  reply?: string;
  repliedAt?: string;
};

export type AgentSeen = { lastSeenAt: string; calls?: number };

/**
 * What an agent is doing right now, as pushed by the sync side. The board cannot
 * pull this itself, so every row carries its own lastAt and the whole list carries
 * the push time; the panel treats an old row as idle rather than as still running.
 */
export type AgentLive = {
  id: string;
  name: string;
  doing: string;
  state: 'running' | 'waiting' | 'idle';
  lastAt: string;
  startedAt?: string;
};

export type Board = {
  version: number;
  updatedAt: string;
  projects: Project[];
  memories: MemoryCard[];
  settings: Settings;
  refreshAudit?: RefreshAudit;
  notes?: Note[];
  agents?: { lucy?: AgentSeen; refresh?: AgentSeen };
  agentsLive?: AgentLive[];
  agentsLiveAt?: string;
  providers?: Provider[];
  deletions?: { id: string; kind: string; label: string; at: string }[];
  decisions?: Decision[];
  accounts?: Account[];
  snapshot?: Snapshot | null;
};

export const STATUSES = ['not_started', 'in_progress', 'blocked', 'waiting', 'done'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<string, string> = {
  not_started: 'لسه ما بدأش',
  in_progress: 'شغال',
  blocked: 'متوقف',
  waiting: 'مستني حد',
  done: 'خلص',
};

/** المسؤولين الثابتين + صاحب اللوحة بالاسم اللي اتكتب في الويزارد. */
export function owners(ownerName: string): string[] {
  return ['لوسي', ownerName || 'صاحب اللوحة', 'خارجي'];
}

export const PROJECT_FIELDS = ['name', 'goal', 'owner', 'status', 'note'] as const;
export const STEP_FIELDS = ['name', 'status', 'owner', 'nextCheck', 'note'] as const;
export const TASK_FIELDS = ['title', 'status', 'owner', 'due', 'note'] as const;

export function val(f: F | undefined | null): string {
  return f?.v ?? '';
}

export function isManual(f: F | undefined | null): boolean {
  return f?.src === 'manual';
}

/** Wrap a plain string into a sync-owned field. */
export function f(v: string, src: Src = 'sync'): F {
  return { v: v ?? '', src };
}

/** Accept either a plain string or an {v,src} object and normalise it. */
export function toField(input: unknown, fallback: F = f('')): F {
  if (input === null || input === undefined) return fallback;
  if (typeof input === 'string') return { v: input, src: 'sync' };
  if (typeof input === 'object') {
    const o = input as any;
    const v = typeof o.v === 'string' ? o.v : String(o.v ?? '');
    const src: Src = o.src === 'manual' ? 'manual' : 'sync';
    return { v, src, at: typeof o.at === 'string' ? o.at : undefined };
  }
  return { v: String(input), src: 'sync' };
}

/** Normalise a raw seed/API project tree into the stored shape. */
export function normalizeProject(raw: any): Project {
  return {
    id: String(raw.id),
    name: toField(raw.name),
    goal: toField(raw.goal),
    owner: toField(raw.owner, f('لوسي')),
    status: toField(raw.status, f('not_started')),
    note: toField(raw.note),
    kind: raw.kind === 'parked' ? 'parked' : 'active',
    files: Array.isArray(raw.files) ? raw.files : [],
    filesRefreshedAt: typeof raw.filesRefreshedAt === 'string' ? raw.filesRefreshedAt : undefined,
    driveFolderId: typeof raw.driveFolderId === 'string' ? raw.driveFolderId : undefined,
    steps: Array.isArray(raw.steps)
      ? raw.steps.map((s: any) => ({
          id: String(s.id),
          name: toField(s.name),
          status: toField(s.status, f('not_started')),
          owner: toField(s.owner, f('لوسي')),
          nextCheck: toField(s.nextCheck),
          note: toField(s.note),
          tasks: Array.isArray(s.tasks)
            ? s.tasks.map((t: any) => ({
                id: String(t.id),
                title: toField(t.title),
                status: toField(t.status, f('not_started')),
                owner: toField(t.owner, f('لوسي')),
                due: toField(t.due),
                note: toField(t.note),
              }))
            : [],
        }))
      : [],
  };
}

/* ---------- memory ---------- */

export const MEMORY_KINDS = ['personal', 'money', 'work', 'decisions', 'preferences', 'people'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = {
  personal: 'شخصي',
  money: 'فلوس',
  work: 'شغل',
  decisions: 'قرارات',
  preferences: 'تفضيلات',
  people: 'ناس',
};

export type CorrectionType = 'edit' | 'add' | 'delete';

export type Correction = {
  id: string;
  type: CorrectionType;
  text?: string;
  createdAt: string;
  status: 'pending' | 'applied' | 'rejected';
  resolvedAt?: string;
  note?: string;
};

export type MemoryCard = {
  id: string;
  kind: MemoryKind;
  group: 'personal' | 'work';
  text: F;
  source: string;
  sourceDate: string;
  corrections: Correction[];
};

export function pendingOf(card: MemoryCard): Correction | undefined {
  return card.corrections.find((c) => c.status === 'pending');
}

export type Why = {
  decision?: F;
  reason?: F;
  rejected?: F;
  unsure?: F;
  next?: F;
  confidence?: F;
};

export type Decision = {
  id: string;
  at: string;
  projectId?: string;
  title: F;
  decision?: F;
  reason: F;
  rejected?: F;
  unsure?: F;
  next?: F;
  confidence?: F;
};

export type AccountState = 'connected' | 'saved' | 'exists' | 'none';

/** A service he might hand a login for. The board stores the name and the
 * account label only; the secret itself lives in the vault. */
export type Account = {
  id: string;
  service: string;
  serviceEn?: string;
  account?: string;
  state: AccountState;
};

