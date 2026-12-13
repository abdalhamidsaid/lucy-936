import { forceDocMongo, mongoMode } from './store-mongo';
import { writeBlob } from './store';

/**
 * بيانات الديمو: أهداف ومصاريف وأرصدة وهمية بالكامل.
 *
 * اللوحة الحقيقية بتحفظ ثلاث مستندات: اللوحة نفسها، والأهداف، والمصاريف.
 * إعادة تصفير الديمو كانت بترجّع اللوحة بس، فالأهداف والمصاريف كانت بتفضل
 * زي ما هي — يعني بيانات صاحب اللوحة الحقيقية كانت بتظهر لأي زائر. الدالة دي
 * بتكتب التلاتة، وكل رقم واسم فيها من عندنا ومش بتاع حد.
 *
 * التواريخ بتتحسب من يوم التصفير نفسه، فالشهر اللي في الديمو دايمًا الشهر
 * الحالي مهما عدّى الوقت.
 */

const TZ = 'Africa/Cairo';

function todayCairo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** يوم في الشهر الحالي، مع ساعة ثابتة عشان الشكل يبقى مستقر */
function dayThisMonth(day: number): string {
  const t = todayCairo();
  const [y, m] = t.split('-');
  const last = new Date(Number(y), Number(m), 0).getDate();
  const d = Math.min(Math.max(1, day), last);
  return `${y}-${m}-${String(d).padStart(2, '0')}`;
}

const now = () => new Date().toISOString();

export function demoGoals() {
  const at = now();
  return {
    goals: [
      {
        id: 'g-emergency',
        name: 'صندوق طوارئ',
        kind: 'number',
        tag: 'أمان',
        target: 30000,
        unit: 'جنيه',
        stages: [
          { key: 'first', label: 'أول ١٠ آلاف', count: 10000 },
          { key: 'half', label: 'نص الطريق', count: 15000 },
          { key: 'all', label: 'الهدف كامل', count: 30000 },
        ],
        reachKey: 'all',
        projectId: null,
        checkins: [
          { at: dayThisMonth(2), value: 4000, note: 'بداية الشهر' },
          { at: dayThisMonth(9), value: 6500, note: 'تحويل من المرتب' },
        ],
        warm: [],
        openQuestions: [],
        source: 'checkin',
        asOf: null,
        createdBy: 'board',
        createdAt: at,
      },
      {
        id: 'g-books',
        name: 'قراءة ١٢ كتاب في السنة',
        kind: 'cadence',
        tag: 'عادة',
        cadence: 'monthly',
        projectId: null,
        checkins: [
          { at: dayThisMonth(3), note: 'خلصت كتابين' },
          { at: dayThisMonth(10), note: 'بدأت التالت' },
        ],
        warm: [],
        openQuestions: [],
        source: 'checkin',
        asOf: null,
        createdBy: 'board',
        createdAt: at,
      },
      {
        id: 'g-launch',
        name: 'الصفحة الجديدة تطلع قبل آخر الشهر',
        kind: 'date',
        tag: 'مشروع',
        dueDate: dayThisMonth(26),
        projectId: 'p-launch',
        checkins: [],
        warm: [],
        openQuestions: [],
        source: 'board',
        asOf: null,
        createdBy: 'board',
        createdAt: at,
      },
    ],
    priorities: [
      { id: 'pr-1', text: 'أراجع فاتورة الإنترنت قبل ما أدفعها', done: false, createdAt: at, createdBy: 'board' },
      { id: 'pr-2', text: 'أظبط موعد مراجعة الشهر', done: false, createdAt: at, createdBy: 'board' },
    ],
  };
}

export function demoLedger() {
  const at = now();
  const t = todayCairo();
  const startMonth = t.slice(0, 7);
  const exp = (
    id: string,
    amount: number,
    day: number,
    category: string,
    note: string,
    merchant: string,
  ) => ({
    id,
    amount,
    currency: 'EGP' as const,
    date: dayThisMonth(day),
    category,
    note,
    merchant,
    source: 'manual' as const,
    createdAt: at,
  });
  return {
    version: 1 as const,
    updatedAt: at,
    startMonth,
    categories: [
      { id: 'c-home', name: 'سكن' },
      { id: 'c-food', name: 'أكل وشرب' },
      { id: 'c-transport', name: 'مواصلات' },
      { id: 'c-net', name: 'إنترنت وموبايل' },
      { id: 'c-fun', name: 'ترفيه' },
      { id: 'c-health', name: 'صحة' },
    ],
    incomeSources: [
      { id: 's-salary', name: 'مرتب' },
      { id: 's-freelance', name: 'شغل حر' },
    ],
    recurring: [
      { id: 'rec-rent', name: 'إيجار', category: 'c-home', amount: 4000, active: true, day: 1, createdAt: at },
      { id: 'rec-net', name: 'الإنترنت', category: 'c-net', amount: 350, variable: true, active: true, day: 5, createdAt: at },
      { id: 'rec-gym', name: 'الجيم', category: 'c-fun', amount: 600, active: true, day: 10, createdAt: at },
    ],
    limits: { monthly: 15000, perCategory: {} },
    goals: [
      { id: 'lg-laptop', name: 'لابتوب جديد', target: 25000, contributions: [{ id: 'lc-1', amount: 3000, at: dayThisMonth(4), note: 'أول دفعة' }] },
    ],
    expenses: [
      exp('e-1', 4000, 1, 'c-home', 'إيجار الشهر', 'العقار'),
      exp('e-2', 620, 3, 'c-food', 'سوق الأسبوع', 'السوبر ماركت'),
      exp('e-3', 350, 5, 'c-net', 'فاتورة الإنترنت', 'الشركة'),
      exp('e-4', 180, 6, 'c-transport', 'مواصلات', 'تاكسي'),
      exp('e-5', 240, 8, 'c-food', 'عشا بره', 'مطعم'),
      exp('e-6', 600, 10, 'c-fun', 'الجيم', 'الجيم'),
      exp('e-7', 95, 12, 'c-transport', 'بنزين', 'محطة'),
      exp('e-8', 430, 14, 'c-food', 'سوق تاني', 'السوبر ماركت'),
      exp('e-9', 250, 15, 'c-health', 'دوا شهر', 'صيدلية'),
    ],
    incomes: [
      { id: 'i-1', amount: 12000, currency: 'EGP' as const, date: dayThisMonth(1), source: 's-salary', note: 'مرتب الشهر', createdAt: at },
      { id: 'i-2', amount: 2500, currency: 'EGP' as const, date: dayThisMonth(7), source: 's-freelance', note: 'شغل إضافي', createdAt: at },
    ],
    accounts: [
      { id: 'a-bank', name: 'الحساب البنكي', kind: 'bank' as const, balance: 9600, createdAt: at, balanceAt: at },
      { id: 'a-wallet', name: 'المحفظة', kind: 'wallet' as const, balance: 750, createdAt: at, balanceAt: at },
      { id: 'a-card', name: 'الكريدت كارد', kind: 'card' as const, balance: 1200, limit: 8000, dueDate: dayThisMonth(25), createdAt: at, balanceAt: at },
    ],
    posted: {},
    bills: {},
  };
}

/** بيكتب مستندات الديمو التلاتة: اللوحة والأهداف والمصاريف. */
export async function writeDemoDocs(board: any): Promise<{ goals: boolean; ledger: boolean }> {
  const goals = demoGoals();
  const ledger = demoLedger();
  if (mongoMode()) {
    await forceDocMongo('goals', goals);
    await forceDocMongo('ledger', ledger);
    return { goals: true, ledger: true };
  }
  await writeBlob('board/goals.json', goals);
  await writeBlob('board/ledger.json', ledger);
  return { goals: true, ledger: true };
}
