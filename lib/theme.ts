/**
 * Light, dark, or automatic.
 *
 * Automatic is day sky from 6:00 to 12:00 board time and dark after that. A manual
 * choice is kept until he goes back to automatic. Nothing here flips while he
 * is using the board: the caller waits for a quiet screen before applying.
 */

import { BOARD_TZ } from './board-config';

export type ThemeMode = 'auto' | 'light' | 'dark';
export type ThemeName = 'light' | 'dark';

export const THEME_KEY = 'lucy.theme.mode';

/** the hour on the board, 0..23 */
export function cairoHour(now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: BOARD_TZ, hour: '2-digit', hour12: false }).format(now);
  return Number(h) % 24;
}

/** the theme a mode resolves to at a moment */
export function resolveTheme(mode: ThemeMode, now: Date = new Date()): ThemeName {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  const h = cairoHour(now);
  return h >= 6 && h < 12 ? 'light' : 'dark';
}

/** the next moment automatic would change, or null when a manual mode is on */
export function nextSwitchAt(mode: ThemeMode, now: Date = new Date()): Date | null {
  if (mode !== 'auto') return null;
  const h = cairoHour(now);
  const next = new Date(now.getTime());
  // only the two boundaries matter: 06:00 and 12:00 board time
  const targetHour = h < 6 ? 6 : h < 12 ? 12 : 6;
  const addDays = h >= 12 ? 1 : 0;
  // build it in board-time terms, then let the offset settle
  next.setUTCHours(targetHour - 2, 0, 5, 0);
  if (addDays) next.setUTCDate(next.getUTCDate() + 1);
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

export function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'auto') return v;
  } catch {
    /* private mode */
  }
  return 'auto';
}

export function saveMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    /* nothing to do */
  }
}

export function applyTheme(name: ThemeName): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', name);
}

/** follow the live theme attribute, so canvas work can match the page */
export function themeNameNow(): ThemeName {
  if (typeof document === 'undefined') return 'dark';
  return (document.documentElement.getAttribute('data-theme') as ThemeName) || 'dark';
}

