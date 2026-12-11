import { NextResponse } from 'next/server';
import { APP_VERSION } from '@/lib/release';
import { storageMode } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * فحص صحة اللوحة. بيرجع النسخة اللي شغالة فعلًا، فالتحديث بيعرف يوصل
 * ولا لأ من غير ما يفتح صفحة.
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    version: APP_VERSION,
    storage: storageMode(),
    at: new Date().toISOString(),
  });
}
