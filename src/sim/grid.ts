import type { Cell, Dir, PieceSpec } from './types';

export const DELTA: Record<Dir, { dc: number; dr: number }> = {
  N: { dc: 0, dr: -1 },
  E: { dc: 1, dr: 0 },
  S: { dc: 0, dr: 1 },
  W: { dc: -1, dr: 0 },
};

export const OPPOSITE: Record<Dir, Dir> = { N: 'S', E: 'W', S: 'N', W: 'E' };
export const CLOCKWISE: Record<Dir, Dir> = { N: 'E', E: 'S', S: 'W', W: 'N' };
export const COUNTER: Record<Dir, Dir> = { N: 'W', E: 'N', S: 'E', W: 'S' };

export function step(cell: Cell, dir: Dir): Cell {
  return { c: cell.c + DELTA[dir].dc, r: cell.r + DELTA[dir].dr };
}

/** Direction from a to an orthogonally adjacent b, or null. */
export function dirBetween(a: Cell, b: Cell): Dir | null {
  const dc = b.c - a.c;
  const dr = b.r - a.r;
  if (dc === 1 && dr === 0) return 'E';
  if (dc === -1 && dr === 0) return 'W';
  if (dc === 0 && dr === 1) return 'S';
  if (dc === 0 && dr === -1) return 'N';
  return null;
}

export function sameSpec(a: PieceSpec, b: PieceSpec): boolean {
  if (a.kind === 'product' || b.kind === 'product') {
    return a.kind === 'product' && b.kind === 'product' && a.core === b.core && a.shell === b.shell;
  }
  return a.kind === b.kind && a.color === b.color;
}
