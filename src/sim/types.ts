/** Core data types of the deterministic simulation. No DOM, no clock. */

export type Dir = 'N' | 'E' | 'S' | 'W';
export const DIRS: readonly Dir[] = ['N', 'E', 'S', 'W'];

export type Color = 'raw' | 'magenta' | 'cyan' | 'violet';
export type Shape = 'core' | 'shell';

/** A loose part, or a fused product made of one core and one shell. */
export type PieceSpec =
  | { kind: 'core'; color: Color }
  | { kind: 'shell'; color: Color }
  | { kind: 'product'; core: Color; shell: Color };

export interface Piece {
  /** Stable id for drawing; assigned in creation order, so deterministic. */
  id: number;
  spec: PieceSpec;
}

export interface Cell {
  c: number;
  r: number;
}

/** Things the player places. */
export type PartKind = 'rail' | 'tint-magenta' | 'tint-cyan' | 'fuse';

export interface Part {
  kind: PartKind;
  out: Dir;
}

export interface SourceDef {
  at: Cell;
  out: Dir;
  piece: PieceSpec;
  /** Beats between two emissions. */
  interval: number;
}

export interface DockDef {
  at: Cell;
  piece: PieceSpec;
  count: number;
}

export interface Targets {
  speed: number;
  cost: number;
  space: number;
}

export interface LevelDef {
  id: string;
  title: string;
  /** One line from the dispatcher, shown on the build screen. */
  brief: string;
  cols: number;
  rows: number;
  blocked: Cell[];
  sources: SourceDef[];
  docks: DockDef[];
  /** Parts available in the tray, in order. */
  tray: PartKind[];
  targets: Targets;
}

/** The player's layout: part per cell index (r * cols + c). */
export type Layout = Map<number, Part>;

export const PART_COST: Record<PartKind, number> = {
  rail: 2,
  'tint-magenta': 20,
  'tint-cyan': 20,
  fuse: 30,
};
