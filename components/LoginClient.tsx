'use client';

import { useState } from 'react';
import LoginAtom from '@/components/LoginAtom';
import WelcomeVoice from '@/components/WelcomeVoice';
import { PRODUCT_NAME } from '@/lib/board-config';

export default function LoginClient({ owner }: { owner: string }) {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (r.ok) {
        window.location.href = '/';
        return;
      }
      if (r.status === 429) setErr('محاولات كتير. استنى شوية وجرّب تاني.');
      else if (r.status === 409) { window.location.href = '/setup'; return; }
      else setErr('كلمة السر غلط.');
    } catch {
      setErr('مش عارفة أوصل للسيرفر.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap login-stage">
      <LoginAtom />

      <form className="login-card login-bar" onSubmit={submit}>
        <div className="lockup login-lockup">
          <img className="brand-mark login-mark" src="/brand/trident.png" alt="" width={26} height={51} />
          <div className="login-lockup-text">
            <div className="lockup-name">Lucy 936</div>
            <div className="lockup-line">Instinct Dashboard</div>
            <div className="lockup-line">بتاعت {owner}</div>
          </div>
        </div>
        <input
          type="password"
          autoComplete="current-password"
          placeholder="كلمة السر"
          aria-label="كلمة السر"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        <button type="submit" disabled={busy || password.length === 0}>
          {busy ? '…' : 'دخول'}
        </button>
        <WelcomeVoice mode="button" />
        <div className="login-foot">
          <a href="/reset">نسيت كلمة السر؟</a>
        </div>
        <div className="login-err">{err}</div>
        <div className="login-foot">
          <span>{PRODUCT_NAME}</span>
        </div>
      </form>
    </div>
  );
}
