'use client';

/**
 * The theme switch. It never flips under his hands: a change waits until the
 * screen has been quiet for two seconds.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { applyTheme, readMode, resolveTheme, saveMode, nextSwitchAt, type ThemeMode, type ThemeName } from '@/lib/theme';

const LABEL: Record<ThemeMode, string> = { light: 'فاتح', dark: 'غامق', auto: 'تلقائي' };
const ORDER: ThemeMode[] = ['light', 'dark', 'auto'];
const QUIET_MS = 2000;

export default function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>('auto');
  const [shown, setShown] = useState<ThemeName>('dark');
  const [pending, setPending] = useState<ThemeName | null>(null);
  const lastTouch = useRef<number>(Date.now());
  const shownRef = useRef<ThemeName>('dark');

  // what he last chose survives a reload
  useEffect(() => {
    const m = readMode();
    const t = resolveTheme(m);
    setMode(m);
    setShown(t);
    shownRef.current = t;
    applyTheme(t);
    lastTouch.current = Date.now();
  }, []);

  // any touch, key, wheel or scroll counts as using the board
  useEffect(() => {
    const bump = () => {
      lastTouch.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'mousemove'];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, bump));
  }, []);

  // a wanted theme is applied only after two quiet seconds
  useEffect(() => {
    const tick = () => {
      const want = resolveTheme(mode);
      if (want === shownRef.current) {
        if (pending) setPending(null);
        return;
      }
      if (Date.now() - lastTouch.current < QUIET_MS) {
        setPending(want);
        return;
      }
      shownRef.current = want;
      setShown(want);
      setPending(null);
      applyTheme(want);
    };
    tick();
    const id = window.setInterval(tick, 700);
    return () => window.clearInterval(id);
  }, [mode, pending]);

  // automatic changes at 06:00 and 12:00 Cairo even if the tab stays open
  useEffect(() => {
    const at = nextSwitchAt(mode);
    if (!at) return;
    const ms = Math.min(Math.max(at.getTime() - Date.now(), 5000), 6 * 3600 * 1000);
    const id = window.setTimeout(() => {
      const want = resolveTheme(mode);
      if (want !== shownRef.current && Date.now() - lastTouch.current >= QUIET_MS) {
        shownRef.current = want;
        setShown(want);
        applyTheme(want);
      }
    }, ms);
    return () => window.clearTimeout(id);
  }, [mode, shown]);

  const choose = useCallback((m: ThemeMode) => {
    setMode(m);
    saveMode(m);
  }, []);

  return (
    <div className="theme-switch" role="group" aria-label="مظهر اللوحة">
      {ORDER.map((m) => (
        <button
          key={m}
          type="button"
          className={'theme-btn' + (mode === m ? ' on' : '')}
          aria-pressed={mode === m}
          title={m === 'auto' ? 'تلقائي: فاتح من 6 الصبح لـ12 الضهر، غامق بعدها' : LABEL[m]}
          onClick={() => choose(m)}
        >
          {LABEL[m]}
        </button>
      ))}
    </div>
  );
}

