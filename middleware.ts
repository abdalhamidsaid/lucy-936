import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_WRITE_MESSAGE, demoMode } from '@/lib/demo';

const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * المسارات اللي لازم تشتغل في الديمو: الدخول والخروج (الجلسة)، وإعادة التصفير
 * (محمية بالـCRON_SECRET جوه المسار نفسه).
 */
const ALLOWED = new Set(['/api/auth/login', '/api/auth/logout', '/api/cron/demo-reset']);

/**
 * في وضع الديمو مفيش أي كتابة: كل POST/PUT/PATCH/DELETE على الـAPI بيرجع 403
 * برسالة واضحة، بدل ما يعدّل بيانات حد. الحجب من مكان واحد، مش من كل مسار.
 */
export function middleware(req: NextRequest) {
  if (!demoMode()) return NextResponse.next();
  if (!WRITE.has(req.method)) return NextResponse.next();
  if (ALLOWED.has(req.nextUrl.pathname)) return NextResponse.next();
  return NextResponse.json({ error: 'demo read-only', detail: DEMO_WRITE_MESSAGE }, { status: 403 });
}

export const config = { matcher: '/api/:path*' };
