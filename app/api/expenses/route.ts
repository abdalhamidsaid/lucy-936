import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sessionValid, SESSION_COOKIE } from '@/lib/auth';
import {
  getLedger,
  updateLedger,
  monthSummary,
  dueSummary,
  payDueInLedger,
  unpayDueInLedger,
  setBillInLedger,
  accountsSummary,
  monthOf,
  todayCairo,
  isDate,
  resolveCategory,
  resolveIncomeSource,
  resolveAccount,
  newExpenseId,
  newId,
  redactPan,
  looksLikePan,
  applyToAccount,
  type Expense,
  type Income,
  type AccountKind,
} from '@/lib/ledger';

export const dynamic = 'force-dynamic';

async function authed() {
  const jar = await cookies();
  return sessionValid(jar.get(SESSION_COOKIE)?.value);
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const money = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max = 200) => redactPan(String(v ?? '')).slice(0, max);

export async function GET() {
  if (!(await authed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const ledger = await getLedger();
  const month = monthOf(todayCairo());
  return NextResponse.json({
    ok: true,
    month,
    summary: monthSummary(ledger, month),
    due: dueSummary(ledger, month),
    accounts: accountsSummary(ledger),
    ledger,
  });
}

export async function POST(req: Request) {
  if (!(await authed())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const action = String(body?.action || '');
  const done = (ledger: any, extra: Record<string, unknown> = {}) => {
    const month = monthOf(todayCairo());
    return NextResponse.json({
      ok: true,
      month,
      summary: monthSummary(ledger, month),
      accounts: accountsSummary(ledger),
      ledger,
      ...extra,
    });
  };

  try {
    if (action === 'add') {
      const amount = num(body.amount);
      if (amount === null || amount <= 0) {
        return NextResponse.json({ error: 'المبلغ لازم يكون رقم أكبر من صفر' }, { status: 400 });
      }
      const date = isDate(body.date) ? body.date : todayCairo();
      const source = ['manual', 'chat', 'receipt'].includes(body.source) ? body.source : 'manual';
      let created: Expense | null = null;
      let badCategory = false;
      let badAccount = false;
      const ledger = await updateLedger((l) => {
        const cat = resolveCategory(l, body.category);
        if (!cat) {
          badCategory = true;
          return;
        }
        let accountId: string | undefined;
        if (body.account) {
          const acc = resolveAccount(l, body.account);
          if (!acc) {
            badAccount = true;
            return;
          }
          accountId = acc.id;
        }
        created = {
          id: newExpenseId(),
          externalId: typeof body.externalId === 'string' && body.externalId ? body.externalId : undefined,
          amount: money(amount),
          currency: 'EGP',
          date,
          category: cat.id,
          note: text(body.note, 500),
          merchant: text(body.merchant),
          source,
          accountId,
          receiptUrl: typeof body.receiptUrl === 'string' ? body.receiptUrl.slice(0, 1000) : undefined,
          createdAt: new Date().toISOString(),
        };
        l.expenses.push(created);
        if (accountId) {
          const acc = l.accounts.find((a) => a.id === accountId);
          if (acc) applyToAccount(acc, { kind: 'expense', amount: created.amount });
        }
      });
      if (badCategory) {
        return NextResponse.json({ error: 'فئة مش معروفة', categories: (await getLedger()).categories }, { status: 400 });
      }
      if (badAccount) {
        return NextResponse.json({ error: 'حساب مش معروف', accounts: (await getLedger()).accounts }, { status: 400 });
      }
      return done(ledger, { created });
    }

    if (action === 'delete') {
      const id = String(body.id || '');
      const ledger = await updateLedger((l) => {
        const gone = l.expenses.find((e) => e.id === id);
        l.expenses = l.expenses.filter((e) => e.id !== id);
        if (gone?.accountId) {
          const acc = l.accounts.find((a) => a.id === gone.accountId);
          if (acc) applyToAccount(acc, { kind: 'income', amount: gone.amount });
        }
      });
      return done(ledger);
    }

    if (action === 'income-add') {
      const amount = num(body.amount);
      if (amount === null || amount <= 0) {
        return NextResponse.json({ error: 'المبلغ لازم يكون رقم أكبر من صفر' }, { status: 400 });
      }
      const date = isDate(body.date) ? body.date : todayCairo();
      let created: Income | null = null;
      let badSource = false;
      let badAccount = false;
      const ledger = await updateLedger((l) => {
        const src = resolveIncomeSource(l, body.source);
        if (!src) {
          badSource = true;
          return;
        }
        let accountId: string | undefined;
        if (body.account) {
          const acc = resolveAccount(l, body.account);
          if (!acc) {
            badAccount = true;
            return;
          }
          accountId = acc.id;
        }
        created = {
          id: newId('i'),
          externalId: typeof body.externalId === 'string' && body.externalId ? body.externalId : undefined,
          amount: money(amount),
          currency: 'EGP',
          date,
          source: src.id,
          note: text(body.note, 500),
          accountId,
          createdAt: new Date().toISOString(),
        };
        l.incomes.push(created);
        if (accountId) {
          const acc = l.accounts.find((a) => a.id === accountId);
          if (acc) applyToAccount(acc, { kind: 'income', amount: created.amount });
        }
      });
      if (badSource) return NextResponse.json({ error: 'مصدر دخل مش معروف', sources: (await getLedger()).incomeSources }, { status: 400 });
      if (badAccount) return NextResponse.json({ error: 'حساب مش معروف', accounts: (await getLedger()).accounts }, { status: 400 });
      return done(ledger, { created });
    }

    if (action === 'income-update') {
      const id = String(body.id || '');
      let missing = false;
      let badSource = false;
      const ledger = await updateLedger((l) => {
        const e = l.incomes.find((x) => x.id === id);
        if (!e) {
          missing = true;
          return;
        }
        if ('note' in body) e.note = text(body.note, 500);
        if ('amount' in body) {
          const a = num(body.amount);
          if (a !== null && a > 0) e.amount = money(a);
        }
        if ('date' in body && isDate(body.date)) e.date = body.date;
        if ('source' in body) {
          const src = resolveIncomeSource(l, body.source);
          if (!src) {
            badSource = true;
            return;
          }
          e.source = src.id;
        }
      });
      if (missing) return NextResponse.json({ error: 'دخل مش موجود' }, { status: 404 });
      if (badSource) return NextResponse.json({ error: 'مصدر دخل مش معروف' }, { status: 400 });
      return done(ledger);
    }

    if (action === 'income-delete') {
      const id = String(body.id || '');
      const ledger = await updateLedger((l) => {
        const gone = l.incomes.find((e) => e.id === id);
        l.incomes = l.incomes.filter((e) => e.id !== id);
        if (gone?.accountId) {
          const acc = l.accounts.find((a) => a.id === gone.accountId);
          if (acc) applyToAccount(acc, { kind: 'expense', amount: gone.amount });
        }
      });
      return done(ledger);
    }

    if (action === 'source') {
      const op = String(body.op || '');
      const name = text(body.name, 60).trim();
      if (!name) return NextResponse.json({ error: 'اسم المصدر فاضي' }, { status: 400 });
      const ledger = await updateLedger((l) => {
        if (op === 'add') l.incomeSources.push({ id: 's-' + Math.random().toString(36).slice(2, 7), name });
        else if (op === 'rename') {
          const s = l.incomeSources.find((x) => x.id === String(body.id || ''));
          if (s) s.name = name;
        }
      });
      return done(ledger);
    }

    if (action === 'limit') {
      const ledger = await updateLedger((l) => {
        if ('monthly' in body) {
          const m = num(body.monthly);
          l.limits.monthly = m === null || m <= 0 ? null : money(m);
        }
        if (body.perCategory && typeof body.perCategory === 'object') {
          l.limits.perCategory = l.limits.perCategory || {};
          for (const [k, v] of Object.entries(body.perCategory)) {
            const n = num(v);
            if (n === null || n <= 0) delete l.limits.perCategory[k];
            else l.limits.perCategory[k] = money(n);
          }
        }
      });
      return done(ledger);
    }

    if (action === 'recurring') {
      const op = String(body.op || '');
      if (op === 'add') {
        const name = text(body.name, 80).trim();
        const amount = num(body.amount);
        const variable = Boolean(body.variable);
        if (!name) return NextResponse.json({ error: 'اسم البند فاضي' }, { status: 400 });
        if (!variable && (amount === null || amount <= 0)) {
          return NextResponse.json(
            { error: 'المبلغ لازم يكون أكبر من صفر — أو علّم إن المبلغ بيتغير كل شهر', variableHint: true },
            { status: 400 },
          );
        }
        let badCategory = false;
        const ledger = await updateLedger((l) => {
          const cat = resolveCategory(l, body.category);
          if (!cat) {
            badCategory = true;
            return;
          }
          l.recurring.push({
            id: newId('rec'),
            name,
            category: cat.id,
            amount: variable ? null : money(amount as number),
            variable,
            active: true,
            day: body.day === null || body.day === '' || Number(body.day) <= 0 ? null : Math.min(28, Math.max(1, Math.round(Number(body.day)))),
            createdAt: new Date().toISOString(),
          });
        });
        if (badCategory) return NextResponse.json({ error: 'فئة مش معروفة' }, { status: 400 });
        return done(ledger);
      }
      const id = String(body.id || '');
      if (op === 'delete') {
        let missing = false;
        const ledger = await updateLedger((l) => {
          if (!l.recurring.some((r) => r.id === id)) {
            missing = true;
            return;
          }
          l.recurring = l.recurring.filter((r) => r.id !== id);
        });
        if (missing) return NextResponse.json({ error: 'بند مش موجود' }, { status: 404 });
        return done(ledger);
      }
      let missing = false;
      const ledger = await updateLedger((l) => {
        const r = l.recurring.find((x) => x.id === id);
        if (!r) {
          missing = true;
          return;
        }
        if ('variable' in body) {
          r.variable = Boolean(body.variable);
          if (r.variable) r.amount = null;
        }
        if ('amount' in body) {
          const a = num(body.amount);
          if (a !== null && a > 0) {
            r.amount = money(a);
            r.variable = false;
            delete r.note;
          } else if (!r.variable) {
            r.amount = null;
          }
        }
        if ('active' in body) r.active = Boolean(body.active);
        if ('day' in body) {
          r.day =
            body.day === null || body.day === '' || Number(body.day) <= 0
              ? null
              : Math.min(28, Math.max(1, Math.round(Number(body.day))));
        }
        if ('category' in body) {
          const cat = resolveCategory(l, body.category);
          if (cat) r.category = cat.id;
        }
        if (typeof body.name === 'string' && body.name.trim()) r.name = text(body.name, 80).trim();
      });
      if (missing) return NextResponse.json({ error: 'بند مش موجود' }, { status: 404 });
      return done(ledger);
    }

    if (action === 'due-paid' || action === 'due-unpay' || action === 'due-bill') {
      const ref = String(body.id || body.name || '');
      if (!ref) return NextResponse.json({ error: 'حدد البند' }, { status: 400 });
      let err = '';
      let expense: Expense | null = null;
      let alreadyPaid = false;
      const ledger = await updateLedger((l) => {
        if (action === 'due-paid') {
          const r = payDueInLedger(l, ref, {
            amount: num(body.amount),
            date: body.date,
            account: body.account,
            month: body.month,
          });
          if (r.error) err = r.error;
          expense = r.expense || null;
          alreadyPaid = Boolean(r.alreadyPaid);
        } else if (action === 'due-unpay') {
          const r = unpayDueInLedger(l, ref, body.month);
          if (r.error) err = r.error;
        } else {
          const r = setBillInLedger(l, ref, num(body.amount), body.month);
          if (r.error) err = r.error;
        }
      });
      const MSG: Record<string, string> = {
        'not-found': 'بند مش موجود',
        'no-amount': 'اكتب مبلغ الفاتورة الأول — البند ده مبلغه بيتغير',
        'bad-amount': 'المبلغ لازم يكون رقم أكبر من صفر',
        'bad-account': 'حساب مش معروف',
        'not-paid': 'البند ده مش مدفوع في الشهر ده',
      };
      if (err) return NextResponse.json({ error: MSG[err] || err }, { status: err === 'not-found' ? 404 : 400 });
      return done(ledger, { expense, alreadyPaid });
    }

    if (action === 'goal') {
      const op = String(body.op || '');
      let missing = false;
      const ledger = await updateLedger((l) => {
        if (op === 'add') {
          const name = text(body.name, 120).trim();
          if (!name) return;
          const t = num(body.target);
          l.goals.push({ id: newId('g'), name, target: t === null || t <= 0 ? null : money(t), contributions: [] });
          return;
        }
        const g = l.goals.find((x) => x.id === String(body.id || ''));
        if (!g) {
          missing = true;
          return;
        }
        if (op === 'target') {
          const t = num(body.target);
          g.target = t === null || t <= 0 ? null : money(t);
        } else if (op === 'contribute') {
          const a = num(body.amount);
          if (a === null || a === 0) return;
          g.contributions.push({
            id: newId('c'),
            amount: money(a),
            at: isDate(body.date) ? body.date : todayCairo(),
            note: text(body.note, 200) || undefined,
          });
        } else if (op === 'delete') {
          l.goals = l.goals.filter((x) => x.id !== g.id);
        }
      });
      if (missing) return NextResponse.json({ error: 'هدف مش موجود' }, { status: 404 });
      return done(ledger);
    }

    if (action === 'category') {
      const op = String(body.op || '');
      const id = String(body.id || '');
      const name = text(body.name, 60).trim();
      // كل عملية وليها اللي بتطلبه: المسح محتاج الـid بس. الاسم بيخص الإضافة
      // والتسمية، ومش شرط على المسح — قبل كده كان بيرجع «اسم الفئة فاضي» 400
      // على مسح صح ومكتمل.
      if (op !== 'add' && op !== 'rename' && op !== 'delete') {
        return NextResponse.json({ error: 'op مش معروف' }, { status: 400 });
      }
      if (op === 'delete' || op === 'rename') {
        if (!id) return NextResponse.json({ error: op === 'delete' ? 'حدد الفئة اللي عايز تمسحها' : 'حدد الفئة' }, { status: 400 });
      }
      if (op !== 'delete' && !name) return NextResponse.json({ error: 'اسم الفئة فاضي' }, { status: 400 });
      let inUse = false;
      let missing = false;
      const ledger = await updateLedger((l) => {
        if (op === 'add') {
          l.categories.push({ id: 'c-' + Math.random().toString(36).slice(2, 7), name });
          return;
        }
        const cat = l.categories.find((x) => x.id === id);
        if (!cat) {
          missing = true;
          return;
        }
        if (op === 'rename') {
          cat.name = name;
          return;
        }
        inUse = l.expenses.some((e) => e.category === id) || l.recurring.some((r) => r.category === id);
        if (!inUse) {
          l.categories = l.categories.filter((x) => x.id !== id);
          if (l.limits?.perCategory) delete l.limits.perCategory[id];
        }
      });
      if (missing) {
        return NextResponse.json({ error: 'فئة مش موجودة', categories: (await getLedger()).categories }, { status: 404 });
      }
      if (inUse) {
        return NextResponse.json({ error: 'الفئة دي مستخدمة في بنود موجودة — غيّر بنودها الأول' }, { status: 400 });
      }
      return done(ledger);
    }

    if (action === 'account') {
      const op = String(body.op || '');
      if (op === 'add') {
        const name = text(body.name, 80).trim();
        const kind = String(body.kind || '') as AccountKind;
        if (!name) return NextResponse.json({ error: 'اسم الحساب فاضي' }, { status: 400 });
        // accounts are banks, wallets and cards. Cash he holds is the income minus what he spent,
        // so a cash account is not one of the rows this board creates.
        if (kind === 'cash') {
          return NextResponse.json(
            { error: 'مفيش حساب كاش — الكاش اللي معاك هو الفاضل: الدخل ناقص المصروف. سجّل الحساب بنك أو محفظة أو كارت.' },
            { status: 400 },
          );
        }
        if (!['bank', 'wallet', 'card'].includes(kind)) {
          return NextResponse.json({ error: 'نوع حساب مش معروف' }, { status: 400 });
        }
        // a card number, an expiry or a CVV is never accepted into the board
        for (const field of [body.name, body.note]) {
          if (looksLikePan(field)) {
            return NextResponse.json({ error: 'مش بحفظ رقم كارت — الحساب اسمه والمبلغ اللي فيه بس', stored: false }, { status: 400 });
          }
        }
        const balance = num(body.balance);
        const limit = num(body.limit);
        const ledger = await updateLedger((l) => {
          l.accounts.push({
            id: newId('a'),
            name,
            kind,
            balance: balance === null ? 0 : money(balance),
            limit: kind === 'card' && limit !== null ? money(limit) : null,
            dueDate: kind === 'card' && isDate(body.dueDate) ? body.dueDate : null,
            note: text(body.note, 200) || undefined,
            createdAt: new Date().toISOString(),
            balanceAt: new Date().toISOString(),
          });
        });
        return done(ledger);
      }
      if (op === 'balance') {
        // he stated a new figure: that is the balance now, nothing inferred
        const id = String(body.id || '');
        const balance = num(body.balance);
        if (balance === null) return NextResponse.json({ error: 'المبلغ لازم يكون رقم' }, { status: 400 });
        let missing = false;
        const ledger = await updateLedger((l) => {
          const a = l.accounts.find((x) => x.id === id);
          if (!a) {
            missing = true;
            return;
          }
          a.balance = money(balance);
          a.balanceAt = new Date().toISOString();
        });
        if (missing) return NextResponse.json({ error: 'حساب مش موجود' }, { status: 404 });
        return done(ledger);
      }
      if (op === 'update') {
        const id = String(body.id || '');
        let missing = false;
        const ledger = await updateLedger((l) => {
          const a = l.accounts.find((x) => x.id === id);
          if (!a) {
            missing = true;
            return;
          }
          if (typeof body.name === 'string' && body.name.trim()) a.name = text(body.name, 80).trim();
          if ('limit' in body) {
            const v = num(body.limit);
            a.limit = v === null || v <= 0 ? null : money(v);
          }
          if ('dueDate' in body) a.dueDate = isDate(body.dueDate) ? body.dueDate : null;
        });
        if (missing) return NextResponse.json({ error: 'حساب مش موجود' }, { status: 404 });
        return done(ledger);
      }
      if (op === 'delete') {
        const id = String(body.id || '');
        const ledger = await updateLedger((l) => {
          l.accounts = l.accounts.filter((x) => x.id !== id);
          // the entries stay, they just stop pointing at a deleted account
          for (const e of l.expenses) if (e.accountId === id) delete e.accountId;
          for (const e of l.incomes) if (e.accountId === id) delete e.accountId;
        });
        return done(ledger);
      }
      return NextResponse.json({ error: 'op مش معروف' }, { status: 400 });
    }

    return NextResponse.json({ error: 'action مش معروف' }, { status: 400 });
  } catch (err: any) {
    console.error('expenses failed', err);
    return NextResponse.json({ error: 'failed', detail: String(err?.message || err) }, { status: 500 });
  }
}

