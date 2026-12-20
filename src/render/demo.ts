/**
 * Milestone 0 demo: one piece travelling around a loop of rails, one tile per
 * beat, drawn smoothly between beats. Not the real simulation yet.
 */

import { palette } from './palette';

const COLS = 7;
const ROWS = 3;
const BEAT_MS = 420;

/** Clockwise loop around a 5×2 block, as [col, row]. */
const LOOP: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [2, 0], [3, 0], [4, 0], [5, 0],
  [5, 1], [5, 2], [4, 2], [3, 2], [2, 2], [1, 2], [1, 1],
];

export function chamferRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: number): void {
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

export function startDemo(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let frame = 0;
  let start = performance.now();

  const resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const draw = (now: number): void => {
    const rect = canvas.getBoundingClientRect();
    const tile = Math.min(rect.width / COLS, rect.height / ROWS);
    const ox = (rect.width - tile * COLS) / 2;
    const oy = (rect.height - tile * ROWS) / 2;
    const gap = Math.max(2, tile * 0.06);
    const center = (c: number, r: number): [number, number] => [ox + (c + 0.5) * tile, oy + (r + 0.5) * tile];

    ctx.clearRect(0, 0, rect.width, rect.height);

    // Floor tiles.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        chamferRect(ctx, ox + c * tile + gap / 2, oy + r * tile + gap / 2, tile - gap, tile - gap, tile * 0.14);
        ctx.fillStyle = palette.tile;
        ctx.fill();
        ctx.strokeStyle = palette.tileEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Rail: a thick quiet band with a dashed centre line.
    ctx.beginPath();
    LOOP.forEach(([c, r], i) => {
      const [x, y] = center(c, r);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = tile * 0.42;
    ctx.stroke();
    ctx.strokeStyle = palette.rail;
    ctx.lineWidth = tile * 0.34;
    ctx.stroke();
    ctx.setLineDash([tile * 0.12, tile * 0.16]);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Piece: one tile per beat, interpolated between beats.
    const elapsed = (now - start) / BEAT_MS;
    const beat = Math.floor(elapsed);
    const t = easeInOut(elapsed - beat);
    const from = LOOP[beat % LOOP.length] ?? LOOP[0]!;
    const to = LOOP[(beat + 1) % LOOP.length] ?? LOOP[0]!;
    const [fx, fy] = center(from[0], from[1]);
    const [tx, ty] = center(to[0], to[1]);
    const px = fx + (tx - fx) * t;
    const py = fy + (ty - fy) * t;
    const radius = tile * 0.22;

    ctx.save();
    ctx.shadowColor = palette.magenta;
    ctx.shadowBlur = tile * 0.35;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.magenta;
    ctx.fill();
    ctx.restore();
    // Colour-blind mark: magenta pieces carry a small light diamond.
    const m = radius * 0.45;
    ctx.beginPath();
    ctx.moveTo(px, py - m);
    ctx.lineTo(px + m, py);
    ctx.lineTo(px, py + m);
    ctx.lineTo(px - m, py);
    ctx.closePath();
    ctx.fillStyle = palette.text;
    ctx.fill();

    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame((now) => {
    start = now;
    draw(now);
  });

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
  };
}
