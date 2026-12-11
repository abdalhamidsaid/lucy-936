import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { mongoMode, loadDocMongo, saveDocMongo, forceDocMongo } from './store-mongo';
import {
  type Ledger,
  type Recurring,
  type Expense,
  applyToAccount,
  freshLedger,
  isDate,
  monthOf,
  recurringKey,
  round2,
  todayCairo,
} from './ledger-core';

export * from './ledger-core';

/**
 * Storage for the expense ledger: its own Mongo document (`_id: 'ledger'`), never
 * the board, so a board save or a Lucy sync cannot touch a recorded expense.
 */

const DOC_ID = 'ledger';
const LOCAL_FILE = '.data/ledger.json';

async function readLocal(): Promise<Ledger | null> {
  try {
    const raw = await fs.readFile(LOCAL_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.expenses) ? (parsed as Ledger) : null;
  } catch {
    return null;
  }
}

async function writeLocal(l: Ledger): Promise<void> {
  await fs.mkdir('.data', { recursive: true });
  await fs.writeFile(LOCAL_FILE, JSON.stringify(l), 'utf8');
}

async function readRaw(): Promise<Ledger | null> {
  if (mongoMode()) {
    const doc = await loadDocMongo(DOC_ID);
    return doc ? (doc.state as Ledger) : null;
  }
  return readLocal();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Read-modify-write with the same retry ladder the board uses, so a save is never refused. */
export async function updateLedger(mutate: (l: Ledger) => void): Promise<Ledger> {
  for (let attempt = 0; attempt < 4; attempt++) {
    let stored: Ledger | null = null;
    let rev = 0;
    if (mongoMode()) {
      const doc = await loadDocMongo(DOC_ID);
      stored = doc ? (doc.state as Ledger) : null;
      rev = doc ? doc.rev : 0;
    } else {
      stored = await readLocal();
    }
    const base = stored ?? freshLedger();
    const working: Ledger = JSON.parse(JSON.stringify(base));
    mutate(working);
    working.updatedAt = new Date().toISOString();
    try {
      if (mongoMode()) {
        if (!stored) {
          await forceDocMongo(DOC_ID, working);
          return working;
        }
        const ok = await saveDocMongo(DOC_ID, working, rev);
        if (!ok) throw new Error('ledger revision changed');
      } else {
        await writeLocal(working);
      }
      return working;
    } catch (err: any) {
      if (!/revision changed/.test(String(err?.message || ''))) throw err;
      await sleep(60 * (attempt + 1));
    }
  }
  // Last resort: fresh read, re-apply, write without the revision check.
  const doc = mongoMode() ? await loadDocMongo(DOC_ID) : null;
  const stored = mongoMode() ? (doc ? (doc.state as Ledger) : freshLedger()) : (await readLocal()) ?? freshLedger();
  const working: Ledger = JSON.parse(JSON.stringify(stored));
  mutate(working);
  working.updatedAt = new Date().toISOString();
  if (mongoMode()) await forceDocMongo(DOC_ID, working);
  else await writeLocal(working);
  return working;
}

/* ---------- monthly fixed items: due, then paid ---------- */

export function findRecurring(l: Ledger, ref: string): Recurring | null {
  const raw = String(ref || '').trim();
  if (!raw) return null;
  const norm = (x: string) => x.replace(/\s+/g, '');
  return (
    (l.recurring || []).find((r) => r.id === raw) ||
    (l.recurring || []).find((r) => r.name === raw) ||
    (l.recurring || []).find((r) => norm(r.name) === norm(raw)) ||
    null
  );
}

function monthKey(opts: { month?: string; date?: string }): string {
  if (/^\d{4}-\d{2}$/.test(String(opts.month || ''))) return String(opts.month);
  if (isDate(opts.date)) return monthOf(opts.date);
  return monthOf(todayCairo());
}

export type PayResult = {
  error?: 'not-found' | 'no-amount' | 'bad-account' | 'bad-amount';
  expense?: Expense;
  alreadyPaid?: boolean;
  key?: string;
};

/**
 * Marking a due item paid is the only moment it becomes an expense. It carries the
 * date it was paid, so the month total and the category totals move then, not before.
 */
export function payDueInLedger(
  l: Ledger,
  ref: string,
  opts: { amount?: number | null; date?: string; account?: string; month?: string; externalId?: string; note?: string } = {},
): PayResult {
  const r = findRecurring(l, ref);
  if (!r) return { error: 'not-found' };
  const date = isDate(opts.date) ? opts.date : todayCairo();
  const month = monthKey({ month: opts.month, date });
  const key = recurringKey(r.id, month);
  l.posted = l.posted || {};
  l.bills = l.bills || {};
  const existing = (l.expenses || []).find((e) => e.recurringId === r.id && e.date.slice(0, 7) === month);
  if (l.posted[key] || existing) return { expense: existing, alreadyPaid: true, key };

  const given = typeof opts.amount === 'number' && Number.isFinite(opts.amount) ? opts.amount : null;
  if (given !== null && given <= 0) return { error: 'bad-amount' };
  const bill = typeof l.bills[key] === 'number' ? l.bills[key] : null;
  const amount = given !== null ? round2(given) : bill !== null ? bill : typeof r.amount === 'number' && r.amount > 0 ? r.amount : null;
  if (amount === null) return { error: 'no-amount' };

  let accountId: string | undefined;
  if (opts.account) {
    const acc = resolveAccount(l, opts.account);
    if (!acc) return { error: 'bad-account' };
    accountId = acc.id;
  }

  const expense: Expense = {
    id: 'e-' + crypto.randomBytes(6).toString('hex'),
    externalId: opts.externalId || `rec:${r.id}:${month}`,
    amount,
    currency: 'EGP',
    date,
    category: r.category,
    note: opts.note || `بند شهري — ${r.name}`,
    merchant: r.name,
    source: 'recurring',
    accountId,
    recurringId: r.id,
    approx: Boolean(r.approx),
    createdAt: new Date().toISOString(),
  };
  l.expenses.push(expense);
  if (r.variable) l.bills[key] = amount;
  l.posted[key] = new Date().toISOString();
  if (accountId) {
    const acc = l.accounts.find((a) => a.id === accountId);
    if (acc) applyToAccount(acc, { kind: 'expense', amount });
  }
  return { expense, key };
}

/** Undo: the item goes back to مستحق and the expense it created comes back out. */
export function unpayDueInLedger(l: Ledger, ref: string, month?: string): { error?: 'not-found' | 'not-paid'; removed?: string } {
  const r = findRecurring(l, ref);
  if (!r) return { error: 'not-found' };
  const m = monthKey({ month });
  const key = recurringKey(r.id, m);
  const exp = (l.expenses || []).find((e) => e.recurringId === r.id && e.date.slice(0, 7) === m);
  if (!exp && !(l.posted || {})[key]) return { error: 'not-paid' };
  if (exp) {
    l.expenses = l.expenses.filter((e) => e.id !== exp.id);
    if (exp.accountId) {
      const acc = l.accounts.find((a) => a.id === exp.accountId);
      if (acc) applyToAccount(acc, { kind: 'income', amount: exp.amount });
    }
  }
  if (l.posted) delete l.posted[key];
  return { removed: exp?.id };
}

/** A variable item (water, electricity, services) takes the bill amount before it is paid. */
export function setBillInLedger(l: Ledger, ref: string, amount: number | null, month?: string): { error?: 'not-found' | 'bad-amount'; key?: string } {
  const r = findRecurring(l, ref);
  if (!r) return { error: 'not-found' };
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return { error: 'bad-amount' };
  const m = monthKey({ month });
  const key = recurringKey(r.id, m);
  l.bills = l.bills || {};
  l.bills[key] = round2(amount);
  return { key };
}

/** The ledger as it should read right now. */
export async function getLedger(): Promise<Ledger> {
  const raw = await readRaw();
  if (raw) return raw;
  return updateLedger(() => {});
}

/* ---------- category resolution for writers ---------- */

export function resolveCategory(l: Ledger, input: string): { id: string; name: string } | null {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return (
    (l.categories || []).find((c) => c.id === lower) ||
    (l.categories || []).find((c) => c.name === raw) ||
    (l.categories || []).find((c) => c.name.replace(/\s+/g, '') === raw.replace(/\s+/g, '')) ||
    null
  );
}

/* ---------- writers ---------- */

export function newExpenseId(): string {
  return 'e-' + crypto.randomBytes(6).toString('hex');
}

export function resolveIncomeSource(l: Ledger, input: string): { id: string; name: string } | null {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return (
    (l.incomeSources || []).find((s) => s.id === lower) ||
    (l.incomeSources || []).find((s) => s.name === raw) ||
    (l.incomeSources || []).find((s) => s.name.replace(/\s+/g, '') === raw.replace(/\s+/g, '')) ||
    null
  );
}

export function resolveAccount(l: Ledger, input: string): { id: string; name: string } | null {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return (
    (l.accounts || []).find((a) => a.id === lower) ||
    (l.accounts || []).find((a) => a.name === raw) ||
    (l.accounts || []).find((a) => a.name.replace(/\s+/g, '') === raw.replace(/\s+/g, '')) ||
    null
  );
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}

