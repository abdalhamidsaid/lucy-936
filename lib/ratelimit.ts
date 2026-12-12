import { bumpRate, clearRate, mongoMode } from './store-mongo';

/**
 * Attempt counting that every instance shares.
 *
 * The login and reset routes used to keep their own Map, which meant ten tries
 * per instance: a slow attacker spread over cold starts got far more than ten.
 * The count now lives in Mongo, keyed by the kind of attempt plus the caller's
 * address, and each key expires on its own.
 *
 * The board must never be taken down by its own limiter, so a missing or failing
 * database falls back to this instance's memory and lets the attempt through.
 */

type Verdict = { over: boolean; count: number; shared: boolean };

const memory = new Map<string, { n: number; exp: number }>();

function memBump(key: string, windowMs: number): number {
  const now = Date.now();
  const cur = memory.get(key);
  if (!cur || cur.exp <= now) {
    memory.set(key, { n: 1, exp: now + windowMs });
    return 1;
  }
  cur.n += 1;
  return cur.n;
}

export async function rateHit(kind: string, ip: string, max: number, windowMs: number): Promise<Verdict> {
  const key = `${kind}:${ip}`;
  if (mongoMode()) {
    try {
      const n = await bumpRate(key, windowMs);
      return { over: n > max, count: n, shared: true };
    } catch {
      /* the database is down: the board stays up, this instance counts on its own */
    }
  }
  const n = memBump(key, windowMs);
  return { over: n > max, count: n, shared: false };
}

export async function rateClear(kind: string, ip: string): Promise<void> {
  const key = `${kind}:${ip}`;
  memory.delete(key);
  if (!mongoMode()) return;
  try {
    await clearRate(key);
  } catch {
    /* the window will expire on its own */
  }
}

/** The caller's address as the platform reports it, or 'unknown'. */
export function callerIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}
