'use client';

import { useState } from 'react';
import LoginAtom from './LoginAtom';
import { BOARD_NAME } from '@/lib/board-config';

/**
 * الإعداد الأول — نفس جو شاشة الدخول بالنجمة والأوربتات.
 * خطوتين: اسم صاحب اللوحة، وبعده كلمة السر. الاسم بيتحفظ في نفس سجل
 * كلمة السر، وهو المكان الوحيد اللي اللوحة بتقرا منه اسم صاحبها.
 */
export default function SetupWizard({ recoveryConfigured = true }: { recoveryConfigured?: boolean }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [owner, setOwner] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // إشارة التركيب: الخيار بيتعرض قبل ما الإعداد يخلص، والافتراضي إنها تتبعت.
  const [sendInstall, setSendInstall] = useState(true);

  const cleanOwner = owner.trim();

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (cleanOwner.length < 2) {
      setErr('اكتب اسمك — ده اللي هيظهر على اللوحة.');
      return;
    }
    setErr('');
    setStep(2);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setErr('خليها 8 حروف على الأقل.');
      return;
    }
    if (password !== confirm) {
      setErr('الكلمتين مش زي بعض.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ owner: cleanOwner, password, adopt: sendInstall }),
      });
      if (r.ok) {
        setStep(3);
        return;
      }
      if (r.status === 409) {
        window.location.href = '/login';
        return;
      }
      setErr('مش عارفة أحفظها. جرّب تاني.');
    } catch {
      setErr('مش عارفة أوصل للسيرفر.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap login-stage">
      <LoginAtom />

      <form className="login-card login-bar" onSubmit={step === 1 ? next : submit}>
        <div className="lockup login-lockup">
          <img className="brand-mark login-mark" src="/brand/trident.png" alt="" width={26} height={51} />
          <div className="login-lockup-text">
            <div className="lockup-name">Lucy 936</div>
            <div className="lockup-line">الإعداد الأول</div>
            <div className="lockup-line">
              {step === 1 ? 'الخطوة 1 من 2 — الاسم' : step === 2 ? 'الخطوة 2 من 2 — كلمة السر' : 'خلصنا'}
            </div>
          </div>
        </div>

        {step === 1 && (
          <>
            <p>اللوحة دي بتاعتك انت. اكتب اسمك، وهو اللي هيظهر على طول في العنوان والفوتر.</p>
            <input
              type="text"
              autoComplete="name"
              placeholder="اسمك"
              aria-label="اسمك"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              autoFocus
              maxLength={40}
            />
            <button type="submit" disabled={cleanOwner.length < 2}>
              اللي بعده
            </button>
            <div className="login-foot">
              <span>هيتكتب: {BOARD_NAME} — بتاعت {cleanOwner || '…'}</span>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p>إنت الوحيد اللي بيدخل هنا. الكلمة بتتخزن مشفرة، ومحدش بيشوفها — ولا انت.</p>
            <input
              type="password"
              autoComplete="new-password"
              placeholder="كلمة السر"
              aria-label="كلمة السر"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="تاني مرة"
              aria-label="تأكيد كلمة السر"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              style={{ marginTop: 8 }}
            />
            {!recoveryConfigured && (
              <p className="setup-warn">
                مفيش <code>RECOVERY_CODE</code> متظبط على السيرفر. يعني لو نسيت كلمة السر دي،
                مفيش استرجاع — الطريقة الوحيدة تبقى حذف سجل الدخول من الداتابيز وإعادة الإعداد.
                ظبطه في متغيرات البيئة قبل ما تنشر.
              </p>
            )}
            <label className="install-note">
              <input
                type="checkbox"
                checked={sendInstall}
                onChange={(e) => setSendInstall(e.target.checked)}
              />
              <span>
                إشارة التركيب: اللوحة بتبعت للوحة الأصلية رقم النسخة بس، عشان نعرف كام نسخة
                شغالة. مفيش اسم، ولا إيميل، ولا لينك لوحتك. شيل العلامة وخلاص لو مش عايزها.
              </span>
            </label>
            <button type="submit" disabled={busy || password.length < 8}>
              {busy ? '…' : 'احفظ وادخل'}
            </button>
            <div className="login-foot">
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  setStep(1);
                }}
              >
                رجوع للاسم
              </a>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p>
              اللوحة جاهزة يا {cleanOwner}. الخطوة الجاية إنك تربطها بإنستنكت بتاعتك بالبرومبت اللي في صفحة
              الإعداد (SETUP-PROMPT-ar.md في الريبو).
            </p>
            <p className="hint">
              {sendInstall
                ? 'إشارة التركيب ماشية: هتتبعت مرة واحدة، رقم النسخة بس.'
                : 'إشارة التركيب مقفولة — مفيش أي حاجة هتتبعت.'}
            </p>
            <button type="button" onClick={() => (window.location.href = '/')}>
              افتح اللوحة
            </button>
          </>
        )}

        <div className="login-err">{err}</div>
      </form>
    </div>
  );
}
