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

function roundedSquare(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, radius: number): void {
  ctx.beginPath();
  ctx.roundRect(x - half, y - half, half * 2, half * 2, radius);
}

/** Draws a piece centred on (x, y) for a tile of size `tile`. */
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
  const ink = palette.background;

  const core = (color: Color, r: number): void => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = COLOR_FILL[color];
    if (opts.glow && color !== 'raw') {
      ctx.shadowColor = COLOR_FILL[color];
      ctx.shadowBlur = tile * 0.25;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    mark(ctx, color, x, y, r * 0.48, ink);
  };

  const shell = (color: Color, half: number, thick: number): void => {
    roundedSquare(ctx, x, y, half, half * 0.3);
    ctx.lineWidth = thick;
    ctx.strokeStyle = COLOR_FILL[color];
    if (opts.glow && color !== 'raw') {
      ctx.shadowColor = COLOR_FILL[color];
      ctx.shadowBlur = tile * 0.22;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    // The shell's mark sits on its top edge.
    mark(ctx, color, x, y - half, thick * 0.42, ink);
  };

  switch (spec.kind) {
    case 'core':
      core(spec.color, k * 0.2);
      break;
    case 'shell':
      shell(spec.color, k * 0.2, k * 0.11);
      break;
    case 'product':
      ctx.fillStyle = palette.background;
      roundedSquare(ctx, x, y, k * 0.26, k * 0.08);
      ctx.fill();
      shell(spec.shell, k * 0.24, k * 0.09);
      core(spec.core, k * 0.12);
      break;
  }
  ctx.restore();
}
