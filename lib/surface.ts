/** The board's real API surface: what it actually offers a caller. Kept in one place so the Tools planet
 *  and SETUP.md describe the same thing, and nothing is listed that does not exist as a route. */
export type SurfaceEntry = {
  method: 'GET' | 'POST';
  path: string;
  what: string;
  who: 'لوسي' | 'الفحص اليومي' | 'الاتنين';
};

export const SURFACE: SurfaceEntry[] = [
  { method: 'POST', path: '/api/sync', what: 'تحديث المشاريع والخطوات والتاسكات بالـ id — الخانات اللي عدّلها بإيده مش بتتغير', who: 'لوسي' },
  { method: 'GET', path: '/api/memory/pending', what: 'تصحيحات الذاكرة المستنية', who: 'لوسي' },
  { method: 'POST', path: '/api/memory/resolve', what: 'تأكيد تصحيح ذكرى (applied أو rejected)', who: 'لوسي' },
  { method: 'GET', path: '/api/notes', what: 'كل الملاحظات المستنية مع العنصر اللي مربوطة بيه', who: 'لوسي' },
  { method: 'POST', path: '/api/notes/resolve', what: 'تقفيل ملاحظة برد قصير بيظهر على العنصر', who: 'لوسي' },
  { method: 'GET', path: '/api/files/sync', what: 'ملفات Drive لكل مشروع + وقت آخر تحديث', who: 'لوسي' },
  { method: 'POST', path: '/api/files/sync', what: 'استبدال لستة ملفات مشروع بلستة جديدة من Drive', who: 'الاتنين' },
  { method: 'GET', path: '/api/files/stale', what: 'أنهي مشروع ملفاته بقت قديمة ومعاه folder id', who: 'الاتنين' },
  { method: 'GET', path: '/api/cron/files', what: 'فحص الطزاجة اليومي — بيشتغل من Vercel cron', who: 'الفحص اليومي' },
];

