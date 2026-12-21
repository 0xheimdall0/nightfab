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

function dropPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.15);
  ctx.bezierCurveTo(x + s * 0.35, y - s * 0.55, x + s * 0.95, y - s * 0.05, x + s * 0.95, y + s * 0.35);
  ctx.arc(x, y + s * 0.35, s * 0.95, 0, Math.PI, false);
  ctx.bezierCurveTo(x - s * 0.95, y - s * 0.05, x - s * 0.35, y - s * 0.55, x, y - s * 1.15);
  ctx.closePath();
}

/** A glossy drop: colour fill, darker base, a white shine. */
function drop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  const g = ctx.createLinearGradient(x, y - s * 1.15, x, y + s * 1.3);
  g.addColorStop(0, color);
  g.addColorStop(1, shade(color, 0.55));
  ctx.fillStyle = g;
  dropPath(ctx, x, y, s);
  ctx.fill();
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = Math.max(1.2, s * 0.16);
  ctx.beginPath();
  ctx.arc(x, y + s * 0.35, s * 0.6, Math.PI * 1.05, Math.PI * 1.45);
  ctx.stroke();
  ctx.restore();
}

/** Darkens a #rrggbb colour (k < 1). */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (sh: number): number => Math.round(((n >> sh) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.6, -size * 0.75);
  ctx.lineTo(-size * 0.25, 0);
  ctx.lineTo(-size * 0.6, size * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function node(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws the icon of a machine centred on (x, y), `s` being about half the
 * icon's size, pointing east (the caller rotates the context for direction).
 * Lines carry a soft glow of the machine's colour; secondary details are dim.
 */
export function drawMachineIcon(ctx: CanvasRenderingContext2D, kind: PartKind, x: number, y: number, s: number): void {
  const color = machineColor(kind);
  const dim = palette.textDim;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = Math.max(2, s * 0.35);
  switch (kind) {
    case 'tint-magenta':
    case 'tint-cyan':
      drop(ctx, x, y + s * 0.05, s * 0.6, color);
      break;
    case 'fuse': {
      // Two halves meeting in a frame: corner brackets and a bright core.
      const h = s * 0.62;
      const k = s * 0.28;
      ctx.beginPath();
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        ctx.moveTo(x + sx * h, y + sy * (h - k));
        ctx.lineTo(x + sx * h, y + sy * h);
        ctx.lineTo(x + sx * (h - k), y + sy * h);
      }
      ctx.stroke();
      ctx.lineWidth = Math.max(1.5, s * 0.12);
      ctx.strokeStyle = dim;
      ctx.shadowBlur = 0;
      ctx.strokeRect(x - s * 0.32, y - s * 0.32, s * 0.64, s * 0.64);
      ctx.shadowBlur = s * 0.5;
      ctx.fillStyle = color;
      node(ctx, x, y, s * 0.17);
      break;
    }
    case 'split': {
      // A hub with a stem from behind and two branches ending in arrowheads.
      ctx.beginPath();
      ctx.moveTo(x - s * 0.85, y);
      ctx.lineTo(x - s * 0.1, y);
      ctx.moveTo(x - s * 0.1, y);
      ctx.quadraticCurveTo(x + s * 0.25, y, x + s * 0.35, y - s * 0.55);
      ctx.moveTo(x - s * 0.1, y);
      ctx.quadraticCurveTo(x + s * 0.25, y, x + s * 0.35, y + s * 0.55);
      ctx.stroke();
      arrowHead(ctx, x + s * 0.42, y - s * 0.72, -1.25, s * 0.28);
      arrowHead(ctx, x + s * 0.42, y + s * 0.72, 1.25, s * 0.28);
      node(ctx, x - s * 0.1, y, s * 0.18);
      break;
    }
    case 'press': {
      // Two plates squeezing a piece.
      const w = s * 0.75;
      ctx.lineWidth = Math.max(2.5, s * 0.24);
      ctx.beginPath();
      ctx.moveTo(x - w, y - s * 0.62);
      ctx.lineTo(x + w, y - s * 0.62);
      ctx.moveTo(x - w, y + s * 0.62);
      ctx.lineTo(x + w, y + s * 0.62);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.5, s * 0.12);
      ctx.strokeStyle = dim;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(x, y - s * 1);
      ctx.lineTo(x, y - s * 0.72);
      ctx.moveTo(x, y + s * 1);
      ctx.lineTo(x, y + s * 0.72);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, s * 0.42, s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mixer': {
      // Two drops leaning together; where they overlap the light turns violet.
      ctx.shadowBlur = s * 0.25;
      ctx.save();
      ctx.translate(x - s * 0.28, y + s * 0.05);
      ctx.rotate(-0.35);
      ctx.shadowColor = palette.magenta;
      drop(ctx, 0, 0, s * 0.44, palette.magenta);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x + s * 0.28, y + s * 0.05);
      ctx.rotate(0.35);
      ctx.shadowColor = palette.cyan;
      drop(ctx, 0, 0, s * 0.44, palette.cyan);
      ctx.restore();
      break;
    }
    case 'recycler': {
      // Two arrows chasing each other round a dim core.
      const r = s * 0.62;
      for (const start of [0, Math.PI]) {
        ctx.beginPath();
        ctx.arc(x, y, r, start + 0.35, start + Math.PI - 0.45);
        ctx.stroke();
        const a = start + Math.PI - 0.45;
        arrowHead(ctx, x + r * Math.cos(a), y + r * Math.sin(a), a + Math.PI / 2, s * 0.3);
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = dim;
      node(ctx, x, y, s * 0.16);
      break;
    }
    case 'bridge': {
      // An arch over two rails.
      ctx.lineWidth = Math.max(1.5, s * 0.14);
      ctx.strokeStyle = dim;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.9, y + s * 0.45);
      ctx.lineTo(x + s * 0.9, y + s * 0.45);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, s * 0.2);
      ctx.shadowBlur = Math.max(2, s * 0.35);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.9, y + s * 0.15);
      ctx.quadraticCurveTo(x, y - s * 0.75, x + s * 0.9, y + s * 0.15);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.2, s * 0.1);
      ctx.beginPath();
      for (const k of [-0.45, 0, 0.45]) {
        const top = y + s * 0.15 - s * 0.9 * (1 - (k / 0.9) ** 2) * 0.5;
        ctx.moveTo(x + k * s, top + s * 0.05);
        ctx.lineTo(x + k * s, y + s * 0.42);
      }
      ctx.stroke();
      break;
    }
    case 'rail': {
      // A fading trail and a sharp head.
      const g = ctx.createLinearGradient(x - s * 0.9, y, x + s * 0.4, y);
      g.addColorStop(0, 'rgba(234,246,248,0.3)');
      g.addColorStop(1, color);
      ctx.strokeStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.9, y);
      ctx.lineTo(x + s * 0.35, y);
      ctx.stroke();
      arrowHead(ctx, x + s * 0.45, y, 0, s * 0.45);
      break;
    }
    default: {
      // Sorters: the matching piece goes straight on, the rest turn right.
      ctx.beginPath();
      ctx.moveTo(x - s * 0.9, y);
      ctx.lineTo(x - s * 0.2, y);
      ctx.quadraticCurveTo(x - s * 0.2, y + s * 0.1, x - s * 0.2, y + s * 0.55);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.5, s * 0.14);
      ctx.strokeStyle = dim;
      ctx.fillStyle = dim;
      ctx.shadowBlur = 0;
      arrowHead(ctx, x - s * 0.2, y + s * 0.78, Math.PI / 2, s * 0.26);
      ctx.fillStyle = color;
      node(ctx, x - s * 0.2, y, s * 0.14);
      const badge = sorterBadge(kind);
      if (badge) {
        ctx.save();
        ctx.shadowBlur = 0;
        drawPiece(ctx, badge, x + s * 0.5, y - s * 0.05, s * 2.1, { glow: false });
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

export { COLOR_FILL };
