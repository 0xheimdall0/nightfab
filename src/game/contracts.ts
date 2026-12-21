/**
 * Endless contracts: levels made from a number.
 *
 * - Contract n is generated from a seed made of n and the machines the player
 *   had when it was first offered (its "kit"), so it never changes.
 * - The generator builds a working factory first (a recipe tree: sources,
 *   machines, joins, splits), lays out the floor around it, then runs the
 *   simulation: only a factory that fills the order is kept. Its score sets
 *   the targets, so every target is reachable.
 * - Difficulty grows slowly with n; nothing expires, a contract can be skipped.
 */

import { CLOCKWISE, COUNTER, OPPOSITE, dirBetween, step } from '../sim/grid';
import { DISTRICTS, levelsOf } from '../districts';
import { t } from '../i18n/en';
import type { Save } from '../platform/save';
import type { Character, LoadedLevel } from '../sim/level';
import { evaluate, layoutCost } from '../sim/sim';
import type { Cell, Color, Dir, DockDef, Layout, LevelDef, PartKind, PieceSpec, SourceDef } from '../sim/types';

export type Op = 'tint-magenta' | 'tint-cyan' | 'press' | 'recycler';
export type Machine = Op | 'fuse' | 'mixer' | 'split' | 'bridge';

/** What the player can be asked to use, by finished district. */
export const KIT_BY_DISTRICT: Record<string, Machine[]> = {
  d9: ['tint-magenta', 'tint-cyan', 'fuse'],
  gr: ['split', 'bridge'],
  sp: ['press', 'mixer'],
  cr: ['recycler'],
  sw: [],
};

type Node =
  | { t: 'src'; spec: PieceSpec; interval: number; ops: Op[] }
  | { t: 'join'; op: 'fuse' | 'mixer'; a: Node; b: Node; ops: Op[] }
  | { t: 'fork'; spec: PieceSpec; a: Op[]; b: Op[]; join: 'fuse' | 'mixer'; ops: Op[] };

/** One dock fed by a tree, or two docks fed by one split source. */
type Plan = { t: 'dock'; node: Node } | { t: 'forkDocks'; spec: PieceSpec; a: Op[]; b: Op[] };

export interface Contract {
  n: number;
  level: LoadedLevel;
  /** Which template made it (for the nudge). */
  template: string;
}

// ---------- random ----------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------- pieces ----------

const raw = (kind: 'core' | 'shell'): PieceSpec => ({ kind, color: 'raw' });

export function applyOp(spec: PieceSpec, op: Op): PieceSpec | null {
  switch (op) {
    case 'tint-magenta':
    case 'tint-cyan':
      return spec.kind === 'product' ? null : { kind: spec.kind, color: op === 'tint-magenta' ? 'magenta' : 'cyan' };
    case 'press':
      return spec.kind === 'product' ? null : { kind: spec.kind === 'core' ? 'shell' : 'core', color: spec.color };
    case 'recycler':
      return spec.kind === 'product' ? raw('core') : { kind: spec.kind, color: 'raw' };
  }
}

function applyOps(spec: PieceSpec | null, ops: Op[]): PieceSpec | null {
  let s = spec;
  for (const op of ops) s = s ? applyOp(s, op) : null;
  return s;
}

function join(op: 'fuse' | 'mixer', a: PieceSpec | null, b: PieceSpec | null): PieceSpec | null {
  if (!a || !b || a.kind === 'product' || b.kind === 'product') return null;
  if (op === 'fuse') return a.kind === 'core' && b.kind === 'shell' ? { kind: 'product', core: a.color, shell: b.color } : null;
  return a.color === 'magenta' && b.color === 'cyan' ? { kind: a.kind, color: 'violet' } : null;
}

export function output(node: Node): PieceSpec | null {
  switch (node.t) {
    case 'src':
      return applyOps(node.spec, node.ops);
    case 'join':
      return applyOps(join(node.op, output(node.a), output(node.b)), node.ops);
    case 'fork':
      return applyOps(join(node.join, applyOps(node.spec, node.a), applyOps(node.spec, node.b)), node.ops);
  }
}

export function machinesOf(node: Node, into: Set<string>): Set<string> {
  const ops = (o: Op[]): void => o.forEach((x) => into.add(x));
  if (node.t === 'src') ops(node.ops);
  else if (node.t === 'join') {
    into.add(node.op);
    ops(node.ops);
    machinesOf(node.a, into);
    machinesOf(node.b, into);
  } else {
    into.add('split');
    into.add(node.join);
    ops(node.a);
    ops(node.b);
    ops(node.ops);
  }
  return into;
}

// ---------- recipes ----------

interface Template {
  name: string;
  needs: Machine[];
  /** Rough difficulty, 1 (one machine) to 5. */
  weight: number;
  make(r: () => number): Plan;
}

const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
const tint = (r: () => number): Op => (r() < 0.5 ? 'tint-magenta' : 'tint-cyan');
const maybe = (r: () => number, p: number, op: Op): Op[] => (r() < p ? [op] : []);
const src = (spec: PieceSpec, ops: Op[], interval = 2): Node => ({ t: 'src', spec, interval, ops });

const TEMPLATES: Template[] = [
  { name: 'tint', needs: ['tint-magenta', 'tint-cyan'], weight: 1, make: (r) => ({ t: 'dock', node: src(raw(r() < 0.6 ? 'core' : 'shell'), [tint(r)], 1) }) },
  {
    name: 'fuse',
    needs: ['fuse', 'tint-magenta', 'tint-cyan'],
    weight: 2,
    make: (r) => ({ t: 'dock', node: { t: 'join', op: 'fuse', a: src(raw('core'), maybe(r, 0.6, tint(r))), b: src(raw('shell'), maybe(r, 0.6, tint(r))), ops: [] } }),
  },
  {
    name: 'two-docks',
    needs: ['tint-magenta', 'tint-cyan'],
    weight: 2,
    make: (r) => ({ t: 'dock', node: src(raw('core'), ['tint-magenta'], 2) }),
  },
  {
    name: 'split-docks',
    needs: ['split', 'tint-magenta', 'tint-cyan'],
    weight: 2,
    make: (r) => ({ t: 'forkDocks', spec: raw(r() < 0.7 ? 'core' : 'shell'), a: ['tint-magenta'], b: r() < 0.5 ? ['tint-cyan'] : [] }),
  },
  { name: 'press', needs: ['press'], weight: 1, make: (r) => ({ t: 'dock', node: src(raw('core'), ['press', ...maybe(r, 0.5, tint(r))], 1) }) },
  {
    name: 'split-fuse',
    needs: ['split', 'press', 'fuse'],
    weight: 3,
    make: (r) => ({ t: 'dock', node: { t: 'fork', spec: raw('core'), a: maybe(r, 0.5, tint(r)), b: ['press', ...maybe(r, 0.5, tint(r))], join: 'fuse', ops: [] } }),
  },
  {
    name: 'mix',
    needs: ['mixer', 'tint-magenta', 'tint-cyan'],
    weight: 3,
    make: (r) => {
      const shape = r() < 0.5 ? 'core' : 'shell';
      return { t: 'dock', node: { t: 'join', op: 'mixer', a: src(raw(shape), ['tint-magenta']), b: src(raw(pick(r, ['core', 'shell'] as const)), ['tint-cyan']), ops: [] } };
    },
  },
  {
    name: 'split-mix',
    needs: ['split', 'mixer', 'tint-magenta', 'tint-cyan'],
    weight: 3,
    make: (r) => ({ t: 'dock', node: { t: 'fork', spec: raw('core'), a: ['tint-magenta'], b: ['tint-cyan'], join: 'mixer', ops: maybe(r, 0.4, 'press') } }),
  },
  {
    name: 'mix-fuse',
    needs: ['mixer', 'fuse', 'tint-magenta', 'tint-cyan'],
    weight: 4,
    make: (r) => ({
      t: 'dock',
      node: {
        t: 'join',
        op: 'fuse',
        a: { t: 'join', op: 'mixer', a: src(raw('core'), ['tint-magenta']), b: src(raw('core'), ['tint-cyan']), ops: [] },
        b: src(raw('shell'), maybe(r, 0.6, tint(r))),
        ops: [],
      },
    }),
  },
  {
    name: 'recycle',
    needs: ['recycler'],
    weight: 2,
    make: (r) => {
      const from: PieceSpec = r() < 0.5 ? { kind: 'product', core: pick(r, ['magenta', 'cyan', 'violet'] as Color[]), shell: pick(r, ['magenta', 'cyan'] as Color[]) } : { kind: 'core', color: pick(r, ['magenta', 'cyan', 'violet'] as Color[]) };
      return { t: 'dock', node: src(from, ['recycler', ...maybe(r, 0.5, 'press')], 2) };
    },
  },
  {
    name: 'recycle-fuse',
    needs: ['recycler', 'fuse', 'press'],
    weight: 4,
    make: (r) => ({
      t: 'dock',
      node: { t: 'join', op: 'fuse', a: src({ kind: 'product', core: 'violet', shell: 'magenta' }, ['recycler', ...maybe(r, 0.5, tint(r))]), b: src({ kind: 'core', color: 'magenta' }, ['recycler', 'press']), ops: [] },
    }),
  },
];

// ---------- layout ----------

const COLS = 7;
const ROWS = 8;
const DIRS: Dir[] = ['N', 'E', 'S', 'W'];

class Board {
  parts: Layout = new Map();
  used = new Set<number>();
  sources: SourceDef[] = [];
  docks: DockDef[] = [];
  constructor(readonly r: () => number) {}

  key(c: Cell): number {
    return c.r * COLS + c.c;
  }
  inside(c: Cell): boolean {
    return c.c >= 0 && c.r >= 0 && c.c < COLS && c.r < ROWS;
  }
  free(c: Cell): boolean {
    return this.inside(c) && !this.used.has(this.key(c));
  }
  take(c: Cell): void {
    this.used.add(this.key(c));
  }
  setPart(c: Cell, kind: PartKind, out: Dir): void {
    this.take(c);
    this.parts.set(this.key(c), { kind, out });
  }

  /** Cells strictly between a and b, shortest, random among ties; null if none. */
  path(a: Cell, b: Cell): Cell[] | null {
    const prev = new Map<number, number>();
    const start = this.key(a);
    const goal = this.key(b);
    const queue = [a];
    prev.set(start, -1);
    // One direction order per path: straight runs and clean corners, not staircases.
    const dirs = [...DIRS].sort(() => this.r() - 0.5);
    while (queue.length) {
      const cur = queue.shift()!;
      for (const d of dirs) {
        const n = step(cur, d);
        if (!this.inside(n)) continue;
        const k = this.key(n);
        if (prev.has(k)) continue;
        if (k === goal) {
          prev.set(k, this.key(cur));
          const out: Cell[] = [];
          let at = prev.get(k)!;
          while (at !== start) {
            out.unshift({ c: at % COLS, r: Math.floor(at / COLS) });
            at = prev.get(at)!;
          }
          return out;
        }
        if (!this.free(n)) continue;
        prev.set(k, this.key(cur));
        queue.push(n);
      }
    }
    return null;
  }

  /** Random free cell matching a test. */
  cell(test: (c: Cell) => boolean): Cell | null {
    const all: Cell[] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.free({ c, r }) && test({ c, r })) all.push({ c, r });
    return all.length ? pick(this.r, all) : null;
  }

  /**
   * Lays parts along `cells` from `from` to `to`: each cell points to the next,
   * ops go on the first cells. `from` gets its direction unless it is fixed.
   */
  lay(from: Cell, cells: Cell[], to: Cell, ops: Op[], fromFixed: boolean): boolean {
    if (cells.length < ops.length) return false;
    const chain = [from, ...cells, to];
    for (let i = 0; i < chain.length - 1; i++) {
      const d = dirBetween(chain[i]!, chain[i + 1]!);
      if (!d) return false;
      if (i === 0) {
        if (fromFixed) continue;
        const s = this.sources.find((x) => x.at.c === from.c && x.at.r === from.r);
        if (s) s.out = d;
        else {
          const p = this.parts.get(this.key(from));
          if (!p) return false;
          p.out = d;
        }
        continue;
      }
      const op = ops[i - 1];
      this.setPart(chain[i]!, op ?? 'rail', d);
    }
    return true;
  }

  addSource(spec: PieceSpec, interval: number, near: Cell, minDist: number): Cell | null {
    const edge = (c: Cell): boolean => c.r === 0 || c.c === 0 || c.c === COLS - 1 || (c.r < 3 && this.r() < 0.3);
    const at = this.cell((c) => edge(c) && Math.abs(c.c - near.c) + Math.abs(c.r - near.r) >= minDist);
    if (!at) return null;
    this.take(at);
    this.sources.push({ at, out: 'S', piece: spec, interval });
    return at;
  }
}

/** Builds `node` so that its pieces flow into `target`; `last` forces the cell before target. */
function realize(b: Board, node: Node, target: Cell, last: Cell | null = null, lastOut: Dir | null = null): boolean {
  const end = last ?? target;
  if (node.t === 'src') {
    const s = b.addSource(node.spec, node.interval, end, node.ops.length + 2);
    if (!s) return false;
    const mid = b.path(s, end);
    if (!mid) return false;
    const cells = last ? [...mid, last] : mid;
    if (!b.lay(s, cells, target, node.ops, false)) return false;
    if (last && lastOut) b.parts.get(b.key(last))!.out = lastOut;
    return true;
  }
  // The join (or the fork's join) goes near the target, its output path first.
  const j = b.cell((c) => {
    const d = Math.abs(c.c - end.c) + Math.abs(c.r - end.r);
    return d >= 1 && d <= 3 && c.r >= 2;
  });
  if (!j) return false;
  b.take(j);
  const outPath = b.path(j, end);
  if (!outPath) return false;
  const kind = node.t === 'join' ? node.op : node.join;
  b.setPart(j, kind, 'S');
  if (!b.lay(j, last ? [...outPath, last] : outPath, target, node.ops, false)) return false;
  if (last && lastOut) b.parts.get(b.key(last))!.out = lastOut;
  if (node.t === 'join') return realize(b, node.a, j) && realize(b, node.b, j);

  // Fork: one source, a split, two branches into the join.
  for (let tries = 0; tries < 12; tries++) {
    const p = b.cell((c) => Math.abs(c.c - j.c) + Math.abs(c.r - j.r) <= 4);
    if (!p) return false;
    const d = pick(b.r, DIRS);
    const pa = step(p, COUNTER[d]);
    const pb = step(p, CLOCKWISE[d]);
    const before = step(p, OPPOSITE[d]);
    if (!b.free(pa) || !b.free(pb) || !b.free(before)) continue;
    b.setPart(p, 'split', d);
    b.take(pa);
    b.take(pb);
    b.take(before);
    const branch = (start: Cell, ops: Op[]): boolean => {
      const mid = b.path(start, j);
      if (!mid) return false;
      // The first branch cell is a part too: lay from it, then fix its kind.
      const all = [start, ...mid];
      if (all.length < ops.length) return false;
      const chain = [...all, j];
      for (let i = 0; i < all.length; i++) b.setPart(all[i]!, ops[i] ?? 'rail', dirBetween(chain[i]!, chain[i + 1]!)!);
      return true;
    };
    if (!branch(pa, node.a) || !branch(pb, node.b)) return false;
    b.used.delete(b.key(before));
    return realize(b, { t: 'src', spec: node.spec, interval: 1, ops: [] }, p, before, d);
  }
  return false;
}

function realizePlan(b: Board, plan: Plan, count: number): boolean {
  const dockCell = (): Cell | null => b.cell((c) => c.r >= 4 && c.r <= ROWS - 1);
  if (plan.t === 'dock') {
    const spec = output(plan.node);
    const at = dockCell();
    if (!spec || !at) return false;
    b.take(at);
    b.docks.push({ at, piece: spec, count });
    return realize(b, plan.node, at);
  }
  const a = applyOps(plan.spec, plan.a);
  const c = applyOps(plan.spec, plan.b);
  const d1 = dockCell();
  if (!a || !c || !d1) return false;
  b.take(d1);
  const d2 = b.cell((x) => x.r >= 4 && Math.abs(x.c - d1.c) + Math.abs(x.r - d1.r) >= 3);
  if (!d2) return false;
  b.take(d2);
  b.docks.push({ at: d1, piece: a, count }, { at: d2, piece: c, count });
  // Split near the middle, between the docks.
  for (let tries = 0; tries < 12; tries++) {
    const p = b.cell((x) => x.r >= 2 && x.r <= 5);
    if (!p) return false;
    const d = pick(b.r, DIRS);
    const pa = step(p, COUNTER[d]);
    const pb = step(p, CLOCKWISE[d]);
    const before = step(p, OPPOSITE[d]);
    if (!b.free(pa) || !b.free(pb) || !b.free(before)) continue;
    b.setPart(p, 'split', d);
    b.take(pa);
    b.take(pb);
    b.take(before);
    const branch = (start: Cell, ops: Op[], dock: Cell): boolean => {
      const mid = b.path(start, dock);
      if (!mid) return false;
      const all = [start, ...mid];
      if (all.length < ops.length) return false;
      const chain = [...all, dock];
      for (let i = 0; i < all.length; i++) b.setPart(all[i]!, ops[i] ?? 'rail', dirBetween(chain[i]!, chain[i + 1]!)!);
      return true;
    };
    if (!branch(pa, plan.a, d1) || !branch(pb, plan.b, d2)) return false;
    b.used.delete(b.key(before));
    return realize(b, { t: 'src', spec: plan.spec, interval: 1, ops: [] }, p, before, d);
  }
  return false;
}

// ---------- contracts ----------

/** Clients who may send contracts, once the player has met them. */
const CLIENTS: Character[] = ['vey', 'pip', 'kessler', 'halden', 'orla'];

/** Two series of contracts: standard (`ct-n`) and hard (`hc-n`), numbered apart. */
export type Series = 'ct' | 'hc';
export const contractId = (n: number, series: Series = 'ct'): string => `${series}-${n}`;
export const isContract = (id: string): boolean => /^(ct|hc)-\d+$/.test(id);

/** Two words picked by the number: the same name every time. */
export function contractTitle(n: number): string {
  const c = t.contracts;
  const a = c.first[(n * 7) % c.first.length]!;
  const b = c.second[(n * 11 + Math.floor(n / c.first.length)) % c.second.length]!;
  return `${a} ${b}`;
}

/** "6 magenta cores and 4 × violet core in cyan shell". */
export function describeOrder(docks: readonly DockDef[]): string {
  const c = t.contracts;
  const name = (col: Color): string => c.colour[col] ?? col;
  return docks
    .map((d) => {
      const p = d.piece;
      if (p.kind === 'product') return c.product(d.count, name(p.core), name(p.shell));
      return p.kind === 'core' ? c.core(d.count, name(p.color)) : c.shell(d.count, name(p.color));
    })
    .join(c.and);
}

/** The machines a kit string allows ("tint-magenta,fuse,..."). */
export function kitFor(finishedDistricts: readonly string[], clients: readonly Character[] = []): string {
  const machines = finishedDistricts.flatMap((d) => KIT_BY_DISTRICT[d] ?? []).join(',');
  return clients.length ? `${machines};${clients.join(',')}` : machines;
}

const districtDone = (save: Save, levels: readonly LoadedLevel[], i: number): boolean => {
  const idxs = levelsOf(levels, DISTRICTS[i]!);
  return idxs.length > 0 && idxs.every((k) => save.levels[levels[k]!.def.id]?.completed);
};

/** Contracts open once every Dock 9 factory is online. */
export function contractsOpen(save: Save, levels: readonly LoadedLevel[]): boolean {
  return districtDone(save, levels, 0);
}

/** What a contract offered now is made with: machines of finished districts, clients met so far. */
export function kitNow(save: Save, levels: readonly LoadedLevel[]): string {
  const districts = DISTRICTS.filter((_, i) => districtDone(save, levels, i)).map((d) => d.id);
  const met = new Set(levels.filter((l) => save.levels[l.def.id]?.completed).map((l) => l.from));
  return kitFor(districts, CLIENTS.filter((c) => met.has(c)));
}

/** Hard contracts open once The Crown is done: every machine is known by then. */
export function hardOpen(save: Save, levels: readonly LoadedLevel[]): boolean {
  return districtDone(save, levels, 3);
}

/** The contract on offer: the first one neither finished nor skipped. */
export function currentContract(save: Save, series: Series = 'ct'): number {
  let n = 1;
  for (;;) {
    const p = save.levels[contractId(n, series)];
    if (!p || (!p.completed && !p.skipped)) return n;
    n++;
  }
}

/** Contracts already finished or skipped, newest first. */
export function pastContracts(save: Save, series: Series = 'ct'): number[] {
  const out: number[] = [];
  for (let n = currentContract(save, series) - 1; n >= 1; n--) out.push(n);
  return out;
}

/**
 * Contract n for this save: its kit is fixed the first time it is asked for
 * (the save is changed then; the caller persists).
 */
export function contractFor(save: Save, levels: readonly LoadedLevel[], n: number, series: Series = 'ct'): Contract | null {
  const key = series === 'ct' ? String(n) : contractId(n, series);
  if (!save.contracts.kits[key]) {
    if (!(series === 'ct' ? contractsOpen(save, levels) : hardOpen(save, levels))) return null;
    save.contracts.kits[key] = kitNow(save, levels);
  }
  return makeContract(n, save.contracts.kits[key]!, series === 'hc');
}

/**
 * Generates contract n for a kit. Deterministic. Returns null only if no
 * template fits the kit (needs at least the Dock 9 machines).
 */
export function makeContract(n: number, kit: string, hard = false): Contract | null {
  const [machinePart = '', clientPart = ''] = kit.split(';');
  const allowed = new Set(machinePart.split(',').filter(Boolean));
  const clients = clientPart.split(',').filter((c): c is Character => (CLIENTS as string[]).includes(c));
  const fits = TEMPLATES.filter((tp) => tp.needs.every((m) => allowed.has(m)));
  if (!fits.length) return null;
  // Harder templates come in as n grows; easy ones stay possible.
  const cap = Math.min(5, 1 + Math.floor(n / 2));
  // Hard: two big recipes on one floor, each with its own dock, and more blocked tiles.
  const big = fits.filter((tp) => tp.weight >= 3 && tp.name !== 'two-docks');
  if (hard && big.length === 0) return null;
  for (let attempt = 0; attempt < (hard ? 400 : 200); attempt++) {
    const r = rng(hash(`${hard ? 'hard|' : ''}${kit}|${n}|${attempt}`));
    const pool = fits.filter((tp) => tp.weight <= cap);
    const choices = pool.length ? pool : fits;
    // Harder recipes are a little more likely, but every one keeps coming back.
    const total = choices.reduce((sum, c) => sum + 1 + c.weight, 0);
    let roll = r() * total;
    const tp = hard ? pick(r, big) : (choices.find((c) => (roll -= 1 + c.weight) < 0) ?? choices[choices.length - 1]!);
    const others = big.filter((c) => c.name !== tp.name);
    const second = hard ? pick(r, others.length ? others : big) : null;
    const count = hard ? 3 + Math.min(2, Math.floor(n / 4)) : 4 + Math.min(4, Math.floor(n / 3)) - (tp.weight >= 4 ? 1 : 0);
    const b = new Board(r);
    const plans: Plan[] = [tp.make(r)];
    if (tp.name === 'two-docks') plans.push({ t: 'dock', node: src(raw('core'), ['tint-cyan'], 2) });
    if (second) plans.push(second.make(r));
    if (!plans.every((p) => realizePlan(b, p, count))) continue;
    if (b.sources.length > 3 || b.docks.length > 9) continue;
    // Blocked tiles away from the factory: a few, or many for a hard one.
    const blocked: Cell[] = [];
    const nBlocked = hard ? 5 + Math.floor(r() * 5) : Math.floor(r() * 5);
    for (let i = 0; i < nBlocked; i++) {
      const c = b.cell(() => true);
      if (!c) break;
      b.take(c);
      blocked.push(c);
    }
    const machines = new Set<string>([...b.parts.values()].map((p) => p.kind));
    const tray: PartKind[] = ['rail', ...(['tint-magenta', 'tint-cyan', 'fuse', 'split', 'bridge', 'press', 'mixer', 'recycler'] as PartKind[]).filter((k) => machines.has(k) || (k === 'bridge' && allowed.has('bridge')))];
    const def: LevelDef = {
      id: contractId(n, hard ? 'hc' : 'ct'),
      title: contractTitle(hard ? n + 300 : n),
      brief: '',
      cols: COLS,
      rows: ROWS,
      blocked,
      sources: b.sources,
      docks: b.docks,
      tray,
      targets: { speed: 1, cost: 0, space: 0 },
    };
    const score = evaluate(def, b.parts, 600);
    if (!score) continue;
    def.targets = { speed: score.speed, cost: layoutCost(b.parts), space: b.parts.size };
    const from = clients.length ? pick(r, clients) : 'vey';
    def.brief = pick(r, t.contracts.briefs[from] ?? ['{order}']).replace('{order}', describeOrder(def.docks));
    const level: LoadedLevel = {
      def,
      from,
      reply: pick(r, t.contracts.replies[from] ?? ['']) || null,
      solutions: [{ name: 'contract', layout: b.parts }],
      nudge: [tp, second].flatMap((x) => (x ? [t.contracts.nudge[x.name] ?? ''] : [])).join(' '),
      key: [...b.parts].filter(([, p]) => p.kind !== 'rail').map(([k]) => ({ c: k % COLS, r: Math.floor(k / COLS) })),
      lesson: null,
    };
    return { n, level, template: second ? `${tp.name}+${second.name}` : tp.name };
  }
  return null;
}
