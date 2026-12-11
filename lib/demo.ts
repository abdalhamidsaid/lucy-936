/**
 * وضع الديمو — نفس اللوحة، بس للعرض.
 *
 * DEMO_MODE=true بيحوّل اللوحة لنسخة مقروءة بس:
 *   - كل كتابة على الـAPI بترجع 403 برسالة واضحة (ما عدا الدخول والخروج).
 *   - الويزارد مقفول: /setup بيحوّل على /login.
 *   - بانر ثابت فوق كل صفحة بيقول إن البيانات للعرض بس.
 *   - إعدادات اللوحة مخفية؛ اللي فاضل هو الخروج.
 *
 * البيانات بترجع لنسخة ثابتة بسكربت الإعادة (scripts/seed-demo.mjs أو
 * POST /api/cron/demo-reset بالـCRON_SECRET).
 */
export function demoMode(): boolean {
  return String(process.env.DEMO_MODE || '').trim().toLowerCase() === 'true';
}

/** الرسالة اللي بترجع مع أي محاولة كتابة في الديمو. */
export const DEMO_WRITE_MESSAGE = 'ده ديمو — البيانات للعرض بس، مش هتتحفظ.';

/** نص البانر الثابت. */
export const DEMO_BANNER = 'ده ديمو — البيانات للعرض بس، مش هتتحفظ';
