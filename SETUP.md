# تجهيز اللوحة — الخطوات الكاملة

اللوحة محتاجة مكان تعيش فيه (استضافة) ومكان تحفظ فيه (داتابيز). الاتنين ليهم خطة
مجانية كفاية للاستخدام الشخصي.

## 1. الريبو

```bash
git clone https://github.com/girgiselyon-ai/lucy-936.git my-board
cd my-board
npm install
```

## 2. الداتابيز (MongoDB Atlas — مجاني)

1. حساب على https://www.mongodb.com/cloud/atlas/register
2. اعمل Cluster مجاني (M0) في أقرب منطقة.
3. Database Access → يوزر جديد بكلمة سر قوية (سجّلها في مكان آمن).
4. Network Access → Allow access from anywhere (`0.0.0.0/0`) — Vercel مش بيدّي IP ثابت.
5. Connect → Drivers → خد الرابط، وحط فيه كلمة السر، وسمّي الداتابيز `lucy_board`.

الرابط شكله كده:

```
mongodb+srv://<user>:<password>@<cluster>.mongodb.net/lucy_board?retryWrites=true&w=majority
```

## 3. النشر (Vercel — مجاني)

1. حساب على https://vercel.com (تقدر تدخل بحساب GitHub).
2. Add New → Project → اختار الريبو.
3. قبل ما تدوس Deploy، حط المتغيرات (Environment Variables):

| المتغير | القيمة |
| --- | --- |
| `MONGODB_URI` | رابط Atlas من الخطوة اللي فاتت |
| `MONGODB_DB` | `lucy_board` |
| `LUCY_API_KEY` | مفتاح عشوائي طويل (32 حرف على الأقل) |
| `REFRESH_API_KEY` | مفتاح عشوائي تاني |
| `EXPENSES_API_KEY` | مفتاح عشوائي تالت |
| `CRON_SECRET` | مفتاح عشوائي رابع |
| `SITE_URL` | رابط اللوحة بعد النشر |
| `RECOVERY_CODE` | كود استرجاع كلمة السر — **إلزامي** (شوف تحت) |

توليد مفتاح عشوائي من أي جهاز فيه Node:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**`RECOVERY_CODE` إلزامي.** مفيش إيميل على اللوحة ومفيش «نسيت كلمة السر» بالطريقة
المعتادة: الكود ده هو الطريق الوحيد ترجع بيه لو نسيت كلمة السر (مع كلمة سر جديدة
على `/reset`). ولّده بنفس الأمر اللي فوق، وحطه في Vercel، واحفظه في مدير الباسورد
بتاعك — الكود نفسه مش في الريبو ولا في الداتابيز. من غيره، الاسترجاع معناه حذف
سجل الدخول من الداتابيز وإعادة الإعداد.

لو استخدمت Mongo مش محتاج `BLOB_READ_WRITE_TOKEN` خالص: اللوحة وسجل الدخول
بيتخزنوا في نفس الداتابيز.

4. Deploy. أول ما تفتح الرابط، الويزارد هيطلب اسمك وبعده كلمة سر — **كلمة سر قوية**
   (16 حرف على الأقل، أو عبارة طويلة)، لأنها الحاجز الوحيد بين اللوحة والإنترنت.

## 4. التأمين (موجود في الكود — اتأكد إنه شغال)

- `next.config.mjs` بيحط على كل الصفحات: `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`.
- `app/robots.ts` بيقول لمحركات البحث متدخلش.
- كلمة السر متخزنة بـ scrypt بملح، والكوكي موقّع بـ HMAC ومش بيتقرا من الجافاسكريبت.
- دخول بيقفل بعد 10 محاولات غلط في 10 دقايق من نفس الـ IP.
- كل مسارات الـ API محمية بمفتاح أو جلسة، **ما عدا** اللي لازم يبقى مفتوح:
  `/api/auth/login` و`/api/auth/setup` (قبل أول كلمة سر بس) و`/api/auth/reset`
  (بكود الاسترجاع ومحدود المحاولات)، و`GET /api/health` (رقم النسخة وحالة التخزين بس).
  القائمة الكاملة في `SECURITY.md`.

اتأكد بنفسك بعد النشر:

```bash
curl -sI https://<your-board>.vercel.app | grep -i -E 'x-robots|x-frame|referrer|x-content'
curl -s -o /dev/null -w '%{http_code}\n' https://<your-board>.vercel.app/api/state   # لازم 401
curl -s https://<your-board>.vercel.app/api/health   # لازم ok:true و storage مطابق للي ظبطته
```

## 4.b وضع الديمو (اختياري)

لو عايز تعرض اللوحة للناس من غير ما حد يكتب فيها: حط `DEMO_MODE=true` و
`DEMO_PASSWORD` (كلمة سر منشورة) و`DEMO_OWNER` لو حابب. ساعتها كل كتابة بترجع
403، والويزارد مقفول، وبانر ثابت فوق. البيانات بترجع لنسخة `demo/seed.json`
بـ`node scripts/seed-demo.mjs` أو `/api/cron/demo-reset`. التفاصيل في `UPDATE.md`.

## 5. الربط بإنستنكت

- المفتاح `LUCY_API_KEY` هو اللي بتستخدمه إنستنكت في الهيدر `x-api-key`.
- `SITE_URL` هو عنوان اللوحة اللي إنستنكت بتنادي عليه.
- مسارات الربط كلها متوصوفة في `lib/surface.ts` وفي `EXPENSES-API.md`.

## 6. تغيير حاجة في الهوية

- اسم صاحب اللوحة: من الويزارد (أو `BOARD_OWNER`).
- اسم اللوحة والمنطقة الزمنية: `board.config.json` في جذر المشروع — برّه المسارات
  اللي التحديث بيكتب فوقها، فالتخصيص بيفضل بعد أي إصدار. الكريدت والاسم الرسمي
  للمنتج ثابتين في الكود ومش تخصيص.
