import fs from 'node:fs/promises';
import { put, get, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { mongoMode, loadStateMongo, saveStateMongo, forceStateMongo, seedStateMongo } from './store-mongo';

const PREFIX = 'board/';
const LOCAL_DIR = '.data';

function token(): string | undefined {
  return process.env.BLOB_READ_WRITE_TOKEN || undefined;
}

export function storageMode(): 'mongo' | 'blob' | 'file' {
  if (mongoMode()) return 'mongo';
  return token() ? 'blob' : 'file';
}

function localPath(key: string) {
  return `${LOCAL_DIR}/${key.replace(PREFIX, '').replace(/\//g, '_')}`;
}

export async function readBlob<T = any>(key: string): Promise<T | null> {
  if (!token()) {
    try {
      return JSON.parse(await fs.readFile(localPath(key), 'utf8'));
    } catch {
      return null;
    }
  }
  try {
    const res = await get(key, { access: 'private', token: token(), useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as T;
  } catch (err: any) {
    if (err?.name === 'BlobNotFoundError') return null;
    console.error('readBlob failed', key, err);
    return null;
  }
}

export async function writeBlob(key: string, value: any, expected?: string | null): Promise<void> {
  const body = JSON.stringify(value);
  if (!token()) {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    await fs.writeFile(localPath(key), body, 'utf8');
    return;
  }
  await put(key, body, {
    access: 'private',
    allowOverwrite: expected !== null,
    ifMatch: expected ?? undefined,
    addRandomSuffix: false,
    contentType: 'application/json',
    cacheControlMaxAge: 60,
    token: token(),
  });
}

export const STATE_KEY = PREFIX + 'state.json';

const revisions = new WeakMap<object, string | null>();

async function loadStateBlob(): Promise<any | null> {
  const keyToken = token();
  if (!keyToken) {
    try {
      return JSON.parse(await fs.readFile(localPath(STATE_KEY), 'utf8'));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
  let res;
  try {
    res = await get(STATE_KEY, { access: 'private', token: keyToken, useCache: false });
  } catch (err) {
    if (err instanceof BlobNotFoundError || (err as any)?.name === 'BlobNotFoundError') return null;
    throw err;
  }
  if (!res) return null;
  if (res.statusCode !== 200 || !res.blob.etag) throw new Error('board read failed');
  const state = await new Response(res.stream).json();
  if (!state || !Array.isArray(state.projects)) throw new Error('invalid stored board');
  revisions.set(state, res.blob.etag);
  return state;
}

/**
 * The board lives in Mongo when MONGODB_URI is set, and in Blob otherwise. The
 * first Mongo read seeds the document from Blob exactly once, so nothing is
 * lost on the switch. Any Mongo failure falls back to Blob for that call rather
 * than taking the board down.
 */
export async function loadState(): Promise<any | null> {
  if (mongoMode()) {
    try {
      const doc = await loadStateMongo();
      if (doc) {
        revisions.set(doc.state, String(doc.rev));
        return doc.state;
      }
      const seed = await loadStateBlob();
      if (seed) {
        await seedStateMongo(seed);
        const again = await loadStateMongo();
        if (again) {
          revisions.set(again.state, String(again.rev));
          return again.state;
        }
      }
      return seed;
    } catch (err) {
      console.error('mongo read failed, falling back to blob', err);
    }
  }
  return loadStateBlob();
}

/** All board writers commit only against the revision they read, including first write. */
export async function saveState(state: any, base: object | null): Promise<void> {
  const expected = base === null ? null : revisions.get(base);
  if (mongoMode()) {
    try {
      if (base === null || expected === undefined) {
        await forceStateMongo(state);
        return;
      }
      const ok = await saveStateMongo(state, Number(expected));
      if (!ok) {
        const err: any = new Error('board revision changed');
        err.name = 'PreconditionFailed';
        throw err;
      }
      return;
    } catch (err: any) {
      if (err?.name === 'PreconditionFailed') throw err;
      console.error('mongo write failed, falling back to blob', err);
    }
  }
  if (token() && expected === undefined) throw new Error('missing board revision');
  await writeBlob(STATE_KEY, state, expected);
}

function isConflict(err: any): boolean {
  if (err instanceof BlobPreconditionFailedError) return true;
  const name = String(err?.name || '');
  const message = String(err?.message || '');
  return name.includes('Precondition') || /precondition failed|etag mismatch/i.test(message);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Read-modify-write with automatic retry. A save from his browser is never
 * refused: on a revision conflict it re-reads the board, re-applies the change
 * and tries again, and the final attempt writes after a fresh read without the
 * revision check. Manual fields still win because every mutator merges them.
 */
export async function updateBoard(mutate: (board: any) => void, fallback?: () => any): Promise<any> {
  let lastError: any = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    let stored: any = null;
    try {
      stored = await loadState();
    } catch (err) {
      lastError = err;
      await sleep(60 * (attempt + 1));
      continue;
    }
    const base = stored ?? (fallback ? fallback() : null);
    if (!base) throw lastError || new Error('no board');
    const working = JSON.parse(JSON.stringify(base));
    mutate(working);
    try {
      await saveState(working, stored);
      return working;
    } catch (err) {
      lastError = err;
      if (!isConflict(err)) throw err;
      await sleep(60 * (attempt + 1));
    }
  }
  // Last resort: re-read, re-apply, then write without the revision check.
  const stored = (await loadState().catch(() => null)) ?? (fallback ? fallback() : null);
  if (!stored) throw lastError || new Error('no board');
  const working = JSON.parse(JSON.stringify(stored));
  mutate(working);
  if (mongoMode()) await forceStateMongo(working);
  else await writeBlob(STATE_KEY, working);
  return working;
}

