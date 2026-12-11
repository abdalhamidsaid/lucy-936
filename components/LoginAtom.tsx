'use client';

import { useEffect, useRef } from 'react';

/**
 * The login heart: seven tilted orbits crossing each other around one centre,
 * three moons on every orbit (21 in all), and the same cardiac beat as the
 * cosmos core. Client-side only, no data, no server work.
 *
 * Two colours, both flat: gold for the moons and the orbit lines, violet for the
 * pulse and the halo. The centre itself is white light, and the violet arrives
 * with the beat. No tints between the two, no gradients of shade.
 *
 * Speed is one ratio, 9:3:6, spread over three tiers so the movement reads as
 * layers and not as one uniform spin. The seven orbits alternate 9, 6, 3 going
 * outward, so no two neighbours share a tier. A tier of 9 turns in a third of
 * the time a tier of 3 does (9:6:3 = 3:2:1 in speed).
 */
export const ORBIT_TIERS = [9, 6, 3, 9, 6, 3, 9] as const;
const TIER_PERIOD = 72; // seconds; a full turn takes 72 / tier → 8s, 12s, 24s
export const TIER_TURNS = ORBIT_TIERS.map((tier) => TIER_PERIOD / tier);
const MOONS_PER_ORBIT = 3;
const ATOM_TURN = 180; // the whole atom turns once every 3 minutes
const LOGIN_BPM = 93.6; // the same resting rate as the board's heart; no board state exists before sign-in

const RADII = [0.3, 0.41, 0.52, 0.63, 0.74, 0.85, 0.97]; // fraction of the half-size
const SQUASH = [0.46, 0.4, 0.52, 0.38, 0.48, 0.42, 0.5]; // minor / major axis
const TILTS = [0.42, -0.68, 0.18, 0.95, -0.35, 0.62, -0.98]; // radians
const PHASES = [0.4, 2.1, 4.4, 1.2, 3.3, 5.5, 0.9];

/** Exactly 936 particles, the same field the board's cosmos draws. */
const STAR_COUNT = 936;

/* the atom's two colours, flat. They are ink, not constants: on the light theme
   the same drawing is painted in deep gold and violet on the day sky. */
let GOLD = '#f0cf9a';
let VIOLET = '#8f6fd0';
let WHITE = '#ffffff';
let VIOLET_RGB = '143, 111, 208';
let ORBIT_LINE = 'rgba(240, 207, 154, 0.24)'; // flat gold, thinned by alpha only

/** light: the canvas is not inverted here, so the ink is drawn dark instead */
export function setInkTheme(light: boolean) {
  if (light) {
    GOLD = '#a9741f';
    VIOLET = '#6f4a9e';
    WHITE = '#b07d26';
    VIOLET_RGB = '111, 74, 158';
    ORBIT_LINE = 'rgba(126, 88, 34, 0.34)';
  } else {
    GOLD = '#f0cf9a';
    VIOLET = '#8f6fd0';
    WHITE = '#ffffff';
    VIOLET_RGB = '143, 111, 208';
    ORBIT_LINE = 'rgba(240, 207, 154, 0.24)';
  }
}

/** One tapered ray: bright at the heart, gone at the tip. */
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
  const long = r * (4.6 + beat * 1.6);
  const short = r * (2.1 + beat * 0.7);
  const w = Math.max(0.8, r * (0.3 + beat * 0.08));
  for (let i = 0; i < 4; i++) starRay(ctx, x, y, (i * Math.PI) / 2 + 0.0001, long, w, 0.95);
  for (let i = 0; i < 4; i++) starRay(ctx, x, y, Math.PI / 4 + (i * Math.PI) / 2, short, w * 0.65, 0.55);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.8, r * (0.82 + beat * 0.12)), 0, Math.PI * 2);
  ctx.fillStyle = WHITE;
  ctx.fill();
}

function glowSprite(color: string, size = 64) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, color);
  grd.addColorStop(0.4, color.replace(/[\d.]+\)$/, '0.34)'));
  grd.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

export default function LoginAtom() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const syncCenter = () => setInkTheme(document.documentElement.getAttribute('data-theme') === 'light');
    syncCenter();
    const mo = new MutationObserver(syncCenter);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let W = 0;
    let H = 0;
    let dpr = 1;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    const goldSprite = glowSprite('rgba(240, 207, 154, 0.9)');
    const whiteSprite = glowSprite('rgba(255, 255, 255, 0.9)');
    const stars = (() => {
      let seed = 4242;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      const out: Array<{ x: number; y: number; r: number; a: number }> = [];
      for (let i = 0; i < STAR_COUNT; i++) {
        const ang = rnd() * Math.PI * 2;
        const rad = Math.sqrt(rnd());
        out.push({ x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, r: 0.35 + rnd() * 0.75, a: 0.18 + rnd() * 0.5 });
      }
      return out;
    })();

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      W = Math.max(240, Math.round(rect.width));
      H = Math.max(240, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    };

    const draw = () => {
      const cx = W / 2;
      const cy = H / 2;
      const unit = Math.min(W, H) / 2;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 936 particles behind everything, the same field as the board
      const field = Math.max(W, H) * 0.62;
      for (const st of stars) {
        ctx.globalAlpha = st.a;
        ctx.beginPath();
        ctx.arc(cx + st.x * field, cy + st.y * field, st.r, 0, Math.PI * 2);
        ctx.fillStyle = '#f0dcc0';
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // the whole body turns slowly around the same centre
      const atom = (t / ATOM_TURN) * Math.PI * 2;

      // heartbeat: two quick contractions then a rest, one cycle per beat
      const cycleMs = 60000 / LOGIN_BPM;
      const age = (t * 1000) % cycleMs;
      const bump = (x: number, c: number, w: number) => Math.exp(-((x - c) * (x - c)) / (2 * w * w));
      const beat = Math.min(1.15, bump(age, 0, 46) + 0.6 * bump(age, cycleMs * 0.17, 58));

      // orbits first, so moons sit on top of their lines: flat gold, one weight
      for (let i = 0; i < RADII.length; i++) {
        const a = RADII[i] * unit;
        const b = a * SQUASH[i];
        const tilt = TILTS[i] + atom * 0.6;
        const ct = Math.cos(tilt);
        const st = Math.sin(tilt);
        ctx.beginPath();
        for (let k = 0; k <= 96; k++) {
          const th = (k / 96) * Math.PI * 2;
          const x = a * Math.cos(th);
          const y = b * Math.sin(th);
          const px = cx + x * ct - y * st;
          const py = cy + x * st + y * ct;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = ORBIT_LINE;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // moons: three on every orbit, each riding its own orbit, flat gold
      for (let i = 0; i < RADII.length; i++) {
        const a = RADII[i] * unit;
        const b = a * SQUASH[i];
        const tilt = TILTS[i] + atom * 0.6;
        const ct = Math.cos(tilt);
        const st = Math.sin(tilt);
        const period = TIER_PERIOD / ORBIT_TIERS[i];
        const omega = (Math.PI * 2) / period;
        for (let m = 0; m < MOONS_PER_ORBIT; m++) {
          const th = PHASES[i] + (m / MOONS_PER_ORBIT) * Math.PI * 2 + t * omega;
          const x = a * Math.cos(th);
          const y = b * Math.sin(th);
          const px = cx + x * ct - y * st;
          const py = cy + x * st + y * ct;
          // lower half of the ellipse reads as nearer: bigger and brighter
          const depth = (Math.sin(th) + 1) / 2;
          const r = 2.2 + depth * 2.4;
          ctx.globalAlpha = 0.45 + depth * 0.55;
          ctx.drawImage(goldSprite, px - r * 4, py - r * 4, r * 8, r * 8);
          ctx.globalAlpha = 0.55 + depth * 0.45;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = GOLD;
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // the heart: white light in the middle, violet arriving with the beat
      // a small hot point, not a ball: 60% of the old disc, with the halo and the
      // pulse rings reaching further out so the pulse still leaves it
      const coreR = Math.max(9, unit * 0.045) * (1 + beat * 0.16);
      const haloR = coreR * (9 + beat * 4.4);
      const halo = ctx.createRadialGradient(cx, cy, coreR * 0.4, cx, cy, haloR);
      halo.addColorStop(0, `rgba(${VIOLET_RGB}, ${0.44 + beat * 0.34})`);
      halo.addColorStop(0.45, `rgba(${VIOLET_RGB}, ${0.17 + beat * 0.15})`);
      halo.addColorStop(1, `rgba(${VIOLET_RGB}, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      // two violet rings leave the centre on every beat
      for (const offset of [0, cycleMs * 0.17]) {
        const since = age >= offset ? age - offset : age + cycleMs - offset;
        const k = Math.min(1, since / 780);
        if (k >= 1) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * (1.15 + k * 5.6), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${VIOLET_RGB}, ${(1 - k) * 0.45})`;
        ctx.lineWidth = 0.4 + 1.4 * (1 - k);
        ctx.stroke();
      }

      // the heart itself: a star that radiates light, not a disc
      const glowR = coreR * 3.4;
      ctx.globalAlpha = 0.5 + beat * 0.3;
      ctx.drawImage(whiteSprite, cx - glowR, cy - glowR, glowR * 2, glowR * 2);
      ctx.globalAlpha = 1;
      drawStar(ctx, cx, cy, coreR, beat);

      canvas.dataset.orbits = String(RADII.length);
      canvas.dataset.moons = String(RADII.length * MOONS_PER_ORBIT);
      canvas.dataset.tiers = ORBIT_TIERS.join(',');
      canvas.dataset.tierSeconds = TIER_TURNS.join(',');
      canvas.dataset.core = 'star';
      canvas.dataset.gold = GOLD;
      canvas.dataset.violet = VIOLET;
      canvas.dataset.motion = reduce.matches ? 'static' : 'running';
      canvas.dataset.bpm = String(LOGIN_BPM);
      canvas.dataset.stars = String(STAR_COUNT);
    };

    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      t += dt / 1000;
      draw();
      raf = requestAnimationFrame(loop);
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      draw();
    });
    ro.observe(wrap);

    if (reduce.matches) {
      t = 6; // one still frame, partway through the motion
      draw();
    } else {
      raf = requestAnimationFrame(loop);
    }

    const onPref = () => {
      cancelAnimationFrame(raf);
      if (reduce.matches) {
        t = 6;
        draw();
      } else {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    reduce.addEventListener('change', onPref);

    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
      ro.disconnect();
      reduce.removeEventListener('change', onPref);
    };
  }, []);

  return (
    <div className="login-atom" ref={wrapRef} aria-hidden="true">
      <canvas ref={canvasRef} className="login-atom-canvas" />
    </div>
  );
}

