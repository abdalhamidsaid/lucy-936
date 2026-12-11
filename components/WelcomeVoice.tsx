'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The welcome clip.
 *
 * No persisted state at all: nothing in localStorage, nothing in sessionStorage,
 * nothing carried between pages. Every press starts the clip from the top with
 * the element explicitly unmuted at full volume, and every refusal is shown on
 * the page instead of being swallowed.
 *
 * `button` (the login): a visible, labelled control with a speaker icon.
 * `auto` (the board): the first gesture anywhere on the page starts it, once per
 * page load.
 */
const GESTURES = ['pointerdown', 'touchstart', 'keydown', 'click'] as const;

export default function WelcomeVoice({ mode = 'auto' }: { mode?: 'button' | 'auto' }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const startedRef = useRef(false);
  const [ok, setOk] = useState(true);
  const [state, setState] = useState<'idle' | 'playing' | 'blocked'>('idle');
  const [err, setErr] = useState('');

  // one start path, used by the button and by the first gesture on the board
  async function start() {
    const a = audioRef.current;
    if (!a) return;
    // an element can arrive muted from the browser or from an earlier state:
    // set both explicitly, every time, right before play()
    a.muted = false;
    a.volume = 1;
    setErr('');
    try {
      a.currentTime = 0;
    } catch {
      /* no metadata yet: play() starts at the top anyway */
    }
    try {
      await a.play();
      setState('playing');
    } catch (e: any) {
      setState('blocked');
      setErr(`${e && e.name ? e.name : 'خطأ'}: ${e && e.message ? e.message : String(e)}`);
    }
  }

  // ---- board: the first gesture anywhere starts it, once per page load
  useEffect(() => {
    if (mode !== 'auto' || !ok) return;
    function greet() {
      if (startedRef.current) return;
      startedRef.current = true;
      detach();
      void start();
    }
    function detach() {
      for (const g of GESTURES) document.removeEventListener(g, greet, true);
    }
    for (const g of GESTURES) document.addEventListener(g, greet, { capture: true, passive: true });
    if (typeof navigator !== 'undefined' && (navigator as any).userActivation?.hasBeenActive) greet();
    return detach;
  }, [mode, ok]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onEnd = () => setState('idle');
    const onPlay = () => setState('playing');
    const onError = () => {
      setState('blocked');
      const e = a.error;
      setErr(`media ${e ? e.code : '?'}: ${e && e.message ? e.message : 'تعذر تحميل الملف'}`);
    };
    a.addEventListener('ended', onEnd);
    a.addEventListener('play', onPlay);
    a.addEventListener('error', onError);
    return () => {
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('error', onError);
    };
  }, [ok]);

  return (
    <>
      {ok && <audio ref={audioRef} src="/audio/welcome.mp3" preload="auto" playsInline onError={() => setOk(false)} />}
      {mode === 'button' && ok && (
        <>
          <button type="button" className={`welcome-btn ${state === 'playing' ? 'on' : ''}`} onClick={() => void start()}>
            <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5H4z" />
              <path d="M16.5 8.6a5 5 0 0 1 0 6.8" />
              <path d="M19 6a8.5 8.5 0 0 1 0 12" />
            </svg>
            <span>{state === 'playing' ? 'بيشتغل…' : 'اسمع الترحيب'}</span>
          </button>
          {err && <div className="welcome-err">{err}</div>}
        </>
      )}
    </>
  );
}

