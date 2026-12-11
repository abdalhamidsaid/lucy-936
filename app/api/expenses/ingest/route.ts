import { NextResponse } from 'next/server';
import { expenseKeyValid } from '@/lib/auth';
import {
  getLedger,
  updateLedger,
  monthSummary,
  dueSummary,
  payDueInLedger,
  unpayDueInLedger,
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
  warnLevel,
  applyToAccount,
  type Expense,
  type Income,
  type Ledger,
} from '@/lib/ledger';

export const dynamic = 'force-dynamic';

/**
 * The write path for anything outside the board. One entry in, the month's
 * numbers back. Idempotent on `externalId`, so a retry never books a second copy.
 * Auth is the x-api-key header (EXPENSES_API_KEY, or the general LUCY_API_KEY).
 *
 * POST body:
 *   { externalId, amount, type?: "expense" | "income" | "due-paid" | "due-unpay",
 *     category?, source?, date?, note?, merchant?, account?, receiptUrl?,
 *     recurringId?, name?, month? }
 *   expense:  a real payment he already made. `category` is a category id or its
 *             Arabic name, `source` is how it was captured (manual | chat | receipt).
 *   income:   `source` is the income source id or name.
 *   due-paid: mark a monthly fixed item paid. `recurringId` (or `name`) picks it,
 *             `amount` is required only when its amount is not fixed (water, power,
 *             services), `month` defaults to the date's month. This is the only way a
 *             due item enters the month total.
 *   due-unpay: undo that; `recurringId`/`name` plus `month`.
 *   `account` is an account id or name, on any type that moves money.
 */

const money = (n: number) => Math.round(n * 100) / 100;

function totals(ledger: Ledger, date: string) {
  const month = monthOf(date);
  const summary = monthSummary(ledger, month);
  const accounts = accountsSummary(ledger);
  return {
    month,
    monthTotal: summary.total,
    monthIncome: summary.income,
    gap: summary.gap,
    monthlyLimit: summary.limit,
    monthlyRemaining: summary.remaining,
    monthlyPct: summary.pct,
    warning: summary.warn,
    categoryWarnings: summary.categoryWarn.map((c) => ({ id: c.id, name: c.name, pct: c.pct, warn: c.warn })),
    /** still owed this month and not paid: never inside monthTotal */
    dueTotal: summary.dueTotal,
    dueCount: summary.dueCount,
    dueUnknown: summary.dueUnknown,
    due: summary.dueItems.map((d) => ({
      recurringId: d.recurringId,
      name: d.name,
      amount: d.amount,
      variable: d.variable,
      dueDate: d.dueDate,
      paid: d.paid,
      paidAt: d.paidAt,
    })),
    cash: accounts.cash,
    cardsOwed: accounts.cardsOwed,
  };
}

export async function POST(req: Request) {
  if (!expenseKeyValid(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  const externalId = String(body?.externalId || '').trim();
  // an undo writes nothing, so it needs no id of its own
  if (body?.type !== 'due-unpay' && (!externalId || externalId.length > 200)) {
    return NextResponse.json(
      { error: 'externalId مطلوب', hint: 'a stable id from your side, e.g. the message id, so a retry cannot book twice' },
      { status: 400 },
    );
  }
  const type =
    body?.type === 'income'
      ? 'income'
      : body?.type === 'due-paid'
        ? 'due-paid'
        : body?.type === 'due-unpay'
          ? 'due-unpay'
          : 'expense';
  const amount = Number(body?.amount);
  const hasAmount = Number.isFinite(amount) && amount > 0;
  if ((type === 'expense' || type === 'income') && !hasAmount) {
    return NextResponse.json({ error: 'amount مطلوب', hint: 'a positive number in EGP, e.g. 250 or 1249.5' }, { status: 400 });
  }
  if ((type === 'due-paid' || type === 'due-unpay') && !body?.recurringId && !body?.name) {
    return NextResponse.json(
      { error: 'recurringId أو name مطلوب', hint: 'which monthly item: its id or its name', due: dueSummary(await getLedger()).items },
      { status: 400 },
    );
  }
  const date = body?.date === undefined ? todayCairo() : body.date;
  if (!isDate(date)) {
    return NextResponse.json({ error: 'date غلط', hint: 'YYYY-MM-DD in the board timezone, or omit it for today' }, { status: 400 });
  }
  if (!body?.category && type === 'expense') {
    return NextResponse.json(
      { error: 'category مطلوب', hint: 'a category id or its Arabic name', categories: (await getLedger()).categories },
      { status: 400 },
    );
  }
  if (!body?.source && type === 'income') {
    return NextResponse.json(
      { error: 'source مطلوب للدخل', hint: 'an income source id or name', sources: (await getLedger()).incomeSources },
      { status: 400 },
    );
  }

  try {
    let createdExpense: Expense | null = null;
    let createdIncome: Income | null = null;
    let existingExpense: Expense | null = null;
    let existingIncome: Income | null = null;
    let badCategory = false;
    let badSource = false;
    let badAccount = false;
    let conflict = false;
    let dueError = '';
    let dueDuplicate = false;

    const ledger = await updateLedger((l) => {
      const hitE = l.expenses.find((e) => e.externalId === externalId);
      const hitI = l.incomes.find((e) => e.externalId === externalId);
      if (hitE || hitI) {
        existingExpense = hitE || null;
        existingIncome = hitI || null;
        const prior = (hitE || hitI) as { amount: number };
        conflict = Math.abs(prior.amount - money(amount)) > 0.004;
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
      const note = redactPan(String(body?.note || '')).slice(0, 500);
      const merchant = redactPan(String(body?.merchant || '')).slice(0, 200);

      if (type === 'due-paid') {
        const paid = payDueInLedger(l, String(body.recurringId || body.name || ''), {
          amount: hasAmount ? money(amount) : null,
          date,
          account: body.account,
          month: body.month,
          externalId,
          note: note || undefined,
        });
        if (paid.error) {
          dueError = paid.error;
          return;
        }
        createdExpense = paid.expense || null;
        if (paid.alreadyPaid) dueDuplicate = true;
        return;
      }

      if (type === 'due-unpay') {
        const undone = unpayDueInLedger(l, String(body.recurringId || body.name || ''), body.month);
        if (undone.error) dueError = undone.error;
        return;
      }

      if (type === 'income') {
        const src = resolveIncomeSource(l, body.source);
        if (!src) {
          badSource = true;
          return;
        }
        createdIncome = {
          id: newId('i'),
          externalId,
          amount: money(amount),
          currency: 'EGP',
          date,
          source: src.id,
          note,
          accountId,
          createdAt: new Date().toISOString(),
        };
        l.incomes.push(createdIncome);
        if (accountId) {
          const acc = l.accounts.find((a) => a.id === accountId);
          if (acc) applyToAccount(acc, { kind: 'income', amount: createdIncome.amount });
        }
        return;
      }

      const cat = resolveCategory(l, body.category);
      if (!cat) {
        badCategory = true;
        return;
      }
      createdExpense = {
        id: newExpenseId(),
        externalId,
        amount: money(amount),
        currency: 'EGP',
        date,
        category: cat.id,
        note,
        merchant,
        source: ['manual', 'chat', 'receipt'].includes(body?.source) ? body.source : 'chat',
        accountId,
        receiptUrl: typeof body?.receiptUrl === 'string' ? body.receiptUrl.slice(0, 1000) : undefined,
        createdAt: new Date().toISOString(),
      };
      l.expenses.push(createdExpense);
      if (accountId) {
        const acc = l.accounts.find((a) => a.id === accountId);
        if (acc) applyToAccount(acc, { kind: 'expense', amount: createdExpense.amount });
      }
    });

    if (dueError) {
      const MSG: Record<string, string> = {
        'not-found': 'بند شهري مش موجود',
        'no-amount': 'المبلغ مطلوب للبند ده لأن مبلغه بيتغير',
        'bad-amount': 'amount غلط',
        'bad-account': 'حساب مش معروف',
        'not-paid': 'البند مش مدفوع في الشهر ده',
      };
      return NextResponse.json(
        { error: MSG[dueError] || dueError, due: dueSummary(ledger).items },
        { status: dueError === 'not-found' ? 404 : 400 },
      );
    }
    if (badCategory) {
      return NextResponse.json(
        { error: 'فئة مش معروفة', hint: 'use one of the ids or names in categories', categories: ledger.categories },
        { status: 400 },
      );
    }
    if (badSource) {
      return NextResponse.json(
        { error: 'مصدر دخل مش معروف', hint: 'use one of the ids or names in sources', sources: ledger.incomeSources },
        { status: 400 },
      );
    }
    if (badAccount) {
      return NextResponse.json(
        { error: 'حساب مش معروف', hint: 'use one of the ids or names in accounts', accounts: ledger.accounts.map((a) => ({ id: a.id, name: a.name })) },
        { status: 400 },
      );
    }

    const duplicate = Boolean(existingExpense || existingIncome) || dueDuplicate;
    const entry = createdExpense || existingExpense || createdIncome || existingIncome;
    const entryDate = (entry as { date: string } | null)?.date || date;
    const summary = monthSummary(ledger, monthOf(entryDate));
    const accounts = accountsSummary(ledger);
    const accountId = (entry as { accountId?: string } | null)?.accountId;
    const accountView = accountId ? accounts.views.find((a) => a.id === accountId) : null;

    const categoryOut =
      type === 'expense' && entry
        ? (() => {
            const catId = (entry as Expense).category;
            const row = summary.byCategory.find((c) => c.id === catId);
            const name = ledger.categories.find((c) => c.id === catId)?.name || catId;
            return {
              id: catId,
              name,
              monthTotal: row?.total ?? 0,
              limit: row?.limit ?? null,
              remaining: row?.remaining ?? null,
              pct: row?.pct ?? null,
              warning: warnLevel(row?.pct ?? null),
            };
          })()
        : null;

    return NextResponse.json({
      ok: true,
      type,
      duplicate,
      ...(duplicate && conflict
        ? { conflict: true, hint: 'this externalId already holds a different amount; the first booking stands' }
        : {}),
      expense: createdExpense || existingExpense || undefined,
      income: createdIncome || existingIncome || undefined,
      category: categoryOut,
      account: accountView
        ? { id: accountView.id, name: accountView.name, kind: accountView.kind, balance: accountView.balance, available: accountView.available }
        : null,
      ...totals(ledger, entryDate),
      currency: 'EGP',
      updatedAt: ledger.updatedAt,
    });
  } catch (err: any) {
    console.error('expense ingest failed', err);
    return NextResponse.json({ error: 'failed', detail: String(err?.message || err) }, { status: 500 });
  }
}

/** A key-only read of the month's numbers, for a caller that only needs totals. */
export async function GET(req: Request) {
  if (!expenseKeyValid(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') || '') ? String(url.searchParams.get('month')) : monthOf(todayCairo());
  const ledger = await getLedger();
  const summary = monthSummary(ledger, month);
  const accounts = accountsSummary(ledger);
  return NextResponse.json({
    ok: true,
    month,
    monthTotal: summary.total,
    monthIncome: summary.income,
    gap: summary.gap,
    monthlyLimit: summary.limit,
    monthlyRemaining: summary.remaining,
    monthlyPct: summary.pct,
    warning: summary.warn,
    categories: summary.byCategory.map((c) => ({ id: c.id, name: c.name, monthTotal: c.total, limit: c.limit, remaining: c.remaining, pct: c.pct })),
    incomeSources: summary.bySource,
    dueTotal: summary.dueTotal,
    dueCount: summary.dueCount,
    dueUnknown: summary.dueUnknown,
    due: summary.dueItems.map((d) => ({
      recurringId: d.recurringId,
      name: d.name,
      amount: d.amount,
      variable: d.variable,
      dueDate: d.dueDate,
      paid: d.paid,
      paidAt: d.paidAt,
    })),
    cash: accounts.cash,
    cardsOwed: accounts.cardsOwed,
    nextDue: accounts.next,
    count: summary.count,
    incomeCount: summary.incomeCount,
    currency: 'EGP',
  });
}

