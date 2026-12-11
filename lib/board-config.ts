/**
 * هوية اللوحة — كل حاجة بتتغيّر هنا في مكان واحد.
 *
 * اسم صاحب اللوحة مش مكتوب في الكود: بيتحفظ وقت الإعداد الأول (الويزارد)
 * وبيتقرأ من هناك على السيرفر. لو مش موجود، بياخد BOARD_OWNER من البيئة،
 * ولو ده كمان مش موجود بيرجع للاسم الافتراضي.
 */

/** الاسم الرسمي للمنتج — بيظهر في الفوتر والكريدت، مش في عنوان لوحة اليوزر. */
export const PRODUCT_NAME = 'Lucy936 by Elyon — for Instinct';

export const BOARD_NAME = 'لوسي 936';
export const DEFAULT_OWNER = 'صاحب اللوحة';

/** المنطقة الزمنية اللي اللوحة بتحسب بيها اليوم والساعة. غيّرها من هنا بس. */
export const BOARD_TZ = 'Africa/Cairo';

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
