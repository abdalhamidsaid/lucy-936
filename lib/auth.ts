import crypto from 'node:crypto';
import { readBlob, writeBlob } from './store';
import { forceDocMongo, loadDocMongo, loadLegacyAuthMongo, mongoMode } from './store-mongo';

const AUTH_KEY = 'board/auth.json';
/** نفس مكان تخزين اللوحة لما Mongo شغال: مستند لوحده في نفس الداتابيز. */
const AUTH_DOC = 'auth';
const COOKIE = 'lb_session';
const SESSION_DAYS = 30;

export type AuthRecord = {
  /** اسم صاحب اللوحة، اللي اتكتب في الويزارد. المكان الوحيد اللي الاسم بيتحفظ فيه. */
  owner?: string;
  salt: string;
  passwordHash: string;
  sessionKey: string;
  updatedAt: string;
  reset: { tokenHash: string; exp: number; used: boolean }[];
};

/**
 * سجل الدخول بيتخزن في نفس مكان اللوحة: Mongo لو `MONGODB_URI` موجود، وإلا
 * Blob/ملف. قبل كده كان بيروح لـBlob دايمًا، فلوحة على Mongo من غير
 * BLOB_READ_WRITE_TOKEN كانت بترجع 500 في أول إعداد.
 */
async function readAuthRecord(): Promise<AuthRecord | null> {
  if (mongoMode()) {
    const doc = await loadDocMongo(AUTH_DOC).catch(() => null);
    const rec = (doc?.state as AuthRecord) || null;
    if (rec && rec.passwordHash) return rec;
    // اللوحة دي ممكن تكون جاية من إصدار قديم سجل الدخول فيه في مكان تاني.
    // بنقراه مرة واحدة وبننقله مكانه الجديد، فصاحب اللوحة مش بيشوف صفحة إعداد
    // تانية ولا كلمة سر جديدة.
    const legacy = await loadLegacyAuthMongo();
    if (legacy && legacy.passwordHash) {
      await forceDocMongo(AUTH_DOC, legacy).catch(() => {});
      return legacy as AuthRecord;
    }
    return rec;
  }
  const blob = await readBlob<AuthRecord>(AUTH_KEY);
  if (blob && blob.passwordHash) return blob;
  // نفس الحكاية في وضع Blob: المكان القديم كان lucy-board/auth.json
  const legacy = await readBlob<AuthRecord>('lucy-board/auth.json').catch(() => null);
  if (legacy && legacy.passwordHash) {
    await writeBlob(AUTH_KEY, legacy).catch(() => {});
    return legacy;
  }
  return blob;
}

async function writeAuthRecord(rec: AuthRecord): Promise<void> {
  if (mongoMode()) {
    await forceDocMongo(AUTH_DOC, rec);
    return;
  }
  await writeBlob(AUTH_KEY, rec);
}

export async function getAuth(): Promise<AuthRecord | null> {
  const rec = await readAuthRecord();
  if (!rec || !rec.passwordHash) return null;
  return rec;
}

function scrypt(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key.toString('hex'));
    });
  });
}

export async function setPassword(password: string, owner?: string): Promise<void> {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt);
  const existing = await readAuthRecord();
  const rec: AuthRecord = {
    owner: (owner || '').trim() || existing?.owner,
    salt,
    passwordHash: hash,
    // A new password signs every other session out: the session key changes with
    // it, so cookies minted under the old password stop verifying.
    sessionKey: crypto.randomBytes(32).toString('hex'),
    updatedAt: new Date().toISOString(),
    reset: [],
  };
  await writeAuthRecord(rec);
}

/**
 * Sign out everywhere. The session cookie is an HMAC over its expiry keyed by
 * sessionKey, so rotating that key invalidates every cookie already handed out,
 * including one copied off a device. Used by logout and by setPassword.
 */
export async function rotateSessionKey(): Promise<void> {
  const rec = await getAuth();
  if (!rec) return;
  rec.sessionKey = crypto.randomBytes(32).toString('hex');
  rec.updatedAt = new Date().toISOString();
  await writeAuthRecord(rec);
}

export async function checkPassword(password: string): Promise<boolean> {
  const rec = await getAuth();
  if (!rec) return false;
  const hash = await scrypt(password, rec.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(rec.passwordHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sign(key: string, data: string): string {
  return crypto.createHmac('sha256', key).update(data).digest('base64url');
}

export async function sessionValue(): Promise<string> {
  const rec = await getAuth();
  if (!rec) throw new Error('no auth');
  const exp = Date.now() + SESSION_DAYS * 86400000;
  return `v1.${exp}.${sign(rec.sessionKey, `v1.${exp}`)}`;
}

export async function sessionValid(value: string | undefined | null): Promise<boolean> {
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const rec = await getAuth();
  if (!rec) return false;
  const expected = sign(rec.sessionKey, `v1.${exp}`);
  const a = Buffer.from(expected);
  const b = Buffer.from(parts[2]);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const SESSION_COOKIE = COOKIE;
export const SESSION_MAX_AGE = SESSION_DAYS * 86400;

/* ---------- reset ---------- */

export async function createResetToken(): Promise<{ token: string; exp: number }> {
  const rec = await getAuth();
  if (!rec) throw new Error('no auth');
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const exp = Date.now() + 30 * 60000;
  rec.reset = [...(rec.reset || []).filter((r) => !r.used && r.exp > Date.now()), { tokenHash, exp, used: false }];
  await writeAuthRecord(rec);
  return { token, exp };
}

export async function consumeResetToken(token: string): Promise<boolean> {
  const rec = await getAuth();
  if (!rec) return false;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const hit = (rec.reset || []).find((r) => r.tokenHash === tokenHash && !r.used && r.exp > Date.now());
  if (!hit) return false;
  hit.used = true;
  await writeAuthRecord(rec);
  return true;
}

export function checkRecoveryCode(input: string): boolean {
  const expected = process.env.RECOVERY_CODE || '';
  if (!expected) return false;
  const a = Buffer.from(input.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/* ---------- API token for Lucy ---------- */

/**
 * Accepted API keys: LUCY_API_KEY (sync + memory), REFRESH_API_KEY (the daily Drive refresh job).
 * Separate keys so either can be revoked without touching the other.
 */
export function apiKeyRole(header: string | null): 'lucy' | 'refresh' | null {
  if (!header) return null;
  const given = Buffer.from(header.trim());
  const pairs: Array<['lucy' | 'refresh', string]> = [
    ['lucy', process.env.LUCY_API_KEY || ''],
    ['refresh', process.env.REFRESH_API_KEY || ''],
  ];
  for (const [role, value] of pairs) {
    if (!value) continue;
    const b = Buffer.from(value);
    if (b.length === given.length && crypto.timingSafeEqual(given, b)) return role;
  }
  return null;
}

/**
 * The expense write key: its own secret (EXPENSES_API_KEY) so it can be handed to
 * a writer and revoked on its own. The general Lucy key is accepted too, so a
 * caller that already holds it never has to be given a second one.
 */
export function expenseKeyValid(header: string | null): boolean {
  if (!header) return false;
  const given = Buffer.from(header.trim());
  for (const value of [process.env.EXPENSES_API_KEY || '', process.env.LUCY_API_KEY || '']) {
    if (!value) continue;
    const b = Buffer.from(value);
    if (b.length === given.length && crypto.timingSafeEqual(given, b)) return true;
  }
  return false;
}

/** Any key the board issued. The agent may hold either one; a route must not
 * depend on which of the two it was given. */
export function checkApiKey(header: string | null): boolean {
  return apiKeyRole(header) !== null;
}

