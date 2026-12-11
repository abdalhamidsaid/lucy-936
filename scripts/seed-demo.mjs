#!/usr/bin/env node
/**
 * إعادة تصفير الديمو من الطرفية.
 *
 *   node scripts/seed-demo.mjs --url https://lucy936-showcase.vercel.app --secret <CRON_SECRET>
 *
 * بينادي POST /api/cron/demo-reset، اللي بيرجّع اللوحة لنسخة demo/seed.json
 * (وبيحط كلمة السر المنشورة لو DEMO_PASSWORD متظبط). شغّله محليًا أو من
 * GitHub Action يومي — التفاصيل في UPDATE.md.
 */
const args = process.argv.slice(2);
const get = (name) => {
  const i = args.indexOf(`--${name}`);
  return i > -1 ? args[i + 1] : '';
};

const url = get('url') || process.env.BOARD_URL || '';
const secret = get('secret') || process.env.CRON_SECRET || '';

if (!url || !secret) {
  console.error('usage: node scripts/seed-demo.mjs --url https://<board> --secret <CRON_SECRET>');
  process.exit(1);
}

const target = `${url.replace(/\/+$/, '')}/api/cron/demo-reset`;

try {
  const res = await fetch(target, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}` },
  });
  const body = await res.text();
  console.log(`${res.status} ${body}`);
  process.exit(res.ok ? 0 : 1);
} catch (err) {
  console.error(`seed failed: ${err.message}`);
  process.exit(1);
}
