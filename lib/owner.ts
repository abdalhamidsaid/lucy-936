import { getAuth } from './auth';
import { DEFAULT_OWNER } from './board-config';

/**
 * اسم صاحب اللوحة، من مكان واحد بالترتيب ده:
 *   1. الاسم اللي اتكتب في الويزارد وقت الإعداد (متخزن مع كلمة السر)
 *   2. متغير البيئة BOARD_OWNER
 *   3. الاسم الافتراضي
 * السيرفر بس هو اللي بينادي الدالة دي، وبعدها بينزل الاسم للواجهة كـ prop.
 */
export async function getOwnerName(): Promise<string> {
  let fromSetup = '';
  try {
    const rec = await getAuth();
    fromSetup = (rec?.owner || '').trim();
  } catch {
    fromSetup = '';
  }
  if (fromSetup) return fromSetup;
  return (process.env.BOARD_OWNER || '').trim() || DEFAULT_OWNER;
}
