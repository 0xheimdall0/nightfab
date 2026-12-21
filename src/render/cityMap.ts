/**
 * The district map: a dark isometric city with one tower per factory, linked by
 * the energy line. Finished towers are lit, the next job is outlined in yellow,
 * the rest are dark silhouettes. Deterministic: the same seed draws the same city.
 */

import type { CityStyle } from '../districts';
import { palette } from './palette';

export type TowerState = 'done' | 'next' | 'open' | 'locked';

export interface TowerView {
  state: TowerState;
  /** 0..3 goals reached: taller, brighter towers. */
  goals: number;
}

export interface CityOptions {
  time: number;
  reducedMotion: boolean;
  style: CityStyle;
  /** Every factory of the district is finished: the whole district is lit. */
  districtLit: boolean;
  /** Small secrets (Dock 9 only). */
  morse: boolean;
  /** Blinked in binary by the first tower's roof light, if set. */
  binary: number | null;
  /** Workshop decorations: spot index -> item id. */
  decor?: Map<number, string>;
  /** Spots to offer while placing a decoration (drawn as yellow diamonds). */
  freeSpots?: number[];
}

/** Decoration spots: one in front of each tower, on the street below it. */
export function decorSpots(map: MapLayout): { x: number; y: number }[] {
  const cx = map.width / 2;
  return map.towers.map((t) => {
    const q = toLattice(t.x, t.y, cx);
    return t.x < cx ? lattice(q.i + 2, q.j + 1, cx) : lattice(q.i + 1, q.j + 2, cx);
  });
}

/** Draws a decoration standing on the ground point (x, y). */
export function drawDecor(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, time: number, reducedMotion: boolean): void {
  ctx.save();
  const glow = (color: string, blur: number): void => {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
  };
  switch (id) {
    case 'decor-lamp': {
      ctx.fillStyle = '#2A3D4A';
      ctx.fillRect(x - 1, y - 30, 2, 30);
      ctx.fillRect(x - 1, y - 30, 9, 2);
      glow('#FFD696', 14);
      ctx.fillStyle = '#FFE7A8';
      ctx.fillRect(x + 5, y - 29, 5, 3);
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.moveTo(x + 5, y - 26);
      ctx.lineTo(x + 10, y - 26);
      ctx.lineTo(x + 18, y);
      ctx.lineTo(x - 4, y);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'decor-antenna': {
      ctx.strokeStyle = '#4B6373';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x, y - 46);
      ctx.lineTo(x + 7, y);
      for (let k = 1; k < 5; k++) {
        const yy = y - k * 9;
        const w = 7 * (1 - (k * 9) / 46);
        ctx.moveTo(x - w, yy);
        ctx.lineTo(x + w, yy);
      }
      ctx.stroke();
      const on = reducedMotion || Math.floor(time / 600) % 2 === 0;
      glow('#FF2F86', on ? 10 : 0);
      ctx.fillStyle = on ? '#FF2F86' : '#3A1A2A';
      ctx.beginPath();
      ctx.arc(x, y - 48, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'decor-sign': {
      ctx.fillStyle = '#2A3D4A';
      ctx.fillRect(x - 1, y - 12, 2, 12);
      const flick = reducedMotion || Math.sin(time / 90) > -0.95;
      glow('#FF2F86', flick ? 12 : 2);
      ctx.strokeStyle = '#FF2F86';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 6, y - 42, 12, 30);
      ctx.fillStyle = '#FF7FB4';
      for (let k = 0; k < 4; k++) ctx.fillRect(x - 3, y - 38 + k * 7, 6, 3);
      break;
    }
    case 'decor-billboard': {
      ctx.fillStyle = '#2A3D4A';
      ctx.fillRect(x - 12, y - 16, 2, 16);
      ctx.fillRect(x + 10, y - 16, 2, 16);
      glow('#2FE3FF', 12);
      ctx.fillStyle = '#0E2A33';
      ctx.fillRect(x - 17, y - 36, 34, 20);
      ctx.strokeStyle = '#2FE3FF';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 17, y - 36, 34, 20);
      ctx.shadowBlur = 0;
      const scroll = reducedMotion ? 0 : (time / 60) % 20;
      ctx.fillStyle = 'rgba(47, 227, 255, 0.55)';
      for (let k = 0; k < 3; k++) ctx.fillRect(x - 13, y - 33 + ((k * 6 + scroll) % 18), 26, 2);
      break;
    }
    case 'decor-koi': {
      const a = reducedMotion ? 0 : time / 1400;
      const fx = x + Math.cos(a) * 12;
      const fy = y - 30 + Math.sin(a * 2) * 4;
      const dir = reducedMotion ? 1 : -Math.sin(a) >= 0 ? 1 : -1;
      glow('#A97BFF', 16);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#C9A8FF';
      ctx.beginPath();
      ctx.ellipse(fx, fy, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(fx - dir * 9, fy);
      ctx.lineTo(fx - dir * 17, fy - 6);
      ctx.lineTo(fx - dir * 17, fy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2FE3FF';
      ctx.beginPath();
      ctx.arc(fx + dir * 5, fy - 1, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.25;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(x, y, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/** How lit a point is (0..1): near finished towers, more for each goal. */
export function lightAt(x: number, y: number, map: MapLayout, towers: TowerView[], districtLit: boolean): number {
  let l = districtLit ? 0.85 : 0;
  map.towers.forEach((t, k) => {
    const tv = towers[k];
    if (tv?.state !== 'done') return;
    const strength = 0.55 + tv.goals * 0.15;
    const reach = 110 + tv.goals * 30;
    const d = Math.hypot(x - t.x, (y - t.y) * 1.6);
    const f = d < reach ? 1 : Math.max(0, 1 - (d - reach) / 120);
    l = Math.max(l, strength * f);
  });
  return Math.min(1, l);
}

const mix = (a: string, b: string, t: number): string => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh: number): number => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

// "STILL HERE" in Morse: 1 = one unit on, 0 = one unit off.
const MORSE: Record<string, string> = { S: '...', T: '-', I: '..', L: '.-..', H: '....', E: '.', R: '.-.' };
const MORSE_BITS = ((): number[] => {
  const bits: number[] = [];
  for (const word of 'STILL HERE'.split(' ')) {
    for (const ch of word) {
      for (const sym of MORSE[ch]!) bits.push(...(sym === '.' ? [1] : [1, 1, 1]), 0);
      bits.push(0, 0);
    }
    bits.push(0, 0, 0, 0);
  }
  return [...bits, 0, 0, 0, 0, 0, 0];
})();

/** Iso lattice half-sizes in CSS px. */
const A = 26;
const B = 13;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Screen position of the lattice point (i, j), relative to the map's top centre. */
function lattice(i: number, j: number, cx: number): { x: number; y: number } {
  return { x: cx + (i - j) * A, y: (i + j) * B };
}

function toLattice(x: number, y: number, cx: number): { i: number; j: number } {
  const u = (x - cx) / A;
  const v = y / B;
  return { i: Math.round((u + v) / 2), j: Math.round((v - u) / 2) };
}

export interface MapLayout {
  width: number;
  height: number;
  towers: { x: number; y: number }[];
}

/** Where the towers go: a winding line down the district. */
export function layoutMap(width: number, count: number): MapLayout {
  const xs = [0.3, 0.66, 0.38, 0.72, 0.32, 0.64, 0.28, 0.7, 0.42, 0.6, 0.34, 0.68];
  const cx = width / 2;
  const towers = Array.from({ length: count }, (_, k) => {
    const raw = { x: width * xs[k % xs.length]!, y: 150 + k * 118 };
    const l = toLattice(raw.x, raw.y, cx);
    return lattice(l.i, l.j, cx);
  });
  return { width, height: 150 + count * 118 + 60, towers };
}

function isoBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  faces: { top: string; left: string; right: string; edge: string },
): void {
  // (x, y) is the bottom corner nearest the viewer; w in lattice units.
  const a = A * w;
  const b = B * w;
  ctx.lineWidth = 1;
  ctx.strokeStyle = faces.edge;
  // left face
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - a, y - b);
  ctx.lineTo(x - a, y - b - h);
  ctx.lineTo(x, y - h);
  ctx.closePath();
  ctx.fillStyle = faces.left;
  ctx.fill();
  ctx.stroke();
  // right face
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + a, y - b);
  ctx.lineTo(x + a, y - b - h);
  ctx.lineTo(x, y - h);
  ctx.closePath();
  ctx.fillStyle = faces.right;
  ctx.fill();
  ctx.stroke();
  // top
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x - a, y - b - h);
  ctx.lineTo(x, y - 2 * b - h);
  ctx.lineTo(x + a, y - b - h);
  ctx.closePath();
  ctx.fillStyle = faces.top;
  ctx.fill();
  ctx.stroke();
}

function windows(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rand: () => number,
  litChance: number,
  colors: string[],
): void {
  const a = A * w;
  const b = B * w;
  const rows = Math.floor((h - 8) / 9);
  for (const side of [-1, 1]) {
    const cols = Math.max(1, Math.floor(a / 9));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = (c + 0.6) / (cols + 0.2);
        const wx = x + side * a * t;
        const wy = y - b * t - 8 - r * 9;
        const lit = rand() < litChance;
        ctx.fillStyle = lit ? colors[Math.floor(rand() * colors.length)]! : '#16212A';
        ctx.globalAlpha = lit ? 0.9 : 1;
        ctx.fillRect(wx - (side < 0 ? 3 : 0), wy - 3 + (side < 0 ? 0 : 0), 3, 4);
      }
    }
  }
  ctx.globalAlpha = 1;
}

export function drawCityMap(
  ctx: CanvasRenderingContext2D,
  map: MapLayout,
  towers: TowerView[],
  opts: CityOptions,
): void {
  const st = opts.style;
  const cx = map.width / 2;
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, map.width, map.height);

  if (st.water) {
    // Flood channels: dark water bands along one street axis.
    ctx.fillStyle = '#0B1A1F';
    for (let k = -40; k < 80; k += 7) {
      const a = lattice(k, -40, cx);
      const b = lattice(k, 80, cx);
      const c2 = lattice(k + 1.4, 80, cx);
      const d = lattice(k + 1.4, -40, cx);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Ground lattice: faint street grid.
  ctx.strokeStyle = '#0F171E';
  ctx.lineWidth = 1;
  // Street lights at the crossings near lit towers.
  for (let i = -20; i < Math.ceil(map.height / B) + 4; i++) {
    for (let j = -20; j < Math.ceil(map.height / B) + 4; j++) {
      if ((i + j) % 2 === 0) continue;
      const p = lattice(i, j, cx);
      if (p.x < 0 || p.x > map.width || p.y < 0 || p.y > map.height) continue;
      const l = lightAt(p.x, p.y, map, towers, opts.districtLit);
      if (l < 0.25) continue;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 16);
      g.addColorStop(0, `rgba(255, 214, 150, ${0.22 * l})`);
      g.addColorStop(1, 'rgba(255, 214, 150, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - 16, p.y - 16, 32, 32);
      ctx.fillStyle = `rgba(255, 231, 168, ${0.5 + 0.5 * l})`;
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
  }

  for (let k = -40; k < 80; k++) {
    const p = lattice(k, -40, cx);
    const q = lattice(k, 80, cx);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    const r = lattice(-40, k, cx);
    const s = lattice(80, k, cx);
    ctx.beginPath();
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
  }

  // Energy line: towers in order; lit between two finished towers.
  const path = (from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] => {
    // Follow the two iso axes, like a cable along the streets.
    const a = toLattice(from.x, from.y, cx);
    const b = toLattice(to.x, to.y, cx);
    return [from, lattice(b.i, a.j, cx), to];
  };
  for (let k = 1; k < map.towers.length; k++) {
    const lit = towers[k - 1]?.state === 'done' && towers[k]?.state === 'done';
    const pts = path(map.towers[k - 1]!, map.towers[k]!);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.lineWidth = lit ? 6 : 3;
    ctx.strokeStyle = lit ? palette.magenta : '#1C2933';
    ctx.globalAlpha = lit ? 0.75 : 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (lit) {
      ctx.setLineDash([10, 22]);
      ctx.lineDashOffset = opts.reducedMotion ? 0 : -opts.time / 40;
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFE3EE';
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Buildings, back to front. Background blocks avoid the towers' plots.
  const rand = mulberry32(st.seed);
  const plots = map.towers.map((t) => toLattice(t.x, t.y, cx));
  const spotPoints = decorSpots(map);
  const spotPlots = spotPoints.map((p) => toLattice(p.x, p.y, cx));
  type Item = { y: number; draw: () => void };
  const items: Item[] = [];
  let morseUsed = false;
  const maxK = Math.ceil(map.height / B) + 4;
  for (let i = -20; i < maxK; i++) {
    for (let j = -20; j < maxK; j++) {
      if ((i + j) % 2 !== 0) continue;
      const p = lattice(i, j, cx);
      if (p.x < -A || p.x > map.width + A || p.y < 20 || p.y > map.height + 40) continue;
      if (plots.some((q) => Math.abs(q.i - i) <= 1 && Math.abs(q.j - j) <= 1)) continue;
      if (spotPlots.some((q) => Math.abs(q.i - i) <= 1 && Math.abs(q.j - j) <= 1)) continue;
      const roll = rand();
      if (roll > st.density) continue;
      let h = st.minHeight + Math.floor(rand() * (st.maxHeight - st.minHeight));
      // A block standing in front of a tower stays low enough to show it.
      for (const t of [...map.towers, ...spotPoints]) {
        if (p.y > t.y && Math.abs(p.x - t.x) < A * (st.width + 1.2)) h = Math.min(h, Math.max(4, p.y - t.y - 8));
      }
      const base = rand() * 0.06;
      const seedW = rand();
      const light = lightAt(p.x, p.y - h / 2, map, towers, opts.districtLit);
      const lit = base + light * 0.55;
      const edge = light > 0 ? mix(st.edge, '#3E6A7A', light * 0.7) : st.edge;
      const isMorse = opts.morse && !morseUsed && h >= 26 && p.y > 220;
      if (isMorse) morseUsed = true;
      items.push({
        y: p.y,
        draw: () => {
          isoBox(ctx, p.x, p.y, st.width, h, { top: '#121B23', left: '#0C1218', right: '#0E161D', edge });
          windows(ctx, p.x, p.y, st.width, h, mulberry32(Math.floor(seedW * 1e9)), lit, st.windows);
          if (isMorse) {
            const unit = Math.floor(opts.time / 260) % MORSE_BITS.length;
            const on = !opts.reducedMotion && MORSE_BITS[unit] === 1;
            ctx.fillStyle = on ? '#FFE7A8' : '#16212A';
            ctx.fillRect(p.x + A * st.width * 0.45, p.y - B * st.width * 0.45 - 8 - 9 - 3, 3, 4);
          }
        },
      });
    }
  }
  if (st.monument) {
    // One huge dark block in the middle of the district.
    const mid = map.towers[Math.floor(map.towers.length / 2)] ?? { x: cx, y: map.height / 2 };
    const p = lattice(toLattice(map.width * 0.5, mid.y + 60, cx).i, toLattice(map.width * 0.5, mid.y + 60, cx).j, cx);
    // Drawn first: a backdrop that never hides a tower.
    items.push({
      y: -Infinity,
      draw: () => {
        isoBox(ctx, p.x, p.y, 2.6, 230, { top: '#141026', left: '#0B0914', right: '#0E0B1A', edge: '#3A2F5C' });
        windows(ctx, p.x, p.y, 2.6, 230, mulberry32(77), 0.02, ['#4A3B6E']);
      },
    });
  }
  const spots = decorSpots(map);
  for (const [n, id] of opts.decor ?? []) {
    const p = spots[n];
    if (p) items.push({ y: p.y + 0.25, draw: () => drawDecor(ctx, id, p.x, p.y, opts.time, opts.reducedMotion) });
  }
  for (const n of opts.freeSpots ?? []) {
    const p = spots[n];
    if (!p) continue;
    items.push({
      y: Infinity,
      draw: () => {
        const pulse = opts.reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(opts.time / 250);
        ctx.globalAlpha = pulse;
        ctx.strokeStyle = palette.yellow;
        ctx.fillStyle = 'rgba(230, 255, 59, 0.15)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 10);
        ctx.lineTo(p.x + 18, p.y);
        ctx.lineTo(p.x, p.y + 10);
        ctx.lineTo(p.x - 18, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
      },
    });
  }
  map.towers.forEach((p, k) => {
    const tv = towers[k] ?? { state: 'locked', goals: 0 };
    items.push({ y: p.y + 0.5, draw: () => drawTower(ctx, p.x, p.y, tv, k, opts) });
  });
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();
}

function drawTower(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tv: TowerView,
  k: number,
  opts: CityOptions,
): void {
  const rand = mulberry32(1000 + k * 77);
  const h = 54 + tv.goals * 14 + (k % 3) * 6;
  // Plot slab.
  isoBox(ctx, x, y + 6, 1.7, 4, {
    top: tv.state === 'next' ? '#2A3315' : '#111A22',
    left: '#0A0F14',
    right: '#0C1218',
    edge: tv.state === 'next' ? palette.yellow : '#22323E',
  });
  if (tv.state === 'done') {
    isoBox(ctx, x, y, 1, h, { top: '#1A2A35', left: '#0F1A22', right: '#132029', edge: palette.cyan });
    windows(ctx, x, y, 1, h, rand, 0.75, [palette.cyan, '#BFF6FF', palette.magenta, '#FFE7A8']);
    // Roof light.
    ctx.beginPath();
    ctx.arc(x, y - h - B, 3, 0, Math.PI * 2);
    let on = opts.reducedMotion || Math.sin(opts.time / 500 + k) > -0.6;
    if (k === 0 && opts.binary !== null && !opts.reducedMotion) {
      // Bits of a number, high bit first: long flash 1, short flash 0, then a pause.
      const bits = Math.max(0, Math.floor(opts.binary)).toString(2);
      const slot = Math.floor(opts.time / 700) % (bits.length + 3);
      const phase = (opts.time % 700) / 700;
      on = slot < bits.length && phase < (bits[slot] === '1' ? 0.75 : 0.25);
    }
    ctx.fillStyle = on ? palette.magenta : '#3A1A2A';
    ctx.fill();
  } else if (tv.state === 'next') {
    const pulse = opts.reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(opts.time / 300);
    ctx.globalAlpha = pulse;
    isoBox(ctx, x, y, 1, 46, { top: 'rgba(230,255,59,0.18)', left: 'rgba(230,255,59,0.05)', right: 'rgba(230,255,59,0.09)', edge: palette.yellow });
    ctx.globalAlpha = 1;
  } else {
    isoBox(ctx, x, y, 1, 40, { top: '#0F171E', left: '#0B1116', right: '#0D141A', edge: tv.state === 'open' ? '#4B6373' : '#22323E' });
  }
}
