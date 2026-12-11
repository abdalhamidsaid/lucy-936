import type { DriveFile } from './types';

/**
 * ملفات Drive اللي بتظهر جوه المشاريع. التمبلت بيبدأ فاضي: لوسي بتجيب
 * الملفات من حساب Drive بتاع صاحب اللوحة عبر /api/files/sync.
 */
export const seedDrive: Record<string, DriveFile[]> = {};
export const seedFolders: Record<string, string> = {};
export const seedDriveRefreshedAt = '';

/** How old a file listing may get before the board calls it stale. */
export const STALE_AFTER_HOURS = 72;
