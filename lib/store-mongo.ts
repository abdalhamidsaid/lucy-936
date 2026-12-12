import { MongoClient, type Collection } from 'mongodb';

/**
 * Mongo backing for the board, behind the same seam as the Blob store:
 * loadState() hands back a revision, saveState() writes only against the
 * revision it read. Nothing above this file knows where the board lives.
 *
 * One document: { _id: 'board', rev: <int>, state: <board> }
 */

const DB = process.env.MONGODB_DB || 'lucy_board';
const COLL = 'state';
const ID = 'board';

let client: MongoClient | null = null;
let connecting: Promise<MongoClient> | null = null;

function uri(): string | undefined {
  return process.env.MONGODB_URI || undefined;
}

export function mongoMode(): boolean {
  return Boolean(uri());
}

async function coll(): Promise<Collection> {
  if (!uri()) throw new Error('no MONGODB_URI');
  if (!client) {
    if (!connecting) connecting = new MongoClient(uri()!, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 }).connect();
    client = await connecting;
  }
  return client.db(DB).collection(COLL);
}

/** اتصال حقيقي: هل الداتابيز موجودة ومتاحة دلوقتي فعلًا؟ */
export async function mongoPing(): Promise<boolean> {
  if (!uri()) return false;
  try {
    const c = await coll();
    await c.db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export type Loaded = { state: any; rev: number };

/**
 * Generic document helpers on the same collection. The board uses `_id: 'board'`;
 * other documents (the expense ledger) use their own id and the same conditional
 * write, so a writer can never land on top of a read it did not see.
 */
export async function loadDocMongo(id: string): Promise<Loaded | null> {
  const c = await coll();
  const doc = await c.findOne({ _id: id } as any, { projection: { state: 1, rev: 1 } });
  if (!doc || !doc.state) return null;
  return { state: doc.state, rev: Number(doc.rev || 0) };
}

export async function saveDocMongo(id: string, state: any, rev: number): Promise<boolean> {
  const c = await coll();
  const res = await c.updateOne({ _id: id, rev } as any, { $set: { state, updatedAt: new Date() }, $inc: { rev: 1 } } as any);
  return res.matchedCount === 1;
}

export async function forceDocMongo(id: string, state: any): Promise<void> {
  const c = await coll();
  await c.updateOne({ _id: id } as any, { $set: { state, updatedAt: new Date() }, $inc: { rev: 1 } } as any, { upsert: true });
}

export async function loadStateMongo(): Promise<Loaded | null> {
  const c = await coll();
  const doc = await c.findOne({ _id: ID } as any, { projection: { state: 1, rev: 1 } });
  if (!doc || !doc.state) return null;
  return { state: doc.state, rev: Number(doc.rev || 0) };
}

/**
 * Conditional write: only lands when the stored revision is still the one we
 * read. Returns false on a lost race so the caller can re-read and retry.
 */
export async function saveStateMongo(state: any, rev: number): Promise<boolean> {
  const c = await coll();
  const res = await c.updateOne({ _id: ID, rev } as any, { $set: { state, updatedAt: new Date() }, $inc: { rev: 1 } } as any);
  return res.matchedCount === 1;
}

/** Unconditional write, the last resort that keeps a human save from being refused. */
export async function forceStateMongo(state: any): Promise<void> {
  const c = await coll();
  await c.updateOne({ _id: ID } as any, { $set: { state, updatedAt: new Date() }, $inc: { rev: 1 } } as any, { upsert: true });
}

/** First run against Mongo: copy the Blob board in once, never overwrite an existing document. */
export async function seedStateMongo(state: any): Promise<boolean> {
  const c = await coll();
  const res = await c.updateOne({ _id: ID } as any, { $setOnInsert: { state, rev: 0, updatedAt: new Date() } } as any, { upsert: true });
  return res.upsertedCount === 1;
}


/* ---------- shared rate limit ---------- */

/**
 * One counter per (kind, ip) in its own collection, so every serverless instance
 * reads the same number. Each document carries its own expiry and a TTL index
 * removes it, so nothing accumulates and no cleanup job is needed.
 */
const RATE_COLL = 'ratelimit';
let rateIndexed = false;

async function rateColl(): Promise<Collection> {
  // Initialize the board's Mongo client and use an isolated collection for counters.
  await coll();
  const c = client!.db(DB).collection(RATE_COLL);
  if (!rateIndexed) {
    rateIndexed = true;
    c.createIndex({ exp: 1 }, { expireAfterSeconds: 0 }).catch(() => {
      /* the filter below already ignores an expired document */
    });
  }
  return c;
}

/** Count one hit for this key and return the running count inside the window. */
export async function bumpRate(key: string, windowMs: number): Promise<number> {
  const c = await rateColl();
  const now = new Date();
  const exp = new Date(now.getTime() + windowMs);
  const live: any = await c.findOneAndUpdate(
    { _id: key, exp: { $gt: now } } as any,
    { $inc: { n: 1 } } as any,
    { returnDocument: 'after' },
  );
  const hit: any = live?.value ?? live;
  const n = Number(hit?.n);
  if (Number.isFinite(n) && n > 0) return n;
  // nothing live for this key: start the window now
  const started: any = await c.findOneAndUpdate(
    { _id: key } as any,
    { $set: { n: 1, exp, at: now } } as any,
    { upsert: true, returnDocument: 'after' },
  );
  const fresh: any = started?.value ?? started;
  const first = Number(fresh?.n);
  return Number.isFinite(first) && first > 0 ? first : 1;
}

/** A good login clears its own counter, so a person who mistyped twice is not punished. */
export async function clearRate(key: string): Promise<void> {
  const c = await rateColl();
  await c.deleteOne({ _id: key } as any);
}

/**
 * سجل الدخول من نسخة أقدم من اللوحة: كان في collection اسمه `auth`، مستند
 * `_id: 'record'` وجواه الحقل `record`.
 *
 * الإصدارات اللي قبل نقل السجل مكانه في collection اللوحة نفسها كانت بتكتبه هنا،
 * والكود الجديد كان بيقرا المكان الجديد بس — يعني لوحة قديمة اتحدّثت كانت
 * بتفتح صفحة الإعداد الأول تاني وكأن مفيش كلمة سر، وأي حد يفتحها كان يقدر
 * يعمل سجل جديد. القراءة دي بتحصل مرة واحدة وبتنقل السجل مكانه الجديد.
 */
export async function loadLegacyAuthMongo(): Promise<any | null> {
  try {
    const c = (await coll()).db.collection('auth');
    const doc: any = await c.findOne({ _id: 'record' } as any);
    return doc?.record || null;
  } catch {
    return null;
  }
}
