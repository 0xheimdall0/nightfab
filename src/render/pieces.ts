/**
 * Drawing pieces. Shape tells core from shell; every colour also carries a
 * mark, so the game works without telling magenta from cyan:
 *   raw: no mark · magenta: diamond · cyan: bar · violet: ring
 */

import type { Color, PieceSpec } from '../sim/types';
import { palette } from './palette';

export const COLOR_FILL: Record<Color, string> = {
  raw: '#9DB6C0',
  magenta: palette.magenta,
  cyan: palette.cyan,
  violet: '#A97BFF',
};

function mark(ctx: CanvasRenderingContext2D, color: Color, x: number, y: number, s: number, ink: string): void {
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  switch (color) {
    case 'raw':
      return;
    case 'magenta':
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s, y);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s, y);
      ctx.closePath();
      ctx.fill();
      return;
    case 'cyan':
      ctx.fillRect(x - s, y - s * 0.38, s * 2, s * 0.76);
      return;
    case 'violet':
      ctx.lineWidth = s * 0.5;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      return;
  }
}

/** Mixes a #rrggbb colour towards white (t > 0) or black (t < 0). */
function tone(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (sh: number): number => {
    const v = (n >> sh) & 255;
    return Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t));
  };
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** An octagon (the game's chamfered tile shape), centred, `half` wide, corners cut by `cut`. */
function octagon(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, cut: number, fresh = true): void {
  if (fresh) ctx.beginPath();
  ctx.moveTo(x - half + cut, y - half);
  ctx.lineTo(x + half - cut, y - half);
  ctx.lineTo(x + half, y - half + cut);
  ctx.lineTo(x + half, y + half - cut);
  ctx.lineTo(x + half - cut, y + half);
  ctx.lineTo(x - half + cut, y + half);
  ctx.lineTo(x - half, y + half - cut);
  ctx.lineTo(x - half, y - half + cut);
  ctx.closePath();
}

/**
 * Draws a piece centred on (x, y) for a tile of size `tile`.
 * Core: a glowing energy cell in a dark rim with four notches.
 * Shell: a chamfered armour frame with a neon edge and corner rivets, hollow.
 * Product: the cell locked inside the frame by four struts.
 */
export function drawPiece(
  ctx: CanvasRenderingContext2D,
  spec: PieceSpec,
  x: number,
  y: number,
  tile: number,
  opts: { glow?: boolean; alpha?: number; scale?: number } = {},
): void {
  const k = (opts.scale ?? 1) * tile;
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const ink = palette.background;
  const glow = (color: Color, amount: number): void => {
    if (opts.glow && color !== 'raw') {
      ctx.shadowColor = COLOR_FILL[color];
      ctx.shadowBlur = tile * amount;
    }
  };

  const core = (color: Color, r: number, rim = true): void => {
    const c = COLOR_FILL[color];
    if (rim) {
      // Dark housing ring with four notches.
      ctx.beginPath();
      ctx.arc(x, y, r * 1.28, 0, Math.PI * 2);
      ctx.fillStyle = '#0E161D';
      glow(color, 0.18);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.strokeStyle = tone(c, -0.35);
      ctx.stroke();
      ctx.strokeStyle = tone(c, 0.15);
      ctx.lineWidth = Math.max(1, r * 0.16);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        ctx.moveTo(x + Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 1.1);
        ctx.lineTo(x + Math.cos(a) * r * 1.34, y + Math.sin(a) * r * 1.34);
      }
      ctx.stroke();
    }
    // The cell: bright centre, colour, darker edge.
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, tone(c, 0.65));
    g.addColorStop(0.45, c);
    g.addColorStop(1, tone(c, -0.45));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    if (!rim) glow(color, 0.2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Shine.
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72, Math.PI * 1.1, Math.PI * 1.45);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.stroke();
    mark(ctx, color, x, y, r * 0.42, ink);
  };

  const shell = (color: Color, half: number, thick: number): void => {
    const c = COLOR_FILL[color];
    const cut = half * 0.38;
    // A dark glass inside, so the rail under it does not show through.
    octagon(ctx, x, y, half - thick, cut * 0.75);
    ctx.fillStyle = 'rgba(8,11,16,0.7)';
    ctx.fill();
    // Armour plate: a frame between two octagons.
    octagon(ctx, x, y, half, cut);
    octagon(ctx, x, y, half - thick, cut * 0.75, false);
    const g = ctx.createLinearGradient(x, y - half, x, y + half);
    g.addColorStop(0, tone(c, -0.15));
    g.addColorStop(1, tone(c, -0.6));
    ctx.fillStyle = g;
    glow(color, 0.2);
    ctx.fill('evenodd');
    ctx.shadowBlur = 0;
    // Neon edge on the outside, a thin bevel inside.
    octagon(ctx, x, y, half, cut);
    ctx.lineWidth = Math.max(1, thick * 0.28);
    ctx.strokeStyle = tone(c, 0.35);
    ctx.stroke();
    octagon(ctx, x, y, half - thick, cut * 0.75);
    ctx.lineWidth = Math.max(0.8, thick * 0.16);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.stroke();
    // Rivets on the four cut corners.
    ctx.fillStyle = tone(c, 0.55);
    const d = half - thick * 0.5 - cut * 0.28;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x + sx * d * 0.86, y + sy * d * 0.86, Math.max(0.8, thick * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
    // The shell's mark sits on its top edge.
    mark(ctx, color, x, y - half + thick / 2, thick * 0.4, ink);
  };

  switch (spec.kind) {
    case 'core':
      core(spec.color, k * 0.17);
      break;
    case 'shell':
      shell(spec.color, k * 0.23, k * 0.1);
      break;
    case 'product': {
      // Dark backing so the frame reads as one solid part.
      octagon(ctx, x, y, k * 0.27, k * 0.1);
      ctx.fillStyle = '#0A1016';
      ctx.fill();
      shell(spec.shell, k * 0.27, k * 0.09);
      // Struts holding the cell in the frame.
      ctx.strokeStyle = tone(COLOR_FILL[spec.shell], -0.2);
      ctx.lineWidth = Math.max(1, k * 0.025);
      ctx.beginPath();
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        ctx.moveTo(x + dx * k * 0.11, y + dy * k * 0.11);
        ctx.lineTo(x + dx * k * 0.18, y + dy * k * 0.18);
      }
      ctx.stroke();
      core(spec.core, k * 0.105, false);
      break;
    }
  }
  ctx.restore();
}
