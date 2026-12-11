import { NextResponse } from 'next/server';
import { APP_VERSION } from '@/lib/release';
import { storageMode } from '@/lib/store';
import { mongoPing } from '@/lib/store-mongo';

export const dynamic = 'force-dynamic';

/**
 * فحص صحة اللوحة. بيرجع النسخة اللي شغالة فعلًا، فالتحديث بيعرف يوصل
 * ولا لأ من غير ما يفتح صفحة.
 *
 * التخزين بيتفحص باتصال حقيقي مش بوجود المتغير: `MONGODB_URI` متظبط ومش
 * قادر يوصل = فشل صريح (503)، مش "mongo شغال".
 */
export async function GET() {
  const storage = storageMode();
  const storageOk = storage === 'mongo' ? await mongoPing() : true;
  return NextResponse.json(
    {
      ok: storageOk,
      version: APP_VERSION,
      storage,
      storageOk,
      storageDetail:
        storage === 'mongo'
          ? storageOk
            ? 'mongo: متصلة'
            : 'mongo: المتغير موجود والاتصال فشل'
          : storage === 'blob'
            ? 'blob: المتغير موجود (مش بيتفحص هنا)'
            : 'file: تخزين محلي على القرص',
      at: new Date().toISOString(),
    },
    { status: storageOk ? 200 : 503 },
  );
}
