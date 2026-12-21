/**
 * Level files: JSON checked by a schema, with the floor drawn as text.
 *
 * Each grid row holds `cols` tokens of two characters, separated by spaces:
 *   ..  empty floor          ##  blocked
 *   A>  source A, output east (directions: ^ > v <)
 *   D1  dock 1
 * Solution grids use the same tokens, plus the player's parts:
 *   r>  rail   m>  magenta tint   c>  cyan tint   f>  fuse   s>  split
 *   b>  bridge (direction ignored)   p>  press   x>  mixer   y>  recycler
 *   sorters by filter: M magenta, K cyan, V violet, R raw, O core, H shell, P product
 * Static tokens in a solution must match the level map exactly.
 */

import { z } from 'zod';
import { PART_KINDS, type Cell, type Color, type Dir, type DockDef, type Layout, type LevelDef, type Part, type PartKind, type PieceSpec, type SourceDef } from './types';

/** The story's speakers (names and colours in i18n/en.ts). */
export const CHARACTERS = ['vey', 'pip', 'kessler', 'halden', 'orla', 'null'] as const;
export type Character = (typeof CHARACTERS)[number];

const ARROW: Record<string, Dir> = { '^': 'N', '>': 'E', v: 'S', '<': 'W' };
export const DIR_ARROW: Record<Dir, string> = { N: '^', E: '>', S: 'v', W: '<' };
export const LETTER_OF_PART: Record<PartKind, string> = {
  rail: 'r',
  'tint-magenta': 'm',
  'tint-cyan': 'c',
  fuse: 'f',
  split: 's',
  bridge: 'b',
  press: 'p',
  mixer: 'x',
  recycler: 'y',
  'sorter-magenta': 'M',
  'sorter-cyan': 'K',
  'sorter-violet': 'V',
  'sorter-raw': 'R',
  'sorter-core': 'O',
  'sorter-shell': 'H',
  'sorter-product': 'P',
};
const PART_LETTER: Record<string, PartKind> = Object.fromEntries(
  Object.entries(LETTER_OF_PART).map(([kind, letter]) => [letter, kind as PartKind]),
);

const COLORS = ['raw', 'magenta', 'cyan', 'violet'] as const;

export function parsePiece(text: string): PieceSpec {
  const [kind, color, extra] = text.trim().split(/\s+/);
  const isColor = (c: string | undefined): c is Color => (COLORS as readonly string[]).includes(c ?? '');
  if ((kind === 'core' || kind === 'shell') && isColor(color) && extra === undefined) return { kind, color };
  if (kind === 'product' && color && extra === undefined) {
    const [core, shell] = color.split('/');
    if (isColor(core) && isColor(shell)) return { kind: 'product', core, shell };
  }
  throw new Error(`Bad piece "${text}". Use "core raw", "shell cyan" or "product magenta/cyan" (core/shell).`);
}

const pieceString = z.string().refine((s) => {
  try {
    parsePiece(s);
    return true;
  } catch {
    return false;
  }
}, 'piece must look like "core raw", "shell cyan" or "product magenta/cyan"');

const gridSchema = z.array(z.string());
const cellTuple = z.tuple([z.int().min(0).max(6), z.int().min(0).max(7)]);

export const levelFileSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  /** Who placed the order: speaks the brief and the reply. */
  from: z.enum(CHARACTERS).optional(),
  brief: z.string().min(1),
  /** The client's answer on the result screen. */
  reply: z.string().min(1).optional(),
  map: gridSchema,
  sources: z.record(z.string().regex(/^[A-C]$/), z.strictObject({ piece: pieceString, interval: z.int().min(1).max(20) })),
  docks: z.record(z.string().regex(/^[1-9]$/), z.strictObject({ piece: pieceString, count: z.int().min(1).max(99) })),
  tray: z.array(z.enum(PART_KINDS)).min(1),
  targets: z.strictObject({ speed: z.int().min(1), cost: z.int().min(0), space: z.int().min(0) }),
  /** Hint step 1: one line that points the right way. */
  nudge: z.string().min(1),
  /** Hint step 2: the cells of the key part (default: the machines of the first solution). */
  key: z.array(cellTuple).optional(),
  /** The level's one idea, shown by doing: a ghost finger, a tool to tap, or tiles to look at. */
  lesson: z
    .strictObject({
      text: z.string().min(1),
      drag: z.array(cellTuple).min(2).optional(),
      tool: z.enum(PART_KINDS).optional(),
      at: cellTuple.optional(),
      cells: z.array(cellTuple).optional(),
    })
    .optional(),
  solutions: z
    .array(z.strictObject({ name: z.string().min(1), grid: gridSchema }))
    .min(1),
});

export type LevelFile = z.infer<typeof levelFileSchema>;

export const COLS = 7;
export const ROWS = 8;

function tokens(grid: string[], what: string): string[][] {
  if (grid.length !== ROWS) throw new Error(`${what}: needs ${ROWS} rows, has ${grid.length}`);
  return grid.map((row, r) => {
    const t = row.trim().split(/\s+/);
    if (t.length !== COLS) throw new Error(`${what}: row ${r + 1} needs ${COLS} tokens, has ${t.length}`);
    for (const tok of t) if (tok.length !== 2) throw new Error(`${what}: bad token "${tok}" in row ${r + 1}`);
    return t;
  });
}

function isStatic(tok: string): boolean {
  return tok === '##' || /^[A-C][\^>v<]$/.test(tok) || /^D[1-9]$/.test(tok);
}

export interface Lesson {
  text: string;
  /** A ghost finger draws this path. */
  drag?: Cell[];
  /** A ghost finger taps this tray tool, then the cell `at`. */
  tool?: PartKind;
  at?: Cell;
  /** Tiles to point out. */
  cells?: Cell[];
}

export interface LoadedLevel {
  def: LevelDef;
  from: Character;
  reply: string | null;
  solutions: { name: string; layout: Layout }[];
  nudge: string;
  /** Hint step 2. */
  key: Cell[];
  lesson: Lesson | null;
}

/** Checks a level file and turns it into simulation data. Throws with a clear message. */
export function loadLevel(raw: unknown): LoadedLevel {
  const file = levelFileSchema.parse(raw);
  const map = tokens(file.map, `${file.id} map`);
  const blocked: Cell[] = [];
  const sources: SourceDef[] = [];
  const docks: DockDef[] = [];
  const seenSources = new Set<string>();
  const seenDocks = new Set<string>();

  map.forEach((row, r) =>
    row.forEach((tok, c) => {
      if (tok === '..') return;
      if (tok === '##') blocked.push({ c, r });
      else if (/^[A-C][\^>v<]$/.test(tok)) {
        const name = tok[0]!;
        const def = file.sources[name];
        if (!def) throw new Error(`${file.id}: source ${name} is on the map but not described`);
        if (seenSources.has(name)) throw new Error(`${file.id}: source ${name} appears twice`);
        seenSources.add(name);
        sources.push({ at: { c, r }, out: ARROW[tok[1]!]!, piece: parsePiece(def.piece), interval: def.interval });
      } else if (/^D[1-9]$/.test(tok)) {
        const name = tok[1]!;
        const def = file.docks[name];
        if (!def) throw new Error(`${file.id}: dock ${name} is on the map but not described`);
        if (seenDocks.has(name)) throw new Error(`${file.id}: dock ${name} appears twice`);
        seenDocks.add(name);
        docks.push({ at: { c, r }, piece: parsePiece(def.piece), count: def.count });
      } else throw new Error(`${file.id} map: unknown token "${tok}" at row ${r + 1}`);
    }),
  );
  for (const name of Object.keys(file.sources)) if (!seenSources.has(name)) throw new Error(`${file.id}: source ${name} is not on the map`);
  for (const name of Object.keys(file.docks)) if (!seenDocks.has(name)) throw new Error(`${file.id}: dock ${name} is not on the map`);
  if (sources.length === 0 || docks.length === 0) throw new Error(`${file.id}: needs at least one source and one dock`);

  const def: LevelDef = {
    id: file.id,
    title: file.title,
    brief: file.brief,
    cols: COLS,
    rows: ROWS,
    blocked,
    sources,
    docks,
    tray: file.tray,
    targets: file.targets,
  };

  const solutions = file.solutions.map((s) => {
    const what = `${file.id} solution "${s.name}"`;
    const grid = tokens(s.grid, what);
    const layout: Layout = new Map();
    grid.forEach((row, r) =>
      row.forEach((tok, c) => {
        const expected = map[r]![c]!;
        if (isStatic(expected) || isStatic(tok)) {
          if (tok !== expected) throw new Error(`${what}: row ${r + 1} col ${c + 1} must be "${expected}", is "${tok}"`);
          return;
        }
        if (tok === '..') return;
        const kind = PART_LETTER[tok[0]!];
        const out = ARROW[tok[1]!];
        if (!kind || !out) throw new Error(`${what}: unknown token "${tok}" at row ${r + 1}`);
        if (!file.tray.includes(kind)) throw new Error(`${what}: uses ${kind}, which is not in the tray`);
        layout.set(r * COLS + c, { kind, out } satisfies Part);
      }),
    );
    return { name: s.name, layout };
  });

  const cell = ([c, r]: [number, number]): Cell => ({ c, r });
  const first = solutions[0]!.layout;
  const key = file.key
    ? file.key.map(cell)
    : [...first.entries()].filter(([, p]) => p.kind !== 'rail').map(([idx]) => ({ c: idx % COLS, r: Math.floor(idx / COLS) }));
  const l = file.lesson;
  const lesson: Lesson | null = l
    ? {
        text: l.text,
        ...(l.drag ? { drag: l.drag.map(cell) } : {}),
        ...(l.tool ? { tool: l.tool } : {}),
        ...(l.at ? { at: cell(l.at) } : {}),
        ...(l.cells ? { cells: l.cells.map(cell) } : {}),
      }
    : null;
  return { def, from: file.from ?? 'vey', reply: file.reply ?? null, solutions, nudge: file.nudge, key, lesson };
}

/** Reads a saved player layout. Unknown or misplaced tokens are skipped, never fatal. */
export function gridToLayout(level: LevelDef, grid: readonly string[]): Layout {
  const layout: Layout = new Map();
  const statics = new Set<number>();
  for (const b of level.blocked) statics.add(b.r * level.cols + b.c);
  for (const s of level.sources) statics.add(s.at.r * level.cols + s.at.c);
  for (const d of level.docks) statics.add(d.at.r * level.cols + d.at.c);
  grid.slice(0, level.rows).forEach((row, r) =>
    row
      .trim()
      .split(/\s+/)
      .slice(0, level.cols)
      .forEach((tok, c) => {
        const kind = PART_LETTER[tok[0] ?? ''];
        const out = ARROW[tok[1] ?? ''];
        const idx = r * level.cols + c;
        if (kind && out && !statics.has(idx) && level.tray.includes(kind)) layout.set(idx, { kind, out });
      }),
  );
  return layout;
}

/** Turns a layout back into grid text, e.g. for the level editor or a hint. */
export function layoutToGrid(level: LevelDef, layout: Layout): string[] {
  const rows: string[][] = Array.from({ length: level.rows }, () => Array.from({ length: level.cols }, () => '..'));
  for (const b of level.blocked) rows[b.r]![b.c] = '##';
  level.sources.forEach((s, i) => (rows[s.at.r]![s.at.c] = `${'ABC'[i]}${DIR_ARROW[s.out]}`));
  level.docks.forEach((d, i) => (rows[d.at.r]![d.at.c] = `D${i + 1}`));
  for (const [idx, part] of layout) {
    rows[Math.floor(idx / level.cols)]![idx % level.cols] = `${LETTER_OF_PART[part.kind]}${DIR_ARROW[part.out]}`;
  }
  return rows.map((r) => r.join(' '));
}
