/**
 * Machine icons, shared by the floor, the tray and the long-press card.
 * Each machine has a distinct shape, not only a colour.
 */

import type { Color, PartKind, PieceSpec } from '../sim/types';
import { palette } from './palette';
import { COLOR_FILL, drawPiece } from './pieces';

export const VIOLET = '#A97BFF';

/** Outline colour of a machine: tints and sorters show their colour, others stay quiet. */
export function machineColor(kind: PartKind): string {
  switch (kind) {
    case 'tint-magenta':
    case 'sorter-magenta':
      return palette.magenta;
    case 'tint-cyan':
    case 'sorter-cyan':
      return palette.cyan;
    case 'sorter-violet':
    case 'mixer':
      return VIOLET;
    case 'recycler':
      return '#9DB6C0';
    default:
      return palette.text;
  }
}

/** The piece a sorter filters on, for its badge. */
export function sorterBadge(kind: PartKind): PieceSpec | null {
  const colour = (c: Color): PieceSpec => ({ kind: 'core', color: c });
  switch (kind) {
    case 'sorter-magenta':
      return colour('magenta');
    case 'sorter-cyan':
      return colour('cyan');
    case 'sorter-violet':
      return colour('violet');
    case 'sorter-raw':
      return colour('raw');
    case 'sorter-core':
      return { kind: 'core', color: 'raw' };
    case 'sorter-shell':
      return { kind: 'shell', color: 'raw' };
    case 'sorter-product':
      return { kind: 'product', core: 'raw', shell: 'raw' };
    default:
      return null;
  }
}

function drop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.15);
  ctx.bezierCurveTo(x + s * 0.35, y - s * 0.55, x + s * 0.95, y - s * 0.05, x + s * 0.95, y + s * 0.35);
  ctx.arc(x, y + s * 0.35, s * 0.95, 0, Math.PI, false);
  ctx.bezierCurveTo(x - s * 0.95, y - s * 0.05, x - s * 0.35, y - s * 0.55, x, y - s * 1.15);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws the icon of a machine centred on (x, y), `s` being about half the
 * icon's size, pointing east (the caller rotates the context for direction).
 */
export function drawMachineIcon(ctx: CanvasRenderingContext2D, kind: PartKind, x: number, y: number, s: number): void {
  const color = machineColor(kind);
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.22);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (kind) {
    case 'tint-magenta':
    case 'tint-cyan':
      drop(ctx, x, y, s * 0.62);
      break;
    case 'fuse': {
      const h = s * 0.55;
      ctx.strokeRect(x - h, y - h, h * 2, h * 2);
      ctx.beginPath();
      ctx.arc(x, y, s * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'split':
      // A Y: one stem from behind, two branches to the sides.
      ctx.beginPath();
      ctx.moveTo(x - s * 0.8, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x + s * 0.35, y - s * 0.75);
      ctx.moveTo(x, y);
      ctx.lineTo(x + s * 0.35, y + s * 0.75);
      ctx.stroke();
      break;
    case 'press':
      // Two plates squeezing: arrows towards a bar.
      ctx.beginPath();
      ctx.moveTo(x - s * 0.7, y);
      ctx.lineTo(x + s * 0.7, y);
      ctx.moveTo(x, y - s * 0.85);
      ctx.lineTo(x, y - s * 0.3);
      ctx.moveTo(x - s * 0.25, y - s * 0.55);
      ctx.lineTo(x, y - s * 0.3);
      ctx.lineTo(x + s * 0.25, y - s * 0.55);
      ctx.moveTo(x, y + s * 0.85);
      ctx.lineTo(x, y + s * 0.3);
      ctx.moveTo(x - s * 0.25, y + s * 0.55);
      ctx.lineTo(x, y + s * 0.3);
      ctx.lineTo(x + s * 0.25, y + s * 0.55);
      ctx.stroke();
      break;
    case 'mixer':
      // Two drops leaning together.
      ctx.fillStyle = palette.magenta;
      ctx.save();
      ctx.translate(x - s * 0.32, y);
      ctx.rotate(-0.35);
      drop(ctx, 0, 0, s * 0.42);
      ctx.restore();
      ctx.fillStyle = palette.cyan;
      ctx.save();
      ctx.translate(x + s * 0.32, y);
      ctx.rotate(0.35);
      drop(ctx, 0, 0, s * 0.42);
      ctx.restore();
      break;
    case 'recycler':
      // Two chasing arrows.
      for (const start of [0, Math.PI]) {
        ctx.beginPath();
        ctx.arc(x, y, s * 0.6, start + 0.3, start + Math.PI - 0.3);
        ctx.stroke();
        const ax = x + s * 0.6 * Math.cos(start + Math.PI - 0.3);
        const ay = y + s * 0.6 * Math.sin(start + Math.PI - 0.3);
        ctx.beginPath();
        ctx.arc(ax, ay, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'bridge':
      ctx.beginPath();
      ctx.moveTo(x - s * 0.8, y - s * 0.3);
      ctx.lineTo(x + s * 0.8, y - s * 0.3);
      ctx.moveTo(x - s * 0.8, y + s * 0.3);
      ctx.lineTo(x + s * 0.8, y + s * 0.3);
      ctx.stroke();
      break;
    case 'rail':
      ctx.beginPath();
      ctx.moveTo(x - s * 0.7, y);
      ctx.lineTo(x + s * 0.6, y);
      ctx.moveTo(x + s * 0.15, y - s * 0.45);
      ctx.lineTo(x + s * 0.65, y);
      ctx.lineTo(x + s * 0.15, y + s * 0.45);
      ctx.stroke();
      break;
    default: {
      // Sorters: a fork with the filtered piece on the straight branch.
      ctx.beginPath();
      ctx.moveTo(x - s * 0.85, y);
      ctx.lineTo(x + s * 0.1, y);
      ctx.moveTo(x - s * 0.2, y);
      ctx.lineTo(x - s * 0.2, y + s * 0.85);
      ctx.stroke();
      const badge = sorterBadge(kind);
      if (badge) {
        ctx.save();
        // Keep the badge upright-looking: drawn after rotation is fine for round pieces.
        drawPiece(ctx, badge, x + s * 0.48, y - s * 0.05, s * 2.2, { glow: false });
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

export { COLOR_FILL };
