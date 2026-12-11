'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Board } from '@/lib/types';
import { val, MEMORY_KINDS, MEMORY_KIND_LABEL } from '@/lib/types';
import { themeNameNow } from '@/lib/theme';

export type CosmosSel = { projectId: string; stepId?: string; taskId?: string; fileId?: string };

/** The live ledger, reduced to what the cosmos draws. Never a figure stored here. */
export type SpendView = {
  /** what he actually paid this month */
  total: number;
  /** what is still due this month and not paid */
  due: number;
  limit: number | null;
  pct: number | null;
  warn: 'ok' | 'warn' | 'high' | 'over' | null;
  /** categories with real spend or a due item this month, paid + still due */
  categories: Array<{ id: string; name: string; total: number }>;
  count: number;
};

/** The expenses body is a planet like any other: it focuses and picks like a project. */
export const EXPENSES_SEL_ID = '__expenses';


/**
 * In the cosmos a project is either pure violet or pure gold, flat, never a blend
 * and never a status tint. The choice is a hash of the project id (lib/colors), so
 * it is stable across loads, reorders and new projects, and the list view uses the
 * same rule. Depth still changes size and brightness; the hue never moves.
 */
import { toneForId as projectTone, GOLD_TONE, VIOLET_TONE } from '@/lib/colors';
const CORE_TONE = GOLD_TONE;
/** Drive files are moons of paper, not worlds: one quiet tone, never a project colour */
const FILE_TONE = '#cfc4dd';
/** memories are light, not bodies: the pale violet of the sky itself */
const MEM_TONE = '#e6d8f4';
/**
 * Dust: a project that has not moved starts to gather dust, so neglect is visible
 * without a nag. Days of stillness for the first specks, and for the heavy stage.
 * Change these two numbers and nothing else.
 */
export const DUST_START_DAYS = 7;
export const DUST_HEAVY_DAYS = 21;
const DUST_TONE = '#c8b6a4';

/**
 * The whole system turns about a tilted axis, not a flat plane: every project
 * travels through depth, growing as it comes toward the viewer and shrinking as it
 * recedes, passing in front of the heart on the near side and behind it on the far
 * side. The camera never drifts; only the system turns.
 */
const SPIN_AXIS = (() => {
  const v = { x: 0.34, y: 1, z: 0.16 };
  const m = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / m, y: v.y / m, z: v.z / m };
})();
const SPIN_TURNS_MS = 260000; // one full turn of the whole system
const CAM_DIST = 60; // camera distance in world units
const STAR_CAM_DIST = 200; // the starfield sits far behind the system

/** Rodrigues rotation of a world point about SPIN_AXIS. */
function spinPoint(p: { x: number; y: number; z: number }, a: number) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const n = SPIN_AXIS;
  const dot = p.x * n.x + p.y * n.y + p.z * n.z;
  const cx = n.y * p.z - n.z * p.y;
  const cy = n.z * p.x - n.x * p.z;
  const cz = n.x * p.y - n.y * p.x;
  return {
    x: p.x * c + cx * s + n.x * dot * (1 - c),
    y: p.y * c + cy * s + n.y * dot * (1 - c),
    z: p.z * c + cz * s + n.z * dot * (1 - c),
  };
}

/** '#8f6fd0' -> '143,111,208', so a bead can be drawn with any alpha. */
const RGB_CACHE: Record<string, string> = {};
function rgbOf(hex: string): string {
  let v = RGB_CACHE[hex];
  if (!v) {
    const h = hex.replace('#', '');
    v = `${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)}`;
    RGB_CACHE[hex] = v;
  }
  return v;
}

type Kind = 'core' | 'planet' | 'step' | 'task' | 'file';

type NodeDef = {
  kind: Kind;
  label: string;
  tip: string;
  tone: string;
  size: number;
  sel?: CosmosSel;
  host: number;
  ring?: number;
  radius: number;
  tiltA: number;
  tiltB: number;
  phase0: number;
  speed: number;
  /** tasks only: true while the task is not done, so the moons are the real open ones */
  open?: boolean;
  /** 0..1 brightness multiplier: the expenses body dims as the monthly cap is used up */
  dim?: number;
  /** the flat warning ring drawn around a body that is close to or past its cap */
  warnRing?: boolean;
  /** 0..1: how much dust this planet has gathered; 0 is untouched, 1 is heavy */
  dust?: number;
  /** the name is always drawn, the way the heart's name is: this body is a headline one */
  labelCore?: boolean;
};

/** Deterministic pseudo random, so the same board always draws the same sky. */
function rnd(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function orbit(r: number, a: number, b: number, t: number) {
  // point on a circle in the XZ plane, then tilted: real 3D orbit, not a flat ring
  const x0 = Math.cos(t) * r;
  const z0 = Math.sin(t) * r;
  const y1 = -z0 * Math.sin(a);
  const z1 = z0 * Math.cos(a);
  const x2 = x0 * Math.cos(b) + y1 * Math.sin(b);
  const y2 = -x0 * Math.sin(b) + y1 * Math.cos(b);
  return { x: x2, y: y2, z: z1 };
}

/**
 * The newest stamp anywhere in a project: any field it wrote, a task it created.
 * The same read the heartbeat uses, so dust and activity agree.
 */
function lastMoved(p: any): number {
  let m = 0;
  const take = (o: any) => {
    for (const k of Object.keys(o || {})) {
      const at = o[k] && o[k].at ? Date.parse(o[k].at) : 0;
      if (at > m) m = at;
    }
  };
  take(p);
  for (const s of p.steps || []) {
    take(s);
    for (const t of s.tasks || []) {
      take(t);
      if (t.createdAt) {
        const at = Date.parse(t.createdAt);
        if (at > m) m = at;
      }
    }
  }
  if (p.createdAt) {
    const at = Date.parse(p.createdAt);
    if (at > m) m = at;
  }
  return m;
}

/** 0 before the first day of dust, easing to 1 at the heavy stage. */
export function dustFor(idleDays: number): number {
  if (!Number.isFinite(idleDays)) return 0;
  const span = Math.max(1, DUST_HEAVY_DAYS - DUST_START_DAYS);
  return Math.max(0, Math.min(1, (idleDays - DUST_START_DAYS) / span));
}

function buildNodes(board: Board, spend?: SpendView | null): NodeDef[] {
  const nodes: NodeDef[] = [
    { kind: 'core', label: 'Lucy 936', tip: 'Lucy 936', tone: CORE_TONE, size: 0.8, host: -1, radius: 0, tiltA: 0, tiltB: 0, phase0: 0, speed: 0 },
  ];
  const projects = board.projects || [];
  const seenFiles = new Set<string>();
  const shortName = (n: string) => n.split(/\s+—\s+/)[0].trim() || n;
  const shortCount = new Map<string, number>();
  for (const p of projects) {
    const k = shortName(val(p.name));
    shortCount.set(k, (shortCount.get(k) || 0) + 1);
  }
  // Three orbit rings, each tilted in its own plane, so the rings cross at angles
  // instead of lying in one flat carousel. Projects share the rings.
  const perRing = [0, 0, 0];
  projects.forEach((_, i) => { perRing[i % 3] += 1; });
  const seenInRing = [0, 0, 0];
  projects.forEach((p, i) => {
    const jitter = rnd(i * 977 + 13);
    const planetIndex = nodes.length;
    const taskCount = (p.steps || []).reduce((acc, s) => acc + (s.tasks || []).length, 0);
    const fullName = val(p.name);
    const short = shortName(fullName);
    const label = (shortCount.get(short) || 0) > 1 ? fullName : short;
    const goal = val(p.goal);
    const ring = i % 3;
    const slot = seenInRing[ring]++;
    const tone = projectTone(p.id);
    const moved = lastMoved(p);
    const idleDays = moved ? (Date.now() - moved) / 86400000 : Infinity;
    // a project stopped on purpose is not neglected: it gathers no dust
    const dust = p.kind === 'parked' ? 0 : dustFor(idleDays);
    nodes.push({
      kind: 'planet',
      label,
      tip: goal ? `${fullName} — ${goal}` : fullName,
      tone,
      size: 0.72 + Math.min(0.42, taskCount * 0.04),
      dust,
      sel: { projectId: p.id },
      host: 0,
      ring,
      radius: RING_RADIUS[ring] + (jitter() - 0.5) * 0.8,
      tiltA: RING_TILT_A[ring] + (jitter() - 0.5) * 0.06,
      tiltB: RING_TILT_B[ring] + (jitter() - 0.5) * 0.06,
      phase0: (slot / Math.max(perRing[ring], 1)) * Math.PI * 2,
      // slow and smooth: one full turn of a ring takes five minutes
      speed: (Math.PI * 2) / RING_TURNS_MS,
    });
    // its Drive files are moons of the project: close in, small, slow
    (p.files || []).forEach((fl, k) => {
      const jf = rnd(i * 617 + k * 53 + 11);
      seenFiles.add(fl.id);
      nodes.push({
        kind: 'file',
        label: fl.name,
        tip: `${fl.name} — ملف على ${label}`,
        tone: FILE_TONE,
        size: 0.1,
        sel: { projectId: p.id, fileId: fl.id },
        host: planetIndex,
        radius: 1.32 + k * 0.33,
        tiltA: (jf() - 0.5) * 1.7,
        tiltB: (jf() - 0.5) * 1.7,
        phase0: jf() * Math.PI * 2,
        speed: 0.0005 + jf() * 0.0003,
      });
    });
    (p.steps || []).forEach((s, k) => {
      const js = rnd(i * 131 + k * 37 + 5);
      const stepIndex = nodes.length;
      nodes.push({
        kind: 'step',
        label: val(s.name),
        tip: val(s.name),
        tone,
        size: 0.3,
        sel: { projectId: p.id, stepId: s.id },
        host: planetIndex,
        radius: 2.05 + k * 0.5,
        tiltA: (js() - 0.5) * 1.5,
        tiltB: (js() - 0.5) * 1.5,
        phase0: js() * Math.PI * 2,
        speed: 0.00035 + js() * 0.0002,
      });
      (s.tasks || []).forEach((t, j) => {
        const jt = rnd(i * 71 + k * 17 + j * 3 + 1);
        nodes.push({
          kind: 'task',
          label: val(t.title),
          tip: val(t.title),
          tone,
          size: 0.14,
          sel: { projectId: p.id, stepId: s.id, taskId: t.id },
          open: val(t.status) !== 'done',
          host: stepIndex,
          radius: 0.62 + jt() * 0.22,
          tiltA: (jt() - 0.5) * 2.2,
          tiltB: (jt() - 0.5) * 2.2,
          phase0: jt() * Math.PI * 2,
          speed: 0.0009 + jt() * 0.0005,
        });
      });
    });
  });

  // Drive files that arrived in the general snapshot and sit in no project folder.
  // The board will not guess an owner from a file name: they orbit the heart, unlabelled.
  (board.snapshot?.files || []).filter((fl) => !seenFiles.has(fl.id)).forEach((fl, k) => {
    const jf = rnd(k * 733 + 29);
    nodes.push({
      kind: 'file',
      label: fl.name,
      tip: `${fl.name} — ملف من غير مشروع`,
      tone: FILE_TONE,
      size: 0.1,
      sel: { projectId: '', fileId: fl.id },
      host: 0,
      radius: 29 + k * 1.8 + jf() * 0.7,
      tiltA: (jf() - 0.5) * 1.8,
      tiltB: (jf() - 0.5) * 1.8,
      phase0: jf() * Math.PI * 2,
      speed: 0.00016 + jf() * 0.0001,
    });
  });

  // ---- المصاريف: one body on an existing ring, its moons are the real categories ----
  if (spend) {
    const cap = spend.limit && spend.limit > 0 ? spend.limit : null;
    const used = cap ? Math.min(1.25, Math.max(0, spend.total) / cap) : null;
    const left = used === null ? 1 : Math.max(0, 1 - used);
    const busy = (spend.total || 0) + (spend.due || 0) > 0;
    const ring = 1;
    const planetIndex = nodes.length;
    const warnLook = Boolean(cap && spend.pct !== null && spend.pct >= 90);
    const parts: string[] = [];
    if (spend.total > 0) parts.push(`${Math.round(spend.total).toLocaleString('en-US')} مدفوع`);
    if (spend.due > 0) parts.push(`${Math.round(spend.due).toLocaleString('en-US')} مستحق`);
    if (cap) parts.push(`${spend.pct}% من الحد`);
    if (!parts.length) parts.push('مفيش مصاريف مسجلة الشهر ده');
    nodes.push({
      kind: 'planet',
      label: 'المصاريف',
      tip: `المصاريف — ${parts.join(' · ')}`,
      tone: GOLD_TONE,
      // comfortable when far from the cap, visibly smaller as it fills up
      size: busy ? 0.82 + left * 0.42 : 0.8,
      dim: used === null ? 1 : 0.5 + left * 0.5,
      warnRing: warnLook,
      sel: { projectId: EXPENSES_SEL_ID },
      host: 0,
      ring,
      radius: RING_RADIUS[ring] + 0.25,
      tiltA: RING_TILT_A[ring],
      tiltB: RING_TILT_B[ring],
      phase0: 2.2,
      speed: (Math.PI * 2) / RING_TURNS_MS,
    });
    const cats = (spend.categories || []).filter((c) => Number.isFinite(c.total)).sort((a, b) => b.total - a.total).slice(0, 12);
    const sumCats = cats.reduce((acc, c) => acc + c.total, 0);
    cats.forEach((c, k) => {
      const share = sumCats > 0 ? c.total / sumCats : 0;
      const jm = rnd(k * 991 + 17);
      nodes.push({
        kind: 'task',
        label: c.name,
        tip: `${c.name} — ${Math.round(c.total).toLocaleString('en-US')}`,
        tone: GOLD_TONE,
        size: 0.1 + Math.min(0.2, share * 0.5),
        sel: { projectId: EXPENSES_SEL_ID },
        open: true,
        host: planetIndex,
        radius: 0.95 + share * 1.7 + jm() * 0.12,
        tiltA: (jm() - 0.5) * 1.9,
        tiltB: (jm() - 0.5) * 1.9,
        phase0: jm() * Math.PI * 2,
        speed: 0.0008 + jm() * 0.0004,
      });
    });
  }
  return nodes;
}

type MemStar = { id: string; tip: string; x: number; y: number; z: number };

/**
 * الذاكرة is the sky, not a body: one star per memory, clustered by the kind the
 * memory really carries. No position is invented per memory; the cluster is the kind.
 */
function buildMemStars(board: Board): MemStar[] {
  const mems = board.memories || [];
  const kinds = MEMORY_KINDS.filter((k) => mems.some((m) => m.kind === k));
  const out: MemStar[] = [];
  kinds.forEach((k, ci) => {
    const group = mems.filter((m) => m.kind === k);
    const az = ((-90 + ci * (360 / Math.max(1, kinds.length))) * Math.PI) / 180;
    const el = (((ci % 2 ? 1 : -1) * (11 + (ci % 3) * 7)) * Math.PI) / 180;
    const R = 50 + (ci % 3) * 7;
    const cx = Math.cos(el) * Math.cos(az) * R;
    const cy = Math.sin(el) * R;
    const cz = Math.cos(el) * Math.sin(az) * R;
    group.forEach((m, j) => {
      const r = rnd(ci * 613 + j * 71 + 7);
      const text = val(m.text);
      out.push({
        id: m.id,
        tip: `${MEMORY_KIND_LABEL[m.kind]} — ${text.length > 58 ? text.slice(0, 58) + '…' : text}`,
        x: cx + (r() - 0.5) * 12,
        y: cy + (r() - 0.5) * 10,
        z: cz + (r() - 0.5) * 12,
      });
    });
  });
  return out;
}

function rgba(hex: string, a: number) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g2 = parseInt(h.slice(2, 4), 16);
  const b2 = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g2},${b2},${a})`;
}

/** One tapered ray of the star: bright at the heart, gone at the tip. */
function starRay(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, width: number, alpha: number) {
  const tx = x + Math.cos(angle) * len;
  const ty = y + Math.sin(angle) * len;
  const nx = Math.cos(angle + Math.PI / 2) * width;
  const ny = Math.sin(angle + Math.PI / 2) * width;
  const g = ctx.createLinearGradient(x, y, tx, ty);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.32, `rgba(255,255,255,${alpha * 0.42})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - nx, y - ny);
  ctx.lineTo(tx, ty);
  ctx.lineTo(x + nx, y + ny);
  ctx.closePath();
  ctx.fill();
}

/** A star: four long rays, four short ones, and a hot white point in the middle. */
function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, beat: number) {
  const long = r * (4.4 + beat * 1.5);
  const short = r * (2.0 + beat * 0.7);
  const w = Math.max(0.7, r * (0.3 + beat * 0.08));
  for (let i = 0; i < 4; i++) starRay(ctx, x, y, (i * Math.PI) / 2 + 0.0001, long, w, 0.95);
  for (let i = 0; i < 4; i++) starRay(ctx, x, y, Math.PI / 4 + (i * Math.PI) / 2, short, w * 0.65, 0.55);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.8, r * (0.8 + beat * 0.12)), 0, Math.PI * 2);
  ctx.fillStyle = ATOM_WHITE;
  ctx.fill();
}

function glowSprite(color: string) {
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, rgba(color, 0.85));
  grd.addColorStop(0.1, rgba(color, 0.5));
  grd.addColorStop(0.34, rgba(color, 0.16));
  grd.addColorStop(0.66, rgba(color, 0.05));
  grd.addColorStop(1, rgba(color, 0));
  g.globalAlpha = 1;
  g.fillStyle = grd;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  g.fill();
  return c;
}

/** The starfield is exactly 936 particles, one named constant, on the board and on the login. */
export const STAR_COUNT = 936;

/** Three project rings, each in its own tilted plane, so they cross at angles. */
const RING_TILT_A = [0.62, -0.55, 0.24];
const RING_TILT_B = [0.35, -0.85, 1.28];
const RING_RADIUS = [9.4, 13.6, 17.6];
const RING_TURNS_MS = 300000; // one full turn of a ring: five minutes

/**
 * The atom at the centre of the system: the same seven crossing orbits and three
 * moons per orbit as the login, at the same 9:6:3 speed ratio, drawn in the
 * scene's own 3D space so it turns with the camera instead of sitting on top of it.
 * Two colours, both flat: gold for the moons and the orbit lines, violet for the
 * pulse and the halo. The core itself is white light.
 */
const ATOM_VIOLET = '#8f6fd0';
let ATOM_WHITE = '#ffffff';
/** the light theme inverts the canvas, so the heart is drawn dark to come out as a warm sun */
export function setAtomColor(c: string) {
  ATOM_WHITE = c;
}

/** The heart never rests below 93.6 bpm; real board activity raises it above that. */
export const RESTING_BPM = 93.6;

/**
 * The core beats like a heart: two quick contractions, then a rest.
 * `beatBpm` is the one dial for that rhythm — a later slice can drive it from real
 * work state (more movement in the system, faster beat). Nothing here fakes that state.
 */
/**
 * One wheel notch, the same factor onWheel applies.
 */
const WHEEL_NOTCH = Math.exp(0.12);
const PHONE_QUERY = '(max-width: 760px)';
const MIN_ZOOM = 0.35;
/** The default view never puts the camera inside the rings: every body keeps this much room. */
const MIN_BODY_ZV = 12;
const MAX_ZOOM = 5;

/**
 * The resting framing is his: bodies big and readable, the system free to run past
 * the edges of the window. Not a fit-to-view - measured against his own reference
 * screenshot, where the largest project body reads about 120px across on a 1600
 * window. The phone value keeps the same relationship the two sizes had before
 * (phone = desktop x 0.887), so the phone reads the same way rather than shrinking
 * to fit.
 */
const REST_ZOOM_DESKTOP = 2.62;
const REST_ZOOM_PHONE = 2.32;

export function restZoom(): number {
  if (typeof window === 'undefined') return REST_ZOOM_DESKTOP;
  return window.matchMedia(PHONE_QUERY).matches ? REST_ZOOM_PHONE : REST_ZOOM_DESKTOP;
}

export default function Cosmos3D({
  board,
  sel,
  onPick,
  onMemory,
  beatBpm = RESTING_BPM,
  labels = true,
  spend = null,
  focusShiftX = 0,
}: {
  board: Board;
  sel: CosmosSel | null;
  onPick: (s: CosmosSel) => void;
  /** a star of الذاكرة was clicked: open that memory */
  onMemory?: (id: string) => void;
  beatBpm?: number;
  labels?: boolean;
  /** the live ledger: the expenses body and its category moons come from it */
  spend?: SpendView | null;
  /** keeps a focused body clear of a panel that covers the edge it would centre on */
  focusShiftX?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [fps, setFps] = useState(0);
  // the page can be light while this canvas keeps drawing: the heart follows the theme
  useEffect(() => {
    const sync = () => setAtomColor(themeNameNow() === 'light' ? '#2a1608' : '#ffffff');
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  // Real activity, read from the board itself: how many tasks are moving, and how much
  // changed in the last 6 hours. Both numbers drive the heartbeat and the discharges.
  const activity = useMemo(() => {
    const cutoff = Date.now() - 6 * 3600 * 1000;
    const newest = (obj: any) => {
      let m = 0;
      for (const k of Object.keys(obj || {})) {
        const at = obj[k] && obj[k].at ? Date.parse(obj[k].at) : 0;
        if (at > m) m = at;
      }
      return m;
    };
    let moving = 0;
    let recent = 0;
    for (const p of board.projects) {
      if (newest(p) > cutoff) recent++;
      for (const s of p.steps) {
        if (newest(s) > cutoff) recent++;
        for (const t of s.tasks) {
          if (val(t.status) === 'in_progress') moving++;
          if (newest(t) > cutoff) recent++;
        }
      }
    }
    const bpm = Math.max(RESTING_BPM, Math.min(104, 56 + moving * 2 + recent));
    return { moving, recent, bpm };
  }, [board]);

  useEffect(() => {
    bpmRef.current = Math.max(30, Math.min(180, beatBpm ?? activity.bpm));
    actRef.current = activity.moving + activity.recent;
  }, [activity, beatBpm]);
  const selRef = useRef<CosmosSel | null>(sel);
  selRef.current = sel;
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const memPickRef = useRef(onMemory);
  memPickRef.current = onMemory;
  const shiftRef = useRef(focusShiftX);
  shiftRef.current = focusShiftX;
  const bpmRef = useRef<number>(beatBpm);
  const actRef = useRef(0);
  const fxRef = useRef<{ next: number; list: Array<{ path: number[]; start: number }> }>({ next: 0, list: [] });
  const redrawRef = useRef<() => void>(() => {});
  // the cosmos behind the shell is scenery: it draws no labels, so none of its
  // text shows through the translucent panel on top of the real one
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  // the project the camera has moved in on; its open tasks are its moons
  const focusRef = useRef<string | null>(null);
  // the layout that keeps bodies apart is solved once per node set and once per size
  const spacedRef = useRef<NodeDef[] | null>(null);
  focusRef.current = focus;
  const stateRef = useRef({
    yaw: 0.35,
    pitch: 0.42,
    zoom: restZoom(),
    // the default view is solved from the frame: the whole system inside it with margin
    fitZoom: 0,
    userZoom: false,
    focusK: 1,
    panX: 0,
    panY: 0,
    panOX: 0,
    panOY: 0,
    t: 0,
    paused: false,
    dragging: false,
    moved: 0,
    lastX: 0,
    lastY: 0,
    pointers: new Map<number, { x: number; y: number }>(),
    pinch: 0,
    pinchMid: null as { x: number; y: number } | null,
    panDrag: false,
    hits: [] as Array<{ x: number; y: number; r: number; z: number; sel: CosmosSel; label: string }>,
    nodes: [] as NodeDef[],
    memStars: [] as MemStar[],
    frameTimes: [] as number[],
  });

  // reduced motion: start still
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setPaused(true);
      stateRef.current.paused = true;
    }
  }, []);

  useEffect(() => {
    stateRef.current.paused = paused;
  }, [paused]);

  useEffect(() => {
    stateRef.current.nodes = buildNodes(board, spend);
    stateRef.current.memStars = buildMemStars(board);
    redrawRef.current();
  }, [board, spend]);

  useEffect(() => {
    redrawRef.current();
  }, [sel]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0;
    let H = 0;
    // the right rail sits on top of the canvas: labels stay clear of it
    let rightSafe = 0;
    let bg: CanvasGradient | null = null;
    const sprites = new Map<string, HTMLCanvasElement>();
    const sprite = (color: string) => {
      let s = sprites.get(color);
      if (!s) {
        s = glowSprite(color);
        sprites.set(color, s);
      }
      return s;
    };

    const stars = (() => {
      const r = rnd(4242);
      const out: Array<{ x: number; y: number; z: number; s: number }> = [];
      for (let i = 0; i < STAR_COUNT; i++) {
        const u = r() * 2 - 1;
        const th = r() * Math.PI * 2;
        const rad = 46 + r() * 26;
        const sq = Math.sqrt(1 - u * u);
        out.push({ x: Math.cos(th) * sq * rad, y: u * rad, z: Math.sin(th) * sq * rad, s: 0.6 + r() * 1.1 });
      }
      return out;
    })();

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      W = Math.max(240, Math.round(rect.width));
      H = Math.max(240, Math.round(rect.height));
      const railEl = document.querySelector('.rail') as HTMLElement | null;
      const railRect = railEl ? railEl.getBoundingClientRect() : null;
      // only a rail standing on the right edge takes room from the drawing; on a phone it is a
      // bar along the bottom, and counting it as a sidebar squeezed every name off the canvas
      const sideRail = Boolean(railRect && railRect.width < rect.width * 0.5 && railRect.left > rect.left + rect.width * 0.5);
      rightSafe = sideRail && railRect ? Math.max(0, Math.round(rect.right - railRect.left) + 6) : 0;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      spacedRef.current = null; // a new frame size means the spacing is solved again
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.72);
      bg.addColorStop(0, 'rgba(74,42,88,0.55)');
      bg.addColorStop(0.45, 'rgba(30,17,38,0.85)');
      bg.addColorStop(1, 'rgba(10,6,12,0.98)');
      draw();
    };

    const project = (p: { x: number; y: number; z: number }, st: typeof stateRef.current, camDist = CAM_DIST / (st.zoom * st.focusK)) => {
      // camera: yaw around Y, then pitch around X
      const cy1 = Math.cos(st.yaw);
      const sy1 = Math.sin(st.yaw);
      const x1 = p.x * cy1 + p.z * sy1;
      const z1 = -p.x * sy1 + p.z * cy1;
      const cp = Math.cos(st.pitch);
      const sp = Math.sin(st.pitch);
      const y2 = p.y * cp - z1 * sp;
      const z2 = p.y * sp + z1 * cp;
      const zv = z2 + camDist;
      const f = Math.min(W, H) * (Math.min(W, H) < 560 ? 1 : 1.14);
      const s = f / Math.max(1, zv);
      return { sx: W / 2 + x1 * s + st.panX + st.panOX, sy: H / 2 + y2 * s + st.panY + st.panOY, s, zv };
    };

    let memHits: Array<{ x: number; y: number; id: string; tip: string }> = [];

    const draw = () => {
      const st = stateRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
      }

      // starfield, rotating with the scene
      for (const s0 of stars) {
        const pr = project(s0, st, STAR_CAM_DIST);
        if (pr.sx < -20 || pr.sx > W + 20 || pr.sy < -20 || pr.sy > H + 20) continue;
        const a = Math.max(0.07, Math.min(0.6, 1.32 - pr.zv / 320));
        ctx.fillStyle = `rgba(226,206,232,${a})`;
        const sz = Math.max(0.6, Math.min(1.9, s0.s * (48 / Math.max(30, pr.zv)) * 1.6));
        ctx.fillRect(pr.sx, pr.sy, sz, sz);
      }

      // الذاكرة: the memories are stars in the sky, behind every body
      memHits = [];
      for (const m of st.memStars) {
        const pr = project(m, st, STAR_CAM_DIST);
        if (pr.sx < -30 || pr.sx > W + 30 || pr.sy < -30 || pr.sy > H + 30) continue;
        const a = Math.max(0.3, Math.min(0.95, 1.25 - pr.zv / 300));
        const rr = Math.max(1.7, Math.min(3.1, 2.2 * (200 / Math.max(120, pr.zv)) * 1.3));
        const g = rr * 7;
        ctx.globalAlpha = a * 0.5;
        ctx.drawImage(sprite(MEM_TONE), pr.sx - g / 2, pr.sy - g / 2, g, g);
        ctx.globalAlpha = a;
        drawStar(ctx, pr.sx, pr.sy, rr, 0);
        memHits.push({ x: pr.sx, y: pr.sy, id: m.id, tip: m.tip });
      }

      // world positions, then one rotation of the whole system about the tilted axis
      const spinA = (st.t / SPIN_TURNS_MS) * Math.PI * 2;
      const nodes = st.nodes;
      const pos: Array<{ x: number; y: number; z: number }> = new Array(nodes.length);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.kind === 'core') {
          pos[i] = { x: 0, y: 0, z: 0 };
          continue;
        }
        const host = pos[n.host] || { x: 0, y: 0, z: 0 };
        const o = orbit(n.radius, n.tiltA, n.tiltB, n.phase0 + st.t * n.speed);
        pos[i] = { x: host.x + o.x, y: host.y + o.y, z: host.z + o.z };
      }
      for (let i = 1; i < pos.length; i++) pos[i] = spinPoint(pos[i], spinA);

      // ---- no two bodies may pile up: a minimum gap between centres, solved by sliding
      // each body further along its own ring (never off it), once per layout ----
      if (spacedRef.current !== nodes) {
        spacedRef.current = nodes;
        const planets: number[] = [];
        for (let i = 1; i < nodes.length; i++) if (nodes[i].kind === 'planet') planets.push(i);

        // ---- the default zoom: the whole system comfortably inside the frame, margin on every side ----
        if (planets.length) {
          const marginX = Math.max(26, W * 0.07);
          const marginY = Math.max(22, H * 0.07);
          const probe = { ...st, zoom: 1, focusK: 1, panX: 0, panY: 0, panOX: 0, panOY: 0 };
          const extent = (z: number) => {
            probe.zoom = z;
            let rx = 0;
            let ry = 0;
            for (const i of planets) {
              const p2 = project(pos[i], probe);
              // a body closer than this sits at (or behind) the camera: it projects
              // anywhere, so a frame that measures "inside" can look empty
              if (p2.zv < MIN_BODY_ZV) return Infinity;
              rx = Math.max(rx, Math.abs(p2.sx - W / 2));
              ry = Math.max(ry, Math.abs(p2.sy - H / 2));
            }
            return Math.max(rx / Math.max(1, W / 2 - marginX), ry / Math.max(1, H / 2 - marginY));
          };
          let lo = 0.3;
          let hi = 6;
          for (let k = 0; k < 26; k++) {
            const mid = (lo + hi) / 2;
            if (extent(mid) > 1) hi = mid;
            else lo = mid;
          }
          st.fitZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, lo));
          if (!st.userZoom) st.zoom = st.fitZoom;
        }
        const respin = (i: number) => {
          const n = nodes[i];
          const host = pos[n.host] || { x: 0, y: 0, z: 0 };
          const o = orbit(n.radius, n.tiltA, n.tiltB, n.phase0 + st.t * n.speed);
          pos[i] = spinPoint({ x: host.x + o.x, y: host.y + o.y, z: host.z + o.z }, spinA);
        };
        // a body may only slide along its own ring, and it may never slide out of the frame
        const inFrame = (p2: { sx: number; sy: number }) =>
          p2.sx > 18 && p2.sx < W - 18 - rightSafe && p2.sy > 18 && p2.sy < H - 18;
        const gapTo = (i: number) => {
          const pi = project(pos[i], st);
          let best2 = Infinity;
          for (const j of planets) {
            if (j === i) continue;
            const pj = project(pos[j], st);
            const need2 = (nodes[i].size * pi.s + nodes[j].size * pj.s) * 1.15 + 26;
            best2 = Math.min(best2, Math.hypot(pi.sx - pj.sx, pi.sy - pj.sy) - need2);
          }
          return best2;
        };
        for (let pass = 0; pass < 30; pass++) {
          let moved = false;
          for (let a = 0; a < planets.length; a++) {
            for (let b = a + 1; b < planets.length; b++) {
              const ia = planets[a];
              const ib = planets[b];
              const pa = project(pos[ia], st);
              const pb = project(pos[ib], st);
              const need = (nodes[ia].size * pa.s + nodes[ib].size * pb.s) * 1.15 + 26;
              if (Math.hypot(pa.sx - pb.sx, pa.sy - pb.sy) >= need) continue;
              const base = nodes[ib].phase0;
              let bestPhase = base;
              let bestGap = gapTo(ib);
              for (const dir of [1, -1]) {
                for (const step of [0.08, 0.18, 0.3, 0.45]) {
                  nodes[ib].phase0 = base + dir * step;
                  respin(ib);
                  if (!inFrame(project(pos[ib], st))) continue;
                  const g = gapTo(ib);
                  if (g > bestGap) {
                    bestGap = g;
                    bestPhase = nodes[ib].phase0;
                  }
                }
              }
              nodes[ib].phase0 = bestPhase;
              respin(ib);
              if (bestPhase !== base) moved = true;
            }
          }
          if (!moved) break;
        }
      }

      // ---- focus: the camera eases in on one project, its open tasks become its moons ----
      const focusId = focusRef.current;
      let focusIdx = -1;
      let moonCount = 0;
      // 21 moons cannot all carry a title on a phone; the nearest ones get the words
      let moonLabelBudget = W < 560 ? 8 : 14;
      if (focusId) focusIdx = nodes.findIndex((n) => n.kind === 'planet' && n.sel?.projectId === focusId);
      // the focus close-up is its own factor: it never overwrites the zoom he sets himself
      const kTo = focusIdx >= 0 ? 4.2 : 1;
      st.focusK += (kTo - st.focusK) * 0.06;
      if (focusIdx >= 0) {
        const fp = project(pos[focusIdx], st);
        const wantX = W / 2 + shiftRef.current - (fp.sx - st.panX - st.panOX);
        const wantY = H / 2 - (fp.sy - st.panY - st.panOY);
        st.panX += (wantX - st.panX) * 0.08;
        st.panY += (wantY - st.panY) * 0.08;
        // real open tasks of this project, on two small rings around it
        const moons: number[] = [];
        for (let i = 1; i < nodes.length; i++) {
          const n = nodes[i];
          if (n.kind === 'task' && n.sel?.projectId === focusId && n.open) moons.push(i);
        }
        moonCount = moons.length;
        const pPos = pos[focusIdx];
        moons.forEach((i, k) => {
          // moons are drawn a little larger while focused, so they read on a phone
          nodes[i].size = Math.max(nodes[i].size, 0.24);
          const ring = k % 2;
          const rad = 2.6 + ring * 1.3;
          const ang = (k / Math.max(1, moons.length)) * Math.PI * 2 + st.t * 0.00012;
          pos[i] = {
            x: pPos.x + Math.cos(ang) * rad,
            y: pPos.y + Math.sin(ang) * rad * 0.4,
            z: pPos.z + Math.sin(ang) * rad * 0.75,
          };
        });
      } else {
        st.panX += (0 - st.panX) * 0.08;
        st.panY += (0 - st.panY) * 0.08;
      }

      const hits: typeof st.hits = [];
      // heartbeat: two contractions then a rest, one cycle per beat
      const cycleMs = 60000 / bpmRef.current;
      const age = st.t % cycleMs;
      const bump = (x: number, c: number, w: number) => Math.exp(-((x - c) * (x - c)) / (2 * w * w));
      const beat = Math.min(1.15, bump(age, 0, 46) + 0.6 * bump(age, cycleMs * 0.17, 58));
      const waveSpan = cycleMs * 0.9;
      const waveR = (age / waveSpan) * 15;
      const waveFade = Math.max(0, 1 - age / waveSpan);
      const waveAt = (d: number) => Math.exp(-((d - waveR) * (d - waveR)) / (2 * 1.5 * 1.5)) * waveFade;

      const drawList: Array<{ i: number; sx: number; sy: number; r: number; zv: number; alpha: number; dist: number }> = [];
      const scr: Array<{ sx: number; sy: number; r: number; zv: number; alpha: number }> = new Array(nodes.length);
      for (let i = 0; i < nodes.length; i++) {
        const pr = project(pos[i], st);
        if (focusId && pr.zv < 8 && nodes[i].kind !== 'planet') continue;
        if (focusId && pr.zv < 4) continue;
        let alpha = Math.max(0.34, Math.min(1, 1.55 - pr.zv / 70));
        const n0 = nodes[i];
        const inFocus = !focusId || n0.kind === 'core' || (n0.sel && n0.sel.projectId === focusId);
        if (!inFocus) alpha *= 0.35;
        // while a project is focused its finished tasks leave the stage: the moons are the open ones
        if (focusId && n0.kind === 'task' && n0.sel?.projectId === focusId && !n0.open) alpha *= 0.12;
        if (nodes[i].dim !== undefined) alpha *= nodes[i].dim as number;
        const sizeK = !inFocus ? 0.9 : 1;
        const dist = Math.hypot(pos[i].x, pos[i].y, pos[i].z);
        scr[i] = { sx: pr.sx, sy: pr.sy, r: nodes[i].size * pr.s * sizeK, zv: pr.zv, alpha };
        drawList.push({ i, sx: pr.sx, sy: pr.sy, r: nodes[i].size * pr.s * sizeK, zv: pr.zv, alpha, dist });
        const n = nodes[i];
        if (n.sel) {
          hits.push({ x: pr.sx, y: pr.sy, r: Math.max(10, nodes[i].size * pr.s), z: pr.zv, sel: n.sel, label: n.tip });
        }
      }
      drawList.sort((a, b) => b.zv - a.zv);

      // the three rings, each drawn once from its own tilted plane
      for (let ring = 0; ring < RING_RADIUS.length; ring++) {
        ctx.beginPath();
        let started = false;
        for (let k = 0; k <= 84; k++) {
          const th = (k / 84) * Math.PI * 2;
          const o = orbit(RING_RADIUS[ring], RING_TILT_A[ring], RING_TILT_B[ring], th);
          const pr3 = project(spinPoint(o, spinA), st);
          if (!started) {
            ctx.moveTo(pr3.sx, pr3.sy);
            started = true;
          } else ctx.lineTo(pr3.sx, pr3.sy);
        }
        ctx.globalAlpha = 0.26;
        ctx.strokeStyle = 'rgba(228,202,236,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // ---- neuro links: core -> planet -> step -> task, each carrying a travelling pulse ----
      ctx.lineCap = 'round';
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        const a = scr[n.host];
        const b2 = scr[i];
        if (!a || !b2) continue;
        const depth = Math.min(a.alpha, b2.alpha);
        const tone = n.kind === 'planet' ? '220,174,149' : n.kind === 'step' ? '201,164,220' : '226,196,210';
        const base = n.kind === 'planet' ? 0.26 : n.kind === 'step' ? 0.2 : 0.13;
        ctx.globalAlpha = depth * base;
        ctx.strokeStyle = `rgb(${tone})`;
        ctx.lineWidth = n.kind === 'planet' ? 1 : 0.8;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b2.sx, b2.sy);
        ctx.stroke();

        // the travelling pulse of light, parent to child
        const span = n.kind === 'planet' ? 3400 : n.kind === 'step' ? 2600 : 2000;
        const f = ((st.t + i * 733) % span) / span;
        const px = a.sx + (b2.sx - a.sx) * f;
        const py = a.sy + (b2.sy - a.sy) * f;
        const pr2 = Math.max(1.1, Math.min(2.6, b2.r * 0.28));
        ctx.globalAlpha = depth * (0.35 + 0.45 * Math.sin(Math.PI * f));
        ctx.fillStyle = `rgba(${tone},0.95)`;
        ctx.beginPath();
        ctx.arc(px, py, pr2, 0, Math.PI * 2);
        ctx.fill();
      }

      // ---- discharges: a brighter streak that runs a whole path, like a nerve firing ----
      const fx = fxRef.current;
      const busy = actRef.current;
      const everyMs = Math.max(1300, 5200 - busy * 240);
      if (st.t > fx.next && fx.list.length < 3) {
        const taskIdx: number[] = [];
        for (let i = 1; i < nodes.length; i++) if (nodes[i].kind === 'task') taskIdx.push(i);
        if (taskIdx.length) {
          const pickIdx = taskIdx[Math.floor((st.t * 7.13) % taskIdx.length)];
          const path: number[] = [pickIdx];
          let h = nodes[pickIdx].host;
          while (h > 0) {
            path.push(h);
            h = nodes[h].host;
          }
          path.push(0);
          path.reverse();
          fx.list.push({ path, start: st.t });
        }
        fx.next = st.t + everyMs;
      }
      fx.list = fx.list.filter((d) => st.t - d.start < 1100);
      for (const d of fx.list) {
        const pts = d.path.map((idx) => scr[idx]).filter(Boolean);
        if (pts.length < 2) continue;
        const segLen: number[] = [];
        let total = 0;
        for (let i = 1; i < pts.length; i++) {
          const L = Math.hypot(pts[i].sx - pts[i - 1].sx, pts[i].sy - pts[i - 1].sy);
          segLen.push(L);
          total += L;
        }
        const prog = Math.min(1, (st.t - d.start) / 900);
        const head = prog * total;
        const tail = Math.max(0, head - total * 0.45);
        const pointAt = (dist: number) => {
          let acc = 0;
          for (let i = 0; i < segLen.length; i++) {
            if (acc + segLen[i] >= dist || i === segLen.length - 1) {
              const t2 = segLen[i] ? Math.min(1, (dist - acc) / segLen[i]) : 0;
              return { x: pts[i].sx + (pts[i + 1].sx - pts[i].sx) * t2, y: pts[i].sy + (pts[i + 1].sy - pts[i].sy) * t2 };
            }
            acc += segLen[i];
          }
          return { x: pts[pts.length - 1].sx, y: pts[pts.length - 1].sy };
        };
        const p0 = pointAt(tail);
        const p1 = pointAt(head);
        const grad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
        grad.addColorStop(0, 'rgba(255,214,196,0)');
        grad.addColorStop(1, 'rgba(255,236,222,0.95)');
        ctx.globalAlpha = 0.9 * (1 - prog * 0.35);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.globalAlpha = 0.8;
        ctx.drawImage(sprite('#fff1e6'), p1.x - 14, p1.y - 14, 28, 28);
        ctx.globalAlpha = 0.35 * (1 - prog);
        ctx.strokeStyle = 'rgba(255,226,210,0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        pts.forEach((pt, i) => (i ? ctx.lineTo(pt.sx, pt.sy) : ctx.moveTo(pt.sx, pt.sy)));
        ctx.stroke();
      }

      const labels: Array<{ ni: number; text: string; core: boolean; x: number; y: number; fs: number; alpha: number; zv: number; sub?: string }> = [];
      const discs: Array<{ i: number; x: number; y: number; r: number }> = [];
      let coreSX = 0;
      let coreSY = 0;
      let coreR = 0;
      let atomR = 0;
      for (const d of drawList) {
        const n = nodes[d.i];
        const cur = selRef.current;
        const isSel = Boolean(
          cur && n.sel && cur.projectId === n.sel.projectId && (cur.taskId || '') === (n.sel.taskId || '') && (cur.stepId || '') === (n.sel.stepId || ''),
        );
        // the beat travels outward as a faint shimmer through the system
        const shimmer = n.kind === 'core' ? 0 : waveAt(d.dist) * (n.kind === 'planet' ? 0.9 : n.kind === 'step' ? 0.55 : 0.3);
        if (n.kind === 'core') {
          // the core glows violet but stays small: the rings and moons around it must stay readable
          const glowR = d.r * (2.5 + beat * 0.7);
          ctx.globalAlpha = 0.34 + beat * 0.2;
          ctx.drawImage(sprite(ATOM_VIOLET), d.sx - glowR / 2, d.sy - glowR / 2, glowR, glowR);
          const haloR = d.r * (3.6 + beat * 1.6);
          ctx.globalAlpha = 0.1 + beat * 0.14;
          ctx.drawImage(sprite(ATOM_VIOLET), d.sx - haloR / 2, d.sy - haloR / 2, haloR, haloR);
        } else {
          const glowR = d.r * (n.kind === 'planet' ? 4.2 : 5) * (1 + shimmer * 0.4);
          const dustDim = n.kind === 'planet' ? 1 - 0.5 * (n.dust || 0) : 1;
          ctx.globalAlpha = n.kind === 'file' ? 0.14 : Math.min(0.8, 0.42 * d.alpha + shimmer * 0.3) * dustDim;
          ctx.drawImage(sprite(n.tone), d.sx - glowR / 2, d.sy - glowR / 2, glowR, glowR);
        }

        // body
        const bodyR = Math.max(n.kind === 'task' ? 1.1 : 1.6, d.r) * (n.kind === 'core' ? 1 + beat * 0.14 : 1 + shimmer * 0.12);
        if (n.kind === 'core') {
          // the heart is a star that radiates light, not a circle
          ctx.globalAlpha = Math.min(1, d.alpha + 0.25);
          drawStar(ctx, d.sx, d.sy, bodyR, beat);
        } else if (n.kind === 'file') {
          // a file is not a world: a small diamond of paper, no disc, no highlight
          const rgb = rgbOf(n.tone);
          const rr = Math.max(1.5, bodyR * 1.25);
          ctx.save();
          ctx.translate(d.sx, d.sy);
          ctx.rotate(Math.PI / 4);
          ctx.globalAlpha = Math.min(1, d.alpha + 0.35);
          ctx.beginPath();
          ctx.rect(-rr, -rr, rr * 2, rr * 2);
          ctx.fillStyle = `rgba(${rgb},0.32)`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${rgb},0.95)`;
          ctx.lineWidth = Math.max(0.6, rr * 0.28);
          ctx.stroke();
          ctx.restore();
        } else {
          // a bead of coloured glass, not a painted disc: a see-through body so the
          // rings and stars behind it stay visible, a thin bright rim, one highlight
          const rgb = rgbOf(n.tone);
          const dim = 1 - 0.45 * (n.dust || 0);
          ctx.beginPath();
          ctx.arc(d.sx, d.sy, bodyR, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb},0.4)`;
          ctx.globalAlpha = Math.min(1, d.alpha + 0.2) * dim;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(d.sx, d.sy, Math.max(0.6, bodyR * 0.97), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${rgb},0.95)`;
          ctx.lineWidth = Math.max(0.6, bodyR * 0.13);
          ctx.stroke();
          if (bodyR > 3.4) {
            ctx.beginPath();
            ctx.arc(d.sx - bodyR * 0.3, d.sy - bodyR * 0.32, bodyR * 0.3, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,248,242,0.42)';
            ctx.fill();
          }
          if (n.warnRing) {
            // the same flat gold, drawn as a ring: the body is at or past its cap
            ctx.beginPath();
            ctx.arc(d.sx, d.sy, bodyR * 1.42, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb},0.8)`;
            ctx.lineWidth = Math.max(0.8, bodyR * 0.07);
            ctx.globalAlpha = Math.min(1, 0.75 * d.alpha + 0.2);
            ctx.stroke();
          }
        }

        if (isSel) {
          ctx.beginPath();
          ctx.arc(d.sx, d.sy, bodyR + 6, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(247,220,200,0.9)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        if (n.kind === 'planet' && (n.dust || 0) > 0) {
          // dust reads as specks caught around the body, not as damage: no colour shift,
          // no marks on the planet itself, only a ring of slow grit and a softer glow
          const dd = n.dust || 0;
          const count = Math.round(10 + 26 * dd);
          const seed = rnd(d.i * 7919 + 11);
          const drgb = rgbOf(DUST_TONE);
          for (let k = 0; k < count; k++) {
            const a2 = seed() * Math.PI * 2;
            const rr = bodyR * (1.25 + seed() * 1.35);
            const px = d.sx + Math.cos(a2) * rr;
            const py = d.sy + Math.sin(a2) * rr * 0.82;
            const sz = 0.6 + seed() * 1.1;
            ctx.globalAlpha = Math.min(0.85, (0.16 + 0.5 * dd) * d.alpha * (0.55 + seed() * 0.45));
            ctx.fillStyle = `rgba(${drgb},1)`;
            ctx.beginPath();
            ctx.arc(px, py, sz, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }

        discs.push({ i: d.i, x: d.sx, y: d.sy, r: bodyR + 3 });
        if (n.kind === 'core') {
          coreSX = d.sx;
          coreSY = d.sy;
          coreR = bodyR;
          atomR = d.r * (W < 560 ? 5.4 : 3.2); // the star's reach: labels stay clear of its rays
        }
        if (focusId && n.kind === 'task' && n.sel?.projectId === focusId && n.open && moonLabelBudget > 0) {
          moonLabelBudget--;
          labels.push({
            ni: d.i,
            text: n.label,
            core: false,
            x: d.sx,
            y: d.sy + bodyR + 5,
            fs: 9.5,
            alpha: Math.min(1, d.alpha + 0.3),
            zv: d.zv,
          });
        }
        const labelWanted = !focusId;
        if ((n.kind === 'planet' || n.kind === 'core') && labelWanted) {
          labels.push({
            ni: d.i,
            text: n.label,
            core: n.kind === 'core',
            x: d.sx,
            y: d.sy + (n.kind === 'core' ? d.r * 5.4 + (W < 560 ? 26 : 10) : bodyR + 6),
            fs: n.kind === 'core' ? (W < 560 ? 11 : 12.5) : Math.max(9.5, Math.min(12.5, 8 + d.r * 0.22)),
            alpha: Math.min(1, d.alpha + 0.25),
            zv: d.zv,
            sub: n.kind === 'core' ? `${counts.projects} · ${counts.steps} · ${counts.tasks}` : undefined,
          });
        }
      }
      // labels last, nearest first, and never on top of each other
      if (!labelsRef.current) {
        ctx.globalAlpha = 1;
        st.hits = hits;
        return;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
      labels.sort((a, b) => (a.core ? -1 : b.core ? 1 : a.zv - b.zv));
      for (const L2 of labels) {
        const text = L2.text;
        const maxW = L2.core ? W : Math.max(120, Math.min(W * 0.46, 240));
        let fs = L2.fs;
        ctx.font = `${L2.core ? 600 : 500} ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        let w = ctx.measureText(text).width;
        while (w > maxW && fs > 7.5) {
          fs -= 0.5;
          ctx.font = `${L2.core ? 600 : 500} ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
          w = ctx.measureText(text).width;
        }
        const h = fs + 10 + (L2.sub ? 13 : 0);
        const RIGHT = W - 4 - rightSafe;
        let lx = Math.max(w / 2 + 6, Math.min(RIGHT - w / 2, L2.x));
        let ly = L2.y;
        // keep every project label off the atom: sideways when there is room,
        // otherwise above or below it. A project name never sits on the heart's rings.
        if (!L2.core && coreR > 0) {
          const ax = lx - coreSX;
          const ay = ly + h / 2 - coreSY;
          const need = atomR + Math.max(w, h) * 0.5 + 6;
          if (Math.hypot(ax, ay) < need) {
            const sideways = coreSX + (ax >= 0 ? 1 : -1) * (need + w / 2);
            if (Math.abs(ax) > Math.abs(ay) * 0.5 && sideways - w / 2 >= 6 && sideways + w / 2 <= W - 6) {
              lx = sideways;
            } else {
              const below = coreSY + atomR + h + 12 - h / 2;
              const above = coreSY - atomR - 12 - h / 2;
              ly = below + h < H - 6 || above < 6 ? below : above;
            }
            lx = Math.max(w / 2 + 6, Math.min(RIGHT - w / 2, lx));
            ly = Math.max(6, Math.min(H - h - 6, ly));
          }
        }
        // a label whose bead is off the panel has nothing to point at: drop it whole
        if (!L2.core && (L2.x < 8 || L2.x > W - 8 - rightSafe || L2.y < 8 || L2.y > H - 8)) continue;
        // a wider ladder of slots: below, above, then further out, so a name is pushed
        // clear of other bodies instead of landing on them or being dropped
        const offsets = [0];
        for (let row = 1; row <= 4; row++) {
          offsets.push(row * (h + 6), -(row * h + row * 8));
        }
        let box: { x: number; y: number; w: number; h: number } | null = null;
        for (const dy of offsets) {
          const cand = { x: lx - w / 2 - 5, y: ly + dy - 3, w: w + 10, h };
          // never a half-cut plate: the whole box has to fit inside the panel
          if (cand.x < 4 || cand.x + cand.w > RIGHT) continue;
          if (cand.y < 4 || cand.y + cand.h > H - 4) continue;
          const clashLabel = placed.some((p2) => cand.x < p2.x + p2.w && cand.x + cand.w > p2.x && cand.y < p2.y + p2.h && cand.y + cand.h > p2.y);
          if (clashLabel) continue;
          const clashNode = discs.some(
            (dd) => dd.i !== L2.ni && cand.x < dd.x + dd.r && cand.x + cand.w > dd.x - dd.r && cand.y < dd.y + dd.r && cand.y + cand.h > dd.y - dd.r,
          );
          if (clashNode) continue;
          box = cand;
          break;
        }
        if (!box) {
          if (!L2.core) continue;
          const bx = Math.max(4, Math.min(W - 4 - rightSafe - (w + 10), lx - w / 2 - 5));
          const by = Math.max(4, Math.min(H - 4 - h, ly - 3));
          box = { x: bx, y: by, w: w + 10, h };
          lx = bx + 5 + w / 2;
        }
        placed.push(box);
        ctx.globalAlpha = L2.alpha;
        ctx.fillStyle = 'rgba(10,6,12,0.74)';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.fillStyle = L2.core ? 'rgba(255,241,233,0.97)' : 'rgba(240,228,238,0.95)';
        ctx.fillText(text, lx, box.y + 2);
        if (L2.sub) {
          ctx.font = '500 10px system-ui, -apple-system, "Segoe UI", sans-serif';
          ctx.fillStyle = 'rgba(222,202,230,0.9)';
          ctx.fillText(L2.sub, lx, box.y + 2 + fs + 3);
        }
      }
      ctx.globalAlpha = 1;
      st.hits = hits;
      // a stable read of what is clickable right now, for deterministic checks
      (canvas as any).__hits = hits;
      (canvas as any).__moons = moonCount;
      (canvas as any).__memStars = memHits.length;
      (canvas as any).__memHitList = memHits.map((m) => ({ x: m.x, y: m.y, id: m.id }));
      (canvas as any).__fileMoons = nodes.filter((n) => n.kind === 'file').length;
      (canvas as any).__dust = nodes
        .filter((n) => n.kind === 'planet' && (n.dust || 0) > 0)
        .map((n) => ({ label: n.label, dust: Math.round((n.dust || 0) * 100) / 100 }));
      (canvas as any).__zoom = st.zoom * st.focusK;
    };

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const st = stateRef.current;
      const dt = Math.min(64, now - last);
      last = now;
      if (!st.paused) {
        st.t += dt;
        draw();
      }
      st.frameTimes.push(now);
      while (st.frameTimes.length > 1 && now - st.frameTimes[0] > 1000) st.frameTimes.shift();
      if (st.frameTimes.length > 1) {
        const f = Math.round(((st.frameTimes.length - 1) * 1000) / (now - st.frameTimes[0]));
        if (f !== fps) setFps(f);
      }
      raf = requestAnimationFrame(loop);
    };

    redrawRef.current = draw;
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    raf = requestAnimationFrame(loop);

    // ---- interaction ----
    const pickMemory = (x: number, y: number) => {
      let best: { x: number; y: number; id: string; tip: string } | null = null;
      let bd = 15;
      for (const m of memHits) {
        const d = Math.hypot(m.x - x, m.y - y);
        if (d < bd) {
          bd = d;
          best = m;
        }
      }
      return best;
    };

    const pick = (x: number, y: number) => {
      const st = stateRef.current;
      let best: (typeof st.hits)[number] | null = null;
      // a file moon is drawn on top of what it crosses, so a click on it opens the file
      let nearFile: (typeof st.hits)[number] | null = null;
      let nearD = 13;
      for (const h of st.hits) {
        if (!h.sel?.fileId) continue;
        const d = Math.hypot(h.x - x, h.y - y);
        if (d <= nearD) {
          nearD = d;
          nearFile = h;
        }
      }
      if (nearFile) return nearFile;
      // aiming at a project bead means the project, even when a task sits close by
      for (const h of st.hits) {
        if (h.sel?.taskId || h.sel?.stepId) continue;
        const d = Math.hypot(h.x - x, h.y - y);
        // a finger is not a mouse: give a project bead a generous tap target
        if (d <= Math.max(22, h.r + 10)) return h;
      }
      for (const h of st.hits) {
        const d = Math.hypot(h.x - x, h.y - y);
        if (d > Math.max(16, h.r * 1.9)) continue;
        if (!best || h.z < best.z) best = h;
      }
      return best;
    };

    const onDown = (e: PointerEvent) => {
      const st = stateRef.current;
      st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      st.dragging = true;
      st.moved = 0;
      st.panDrag = e.button === 2 || e.button === 1;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      if (st.pointers.size === 2) {
        const [a, b2] = [...st.pointers.values()];
        st.pinch = Math.hypot(a.x - b2.x, a.y - b2.y);
        st.pinchMid = { x: (a.x + b2.x) / 2, y: (a.y + b2.y) / 2 };
      }
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    };

    const onMove = (e: PointerEvent) => {
      const st = stateRef.current;
      const rect = canvas.getBoundingClientRect();
      if (st.pointers.has(e.pointerId)) st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (st.pointers.size === 2) {
        const [a, b2] = [...st.pointers.values()];
        const d = Math.hypot(a.x - b2.x, a.y - b2.y);
        const mid = { x: (a.x + b2.x) / 2, y: (a.y + b2.y) / 2 };
        if (st.pinchMid) {
          // two fingers drag pans the view
          st.panOX += mid.x - st.pinchMid.x;
          st.panOY += mid.y - st.pinchMid.y;
          st.moved += Math.abs(mid.x - st.pinchMid.x) + Math.abs(mid.y - st.pinchMid.y);
        }
        st.pinchMid = mid;
        if (st.pinch > 0) {
          st.userZoom = true;
          st.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, st.zoom * (d / st.pinch)));
          st.pinch = d;
        }
        draw();
        return;
      }
      if (st.dragging) {
        const dx = e.clientX - st.lastX;
        const dy = e.clientY - st.lastY;
        st.moved += Math.abs(dx) + Math.abs(dy);
        if (st.panDrag) {
          // right button (or middle) pans, focused or not
          st.panOX += dx;
          st.panOY += dy;
          st.lastX = e.clientX;
          st.lastY = e.clientY;
          draw();
          setTooltip(null);
          return;
        }
        // one finger, or the left button: a full 360 orbit, the same with or without focus
        st.yaw += dx * 0.006;
        st.pitch = Math.max(-1.25, Math.min(1.25, st.pitch + dy * 0.005));
        st.lastX = e.clientX;
        st.lastY = e.clientY;
        draw();
        setTooltip(null);
        return;
      }
      const h = pick(e.clientX - rect.left, e.clientY - rect.top);
      if (h) setTooltip({ x: e.clientX - rect.left, y: e.clientY - rect.top, text: h.label });
      else {
        const m = pickMemory(e.clientX - rect.left, e.clientY - rect.top);
        if (m) setTooltip({ x: e.clientX - rect.left, y: e.clientY - rect.top, text: m.tip });
        else setTooltip(null);
      }
    };

    const onUp = (e: PointerEvent) => {
      const st = stateRef.current;
      st.pointers.delete(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const wasDrag = st.moved > 6;
      st.dragging = st.pointers.size > 0;
      if (st.pointers.size < 2) { st.pinch = 0; st.pinchMid = null; }
      if (wasDrag) return;
      const h = pick(e.clientX - rect.left, e.clientY - rect.top);
      if (!h) {
        const m = pickMemory(e.clientX - rect.left, e.clientY - rect.top);
        if (m) {
          memPickRef.current?.(m.id);
          return;
        }
        if (focusRef.current) {
          const st2 = stateRef.current;
          st2.panOX = 0;
          st2.panOY = 0;
          setFocus(null);
        }
        return;
      }
      const s = h.sel;
      if (!s) return;
      if (s.fileId) {
        pickRef.current(s);
        return;
      }
      if (s.taskId || s.stepId) {
        // a moon opens its task inside the project card
        pickRef.current(s);
        return;
      }
      if (s.projectId === EXPENSES_SEL_ID) {
        // المصاريف focuses like a project and opens its own panel
        pickRef.current(s);
      }
      setFocus(s.projectId);
      draw();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = stateRef.current;
      st.userZoom = true;
      st.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, st.zoom * Math.exp(-e.deltaY * 0.0012)));
      draw();
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    const onMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('contextmenu', onMenu);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onMenu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusName = focus ? val(board.projects.find((p) => p.id === focus)?.name) : '';
  const openTasksOfFocus = focus
    ? (board.projects.find((p) => p.id === focus)?.steps || []).reduce(
        (acc, s) => acc + s.tasks.filter((t) => val(t.status) !== 'done').length,
        0,
      )
    : 0;
  const counts = {
    projects: board.projects.length,
    steps: board.projects.reduce((a, p) => a + p.steps.length, 0),
    tasks: board.projects.reduce((a, p) => a + p.steps.reduce((b, s) => b + s.tasks.length, 0), 0),
  };

  return (
    <div className="cosmos3d">
      <div className="cosmos3d-stage" ref={wrapRef}>
        <canvas ref={canvasRef} data-stars={STAR_COUNT} data-bpm={Math.round(bpmRef.current * 10) / 10} data-atom="3 tilted project rings, star heart" data-ring-turn="300s"  className="cosmos3d-canvas" aria-label={`كوزموس ثلاثي الأبعاد: ${counts.projects} مشروع، ${counts.steps} خطوة، ${counts.tasks} تاسك`} />
        {focus && focusName && (
          <div className="cosmos3d-focus-name" title={focusName}>{focusName}</div>
        )}
        {focus && (
          <div className="cosmos3d-focus">
            <span className="mono" data-moons={openTasksOfFocus}>{counts.projects} · {counts.steps} · {counts.tasks}</span>
            <button className="btn-sm primary" onClick={() => setFocus(null)}>رجوع</button>
          </div>
        )}
        {focus && openTasksOfFocus === 0 && (
          <div className="cosmos3d-focus-note">المشروع ده مفيش فيه تاسكات مفتوحة، فمفيش أقمار حواليه.</div>
        )}
        <div className="cosmos3d-controls">
          <button className="btn-sm" onClick={() => setPaused((v) => !v)}>{paused ? 'شغّل الحركة' : 'وقّف الحركة'}</button>
          <button
            className="btn-sm"
            onClick={() => {
              const st = stateRef.current;
              st.yaw = 0.35;
              st.pitch = 0.42;
              st.zoom = st.fitZoom || restZoom();
              st.userZoom = false;
              st.panOX = 0;
              st.panOY = 0;
              const c = canvasRef.current;
              if (c) c.dispatchEvent(new PointerEvent('pointermove', { clientX: -9999, clientY: -9999 }));
            }}
          >
            ضبط العرض
          </button>
        </div>
        {tooltip && (
          <div className="cosmos3d-tip" style={{ left: tooltip.x + 12, top: tooltip.y + 10 }}>{tooltip.text}</div>
        )}
        <div className="cosmos3d-fps mono" aria-hidden="true">{paused ? 'متوقف' : `${fps} fps`}</div>
      </div>
      <p className="hint cosmos-hint">
        {counts.projects} مشروع · {counts.steps} خطوة · {counts.tasks} تاسك، كلهم من اللوحة نفسها. النبض{' '}
        <b className="mono">{activity.bpm}</b> في الدقيقة، محسوب من الشغل الحقيقي: {activity.moving} تاسك شغال +{' '}
        {activity.recent} حاجة اتغيّرت في آخر 6 ساعات. إصبع واحد أو سحب بالماوس = لفّة كاملة 360°، إصبعين أو الزر اليمين = تحريك، عجلة الماوس أو إصبعين للتقريب. اضغط على مشروع
        تقرب منه وتشوف تاسكاته المفتوحة حواليه، واضغط على تاسك يفتح كارت المشروع عليه، وزر رجوع يرجّعك.
      </p>
    </div>
  );
}

