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


/** عدّاد التركيبات: رقم واحد بيزيد، ومعه عدد كل نسخة. مفيش أي بيانات شخصية. */
export async function incrAdoption(version: string): Promise<number> {
  const c = await coll();
  const v = String(version || 'unknown').replace(/[^0-9A-Za-z._-]/g, '').slice(0, 20) || 'unknown';
  const res = await c.findOneAndUpdate(
    { _id: 'adoptions' } as any,
    { $inc: { n: 1, [`versions.${v}`]: 1 }, $set: { at: new Date() } } as any,
    { upsert: true, returnDocument: 'after' },
  );
  const doc: any = (res as any)?.value ?? res;
  return Number(doc?.n || 1);
}

export async function readAdoptions(): Promise<{ n: number; versions: Record<string, number> }> {
  const c = await coll();
  const doc: any = await c.findOne({ _id: 'adoptions' } as any);
  return { n: Number(doc?.n || 0), versions: (doc?.versions || {}) as Record<string, number> };
}
