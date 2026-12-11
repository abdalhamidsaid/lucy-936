# الأمان — إزاي اللوحة محمية

اللوحة لصاحب واحد: كلمة سر واحدة، جلسة واحدة، ومفيش حسابات. دي القواعد اللي
شغالة بيها، واللي تعمله لو حصلت مشكلة. (Security notes in Arabic; the code and
comments are English.)

## كلمة السر

- متخزنة كـscrypt hash بس (N=16384، r=8، p=1، مفتاح 64 بايت، salt عشوائي 16 بايت)
  في `board/auth.json` جوه مخزن الملفات الخاص. مش في الريبو، ومش في متغير بيئة.
- `/setup` شغالة بس طول ما مفيش كلمة سر. بعد أول إعداد بترد 409، ومش بتقدر تغيّر
  اسم صاحب اللوحة ولا كلمة السر.
- الدخول محدود: 10 محاولات فاشلة كل 10 دقايق لكل IP. ونفس الحد على مسار الاسترجاع،
  عشان كود الاسترجاع بيتقارن من غير scrypt وما يتخمّنش بسرعة.

## الجلسات

- الكوكي `v1.<expiry>.<hmac>`: HMAC-SHA256 على وقت الانتهاء، مفتاحه `sessionKey`
  اللي في نفس سجل الدخول. httpOnly، secure، sameSite=lax، 30 يوم.
- الخروج بيلفّ `sessionKey`، فكل الجلسات في كل مكان بتموت فورًا، حتى نسخة الكوكي
  اللي اتاخدت من جهاز.
- تغيير كلمة السر بيلفّ `sessionKey` كمان.

## الاسترجاع لو كلمة السر اتنسيت

1. لو `RECOVERY_CODE` متظبط في Vercel (Production): افتح `/reset` واكتب الكود وكلمة
   سر جديدة. مش محتاج جلسة — الكود لوحده كفاية، ومحمي بمعدل المحاولات زي الدخول.
   الكود في مدير الباسورد بتاع صاحب اللوحة، مش في الريبو.
2. من غير `RECOVERY_CODE`، مسار الاسترجاع مقفول بالتصميم (`checkRecoveryCode` بترجع
   false لو المتغير مش موجود، فمفيش أي إدخال بيطابقه). الاسترجاع ساعتها معناه حذف
   `board/auth.json` من المخزن، واللي بيرجّع اللوحة لأول تشغيل ويفتح `/setup` لأي حد
   يوصلها لحد ما كلمة سر تتحط. اعملها في قعدة واحدة.

## الوصول بالـAPI

- `x-api-key` (مقارنة ثابتة الوقت) لمسارات المزامنة والقراءة: `/api/sync`،
  `/api/changes`، `GET /api/notes`، `/api/memory/pending`، `/api/memory/resolve`،
  `/api/cron/files`، `/api/files/stale`، `/api/files/sync`، `/api/expenses/ingest`.
- كوكي الجلسة لكل اللي اللوحة نفسها بتناديه: `/api/state`، `/api/expenses`،
  `POST /api/notes`، `/api/goals` ومعاها `checkin|manage|priority`،
  `/api/auth/reset-token`.
- `GET /api/goals` بيقبل جلسة اللوحة أو مفتاح اللوحة بس — مش مفتوح للإنترنت.
- `CRON_SECRET` (Bearer) لـ`/api/release/check` و`/api/release/apply`.
- `POST /api/adopt` مفتوح عن قصد: بياخد رقم نسخة بس ومفيش فيه أي بيانات شخصية.
  و`GET /api/health` بيرجّع رقم النسخة وحالة التخزين بس.
- مفيش حاجة تانية عامة.

## الهيدرز

`X-Robots-Tag: noindex`، `X-Frame-Options: DENY`، `X-Content-Type-Options: nosniff`،
`Referrer-Policy: no-referrer`، `Content-Security-Policy` للذات بس، ومن غير
`X-Powered-By`. و`robots.txt` بيقفل كل حاجة.

## التحديث

التحديث بينزّل tarball من الريبو الأصلي العام (مفيش مفتاح على السيرفر)، وبياخد
نسخة احتياطية قبل ما يلمس الكود. التفاصيل والمخاطر في `UPDATE.md`.
