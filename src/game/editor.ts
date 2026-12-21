/**
 * Editing the player's layout: rail strokes, placing, rotating, moving and
 * removing parts, with unlimited undo and redo. Pure logic, no DOM.
 *
 * A stroke is the list of cells a finger has crossed. The layout shown during a
 * stroke is always recomputed from the layout before the stroke, so moving the
 * finger back over the stroke takes those rails away again.
 */

import { CLOCKWISE, OPPOSITE, dirBetween, step } from '../sim/grid';
import type { Cell, Dir, Layout, LevelDef, Part, PartKind } from '../sim/types';

export type Tool = PartKind | 'erase';

export function cellKey(level: LevelDef, cell: Cell): number {
  return cell.r * level.cols + cell.c;
}

export function inside(level: LevelDef, cell: Cell): boolean {
  return cell.c >= 0 && cell.r >= 0 && cell.c < level.cols && cell.r < level.rows;
}

export type StaticKind = 'blocked' | 'source' | 'dock';

export function staticAt(level: LevelDef, cell: Cell): StaticKind | null {
  const same = (a: Cell): boolean => a.c === cell.c && a.r === cell.r;
  if (level.blocked.some(same)) return 'blocked';
  if (level.sources.some((s) => same(s.at))) return 'source';
  if (level.docks.some((d) => same(d.at))) return 'dock';
  return null;
}

/**
 * The layout after drawing rails along `path` (adjacent cells, first one where
 * the finger went down).
 * - Each crossed cell points to the next one. Empty cells get a rail; rails and
 *   machines on the way are turned to point along the stroke.
 * - A fixed tile (source, dock, blocked) or the floor's edge ends the stroke;
 *   before the first rail, such tiles are skipped (starting from a source works).
 * - The last cell keeps going straight if it is new, or keeps its direction.
 */
export function applyStroke(level: LevelDef, base: Layout, path: readonly Cell[]): Layout {
  const layout = new Map(base);
  let started = false;
  for (let i = 0; i < path.length; i++) {
    const cell = path[i]!;
    const st = inside(level, cell) ? staticAt(level, cell) : 'blocked';
    if (st !== null) {
      // Before the first rail, the finger may come from outside the floor, a
      // source or any fixed tile; after it, a fixed tile ends the stroke.
      if (!started) continue;
      break;
    }
    started = true;
    const key = cellKey(level, cell);
    const next = path[i + 1];
    const prev = path[i - 1];
    let out: Dir | null = next ? dirBetween(cell, next) : null;
    const existing = layout.get(key);
    if (!out) {
      const travel = prev ? dirBetween(prev, cell) : null;
      // Ending on an existing part keeps it, unless it points straight back
      // along the stroke: then the stroke reverses it too.
      if (existing && (!travel || existing.out !== OPPOSITE[travel])) break;
      out = travel ?? 'E';
    }
    if (!out) break;
    layout.set(key, { kind: existing?.kind ?? 'rail', out });
  }
  return layout;
}

/** The layout after erasing every part on the path. */
export function applyErase(level: LevelDef, base: Layout, path: readonly Cell[]): Layout {
  const layout = new Map(base);
  for (const cell of path) if (inside(level, cell)) layout.delete(cellKey(level, cell));
  return layout;
}

/** Best direction for a machine dropped on `cell`: keep a rail's flow, else follow what feeds it. */
export function guessDirection(level: LevelDef, layout: Layout, cell: Cell): Dir {
  const existing = layout.get(cellKey(level, cell));
  if (existing) return existing.out;
  for (const d of ['N', 'E', 'S', 'W'] as const) {
    const from = { c: cell.c - DC[d], r: cell.r - DR[d] }; // neighbour that would push in direction d
    if (!inside(level, from)) continue;
    const part = layout.get(cellKey(level, from));
    const src = level.sources.find((s) => s.at.c === from.c && s.at.r === from.r);
    if ((part && part.out === d) || (src && src.out === d)) return d;
  }
  return 'E';
}

const DC: Record<Dir, number> = { N: 0, E: 1, S: 0, W: -1 };
const DR: Record<Dir, number> = { N: -1, E: 0, S: 1, W: 0 };

export function canBuild(level: LevelDef, cell: Cell): boolean {
  return inside(level, cell) && staticAt(level, cell) === null;
}

export function placePart(level: LevelDef, base: Layout, cell: Cell, kind: PartKind, out?: Dir): Layout {
  if (!canBuild(level, cell)) return base;
  const layout = new Map(base);
  layout.set(cellKey(level, cell), { kind, out: out ?? guessDirection(level, base, cell) });
  return layout;
}

export function rotatePart(level: LevelDef, base: Layout, cell: Cell): Layout {
  const key = cellKey(level, cell);
  const part = base.get(key);
  if (!part) return base;
  const layout = new Map(base);
  layout.set(key, { ...part, out: CLOCKWISE[part.out] });
  return layout;
}

/** Moves a part; dropping it outside the floor (or on a fixed tile) removes it. */
export function movePart(level: LevelDef, base: Layout, from: Cell, to: Cell | null): Layout {
  const part = base.get(cellKey(level, from));
  if (!part) return base;
  const layout = new Map(base);
  layout.delete(cellKey(level, from));
  if (to && canBuild(level, to)) layout.set(cellKey(level, to), part);
  return layout;
}

function sameLayout(a: Layout, b: Layout): boolean {
  if (a.size !== b.size) return false;
  for (const [k, p] of a) {
    const q = b.get(k);
    if (!q || q.kind !== p.kind || q.out !== p.out) return false;
  }
  return true;
}

/** Unlimited undo and redo over whole layouts. */
export class History {
  private past: Layout[] = [];
  private future: Layout[] = [];
  current: Layout;

  constructor(initial: Layout) {
    this.current = new Map(initial);
  }

  /** Records a new layout. Returns false (and records nothing) if it is unchanged. */
  push(next: Layout): boolean {
    if (sameLayout(next, this.current)) return false;
    this.past.push(this.current);
    this.current = new Map(next);
    this.future = [];
    return true;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(): boolean {
    const prev = this.past.pop();
    if (!prev) return false;
    this.future.push(this.current);
    this.current = prev;
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.current);
    this.current = next;
    return true;
  }
}

/**
 * Turns pointer positions (in fractional cell units) into a path of adjacent
 * cells. A new cell is entered only once the finger is well inside it, so
 * wobbling on a border never flickers. Going back to the previous cell
 * shortens the path, so a stroke can be retraced to undo it.
 */
export class StrokeTracker {
  readonly path: Cell[] = [];
  /** How far past a border (in tiles) the finger must go to enter the next cell. */
  constructor(private readonly hysteresis = 0.18) {}

  start(cell: Cell): void {
    this.path.length = 0;
    this.path.push(cell);
  }

  get last(): Cell | undefined {
    return this.path[this.path.length - 1];
  }

  /** Feeds a pointer position; returns true if the path changed. */
  move(x: number, y: number): boolean {
    const last = this.last;
    if (!last) return false;
    // Stay in the current cell until clearly outside it.
    const h = this.hysteresis;
    if (x >= last.c - h && x < last.c + 1 + h && y >= last.r - h && y < last.r + 1 + h) return false;
    const target = { c: Math.floor(x), r: Math.floor(y) };
    let changed = false;
    let guard = 0;
    while ((this.last!.c !== target.c || this.last!.r !== target.r) && guard++ < 32) {
      const cur = this.last!;
      const dc = target.c - cur.c;
      const dr = target.r - cur.r;
      // Step along the axis the finger travelled most.
      const next = Math.abs(dc) >= Math.abs(dr) ? { c: cur.c + Math.sign(dc), r: cur.r } : { c: cur.c, r: cur.r + Math.sign(dr) };
      const prev = this.path[this.path.length - 2];
      if (prev && prev.c === next.c && prev.r === next.r) this.path.pop();
      else this.path.push(next);
      changed = true;
    }
    return changed;
  }
}

export type { Part };

/**
 * The floor holds nothing but one closed ring of rails (8 tiles or more), every
 * rail flowing into the next: returns the ring's cells in flow order.
 */
export function railRing(level: LevelDef, layout: Layout): Cell[] | null {
  if (layout.size < 8) return null;
  for (const part of layout.values()) if (part.kind !== 'rail') return null;
  const [firstKey] = layout.keys();
  const start: Cell = { c: firstKey! % level.cols, r: Math.floor(firstKey! / level.cols) };
  const cells: Cell[] = [];
  let cell = start;
  for (let n = 0; n < layout.size; n++) {
    const part = layout.get(cellKey(level, cell));
    if (!part || !inside(level, cell)) return null;
    cells.push(cell);
    cell = step(cell, part.out);
  }
  const unique = new Set(cells.map((c) => cellKey(level, c))).size === cells.length;
  return unique && cell.c === start.c && cell.r === start.r ? cells : null;
}
