/**
 * One flat colour per project: pure gold or pure violet, nothing in between.
 * The pick is a hash of the project id, so a project keeps the same colour
 * across loads, reorders and new projects; its steps and tasks inherit it.
 * Depth may change size and brightness. The hue never moves.
 */
export const GOLD_TONE = '#e3b34c';
export const VIOLET_TONE = '#8f6fd0';

export function toneForId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 100000;
  return h % 2 === 0 ? VIOLET_TONE : GOLD_TONE;
}

export type ProjectColor = { hex: string; soft: string; edge: string; glow: string };

function rgba(hex: string, a: number) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function tone(hex: string): ProjectColor {
  return { hex, soft: rgba(hex, 0.2), edge: rgba(hex, 0.5), glow: rgba(hex, 0.14) };
}

/** For callers that only know a project's place on the board. */
export function projectColor(index: number): ProjectColor {
  return tone(index % 2 === 0 ? VIOLET_TONE : GOLD_TONE);
}

/** The project's colour: the same hash the cosmos uses, so both views agree. */
export function colorForProject(projects: Array<{ id: string }>, id: string): ProjectColor {
  return tone(toneForId(id));
}

/** Days since the newest timestamp the board holds for a task, or null when it holds none. */
export function daysSince(iso?: string | null): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86_400_000);
}

export function ageLabel(days: number | null): string {
  if (days === null) return 'مفيش تاريخ';
  if (days <= 0) return 'النهاردة';
  if (days === 1) return 'يوم';
  if (days === 2) return 'يومين';
  if (days <= 10) return `${days} أيام`;
  return `${days} يوم`;
}

