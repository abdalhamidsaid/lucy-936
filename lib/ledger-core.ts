/**
 * The expense ledger's data model and every pure calculation over it. Nothing in
 * this file touches the network, the filesystem or the database, so the same code
 * runs on the server and inside the browser panel.
 *
 * Two rules the whole file follows:
 *  - nothing is invented: an unknown amount is `null` and the UI says so;
 *  - nothing is counted twice: every entry carries an external id, and a monthly
 *    fixed item is marked posted for its month, so deleting it does not bring it
 *    back and a retry never posts a second copy.
 */

import { BOARD_TZ } from './board-config';

const TZ = BOARD_TZ;

export type ExpenseSource = 'manual' | 'chat' | 'receipt' | 'recurring';

export type Expense = {
  id: string;
  externalId?: string;
  amount: number;
  currency: 'EGP';
  date: string; // YYYY-MM-DD, board calendar day
  category: string; // category id
  note: string;
  merchant: string;
  source: ExpenseSource;
  accountId?: string;
  receiptUrl?: string;
  recurringId?: string;
  approx?: boolean;
  createdAt: string;
};

export type Income = {
  id: string;
  externalId?: string;
  amount: number;
  currency: 'EGP';
  date: string;
  source: string; // income source id
  note: string;
  accountId?: string;
  createdAt: string;
};

export type AccountKind = 'cash' | 'bank' | 'wallet' | 'card';

/**
 * An account is a name he chooses and an amount in it that he states. There is no
 * card number, no expiry and no CVV in this model at all — nothing to leak.
 * The balance moves only two ways: he states a new figure, or an expense/income
 * tagged to the account moves it. Nothing is inferred.
 */
export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  /** The figure he stated, kept current by the entries tagged to this account. */
  balance: number;
  /** card only, both optional: what the card can take, and when it is due */
  limit?: number | null;
  dueDate?: string | null;
  note?: string;
  createdAt: string;
  balanceAt: string;
};

/** How an entry moves an account: cash goes down when spent, a card goes up when used. */
export function applyToAccount(a: Account, entry: { kind: 'expense' | 'income'; amount: number }): void {
  const sign = a.kind === 'card' ? (entry.kind === 'expense' ? 1 : -1) : entry.kind === 'expense' ? -1 : 1;
  a.balance = round2((Number(a.balance) || 0) + sign * (Number(entry.amount) || 0));
  a.balanceAt = new Date().toISOString();
}

export type Recurring = {
  id: string;
  name: string;
  category: string;
  /** the amount that repeats every month; null when it is not set yet */
  amount: number | null;
  /** the amount changes every month (water, electricity, services): it takes the bill he enters */
  variable?: boolean;
  approx?: boolean;
  active: boolean;
  /** the day of the month it is due; null means no fixed day yet */
  day?: number | null;
  note?: string;
  createdAt?: string;
};

export type Goal = {
  id: string;
  name: string;
  target: number | null;
  contributions: Array<{ id: string; amount: number; at: string; note?: string }>;
};

export type Ledger = {
  version: 1;
  updatedAt: string;
  startMonth: string; // the month the ledger was created; recurring never back-fills before it
  categories: Array<{ id: string; name: string }>;
  incomeSources: Array<{ id: string; name: string }>;
  recurring: Recurring[];
  limits: { monthly: number | null; perCategory: Record<string, number | null> };
  goals: Goal[];
  expenses: Expense[];
  incomes: Income[];
  accounts: Account[];
  /** `recId:YYYY-MM` -> when he marked that month's item paid. A due item is not an expense until then. */
  posted: Record<string, string>;
  /** `recId:YYYY-MM` -> the bill amount he entered for a variable item before paying it. */
  bills: Record<string, number>;
};

/**
 * Nothing about one person is built in here. Categories, income sources, fixed
 * items, accounts and limits are all rows a user creates, so a brand-new empty
 * ledger has none of them and the screens ask for the first one.
 */
/**
 * The kinds a new account can be. `cash` stays in the type because a row made
 * before this rule still has to render, but nothing offers it any more: the cash
 * he holds is the income minus what he spent, not a balance somebody typed.
 */
export const ACCOUNT_KINDS: Array<{ id: AccountKind; name: string }> = [
  { id: 'bank', name: 'بنك' },
  { id: 'wallet', name: 'محفظة' },
  { id: 'card', name: 'كريدت كارد' },
];

/* ---------- dates ---------- */

export function todayCairo(now: Date = new Date()): string {
  // en-CA renders ISO order (YYYY-MM-DD) in the given zone.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

export function addDays(date: string, n: number): string {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let d = from;
  let guard = 0;
  while (d <= to && guard++ < 400) {
    out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (list: Array<{ amount: number }>) => round2(list.reduce((a, e) => a + (Number(e.amount) || 0), 0));

/* ---------- card safety ---------- */

/** A 13–19 digit run, the shape of a card number, with the separators people type. */
const PAN_RE = /(?:\d[ -]?){13,19}\d/g;

export function looksLikePan(s: unknown): boolean {
  if (typeof s !== 'string') return false;
  PAN_RE.lastIndex = 0;
  return PAN_RE.test(s);
}

/** Never store a card number: anything of that shape becomes a marker. */
export function redactPan(s: string): string {
  return String(s || '').replace(PAN_RE, '[رقم كارت محجوب]');
}

/** At most the last four digits, digits only. */
export function lastFour(input: unknown): string | undefined {
  const digits = String(input ?? '').replace(/\D/g, '');
  if (!digits) return undefined;
  return digits.slice(-4);
}

/* ---------- first run ---------- */

export function freshLedger(): Ledger {
  const month = monthOf(todayCairo());
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    startMonth: month,
    categories: [],
    incomeSources: [],
    recurring: [],
    limits: { monthly: null, perCategory: {} },
    goals: [],
    expenses: [],
    incomes: [],
    accounts: [],
    posted: {},
    bills: {},
  };
}

/* ---------- monthly fixed items ---------- */

export function recurringKey(recId: string, month: string): string {
  return `${recId}:${month}`;
}

/**
 * A fixed item is an obligation, not a payment. It sits in the month as مستحق
 * (due) until he marks it paid; only then does it become an expense and start
 * counting in the month total, the charts and the limit.
 */
export type DueItem = {
  key: string;
  recurringId: string;
  name: string;
  category: string;
  categoryName: string;
  /** what would be paid: the fixed amount, or the bill he entered for a variable item */
  amount: number | null;
  variable: boolean;
  approx: boolean;
  day: number | null;
  dueDate: string | null;
  overdue: boolean;
  paid: boolean;
  paidAt: string | null;
  expenseId: string | null;
};

function clampDay(d: unknown): number | null {
  const n = Number(d);
  if (d === null || d === undefined || d === '' || !Number.isFinite(n) || n < 1) return null;
  return Math.min(28, Math.max(1, Math.round(n)));
}

export function dueItems(l: Ledger, month = monthOf(todayCairo()), today = todayCairo()): DueItem[] {
  const posted = l.posted || {};
  const bills = l.bills || {};
  return (l.recurring || [])
    .filter((r) => r.active !== false)
    .map((r) => {
      const key = recurringKey(r.id, month);
      const paidAt = posted[key] || null;
      const day = clampDay(r.day);
      const dueDate = day === null ? null : `${month}-${String(day).padStart(2, '0')}`;
      const bill = bills[key];
      const amount = typeof bill === 'number' ? bill : typeof r.amount === 'number' ? r.amount : null;
      const exp = (l.expenses || []).find((e) => e.recurringId === r.id && e.date.slice(0, 7) === month);
      return {
        key,
        recurringId: r.id,
        name: r.name,
        category: r.category,
        categoryName: (l.categories || []).find((c) => c.id === r.category)?.name || r.category,
        amount,
        variable: Boolean(r.variable),
        approx: Boolean(r.approx),
        day,
        dueDate,
        overdue: !paidAt && dueDate !== null && dueDate < today,
        paid: Boolean(paidAt),
        paidAt,
        expenseId: exp?.id || null,
      };
    })
    .sort(
      (a, b) =>
        Number(a.paid) - Number(b.paid) ||
        (a.dueDate || '9999-99').localeCompare(b.dueDate || '9999-99') ||
        a.name.localeCompare(b.name),
    );
}

export function dueSummary(l: Ledger, month = monthOf(todayCairo()), today = todayCairo()) {
  const items = dueItems(l, month, today);
  const open = items.filter((i) => !i.paid);
  const known = open.filter((i) => i.amount !== null);
  return {
    items,
    open,
    paid: items.filter((i) => i.paid),
    /** what is still owed this month, counting only items whose amount is known */
    total: round2(known.reduce((a, i) => a + (i.amount as number), 0)),
    unknownCount: open.filter((i) => i.amount === null).length,
    count: open.length,
    overdueCount: open.filter((i) => i.overdue).length,
  };
}

/* ---------- money views ---------- */

export type Warn = 'ok' | 'warn' | 'high' | 'over' | null;

export function warnLevel(pct: number | null): Warn {
  if (pct === null || !Number.isFinite(pct)) return null;
  if (pct >= 100) return 'over';
  if (pct >= 90) return 'high';
  if (pct >= 70) return 'warn';
  return 'ok';
}

export function monthSummary(l: Ledger, month = monthOf(todayCairo())) {
  const { start, end } = monthRange(month);
  const items = (l.expenses || []).filter((e) => e.date >= start && e.date <= end);
  const incomes = (l.incomes || []).filter((e) => e.date >= start && e.date <= end);
  const total = sum(items);
  const income = sum(incomes);
  const limit = l.limits?.monthly ?? null;
  const remaining = limit === null ? null : round2(limit - total);
  const pct = limit === null || limit === 0 ? null : Math.round((total / limit) * 1000) / 10;
  const byCategory = (l.categories || [])
    .map((c) => {
      const list = items.filter((e) => e.category === c.id);
      const t = sum(list);
      const lim = l.limits?.perCategory?.[c.id] ?? null;
      return {
        id: c.id,
        name: c.name,
        total: t,
        count: list.length,
        limit: lim,
        remaining: lim === null ? null : round2(lim - t),
        pct: lim === null || lim === 0 ? null : Math.round((t / lim) * 1000) / 10,
      };
    })
    .filter((c) => c.total > 0 || c.limit !== null)
    .sort((a, b) => b.total - a.total);
  const due = dueSummary(l, month);
  const bySource = (l.incomeSources || [])
    .map((s) => {
      const list = incomes.filter((e) => e.source === s.id);
      return { id: s.id, name: s.name, total: sum(list), count: list.length };
    })
    .filter((s) => s.total > 0 || s.count > 0);
  return {
    month,
    start,
    end,
    total,
    count: items.length,
    manualCount: items.filter((e) => e.source !== 'recurring').length,
    income,
    incomeCount: incomes.length,
    bySource,
    /** income minus expenses: negative means the month spends more than it brings */
    gap: round2(income - total),
    limit,
    remaining,
    pct,
    warn: warnLevel(pct),
    byCategory,
    /** what is still owed this month and not paid yet: never inside `total` */
    dueTotal: due.total,
    dueCount: due.count,
    dueUnknown: due.unknownCount,
    dueOverdue: due.overdueCount,
    dueItems: due.items,
    dueOpen: due.open,
    duePaid: due.paid,
    /** paid plus still due, so the whole month's obligations are visible */
    committed: round2(total + due.total),
    largest: byCategory.filter((c) => c.total > 0).slice(0, 3),
    categoryWarn: byCategory
      .map((c) => ({ ...c, warn: warnLevel(c.pct) }))
      .filter((c) => c.warn === 'warn' || c.warn === 'high' || c.warn === 'over'),
  };
}

export function rangeReport(l: Ledger, from: string, to: string) {
  const items = (l.expenses || []).filter((e) => e.date >= from && e.date <= to);
  const incomes = (l.incomes || []).filter((e) => e.date >= from && e.date <= to);
  const total = sum(items);
  const income = sum(incomes);
  const days = daysBetween(from, to);
  const byDay = days.map((d) => ({ date: d, total: sum(items.filter((e) => e.date === d)) }));
  const byCategory = (l.categories || [])
    .map((c) => {
      const list = items.filter((e) => e.category === c.id);
      return { id: c.id, name: c.name, total: sum(list), count: list.length };
    })
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days.length - 1));
  const prevTotal = sum((l.expenses || []).filter((e) => e.date >= prevFrom && e.date <= prevTo));
  const prevIncome = sum((l.incomes || []).filter((e) => e.date >= prevFrom && e.date <= prevTo));
  const delta = prevTotal === 0 ? null : Math.round(((total - prevTotal) / prevTotal) * 1000) / 10;
  return {
    from,
    to,
    days: days.length,
    total,
    count: items.length,
    income,
    incomeCount: incomes.length,
    gap: round2(income - total),
    byDay,
    byCategory,
    prev: { from: prevFrom, to: prevTo, total: prevTotal, income: prevIncome },
    delta,
    expenses: items
      .slice()
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date))),
  };
}

/* ---------- accounts ---------- */

export type AccountView = Account & {
  spent: number;
  received: number;
  entries: number;
  /** card only: limit minus what the card holds */
  available: number | null;
};

export function accountBalances(l: Ledger): AccountView[] {
  return (l.accounts || []).map((a) => {
    const spent = sum((l.expenses || []).filter((e) => e.accountId === a.id));
    const received = sum((l.incomes || []).filter((e) => e.accountId === a.id));
    const entries =
      (l.expenses || []).filter((e) => e.accountId === a.id).length + (l.incomes || []).filter((e) => e.accountId === a.id).length;
    return {
      ...a,
      spent,
      received,
      entries,
      available: a.kind === 'card' && a.limit !== null && a.limit !== undefined ? round2(a.limit - (Number(a.balance) || 0)) : null,
    };
  });
}

export function accountsSummary(l: Ledger) {
  const views = accountBalances(l);
  const cash = round2(views.filter((a) => a.kind !== 'card').reduce((acc, a) => acc + (Number(a.balance) || 0), 0));
  const cardsOwed = round2(views.filter((a) => a.kind === 'card').reduce((acc, a) => acc + (Number(a.balance) || 0), 0));
  const today = todayCairo();
  const dues = views
    .filter((a) => a.kind === 'card' && a.dueDate)
    .map((a) => ({ id: a.id, name: a.name, dueDate: a.dueDate as string, balance: a.balance }))
    .sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const next = dues.find((d) => d.dueDate >= today) || null;
  return { views, cash, cardsOwed, net: round2(cash - cardsOwed), dues, next };
}

/* ---------- goals ---------- */

export function goalProgress(g: Goal) {
  const saved = round2((g.contributions || []).reduce((a, c) => a + (Number(c.amount) || 0), 0));
  const pct = g.target === null || g.target === 0 ? null : Math.round((saved / g.target) * 1000) / 10;
  return { saved, remaining: g.target === null ? null : round2(g.target - saved), pct };
}

