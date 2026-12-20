/**
 * Result screen art: the delivered piece as a hologram above a pedestal, in
 * front of dark city towers. Drawn once.
 */

import type { PieceSpec } from '../sim/types';
import { palette } from './palette';
import { COLOR_FILL, drawPiece } from './pieces';

export function drawResultArt(canvas: HTMLCanvasElement, piece: PieceSpec, reducedMotion: boolean): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx || rect.width === 0) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = rect.width;
  const H = rect.height;
  const cx = W / 2;

  // City towers behind, with a few lit windows.
  let seed = 7;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 9; i++) {
    const w = 40 + rand() * 50;
    const h = H * (0.35 + rand() * 0.5);
    const x = (i / 9) * W + rand() * 20 - 20;
    ctx.fillStyle = i % 2 ? '#0E161D' : '#111B23';
    ctx.fillRect(x, H * 0.78 - h, w, h);
    for (let wy = H * 0.78 - h + 10; wy < H * 0.72; wy += 12) {
      for (let wx = x + 8; wx < x + w - 6; wx += 11) {
        const r = rand();
        if (r < 0.08) {
          ctx.fillStyle = r < 0.03 ? palette.magenta : r < 0.055 ? palette.cyan : '#3B5566';
          ctx.globalAlpha = 0.7;
          ctx.fillRect(wx, wy, 4, 5);
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  // Floor grid in perspective.
  const horizon = H * 0.78;
  ctx.strokeStyle = '#1A2731';
  ctx.lineWidth = 1;
  for (let k = -8; k <= 8; k++) {
    ctx.beginPath();
    ctx.moveTo(cx + k * 18, horizon);
    ctx.lineTo(cx + k * 90, H);
    ctx.stroke();
  }
  for (let k = 0; k < 5; k++) {
    const y = horizon + (H - horizon) * (k / 4) ** 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Pedestal and beam.
  const py = H * 0.84;
  const glow = piece.kind === 'product' ? COLOR_FILL[piece.shell] : COLOR_FILL[piece.color];
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.moveTo(cx - 34, py);
  ctx.lineTo(cx - 90, H * 0.12);
  ctx.lineTo(cx + 90, H * 0.12);
  ctx.lineTo(cx + 34, py);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  for (const [rx, ry, a] of [
    [70, 16, 1],
    [52, 11, 0.6],
    [30, 6, 1],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, py, rx, ry, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.globalAlpha = a;
    ctx.strokeStyle = glow;
    if (!reducedMotion) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 12;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  // The piece in a chamfered frame, like a shop sign.
  const size = Math.min(W * 0.36, H * 0.5);
  const fy = H * 0.4;
  const c = size * 0.18;
  ctx.beginPath();
  ctx.moveTo(cx - size / 2 + c, fy - size / 2);
  ctx.lineTo(cx + size / 2 - c, fy - size / 2);
  ctx.lineTo(cx + size / 2, fy - size / 2 + c);
  ctx.lineTo(cx + size / 2, fy + size / 2 - c);
  ctx.lineTo(cx + size / 2 - c, fy + size / 2);
  ctx.lineTo(cx - size / 2 + c, fy + size / 2);
  ctx.lineTo(cx - size / 2, fy + size / 2 - c);
  ctx.lineTo(cx - size / 2, fy - size / 2 + c);
  ctx.closePath();
  ctx.fillStyle = 'rgba(17,26,34,0.85)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = glow;
  if (!reducedMotion) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  drawPiece(ctx, piece, cx, fy, size * 1.25, { glow: !reducedMotion });
}
