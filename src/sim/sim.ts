/**
 * The factory simulation. Fully deterministic: the same level and layout always
 * give the same result. Time advances in whole beats through step().
 *
 * Every tile holds pieces in named slots. Most parts have one moving slot,
 * `main`. A fuse also holds a waiting core and shell, a mixer a waiting magenta
 * and cyan piece, a bridge one piece per lane (`h`, `v`).
 *
 * Rules of one beat, in order:
 * 1. Every piece in a moving slot wants to move one tile:
 *    - rail, tint, press, recycler, fuse and mixer outputs: their direction;
 *    - source: its direction;
 *    - split: left and right of its direction, in turn; if the side whose turn
 *      it is cannot take the piece now and the other can, it uses the other;
 *    - sorter: straight on if the piece matches its filter, else to its right;
 *    - bridge: straight across, the way the piece came in.
 * 2. The receiving tile decides if it can take that piece (see accepts()).
 *    A part never takes a piece through one of its own output sides, so two
 *    tiles never swap pieces head-on.
 * 3. If several pieces want the same slot (a merge), one wins: the inputs take
 *    turns clockwise, starting after the side that won last time. The turn only
 *    passes when the winner really moves, so merging is fair and alternating.
 * 4. A winner moves if its target slot is empty, or is emptied on the same
 *    beat. A closed loop of full tiles turns as one.
 * 5. Moves happen together. On entering: a tint recolours a loose piece, a
 *    press turns a core into a shell or back, a recycler turns any piece into a
 *    raw one of the same shape (a product becomes a raw core). A dock checks
 *    each piece: a match is delivered, a wrong piece pauses the run.
 * 6. A fuse holding a core and a shell, or a mixer holding a magenta and a cyan
 *    piece, with an empty output, combines them. A mixer's violet piece has the
 *    shape of its magenta piece.
 * 7. A source emits when at least `interval` beats have passed since its last
 *    piece and its own slot is empty.
 */

import { CLOCKWISE, COUNTER, OPPOSITE, sameSpec, step as stepCell } from './grid';
import {
  PART_COST,
  isSorter,
  type Cell,
  type Color,
  type Dir,
  type Layout,
  type LevelDef,
  type Part,
  type PartKind,
  type Piece,
  type PieceSpec,
} from './types';

export type SimStatus = 'running' | 'wrong' | 'complete';

/** Slot a piece occupies inside a tile. */
export type SlotKind = 'main' | 'core' | 'shell' | 'mag' | 'cya' | 'h' | 'v';

const MOVING: ReadonlySet<SlotKind> = new Set(['main', 'h', 'v']);

export interface PlacedPiece {
  piece: Piece;
  at: Cell;
  slot: SlotKind;
}

export interface Departure {
  piece: Piece;
  at: Cell;
  reason: 'delivered' | 'fused' | 'mixed';
}

export interface WrongPiece {
  at: Cell;
  piece: Piece;
  expected: PieceSpec;
  message: string;
}

type Mover = {
  idx: number;
  slot: SlotKind;
  key: string;
  piece: Piece;
  dir: Dir;
  target: number | null;
  tslot: SlotKind | 'dock' | null;
};

type Static = { kind: 'blocked' } | { kind: 'source'; i: number } | { kind: 'dock'; i: number };

const TINT_COLOR: Partial<Record<PartKind, Color>> = {
  'tint-magenta': 'magenta',
  'tint-cyan': 'cyan',
};

/** Sides a part sends pieces out of; it never takes pieces in through them. */
export function outputSides(part: Part): Dir[] {
  if (part.kind === 'split') return [COUNTER[part.out], CLOCKWISE[part.out]];
  if (isSorter(part.kind)) return [part.out, CLOCKWISE[part.out]];
  if (part.kind === 'bridge') return [];
  return [part.out];
}

/** Does a sorter's filter match this piece? Colour filters match loose pieces only. */
export function sorterMatches(kind: PartKind, spec: PieceSpec): boolean {
  switch (kind) {
    case 'sorter-core':
      return spec.kind === 'core';
    case 'sorter-shell':
      return spec.kind === 'shell';
    case 'sorter-product':
      return spec.kind === 'product';
    case 'sorter-magenta':
      return spec.kind !== 'product' && spec.color === 'magenta';
    case 'sorter-cyan':
      return spec.kind !== 'product' && spec.color === 'cyan';
    case 'sorter-violet':
      return spec.kind !== 'product' && spec.color === 'violet';
    case 'sorter-raw':
      return spec.kind !== 'product' && spec.color === 'raw';
    default:
      return false;
  }
}

/** Consecutive blocked beats before a jam is shown. */
export const JAM_BEATS = 3;

const key = (idx: number, slot: SlotKind): string => `${idx}:${slot}`;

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
  /** All pieces, by "idx:slot". */
  private slots = new Map<string, Piece>();
  /** Direction of travel of pieces on bridges, by "idx:slot". */
  private travel = new Map<string, Dir>();
  /** Which side a split sends to next: 0 = left, 1 = right. */
  private splitTurn = new Map<number, 0 | 1>();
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

  private split(k: string): { idx: number; slot: SlotKind } {
    const [a, b] = k.split(':');
    return { idx: Number(a), slot: b as SlotKind };
  }

  /** Every piece on the floor, in a stable order. */
  pieces(): PlacedPiece[] {
    const out: PlacedPiece[] = [];
    for (const [k, piece] of this.slots) {
      const { idx, slot } = this.split(k);
      out.push({ piece, at: this.cellOf(idx), slot });
    }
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
    for (const k of [...this.slots.keys()]) {
      const { idx } = this.split(k);
      if (this.statics.get(idx)?.kind === 'source') continue;
      const before = old.get(idx);
      const after = this.layout.get(idx);
      if (!after || !before || before.kind !== after.kind) {
        this.slots.delete(k);
        this.travel.delete(k);
      }
    }
    this.blockedFor.clear();
  }

  /** Puts a piece on a tile's main slot (tests, stress scene). Returns false if the tile can't hold it. */
  place(cell: Cell, spec: PieceSpec): boolean {
    const idx = this.index(cell);
    if (!this.layout.has(idx) || this.slots.has(key(idx, 'main'))) return false;
    this.slots.set(key(idx, 'main'), { id: this.nextId++, spec: structuredClone(spec) });
    return true;
  }

  /** The piece in a tile's main slot, if any. */
  pieceAt(cell: Cell, slot: SlotKind = 'main'): Piece | undefined {
    return this.slots.get(key(this.index(cell), slot));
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
  private accepts(from: number, dir: Dir, piece: Piece): { target: number | null; tslot: Mover['tslot'] } {
    const cell = stepCell(this.cellOf(from), dir);
    if (!this.inBounds(cell)) return { target: null, tslot: null };
    const target = this.index(cell);
    const st = this.statics.get(target);
    if (st) return { target, tslot: st.kind === 'dock' ? 'dock' : null };
    const part = this.layout.get(target);
    if (!part) return { target, tslot: null };
    const enteringSide = OPPOSITE[dir];
    if (outputSides(part).includes(enteringSide)) return { target, tslot: null };
    const spec = piece.spec;
    switch (part.kind) {
      case 'rail':
      case 'split':
      case 'recycler':
        return { target, tslot: 'main' };
      case 'tint-magenta':
      case 'tint-cyan':
      case 'press':
        return { target, tslot: spec.kind === 'product' ? null : 'main' };
      case 'fuse':
        return { target, tslot: spec.kind === 'product' ? null : spec.kind };
      case 'mixer':
        if (spec.kind === 'product') return { target, tslot: null };
        return { target, tslot: spec.color === 'magenta' ? 'mag' : spec.color === 'cyan' ? 'cya' : null };
      case 'bridge':
        return { target, tslot: dir === 'E' || dir === 'W' ? 'h' : 'v' };
      default:
        if (isSorter(part.kind)) return { target, tslot: 'main' };
        return { target, tslot: null };
    }
  }

  /** The direction a piece in a moving slot wants to go, or null. */
  private wantDir(idx: number, slot: SlotKind, piece: Piece): Dir | null {
    const st = this.statics.get(idx);
    if (st?.kind === 'source') return this.level.sources[st.i]?.out ?? null;
    const part = this.layout.get(idx);
    if (!part) return null;
    if (part.kind === 'bridge') return this.travel.get(key(idx, slot)) ?? null;
    if (isSorter(part.kind)) return sorterMatches(part.kind, piece.spec) ? part.out : CLOCKWISE[part.out];
    if (part.kind === 'split') {
      const sides = outputSides(part);
      const turn = this.splitTurn.get(idx) ?? 0;
      const first = sides[turn]!;
      const other = sides[1 - turn]!;
      // Skip a side that cannot take the piece now if the other can.
      const free = (d: Dir): boolean => {
        const a = this.accepts(idx, d, piece);
        if (a.target === null || a.tslot === null) return false;
        return a.tslot === 'dock' || !this.slots.has(key(a.target, a.tslot));
      };
      return !free(first) && free(other) ? other : first;
    }
    return part.out;
  }

  /** Advance one beat. Does nothing while paused on a wrong piece or once complete. */
  step(): void {
    if (this.status !== 'running') return;
    this.beat += 1;
    this.departures = [];

    // 1-2. Who wants to go where.
    const movers = new Map<string, Mover>();
    for (const [k, piece] of this.slots) {
      const { idx, slot } = this.split(k);
      if (!MOVING.has(slot)) continue;
      const dir = this.wantDir(idx, slot, piece);
      if (!dir) continue;
      const { target, tslot } = this.accepts(idx, dir, piece);
      movers.set(k, { idx, slot, key: k, piece, dir, target, tslot });
    }

    // 3. One winner per target slot, taking turns clockwise.
    const contenders = new Map<string, Mover[]>();
    for (const m of movers.values()) {
      if (m.target === null || m.tslot === null) continue;
      const tk = `${m.target}:${m.tslot}`;
      const list = contenders.get(tk) ?? [];
      list.push(m);
      contenders.set(tk, list);
    }
    const winners = new Map<string, Mover>(); // by mover key
    for (const [tk, list] of contenders) {
      const last = this.lastWinner.get(tk) ?? 'W';
      let pick = list[0]!;
      let best = 5;
      for (const m of list) {
        const side = OPPOSITE[m.dir];
        let d: Dir = last;
        let rank = 0;
        do {
          d = CLOCKWISE[d];
          rank += 1;
        } while (d !== side && rank < 5);
        if (rank < best) {
          best = rank;
          pick = m;
        }
      }
      winners.set(pick.key, pick);
    }

    // 4. Does each winner move? Follow the chain; a closed loop moves.
    const state = new Map<string, 'visiting' | boolean>();
    const moves = (m: Mover): boolean => {
      const known = state.get(m.key);
      if (known === 'visiting') return true; // closed loop
      if (known !== undefined) return known;
      state.set(m.key, 'visiting');
      let ok: boolean;
      if (m.tslot === 'dock') ok = true;
      else {
        const tk = key(m.target!, m.tslot!);
        if (!this.slots.has(tk)) ok = true;
        else {
          const occupant = movers.get(tk);
          ok = !!occupant && winners.has(occupant.key) && moves(occupant);
        }
      }
      state.set(m.key, ok);
      return ok;
    };
    const moving: Mover[] = [];
    for (const m of winners.values()) if (moves(m)) moving.push(m);

    // Jam bookkeeping: a piece that cannot move for its own reason (refused,
    // or a waiting slot that stays full) marks the tile that causes it.
    const causes = new Set<number>();
    for (const m of movers.values()) {
      if (state.get(m.key) === true) continue;
      if (m.target === null || m.tslot === null) {
        causes.add(m.target !== null && this.layout.has(m.target) ? m.target : m.idx);
      } else if (m.tslot !== 'dock' && !MOVING.has(m.tslot) && winners.has(m.key)) {
        causes.add(m.target);
      }
    }
    const nextBlocked = new Map<number, number>();
    for (const idx of causes) nextBlocked.set(idx, (this.blockedFor.get(idx) ?? 0) + 1);
    this.blockedFor = nextBlocked;

    // 5. Apply all moves together.
    for (const m of moving) {
      this.slots.delete(m.key);
      this.travel.delete(m.key);
      const part = this.layout.get(m.idx);
      if (part?.kind === 'split') {
        const sides = outputSides(part);
        this.splitTurn.set(m.idx, m.dir === sides[0] ? 1 : 0);
      }
    }
    for (const m of moving) {
      this.lastWinner.set(`${m.target}:${m.tslot}`, OPPOSITE[m.dir]);
      const target = m.target!;
      const piece = m.piece;
      if (m.tslot === 'dock') {
        this.deliver(target, piece);
        continue;
      }
      const part = this.layout.get(target);
      this.transform(part?.kind, piece);
      const tk = key(target, m.tslot!);
      this.slots.set(tk, piece);
      if (part?.kind === 'bridge') this.travel.set(tk, m.dir);
    }

    // 6. Fuse and mix.
    for (const [idx, part] of this.layout) {
      if (this.slots.has(key(idx, 'main'))) continue;
      if (part.kind === 'fuse') {
        const core = this.slots.get(key(idx, 'core'));
        const shell = this.slots.get(key(idx, 'shell'));
        if (!core || !shell || core.spec.kind !== 'core' || shell.spec.kind !== 'shell') continue;
        this.slots.delete(key(idx, 'core'));
        this.slots.delete(key(idx, 'shell'));
        this.departures.push({ piece: shell, at: this.cellOf(idx), reason: 'fused' });
        this.slots.set(key(idx, 'main'), { id: core.id, spec: { kind: 'product', core: core.spec.color, shell: shell.spec.color } });
      } else if (part.kind === 'mixer') {
        const mag = this.slots.get(key(idx, 'mag'));
        const cya = this.slots.get(key(idx, 'cya'));
        if (!mag || !cya || mag.spec.kind === 'product') continue;
        this.slots.delete(key(idx, 'mag'));
        this.slots.delete(key(idx, 'cya'));
        this.departures.push({ piece: cya, at: this.cellOf(idx), reason: 'mixed' });
        this.slots.set(key(idx, 'main'), { id: mag.id, spec: { kind: mag.spec.kind, color: 'violet' } });
      }
    }

    // 7. Sources.
    this.level.sources.forEach((s, i) => {
      const k = key(this.index(s.at), 'main');
      const waited = (this.sourceWait[i] ?? 0) + 1;
      if (waited >= s.interval && !this.slots.has(k)) {
        this.slots.set(k, { id: this.nextId++, spec: structuredClone(s.piece) });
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

  /** What a part does to a piece entering it. */
  private transform(kind: PartKind | undefined, piece: Piece): void {
    const spec = piece.spec;
    if (!kind) return;
    const tint = TINT_COLOR[kind];
    if (tint && spec.kind !== 'product') piece.spec = { kind: spec.kind, color: tint };
    else if (kind === 'press' && spec.kind !== 'product') piece.spec = { kind: spec.kind === 'core' ? 'shell' : 'core', color: spec.color };
    else if (kind === 'recycler') piece.spec = { kind: spec.kind === 'shell' ? 'shell' : 'core', color: 'raw' };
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
