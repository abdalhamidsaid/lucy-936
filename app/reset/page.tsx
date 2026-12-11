'use client';

import { useEffect, useState } from 'react';

export default function ResetPage() {
  const [token, setToken] = useState('');
  const [recovery, setRecovery] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t') || '';
    setToken(t);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setErr('خليها 8 حروف على الأقل.'); return; }
    if (password !== confirm) { setErr('الكلمتين مش زي بعض.'); return; }
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password, token, recoveryCode: recovery }),
      });
      if (r.ok) {
        window.location.href = '/';
        return;
      }
      if (r.status === 401) setErr('الرابط ده مش صالح أو انتهى. اطلب واحد جديد من لوسي.');
      else setErr('مش عارفة أغيّرها. جرّب تاني.');
    } catch {
      setErr('مش عارفة أوصل للسيرفر.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="mark">ل</div>
        <h1>كلمة سر جديدة</h1>
        <p>{token ? 'الرابط ده صالح مرة واحدة.' : 'لو معاك كود استرجاع اكتبه، أو اطلب من لوسي رابط جديد.'}</p>
        {!token && (
          <input
            type="text"
            placeholder="كود الاسترجاع"
            value={recovery}
            onChange={(e) => setRecovery(e.target.value)}
            style={{ marginBottom: 8 }}
          />
        )}
        <input
          type="password"
          autoComplete="new-password"
          placeholder="كلمة السر الجديدة"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        <input
          type="password"
          autoComplete="new-password"
          placeholder="تاني مرة"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          style={{ marginTop: 8 }}
        />
        <button type="submit" disabled={busy}>
          {busy ? '…' : 'غيّرها وادخل'}
        </button>
        <div className="login-err">{err}</div>
      </form>
    </div>
  );
}

