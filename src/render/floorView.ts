/**
 * Draws the factory floor on a canvas: tiles, rails, machines, sources, docks
 * and pieces, plus editing feedback (stroke, ghost machine).
 * Pieces move smoothly between beats: the view remembers where each piece was
 * on the previous beat and interpolates.
 */

import { DELTA, OPPOSITE } from '../sim/grid';
import { outputSides, type Sim, type SlotKind } from '../sim/sim';
import type { Cell, Color, Dir, Layout, LevelDef, Part, PieceSpec } from '../sim/types';
import { floorTheme, railMode, type FloorTheme, type RailMode } from './looks';
import { palette } from './palette';
import { drawMachineIcon, machineColor } from './machines';
import { COLOR_FILL, drawPiece } from './pieces';

export interface Ghost {
  part: Part;
  /** Finger position in CSS pixels, relative to the canvas. */
  x: number;
  y: number;
  /** Where it would land, or null if dropping removes it. */
  target: Cell | null;
  /** How far above the pointer the machine floats, in tiles (0 for a mouse). */
  lift: number;
}

export interface FloorScene {
  level: LevelDef;
  layout: Layout;
  sim: Sim | null;
  /** 0..1, how far we are between the previous beat and the current one. */
  progress: number;
  stroke: readonly Cell[];
  strokeErase: boolean;
  ghost: Ghost | null;
  /** Cells to point out (hints, tutorials). */
  highlight: readonly Cell[];
  /** Parts suggested by a hint, drawn as ghosts. */
  hint?: Layout | null;
  /** Something passing along a ring of rails: its cells and progress 0..1. */
  sign?: { cells: readonly Cell[]; t: number } | null;
  reducedMotion: boolean;
  time: number;
}

interface Track {
  spec: PieceSpec;
  from: { x: number; y: number };
  to: { x: number; y: number };
  appear: boolean;
  leave: boolean;
}

const SLOT_OFFSET: Record<SlotKind, { x: number; y: number }> = {
  main: { x: 0, y: 0 },
  core: { x: -0.2, y: -0.2 },
  shell: { x: 0.2, y: 0.2 },
  mag: { x: -0.2, y: -0.2 },
  cya: { x: 0.2, y: 0.2 },
  h: { x: 0, y: -0.06 },
  v: { x: -0.06, y: 0 },
};

export class FloorView {
  private ctx: CanvasRenderingContext2D;
  tile = 40;
  ox = 0;
  oy = 0;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private tracks = new Map<number, Track>();
  private railColor = new Map<number, Color>();
  private railVersion = 0;
  /** Tiles, rails, sources, docks and machines, redrawn only when they change. */
  private staticLayer = document.createElement('canvas');
  private staticKey: { layout: Layout | null; rail: number; tile: number; w: number; h: number } = { layout: null, rail: -1, tile: 0, w: 0, h: 0 };
  private theme: FloorTheme = floorTheme('standard');
  private railStyle: RailMode = 'standard';
  /** Pre-rendered pieces (glow included), per spec and size. */
  private sprites = new Map<string, HTMLCanvasElement>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly cols: number,
    private readonly rows: number,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  /** Workshop looks: floor theme and rail style ids. */
  setLook(floor: string, rail: string): void {
    this.theme = floorTheme(floor);
    this.railStyle = railMode(rail);
    this.staticKey = { ...this.staticKey, layout: null };
  }

  /** Fits the floor to the canvas size. Call when the canvas element resizes. */
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    // 2x is sharp on a phone and moves 2.25x fewer pixels than 3x.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Same size: keep the canvas as it is (setting its size would clear it).
    if (rect.width === this.cssW && rect.height === this.cssH && dpr === this.dpr && this.canvas.width > 1) return;
    this.dpr = dpr;
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.sprites.clear();
    // Setting a canvas size clears it, even to the same size: the cached floor
    // image must be redrawn (it used to stay blank until the next edit).
    this.staticKey = { ...this.staticKey, layout: null };
    for (const c of [this.canvas, this.staticLayer]) {
      c.width = Math.max(1, Math.round(rect.width * this.dpr));
      c.height = Math.max(1, Math.round(rect.height * this.dpr));
    }
    this.tile = Math.floor(Math.min(rect.width / this.cols, rect.height / this.rows));
    this.ox = Math.round((rect.width - this.tile * this.cols) / 2);
    this.oy = Math.round((rect.height - this.tile * this.rows) / 2);
  }

  /** Converts a CSS-pixel point on the canvas to fractional cell coordinates. */
  toCell(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.ox) / this.tile, y: (y - this.oy) / this.tile };
  }

  /** Clears remembered piece positions and rail colours (new run). */
  resetPieces(): void {
    this.tracks.clear();
    this.railColor.clear();
    this.railVersion++;
  }

  /** Call right after sim.step(): remembers where every piece came from. */
  onBeat(sim: Sim): void {
    const next = new Map<number, Track>();
    for (const p of sim.pieces()) {
      const to = { x: p.at.c + 0.5 + SLOT_OFFSET[p.slot].x, y: p.at.r + 0.5 + SLOT_OFFSET[p.slot].y };
      const old = this.tracks.get(p.piece.id);
      next.set(p.piece.id, {
        spec: structuredClone(p.piece.spec),
        from: old ? old.to : to,
        to,
        appear: !old,
        leave: false,
      });
      if (p.slot === 'main') {
        const s = p.piece.spec;
        const idx = sim.index(p.at);
        const color = s.kind === 'product' ? s.shell : s.color;
        if (this.railColor.get(idx) !== color) {
          this.railColor.set(idx, color);
          this.railVersion++;
        }
      }
    }
    for (const d of sim.departures) {
      const old = this.tracks.get(d.piece.id);
      if (!old || next.has(d.piece.id)) continue;
      next.set(d.piece.id, { spec: old.spec, from: old.to, to: { x: d.at.c + 0.5, y: d.at.r + 0.5 }, appear: false, leave: true });
    }
    this.tracks = next;
  }

  draw(scene: FloorScene): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ensureStatic(scene);
    ctx.drawImage(this.staticLayer, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawFeedback(ctx, scene);
    if (scene.hint) this.drawHint(ctx, scene.hint, scene);
    this.drawPieces(ctx, scene);
    if (scene.sign) this.drawSign(ctx, scene.sign);
    this.drawGhost(ctx, scene);
  }

  private drawSign(ctx: CanvasRenderingContext2D, sign: { cells: readonly Cell[]; t: number }): void {
    const n = sign.cells.length;
    const pos = sign.t * n * 2;
    const a = sign.cells[Math.floor(pos) % n]!;
    const b = sign.cells[(Math.floor(pos) + 1) % n]!;
    const f = pos - Math.floor(pos);
    const p = this.center({ c: a.c + (b.c - a.c) * f, r: a.r + (b.r - a.r) * f });
    const fade = Math.min(1, sign.t * 6, (1 - sign.t) * 6);
    const r = this.tile * 0.26;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#F4F0FF';
    ctx.lineWidth = Math.max(2, this.tile * 0.06);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#F4F0FF';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private ensureStatic(scene: FloorScene): void {
    const k = this.staticKey;
    if (k.layout === scene.layout && k.rail === this.railVersion && k.tile === this.tile && k.w === this.staticLayer.width && k.h === this.staticLayer.height) {
      return;
    }
    this.staticKey = { layout: scene.layout, rail: this.railVersion, tile: this.tile, w: this.staticLayer.width, h: this.staticLayer.height };
    const ctx = this.staticLayer.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.staticLayer.width, this.staticLayer.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawTiles(ctx, scene);
    this.drawRails(ctx, scene);
    this.drawStatics(ctx, scene);
    this.drawMachines(ctx, scene);
  }

  private sprite(spec: PieceSpec, glow: boolean): HTMLCanvasElement {
    const key = `${JSON.stringify(spec)}|${glow}`;
    let c = this.sprites.get(key);
    if (!c) {
      c = document.createElement('canvas');
      const size = Math.ceil(this.tile * this.dpr);
      c.width = size;
      c.height = size;
      const sctx = c.getContext('2d')!;
      sctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      drawPiece(sctx, spec, this.tile / 2, this.tile / 2, this.tile, { glow });
      this.sprites.set(key, c);
    }
    return c;
  }

  // ---- geometry helpers ----

  private px(c: number): number {
    return this.ox + c * this.tile;
  }

  private py(r: number): number {
    return this.oy + r * this.tile;
  }

  private chamfer(ctx: CanvasRenderingContext2D, cell: Cell, inset: number, cut: number): void {
    const t = this.tile;
    const x = this.px(cell.c) + inset;
    const y = this.py(cell.r) + inset;
    const w = t - inset * 2;
    const c = cut;
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + w - c);
    ctx.lineTo(x + w - c, y + w);
    ctx.lineTo(x + c, y + w);
    ctx.lineTo(x, y + w - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  private edgePoint(cell: Cell, dir: Dir): { x: number; y: number } {
    const t = this.tile;
    return { x: this.px(cell.c) + t / 2 + (DELTA[dir].dc * t) / 2, y: this.py(cell.r) + t / 2 + (DELTA[dir].dr * t) / 2 };
  }

  private center(cell: Cell): { x: number; y: number } {
    return { x: this.px(cell.c) + this.tile / 2, y: this.py(cell.r) + this.tile / 2 };
  }

  // ---- layers ----

  private drawTiles(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    const t = this.tile;
    const gap = Math.max(2, t * 0.05);
    ctx.lineWidth = 1;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.chamfer(ctx, { c, r }, gap / 2, t * 0.12);
        ctx.fillStyle = this.theme.tile;
        ctx.fill();
        ctx.strokeStyle = this.theme.tileEdge;
        ctx.stroke();
      }
    }
    // Blocked tiles: dark server racks.
    for (const b of scene.level.blocked) {
      this.chamfer(ctx, b, gap / 2, t * 0.12);
      ctx.fillStyle = this.theme.rack;
      ctx.fill();
      ctx.strokeStyle = this.theme.rackEdge;
      ctx.stroke();
      const x = this.px(b.c);
      const y = this.py(b.r);
      for (let i = 0; i < 3; i++) {
        const sy = y + t * (0.24 + i * 0.2);
        ctx.fillStyle = this.theme.rackSlot;
        ctx.fillRect(x + t * 0.2, sy, t * 0.6, t * 0.12);
        ctx.fillStyle = i === 1 ? '#3A5262' : '#273947';
        ctx.fillRect(x + t * 0.68, sy + t * 0.035, t * 0.05, t * 0.05);
      }
    }
  }

  /** Which sides of a cell receive pieces (a part, source pointing into it). */
  private feeders(scene: FloorScene, cell: Cell): Dir[] {
    const sides: Dir[] = [];
    for (const side of ['N', 'E', 'S', 'W'] as const) {
      const n = { c: cell.c + DELTA[side].dc, r: cell.r + DELTA[side].dr };
      if (n.c < 0 || n.r < 0 || n.c >= this.cols || n.r >= this.rows) continue;
      const into = OPPOSITE[side];
      const part = scene.layout.get(n.r * this.cols + n.c);
      const src = scene.level.sources.find((s) => s.at.c === n.c && s.at.r === n.r);
      const pushes = part ? (part.kind === 'bridge' ? true : outputSides(part).includes(into)) : false;
      if (pushes || (src && src.out === into)) sides.push(side);
    }
    return sides;
  }

  /** Workshop rail styles: neon tube, twin cable, conveyor belt. */
  private drawStyledRails(ctx: CanvasRenderingContext2D, segs: { cell: Cell; side: Dir; color: string }[], mode: RailMode): void {
    const t = this.tile;
    const seg = (s: { cell: Cell; side: Dir }, offset: number): void => {
      const c = this.center(s.cell);
      const e = this.edgePoint(s.cell, s.side);
      // Offset sideways (for twin cables); extend a little past the centre to join corners.
      const dx = DELTA[s.side].dc;
      const dy = DELTA[s.side].dr;
      const ox = -dy * offset;
      const oy = dx * offset;
      ctx.beginPath();
      ctx.moveTo(c.x + ox - dx * Math.abs(offset), c.y + oy - dy * Math.abs(offset));
      ctx.lineTo(e.x + ox, e.y + oy);
      ctx.stroke();
    };
    const tint = (color: string): string => (color === palette.line ? '#6F8D9C' : color);
    ctx.lineCap = 'round';
    if (mode === 'neon') {
      for (const s of segs) {
        ctx.save();
        ctx.shadowColor = tint(s.color);
        ctx.shadowBlur = t * 0.25;
        ctx.strokeStyle = tint(s.color);
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = t * 0.14;
        seg(s, 0);
        ctx.restore();
      }
      ctx.strokeStyle = '#E9FBFF';
      ctx.lineWidth = t * 0.04;
      for (const s of segs) seg(s, 0);
    } else if (mode === 'cable') {
      ctx.lineWidth = Math.max(2, t * 0.07);
      for (const s of segs) {
        ctx.strokeStyle = tint(s.color);
        seg(s, t * 0.11);
        seg(s, -t * 0.11);
      }
    } else {
      // Belt: a dark band with treads, edged in the line colour.
      ctx.lineCap = 'square';
      ctx.lineWidth = t * 0.5;
      for (const s of segs) {
        ctx.strokeStyle = tint(s.color);
        ctx.globalAlpha = 0.45;
        seg(s, 0);
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = t * 0.4;
      ctx.strokeStyle = '#121A20';
      for (const s of segs) seg(s, 0);
      ctx.setLineDash([Math.max(1.5, t * 0.04), Math.max(3, t * 0.1)]);
      ctx.lineCap = 'butt';
      ctx.lineWidth = t * 0.34;
      ctx.strokeStyle = '#25333D';
      for (const s of segs) seg(s, 0);
      ctx.setLineDash([]);
    }
    ctx.lineCap = 'butt';
  }

  private drawRails(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    const t = this.tile;
    type Seg = { cell: Cell; side: Dir; color: string };
    const segs: Seg[] = [];
    const colorFor = (idx: number): string => {
      const col = this.railColor.get(idx);
      if (!col) return palette.line;
      return col === 'raw' ? '#4B6373' : COLOR_FILL[col];
    };
    for (const [idx, part] of scene.layout) {
      const cell = { c: idx % this.cols, r: Math.floor(idx / this.cols) };
      const color = colorFor(idx);
      if (part.kind === 'bridge') {
        // Bridges carry both lanes; drawn by drawMachine on top.
        continue;
      }
      const outs = outputSides(part);
      for (const side of outs) segs.push({ cell, side, color });
      const feeds = this.feeders(scene, cell).filter((s) => !outs.includes(s));
      for (const side of feeds) segs.push({ cell, side, color });
      if (feeds.length === 0 && (part.kind === 'rail' || part.kind === 'split')) segs.push({ cell, side: OPPOSITE[part.out], color });
    }
    for (const s of scene.level.sources) segs.push({ cell: s.at, side: s.out, color: palette.line });
    for (const d of scene.level.docks) for (const side of this.feeders(scene, d.at)) segs.push({ cell: d.at, side, color: palette.line });

    const mode = this.railStyle;
    if (mode !== 'standard') {
      this.drawStyledRails(ctx, segs, mode);
    } else {
    const band = t * 0.4;
    const inner = t * 0.28;
    ctx.lineCap = 'butt';
    for (const pass of ['outer', 'inner'] as const) {
      for (const s of segs) {
        const c = this.center(s.cell);
        const e = this.edgePoint(s.cell, s.side);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(e.x, e.y);
        ctx.lineWidth = pass === 'outer' ? band : inner;
        ctx.strokeStyle = pass === 'outer' ? s.color : palette.rail;
        ctx.globalAlpha = pass === 'outer' && s.color !== palette.line ? 0.55 : 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c.x, c.y, (pass === 'outer' ? band : inner) / 2, 0, Math.PI * 2);
        ctx.fillStyle = pass === 'outer' ? s.color : palette.rail;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    }

    // Direction chevrons on rails.
    ctx.lineWidth = Math.max(1.5, t * 0.045);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [idx, part] of scene.layout) {
      if (part.kind !== 'rail') continue;
      const cell = { c: idx % this.cols, r: Math.floor(idx / this.cols) };
      const c = this.center(cell);
      const d = DELTA[part.out];
      const s = t * 0.08;
      ctx.strokeStyle = '#4E6878';
      ctx.beginPath();
      ctx.moveTo(c.x - d.dc * s - d.dr * s * 1.3, c.y - d.dr * s - d.dc * s * 1.3);
      ctx.lineTo(c.x + d.dc * s, c.y + d.dr * s);
      ctx.lineTo(c.x - d.dc * s + d.dr * s * 1.3, c.y - d.dr * s + d.dc * s * 1.3);
      ctx.stroke();
    }
  }

  private notch(ctx: CanvasRenderingContext2D, cell: Cell, dir: Dir, color: string, inset: number): void {
    const t = this.tile;
    const c = this.center(cell);
    const d = DELTA[dir];
    const tipX = c.x + d.dc * (t / 2 - inset + t * 0.02);
    const tipY = c.y + d.dr * (t / 2 - inset + t * 0.02);
    const back = t * 0.1;
    const wide = t * 0.1;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - d.dc * back - d.dr * wide, tipY - d.dr * back - d.dc * wide);
    ctx.lineTo(tipX - d.dc * back + d.dr * wide, tipY - d.dr * back + d.dc * wide);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private drawStatics(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    const t = this.tile;
    const inset = t * 0.08;
    for (const s of scene.level.sources) {
      this.chamfer(ctx, s.at, inset, t * 0.16);
      ctx.fillStyle = palette.panel;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#B8CCD4';
      ctx.stroke();
      const c = this.center(s.at);
      drawPiece(ctx, s.piece, c.x, c.y, t, { alpha: 0.9, scale: 0.85 });
      this.notch(ctx, s.at, s.out, '#B8CCD4', inset);
    }
    scene.level.docks.forEach((d, i) => {
      this.chamfer(ctx, d.at, inset, t * 0.16);
      ctx.fillStyle = palette.yellow;
      ctx.fill();
      const c = this.center(d.at);
      if (scene.level.docks.length > 1) {
        // Several docks: each shows the piece it takes.
        ctx.fillStyle = palette.background;
        ctx.beginPath();
        ctx.roundRect(c.x - t * 0.27, c.y - t * 0.27, t * 0.54, t * 0.54, t * 0.06);
        ctx.fill();
        drawPiece(ctx, d.piece, c.x, c.y, t * 0.95);
        return;
      }
      ctx.strokeStyle = palette.background;
      ctx.lineWidth = Math.max(2.5, t * 0.07);
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';
      for (const off of [-0.1, 0.06]) {
        ctx.beginPath();
        ctx.moveTo(c.x - t * 0.16, c.y + t * off - t * 0.04);
        ctx.lineTo(c.x, c.y + t * off + t * 0.08);
        ctx.lineTo(c.x + t * 0.16, c.y + t * off - t * 0.04);
        ctx.stroke();
      }
      void i;
    });
  }

  private drawMachines(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    const t = this.tile;
    const inset = t * 0.1;
    for (const [idx, part] of scene.layout) {
      if (part.kind === 'rail') continue;
      const cell = { c: idx % this.cols, r: Math.floor(idx / this.cols) };
      this.drawMachine(ctx, part, cell, inset);
    }
    void t;
  }

  private drawMachine(ctx: CanvasRenderingContext2D, part: Part, cell: Cell, inset: number, alpha = 1): void {
    const t = this.tile;
    const c = this.center(cell);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (part.kind === 'bridge') {
      // A crossing: the horizontal lane below, the vertical deck above.
      const band = t * 0.4;
      const inner = t * 0.28;
      const x0 = this.px(cell.c);
      const y0 = this.py(cell.r);
      ctx.fillStyle = palette.line;
      ctx.fillRect(x0, c.y - band / 2, t, band);
      ctx.fillStyle = palette.rail;
      ctx.fillRect(x0, c.y - inner / 2, t, inner);
      this.bridgeDeck(ctx, cell);
      ctx.restore();
      return;
    }
    const color = machineColor(part.kind);
    this.chamfer(ctx, cell, inset, t * 0.15);
    ctx.fillStyle = palette.panel;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    // Icons are drawn pointing east, then turned to the part's direction.
    const angle = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 }[part.out];
    ctx.save();
    ctx.translate(c.x, c.y);
    // Drops, mixers, fuses and recyclers stay upright; directional icons turn.
    const upright = part.kind === 'tint-magenta' || part.kind === 'tint-cyan' || part.kind === 'mixer' || part.kind === 'fuse' || part.kind === 'recycler';
    if (!upright) ctx.rotate(angle);
    drawMachineIcon(ctx, part.kind, 0, 0, t * 0.27);
    ctx.restore();
    const outs = outputSides(part);
    outs.forEach((d, i) => this.notch(ctx, cell, d, i === 0 ? color : palette.textDim, inset));
    ctx.restore();
  }

  /** Hint ghosts: dashed yellow tiles with the suggested part, half transparent. */
  private drawHint(ctx: CanvasRenderingContext2D, hint: Layout, scene: FloorScene): void {
    const t = this.tile;
    const pulse = scene.reducedMotion ? 0.8 : 0.55 + 0.3 * Math.sin(scene.time / 260);
    for (const [idx, part] of hint) {
      const cell = { c: idx % this.cols, r: Math.floor(idx / this.cols) };
      const have = scene.layout.get(idx);
      if (have && have.kind === part.kind && have.out === part.out) continue;
      ctx.save();
      ctx.globalAlpha = pulse;
      this.chamfer(ctx, cell, 2, t * 0.12);
      ctx.setLineDash([t * 0.1, t * 0.07]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.yellow;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      if (part.kind === 'rail') {
        const c = this.center(cell);
        const d = DELTA[part.out];
        const s = t * 0.14;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.strokeStyle = palette.yellow;
        ctx.lineWidth = Math.max(2, t * 0.05);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(c.x - d.dc * s - d.dr * s * 1.3, c.y - d.dr * s - d.dc * s * 1.3);
        ctx.lineTo(c.x + d.dc * s, c.y + d.dr * s);
        ctx.lineTo(c.x - d.dc * s + d.dr * s * 1.3, c.y - d.dr * s + d.dc * s * 1.3);
        ctx.stroke();
        ctx.restore();
      } else this.drawMachine(ctx, part, cell, t * 0.14, pulse * 0.7);
    }
  }

  private drawFeedback(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    const t = this.tile;
    const pulse = scene.reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(scene.time / 180);
    // Stroke under the finger: yellow, because this is where you act.
    if (scene.stroke.length > 0) {
      for (const cell of scene.stroke) {
        if (cell.c < 0 || cell.r < 0 || cell.c >= this.cols || cell.r >= this.rows) continue;
        this.chamfer(ctx, cell, 1, t * 0.12);
        ctx.fillStyle = scene.strokeErase ? 'rgba(234,246,248,0.10)' : 'rgba(230,255,59,0.10)';
        ctx.fill();
      }
      const last = scene.stroke[scene.stroke.length - 1]!;
      this.chamfer(ctx, last, 1, t * 0.12);
      ctx.lineWidth = 2;
      ctx.strokeStyle = scene.strokeErase ? palette.text : palette.yellow;
      ctx.stroke();
    }
    for (const cell of scene.highlight) {
      this.chamfer(ctx, cell, 1, t * 0.12);
      ctx.lineWidth = 2;
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = palette.yellow;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const sim = scene.sim;
    if (!sim) return;
    // Jams and wrong pieces: light the one tile that causes them.
    const alarms = [...sim.jams()];
    if (sim.wrong) alarms.push(sim.wrong.at);
    for (const cell of alarms) {
      this.chamfer(ctx, cell, 0, t * 0.13);
      ctx.lineWidth = 3;
      ctx.setLineDash([t * 0.12, t * 0.08]);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = palette.yellow;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  private drawPieces(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    if (!scene.sim) return;
    const t = this.tile;
    const p = Math.min(1, Math.max(0, scene.progress));
    const glow = !scene.reducedMotion;
    const isBridge = (pt: { x: number; y: number }): boolean => {
      const c = Math.floor(pt.x);
      const r = Math.floor(pt.y);
      return scene.layout.get(r * this.cols + c)?.kind === 'bridge';
    };
    // Pieces crossing a bridge sideways go under its deck: drawn first, then the decks.
    const under = (track: Track): boolean => Math.abs(track.to.y - track.from.y) < 0.2 && Math.abs(track.to.x - track.from.x) > 0.2 && (isBridge(track.from) || isBridge(track.to));
    const draw = (track: Track): void => {
      const x = this.ox + (track.from.x + (track.to.x - track.from.x) * p) * t;
      const y = this.oy + (track.from.y + (track.to.y - track.from.y) * p) * t;
      let alpha = 1;
      let scale = 1;
      if (track.appear) scale = scene.reducedMotion ? 1 : 0.4 + 0.6 * p;
      if (track.leave) {
        alpha = 1 - p;
        scale = 1 - 0.3 * p;
      }
      const size = t * scale;
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.sprite(track.spec, glow), x - size / 2, y - size / 2, size, size);
    };
    const tracks = [...this.tracks.values()];
    const below = tracks.filter(under);
    if (below.length) {
      for (const track of below) draw(track);
      ctx.globalAlpha = 1;
      for (const [idx, part] of scene.layout) {
        if (part.kind === 'bridge') this.bridgeDeck(ctx, { c: idx % this.cols, r: Math.floor(idx / this.cols) });
      }
    }
    for (const track of tracks) if (!below.includes(track)) draw(track);
    ctx.globalAlpha = 1;
  }

  /** The vertical deck of a bridge (the upper lane). */
  private bridgeDeck(ctx: CanvasRenderingContext2D, cell: Cell): void {
    const t = this.tile;
    const band = t * 0.4;
    const inner = t * 0.28;
    const c = this.center(cell);
    const y0 = this.py(cell.r);
    ctx.fillStyle = palette.background;
    ctx.fillRect(c.x - band / 2 - 3, y0 + t * 0.12, band + 6, t * 0.76);
    ctx.fillStyle = '#6F8D9C';
    ctx.fillRect(c.x - band / 2, y0, band, t);
    ctx.fillStyle = palette.panel;
    ctx.fillRect(c.x - inner / 2, y0, inner, t);
  }

  private drawGhost(ctx: CanvasRenderingContext2D, scene: FloorScene): void {
    const g = scene.ghost;
    if (!g) return;
    const t = this.tile;
    if (g.target) {
      this.chamfer(ctx, g.target, 1, t * 0.12);
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.yellow;
      ctx.stroke();
    }
    // The machine floats above the finger so the finger never hides it.
    const cell = { c: (g.x - this.ox) / t - 0.5, r: (g.y - this.oy) / t - 0.5 - g.lift };
    this.drawMachine(ctx, g.part, cell, t * 0.1, g.target ? 0.9 : 0.45);
    if (!g.target) {
      const c = this.center(cell);
      ctx.strokeStyle = palette.text;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(c.x - t * 0.14, c.y - t * 0.14);
      ctx.lineTo(c.x + t * 0.14, c.y + t * 0.14);
      ctx.moveTo(c.x + t * 0.14, c.y - t * 0.14);
      ctx.lineTo(c.x - t * 0.14, c.y + t * 0.14);
      ctx.stroke();
    }
  }
}

export function drawDrop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.15);
  ctx.bezierCurveTo(x + s * 0.35, y - s * 0.55, x + s * 0.95, y - s * 0.05, x + s * 0.95, y + s * 0.35);
  ctx.arc(x, y + s * 0.35, s * 0.95, 0, Math.PI, false);
  ctx.bezierCurveTo(x - s * 0.95, y - s * 0.05, x - s * 0.35, y - s * 0.55, x, y - s * 1.15);
  ctx.closePath();
  ctx.fill();
}
