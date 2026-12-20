/**
 * The factory simulation. Fully deterministic: the same level and layout always
 * give the same result. Time advances in whole beats through step().
 *
 * Rules of one beat, in order:
 * 1. Every piece that sits in a moving slot (rail, tint, source, fuse output)
 *    wants to move one tile in its tile's direction.
 * 2. The receiving tile decides if it can take that piece (see accepts()).
 *    A tile never takes a piece from the tile it points to (no head-on swaps).
 * 3. If several pieces want the same slot (a merge), one wins: the inputs take
 *    turns clockwise, starting after the side that won last time. The turn only
 *    passes when the winner really moves, so merging is fair and alternating.
 * 4. A winner moves if its target slot is empty, or is emptied on the same
 *    beat. A closed loop of full rails turns as one.
 * 5. Moves happen together. A tint recolours a loose piece as it enters. A dock
 *    checks each piece: a match is delivered, a wrong piece pauses the run.
 * 6. A fuse holding one core and one shell, with an empty output, fuses them.
 * 7. A source emits when at least `interval` beats have passed since its last
 *    piece and its own slot is empty.
 */

import { CLOCKWISE, OPPOSITE, sameSpec, step as stepCell } from './grid';
import {
  PART_COST,
  type Cell,
  type Color,
  type Dir,
  type Layout,
  type LevelDef,
  type Part,
  type Piece,
  type PieceSpec,
} from './types';

export type SimStatus = 'running' | 'wrong' | 'complete';

/** Slot a piece occupies inside a tile. */
export type SlotKind = 'main' | 'core' | 'shell';

export interface PlacedPiece {
  piece: Piece;
  at: Cell;
  slot: SlotKind;
}

export interface Departure {
  piece: Piece;
  at: Cell;
  reason: 'delivered' | 'fused';
}

export interface WrongPiece {
  at: Cell;
  piece: Piece;
  expected: PieceSpec;
  message: string;
}

type Mover = {
  idx: number;
  piece: Piece;
  dir: Dir;
  target: number | null;
  slot: SlotKind | 'dock' | null;
};

type Static = { kind: 'blocked' } | { kind: 'source'; i: number } | { kind: 'dock'; i: number };

const TINT_COLOR: Partial<Record<Part['kind'], Color>> = {
  'tint-magenta': 'magenta',
  'tint-cyan': 'cyan',
};

/** Consecutive blocked beats before a jam is shown. */
export const JAM_BEATS = 3;

export class Sim {
  readonly level: LevelDef;
  private layout: Layout;
  private statics = new Map<number, Static>();

  beat = 0;
  status: SimStatus = 'running';
  wrong: WrongPiece | null = null;
  completedAt: number | null = null;
  delivered: number[];

  private nextId = 1;
  private main = new Map<number, Piece>();
  private fuseCore = new Map<number, Piece>();
  private fuseShell = new Map<number, Piece>();
  private sourceWait: number[];
  private lastWinner = new Map<string, Dir>();
  private blockedFor = new Map<number, number>();
  /** Pieces that left the floor during the last beat (for drawing). */
  departures: Departure[] = [];

  constructor(level: LevelDef, layout: Layout) {
    this.level = level;
    this.layout = new Map(layout);
    for (const b of level.blocked) this.statics.set(this.index(b), { kind: 'blocked' });
    level.sources.forEach((s, i) => this.statics.set(this.index(s.at), { kind: 'source', i }));
    level.docks.forEach((d, i) => this.statics.set(this.index(d.at), { kind: 'dock', i }));
    this.delivered = level.docks.map(() => 0);
    this.sourceWait = level.sources.map((s) => s.interval);
  }

  index(cell: Cell): number {
    return cell.r * this.level.cols + cell.c;
  }

  cellOf(idx: number): Cell {
    return { c: idx % this.level.cols, r: Math.floor(idx / this.level.cols) };
  }

  private inBounds(cell: Cell): boolean {
    return cell.c >= 0 && cell.r >= 0 && cell.c < this.level.cols && cell.r < this.level.rows;
  }

  /** Every piece on the floor, in a stable order. */
  pieces(): PlacedPiece[] {
    const out: PlacedPiece[] = [];
    const add = (map: Map<number, Piece>, slot: SlotKind): void => {
      for (const [idx, piece] of map) out.push({ piece, at: this.cellOf(idx), slot });
    };
    add(this.main, 'main');
    add(this.fuseCore, 'core');
    add(this.fuseShell, 'shell');
    if (this.wrong) out.push({ piece: this.wrong.piece, at: this.wrong.at, slot: 'main' });
    return out.sort((a, b) => a.piece.id - b.piece.id);
  }

  /** Tiles that cause a jam (blocked for JAM_BEATS beats or more). */
  jams(): Cell[] {
    const cells: Cell[] = [];
    for (const [idx, beats] of this.blockedFor) if (beats >= JAM_BEATS) cells.push(this.cellOf(idx));
    return cells;
  }

  /** Replace the layout, even mid-run. Pieces on removed or changed tiles disappear. */
  setLayout(layout: Layout): void {
    const old = this.layout;
    this.layout = new Map(layout);
    for (const idx of [...this.main.keys()]) {
      if (this.statics.get(idx)?.kind === 'source') continue;
      const before = old.get(idx);
      const after = this.layout.get(idx);
      if (!after || !before || before.kind !== after.kind) this.main.delete(idx);
    }
    for (const map of [this.fuseCore, this.fuseShell]) {
      for (const idx of [...map.keys()]) if (this.layout.get(idx)?.kind !== 'fuse') map.delete(idx);
    }
    this.blockedFor.clear();
  }

  /** Puts a piece on a tile's main slot (tests, stress scene). Returns false if the tile can't hold it. */
  place(cell: Cell, spec: PieceSpec): boolean {
    const idx = this.index(cell);
    if (!this.layout.has(idx) || this.main.has(idx)) return false;
    this.main.set(idx, { id: this.nextId++, spec: structuredClone(spec) });
    return true;
  }

  /** The piece in a tile's main slot, if any. */
  pieceAt(cell: Cell): Piece | undefined {
    return this.main.get(this.index(cell));
  }

  /** After a wrong piece paused the run: throw it away and carry on. */
  discardWrongPiece(): void {
    if (this.status !== 'wrong') return;
    this.wrong = null;
    this.status = this.isComplete() ? 'complete' : 'running';
  }

  private isComplete(): boolean {
    return this.level.docks.every((d, i) => (this.delivered[i] ?? 0) >= d.count);
  }

  /** Where a piece moving `dir` out of `from` would land, if anywhere. */
  private accepts(from: number, dir: Dir, piece: Piece): { target: number | null; slot: Mover['slot'] } {
    const cell = stepCell(this.cellOf(from), dir);
    if (!this.inBounds(cell)) return { target: null, slot: null };
    const target = this.index(cell);
    const st = this.statics.get(target);
    if (st) return { target, slot: st.kind === 'dock' ? 'dock' : null };
    const part = this.layout.get(target);
    if (!part) return { target, slot: null };
    if (part.out === OPPOSITE[dir]) return { target, slot: null };
    const kind = piece.spec.kind;
    switch (part.kind) {
      case 'rail':
        return { target, slot: 'main' };
      case 'tint-magenta':
      case 'tint-cyan':
        return { target, slot: kind === 'product' ? null : 'main' };
      case 'fuse':
        return { target, slot: kind === 'product' ? null : kind };
    }
  }

  private moverDir(idx: number): Dir | null {
    const st = this.statics.get(idx);
    if (st?.kind === 'source') return this.level.sources[st.i]?.out ?? null;
    return this.layout.get(idx)?.out ?? null;
  }

  /** Advance one beat. Does nothing while paused on a wrong piece or once complete. */
  step(): void {
    if (this.status !== 'running') return;
    this.beat += 1;
    this.departures = [];

    // 1-2. Who wants to go where.
    const movers = new Map<number, Mover>();
    for (const [idx, piece] of this.main) {
      const dir = this.moverDir(idx);
      if (!dir) continue;
      const { target, slot } = this.accepts(idx, dir, piece);
      movers.set(idx, { idx, piece, dir, target, slot });
    }

    // 3. One winner per target slot, taking turns clockwise.
    const contenders = new Map<string, Mover[]>();
    for (const m of movers.values()) {
      if (m.target === null || m.slot === null) continue;
      const key = `${m.target}:${m.slot}`;
      const list = contenders.get(key) ?? [];
      list.push(m);
      contenders.set(key, list);
    }
    const winners = new Map<number, Mover>(); // by mover idx
    const winnerAt = new Map<string, Mover>(); // by target slot
    for (const [key, list] of contenders) {
      const last = this.lastWinner.get(key) ?? 'W';
      const side = (m: Mover): Dir => OPPOSITE[m.dir]; // side of the target it enters from
      let pick = list[0]!;
      let best = 5;
      for (const m of list) {
        let d: Dir = last;
        let rank = 0;
        do {
          d = CLOCKWISE[d];
          rank += 1;
        } while (d !== side(m) && rank < 5);
        if (rank < best) {
          best = rank;
          pick = m;
        }
      }
      winners.set(pick.idx, pick);
      winnerAt.set(key, pick);
    }

    // 4. Does each winner move? Follow the chain; a closed loop moves.
    const state = new Map<number, 'visiting' | boolean>();
    const moves = (m: Mover): boolean => {
      const known = state.get(m.idx);
      if (known === 'visiting') return true; // closed loop
      if (known !== undefined) return known;
      state.set(m.idx, 'visiting');
      let ok: boolean;
      const target = m.target!;
      if (m.slot === 'dock') ok = true;
      else if (m.slot === 'core') ok = !this.fuseCore.has(target);
      else if (m.slot === 'shell') ok = !this.fuseShell.has(target);
      else {
        const occupant = movers.get(target);
        if (!this.main.has(target)) ok = true;
        else if (occupant && winners.has(occupant.idx)) ok = moves(occupant);
        else ok = false;
      }
      state.set(m.idx, ok);
      return ok;
    };
    const moving: Mover[] = [];
    for (const m of winners.values()) if (moves(m)) moving.push(m);

    // Jam bookkeeping: a piece that cannot move for its own reason (refused,
    // or a fuse slot that stays full) marks the tile that causes it.
    const causes = new Set<number>();
    for (const m of movers.values()) {
      if (state.get(m.idx) === true) continue;
      if (m.target === null || m.slot === null) {
        causes.add(m.target !== null && this.layout.has(m.target) ? m.target : m.idx);
      } else if (m.slot === 'core' || m.slot === 'shell') {
        if (winners.has(m.idx)) causes.add(m.target);
      }
    }
    const nextBlocked = new Map<number, number>();
    for (const idx of causes) nextBlocked.set(idx, (this.blockedFor.get(idx) ?? 0) + 1);
    this.blockedFor = nextBlocked;

    // 5. Apply all moves together.
    for (const m of moving) this.main.delete(m.idx);
    for (const m of moving) {
      const key = `${m.target}:${m.slot}`;
      this.lastWinner.set(key, OPPOSITE[m.dir]);
      const target = m.target!;
      const piece = m.piece;
      if (m.slot === 'dock') {
        this.deliver(target, piece);
        continue;
      }
      const part = this.layout.get(target);
      const tint = part ? TINT_COLOR[part.kind] : undefined;
      if (tint && piece.spec.kind !== 'product') piece.spec = { kind: piece.spec.kind, color: tint };
      if (m.slot === 'core') this.fuseCore.set(target, piece);
      else if (m.slot === 'shell') this.fuseShell.set(target, piece);
      else this.main.set(target, piece);
    }

    // 6. Fuse.
    for (const [idx, part] of this.layout) {
      if (part.kind !== 'fuse' || this.main.has(idx)) continue;
      const core = this.fuseCore.get(idx);
      const shell = this.fuseShell.get(idx);
      if (!core || !shell || core.spec.kind !== 'core' || shell.spec.kind !== 'shell') continue;
      this.fuseCore.delete(idx);
      this.fuseShell.delete(idx);
      this.departures.push({ piece: shell, at: this.cellOf(idx), reason: 'fused' });
      this.main.set(idx, { id: core.id, spec: { kind: 'product', core: core.spec.color, shell: shell.spec.color } });
    }

    // 7. Sources.
    this.level.sources.forEach((s, i) => {
      const idx = this.index(s.at);
      const waited = (this.sourceWait[i] ?? 0) + 1;
      if (waited >= s.interval && !this.main.has(idx)) {
        this.main.set(idx, { id: this.nextId++, spec: structuredClone(s.piece) });
        this.sourceWait[i] = 0;
      } else {
        this.sourceWait[i] = waited;
      }
    });

    if (this.status === 'running' && this.isComplete()) {
      this.status = 'complete';
      this.completedAt = this.beat;
    }
  }

  private deliver(idx: number, piece: Piece): void {
    const st = this.statics.get(idx);
    if (st?.kind !== 'dock') return;
    const dock = this.level.docks[st.i]!;
    if (sameSpec(piece.spec, dock.piece)) {
      this.delivered[st.i] = (this.delivered[st.i] ?? 0) + 1;
      this.departures.push({ piece, at: this.cellOf(idx), reason: 'delivered' });
      return;
    }
    if (this.wrong) return; // first wrong piece wins; the run is pausing anyway
    this.status = 'wrong';
    this.wrong = { at: this.cellOf(idx), piece, expected: dock.piece, message: wrongPieceMessage(piece.spec, dock.piece) };
  }
}

const COLOR_NAME: Record<Color, string> = { raw: 'untinted', magenta: 'magenta', cyan: 'cyan', violet: 'violet' };

/** One plain sentence saying why a piece does not fit an order. */
export function wrongPieceMessage(got: PieceSpec, want: PieceSpec): string {
  if (want.kind === 'product') {
    if (got.kind !== 'product') return `This ${got.kind} still needs to be fused`;
    if (got.core !== want.core) return `This product's core is ${COLOR_NAME[got.core]}; the order needs ${COLOR_NAME[want.core]}`;
    return `This product's shell is ${COLOR_NAME[got.shell]}; the order needs ${COLOR_NAME[want.shell]}`;
  }
  if (got.kind === 'product') return `This product is fused; the order needs loose ${want.kind}s`;
  if (got.kind !== want.kind) return `This is a ${got.kind}; the order needs ${want.kind}s`;
  if (got.color === 'raw') return `This ${got.kind} is still untinted`;
  return `This ${got.kind} is ${COLOR_NAME[got.color]}; the order needs ${COLOR_NAME[want.color]}`;
}

export interface Score {
  speed: number;
  cost: number;
  space: number;
}

export function layoutCost(layout: Layout): number {
  let cost = 0;
  for (const part of layout.values()) cost += PART_COST[part.kind];
  return cost;
}

/** Runs a layout to completion. Returns null if it never fills the order. */
export function evaluate(level: LevelDef, layout: Layout, maxBeats = 2000): Score | null {
  const sim = new Sim(level, layout);
  while (sim.status === 'running' && sim.beat < maxBeats) sim.step();
  if (sim.status !== 'complete' || sim.completedAt === null) return null;
  return { speed: sim.completedAt, cost: layoutCost(layout), space: layout.size };
}

