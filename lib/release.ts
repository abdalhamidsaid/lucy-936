/**
 * نسخة اللوحة ومصدر التحديثات.
 *
 * APP_VERSION هو اللي بيتقارن بآخر إصدار منشور من الريبو الأصلي. بيظهر في
 * /api/health، ومنه بيتعرف إن اللوحة اللي اتنشرت فعلًا هي النسخة الجديدة.
 */
export const APP_VERSION = '1.1.0';

/** الريبو الأصلي — التحديثات بتيجي منه بس، وبيتقرا من غير أي مفتاح لأنه public. */
export const UPSTREAM = {
  owner: 'girgiselyon-ai',
  repo: 'lucy-936',
  releasesApi: 'https://api.github.com/repos/girgiselyon-ai/lucy-936/releases/latest',
  tarball: (tag: string) => `https://github.com/girgiselyon-ai/lucy-936/archive/refs/tags/${tag}.tar.gz`,
};

/**
 * عدّاد التركيبات: عنوان بيتبعتله إشارة تركيب واحدة أول ما اللوحة تتعمل.
 * الافتراضي هو اللوحة الأصلية (قرار صاحب المنتج إن العداد عليها).
 * حط ADOPT_ENDPOINT فاضي في البيئة لو مش عايز الإشارة دي خالص.
 * مفيش أي بيانات شخصية بتتبعت — رقم النسخة بس.
 */
export const ADOPT_ENDPOINT = (
  process.env.ADOPT_ENDPOINT ?? 'https://lucy-board.vercel.app'
).replace(/\/+$/, '');

/** -1 / 0 / 1 — مقارنة نسخ على شكل 1.2.3 */
export function compareVersions(a: string, b: string): number {
  const pa = String(a || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
