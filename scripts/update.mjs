#!/usr/bin/env node
/**
 * تحديث اللوحة من الريبو الأصلي.
 *
 *   node scripts/update.mjs            # نزّل آخر إصدار وطبّقه (مع نسخة احتياطية للكود)
 *   node scripts/update.mjs --check    # قول بس: فيه جديد ولا لأ
 *   node scripts/update.mjs --if-newer # يُستدعى في البناء: يحدّث لو فيه جديد، وميوقفش البناء لو فشل
 *   node scripts/update.mjs --rollback # رجّع آخر نسخة احتياطية
 *
 * القاعدة: أي فشل بيرجع للكود الحالي بدل ما يوقف النشر. مفيش أي مفتاح مطلوب،
 * لأن الريبو الأصلي public والتحديث بيتنزّل كـ tarball من الإصدار المعلَّم.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PRIVATE_PATHS } from './private-paths.mjs';

const OWNER = 'girgiselyon-ai';
const REPO = 'lucy-936';
const API = `https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`;
const ROOT = process.cwd();
const BACKUP_DIR = path.join(ROOT, '.backup');
const LOCAL_VERSION = readLocalVersion();
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);

function readLocalVersion() {
  try {
    const s = fs.readFileSync(path.join(ROOT, 'lib', 'release.ts'), 'utf8');
    return (s.match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function cmp(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

async function latest() {
  const res = await fetch(API, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'lucy936-board' } });
  if (!res.ok) throw new Error(`github ${res.status}`);
  const rel = await res.json();
  if (!rel?.tag_name) throw new Error('no tag');
  return { tag: String(rel.tag_name), notes: String(rel.body || '').slice(0, 500) };
}

/** الملفات اللي بتتحدّث. إعدادات صاحب اللوحة (env، بيانات، board.config.json) مش منهم. */
const CODE_PATHS = ['app', 'components', 'lib', 'public', 'next.config.mjs', 'tsconfig.json', 'vercel.json', 'package.json', 'package-lock.json', 'EXPENSES-API.md', 'SETUP.md', 'SETUP-PROMPT-ar.md', 'README.md', 'LICENSE'];

/**
 * ملفات التخصيص: بتتحفظ مع النسخة الاحتياطية وبترجع مع الرجوع، وعمر أي إصدار
 * جديد ما بيكتب فوقها — لأنها مش في CODE_PATHS.
 */
const CONFIG_PATHS = ['board.config.json', '.env.example'];

/** كل اللي بيتحفظ في النسخة الاحتياطية (الكود + التخصيص). */
const BACKUP_PATHS = [...CODE_PATHS, ...CONFIG_PATHS];

async function backup(tag) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(BACKUP_DIR, `${LOCAL_VERSION}_${stamp}`);
  await fsp.mkdir(dir, { recursive: true });
  for (const p of BACKUP_PATHS) {
    const src = path.join(ROOT, p);
    if (!fs.existsSync(src)) continue;
    await fsp.cp(src, path.join(dir, p), { recursive: true });
  }
  await fsp.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ from: LOCAL_VERSION, to: tag, at: new Date().toISOString() }, null, 2));
  return dir;
}

async function apply(tag) {
  const tmp = path.join(ROOT, '.backup', `download-${Date.now()}`);
  await fsp.mkdir(tmp, { recursive: true });
  const res = await fetch(`https://github.com/${OWNER}/${REPO}/archive/refs/tags/${tag}.tar.gz`);
  if (!res.ok) throw new Error(`tarball ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const tarPath = path.join(tmp, 'release.tar.gz');
  await fsp.writeFile(tarPath, buf);
  execFileSync('tar', ['-xzf', tarPath, '-C', tmp], { stdio: 'inherit' });
  const entries = await fsp.readdir(tmp);
  const src = path.join(tmp, entries.find((e) => e !== 'release.tar.gz') || entries[0]);
  // المسارات الخاصة بالأصل عمرها ما تنزل للتمبلت، حتى لو ظهرت في إصدار بالغلط.
  for (const rel of PRIVATE_PATHS) {
    const from = path.join(src, rel);
    if (fs.existsSync(from)) {
      await fsp.rm(from, { recursive: true, force: true });
      console.log(`skipped private path: ${rel}`);
    }
  }
  for (const p of CODE_PATHS) {
    const from = path.join(src, p);
    if (!fs.existsSync(from)) continue;
    await fsp.cp(from, path.join(ROOT, p), { recursive: true, force: true });
  }
  await fsp.rm(tmp, { recursive: true, force: true });
}

async function rollback() {
  if (!fs.existsSync(BACKUP_DIR)) throw new Error('مفيش نسخة احتياطية');
  const dirs = (await fsp.readdir(BACKUP_DIR)).filter((d) => !d.startsWith('download-')).sort();
  if (!dirs.length) throw new Error('مفيش نسخة احتياطية');
  const dir = path.join(BACKUP_DIR, dirs[dirs.length - 1]);
  for (const p of BACKUP_PATHS) {
    const from = path.join(dir, p);
    if (!fs.existsSync(from)) continue;
    await fsp.cp(from, path.join(ROOT, p), { recursive: true, force: true });
  }
  console.log(`rolled back to ${dirs[dirs.length - 1]}`);
}

try {
  if (flag('--rollback')) {
    await rollback();
    process.exit(0);
  }
  const { tag } = await latest();
  const newer = cmp(tag, LOCAL_VERSION) > 0;
  if (flag('--check')) {
    console.log(JSON.stringify({ current: LOCAL_VERSION, latest: tag, updateAvailable: newer }));
    process.exit(0);
  }
  if (!newer) {
    console.log(`already on ${LOCAL_VERSION}`);
    process.exit(0);
  }
  const dir = await backup(tag);
  console.log(`backup: ${dir}`);
  await apply(tag);
  console.log(`updated ${LOCAL_VERSION} -> ${tag}`);
} catch (err) {
  console.error(`update skipped: ${err.message}`);
  // في البناء: كمّل بالكود الحالي بدل ما توقف النشر.
  process.exit(flag('--if-newer') ? 0 : 1);
}
