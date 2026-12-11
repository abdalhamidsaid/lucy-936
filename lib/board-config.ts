import config from '../board.config.json';

/**
 * هوية اللوحة.
 *
 * التخصيص بيتكتب في board.config.json في جذر المشروع — مش هنا. الملف ده
 * برّه المسارات اللي التحديث بيكتب فوقها (app/ components/ lib/ public/)،
 * فاسم اللوحة والمنطقة الزمنية بيفضلوا زي ما هما بعد أي تحديث.
 *
 * الاسم الرسمي للمنتج والكريدت مش تخصيص: دول ثابتين في الكود.
 *
 * اسم صاحب اللوحة مش مكتوب في الكود: بيتحفظ وقت الإعداد الأول (الويزارد)
 * وبيتقرأ من هناك على السيرفر. لو مش موجود، بياخد BOARD_OWNER من البيئة،
 * ولو ده كمان مش موجود بيرجع للاسم الافتراضي.
 */

/** الاسم الرسمي للمنتج — بيظهر في الفوتر والكريدت، مش في عنوان لوحة اليوزر. */
export const PRODUCT_NAME = 'Lucy936 by Elyon — for Instinct';

export const BOARD_NAME = String(config.boardName || '').trim() || 'لوسي 936';
export const DEFAULT_OWNER = String(config.owner || '').trim() || 'صاحب اللوحة';

/** المنطقة الزمنية اللي اللوحة بتحسب بيها اليوم والساعة. */
export const BOARD_TZ = String(config.timezone || '').trim() || 'Africa/Cairo';

/**
 * سطر الكريدت. مكانه: الفوتر، و README، و LICENSE.
 * حقوق الملكية الفكرية دائمة ومش بتتشال من أي نسخة.
 */
export const CREDIT = {
  author: 'Girgis Elyon',
  authorAr: 'جرجس إليون (إليون)',
  role: 'صاحب الفكرة والتصميم',
  owners: 'Girgis Elyon ولوسي',
  notice:
    'Lucy936 by Elyon — for Instinct. من تصميم وإشراف Girgis Elyon (إليون) مع لوسي. اللوحة ملك للاتنين، وحقوق الملكية الفكرية دائمة ومش بتتشال من أي نسخة.',
};

/** «لوسي 936 — بتاعت <الاسم>» */
export function boardTitle(owner?: string | null): string {
  const name = (owner || '').trim() || DEFAULT_OWNER;
  return `${BOARD_NAME} — بتاعت ${name}`;
}

/** سطر واحد للفوتر: عنوان اللوحة (باسم صاحبها) + الاسم الرسمي للمنتج. */
export function creditLine(owner?: string | null): string {
  return `${boardTitle(owner)} · ${PRODUCT_NAME}`;
}
