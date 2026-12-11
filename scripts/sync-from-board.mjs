#!/usr/bin/env node
/**
 * مزامنة التمبلت من اللوحة الأصلية.
 *
 *   node scripts/sync-from-board.mjs /path/to/lucy-board          # انسخ وشيل الخاص
 *   node scripts/sync-from-board.mjs /path/to/lucy-board --dry    # قول بس إيه اللي هيحصل
 *
 * الأصل هو المصدر، والتمبلت نسخة منزوعة منه. السكريبت بينسخ كود الأصل
 * (app/ components/ lib/ public/ وإعدادات البناء)، وبعدها بيشيل المسارات اللي
 * في PRIVATE_PATHS — الحاجات اللي خاصة بالأصل (عدّاد التركيبات وأي حاجة بعدها).
 *
 * مفيش أسرار ولا بيانات هنا: الكود بس. إعدادات صاحب اللوحة (board.config.json،
 * .env، الداتابيز) عمرها ما بتتنسخ.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PRIVATE_PATHS } from './private-paths.mjs';

/** اللي بيتنسخ من الأصل. */
const CODE_PATHS = [
  'app',
  'components',
  'lib',
  'public',
  'next.config.mjs',
  'tsconfig.json',
  'vercel.json',
  'package.json',
  'package-lock.json',
  'EXPENSES-API.md',
];

/** اللي ممنوع يتنسخ حتى لو الأصل فيه (إعدادات صاحب اللوحة وبياناته). */
const NEVER_COPY = ['board.config.json', '.env', '.env.local', '.env.example', '.data', '.backup', '.git', 'node_modules', '.next'];

const [srcArg, ...flags] = process.argv.slice(2);
const dry = flags.includes('--dry');

if (!srcArg) {
  console.error('usage: node scripts/sync-from-board.mjs /path/to/lucy-board [--dry]');
  process.exit(1);
}

const SRC = path.resolve(srcArg);
const DEST = process.cwd();

if (!fs.existsSync(path.join(SRC, 'app'))) {
  console.error(`مش لاقي app/ في ${SRC} — ده مش checkout للوحة الأصلية.`);
  process.exit(1);
}

async function copyPath(rel) {
  const from = path.join(SRC, rel);
  if (!fs.existsSync(from)) return false;
  if (NEVER_COPY.some((n) => rel === n || rel.startsWith(n + '/'))) return false;
  if (dry) return true;
  await fsp.rm(path.join(DEST, rel), { recursive: true, force: true });
  await fsp.cp(from, path.join(DEST, rel), { recursive: true });
  return true;
}

async function removePrivate() {
  const removed = [];
  for (const rel of PRIVATE_PATHS) {
    const target = path.join(DEST, rel);
    if (!fs.existsSync(target)) continue;
    if (!dry) await fsp.rm(target, { recursive: true, force: true });
    removed.push(rel);
  }
  return removed;
}

try {
  const copied = [];
  for (const rel of CODE_PATHS) {
    if (await copyPath(rel)) copied.push(rel);
  }
  const removed = await removePrivate();

  console.log(`${dry ? 'هيتنسخ' : 'اتنسخ'} من ${SRC}:`);
  for (const rel of copied) console.log(`  + ${rel}`);
  console.log(`${dry ? 'هيتشال' : 'اتشال'} (خاص بالأصل):`);
  for (const rel of removed) console.log(`  - ${rel}`);
  if (!removed.length) console.log('  (مفيش)');
  if (!dry) {
    console.log('\nبعد كده: npm ci && npm run build && npm run check، وبعدها commit.');
  }
} catch (err) {
  console.error(`sync failed: ${err.message}`);
  process.exit(1);
}
