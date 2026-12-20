/**
 * Long-press card: what a part does, with a tiny looping example running the
 * real simulation on a small floor.
 */

import { t } from '../i18n/en';
import { prefersReducedMotion } from '../platform/device';
import { FloorView } from '../render/floorView';
import { Sim } from '../sim/sim';
import { PART_KINDS, isSorter, type Layout, type LevelDef, type PartKind, type PieceSpec } from '../sim/types';

const BEAT = 420;

function example(kind: string): { level: LevelDef; layout: Layout } | null {
  const base = (cols: number, rows: number): LevelDef => ({
    id: 'example',
    title: '',
    brief: '',
    cols,
    rows,
    blocked: [],
    sources: [],
    docks: [],
    tray: [...PART_KINDS],
    targets: { speed: 1, cost: 1, space: 1 },
  });
  const line = (machine: PartKind, piece: 'core' | 'shell' | PieceSpec, out: LevelDef['docks'][0]['piece']): { level: LevelDef; layout: Layout } => {
    const level = base(4, 1);
    const spec: PieceSpec = typeof piece === 'string' ? { kind: piece, color: 'raw' } : piece;
    level.sources = [{ at: { c: 0, r: 0 }, out: 'E', piece: spec, interval: 2 }];
    level.docks = [{ at: { c: 3, r: 0 }, piece: out, count: 9999 }];
    return {
      level,
      layout: new Map([
        [1, { kind: 'rail', out: 'E' }],
        [2, { kind: machine, out: 'E' }],
      ]),
    };
  };
  switch (kind) {
    case 'rail':
    case 'source':
    case 'dock':
      return line('rail', 'core', { kind: 'core', color: 'raw' });
    case 'tint-magenta':
      return line('tint-magenta', 'core', { kind: 'core', color: 'magenta' });
    case 'tint-cyan':
      return line('tint-cyan', 'shell', { kind: 'shell', color: 'cyan' });
    case 'fuse': {
      const level = base(4, 2);
      level.sources = [
        { at: { c: 0, r: 0 }, out: 'E', piece: { kind: 'core', color: 'raw' }, interval: 2 },
        { at: { c: 1, r: 1 }, out: 'E', piece: { kind: 'shell', color: 'raw' }, interval: 2 },
      ];
      level.docks = [{ at: { c: 3, r: 0 }, piece: { kind: 'product', core: 'raw', shell: 'raw' }, count: 9999 }];
      return {
        level,
        layout: new Map([
          [1, { kind: 'rail', out: 'E' }],
          [2, { kind: 'fuse', out: 'E' }],
          [6, { kind: 'rail', out: 'N' }],
        ]),
      };
    }
    case 'press':
      return line('press', 'core', { kind: 'shell', color: 'raw' });
    case 'recycler':
      return line('recycler', { kind: 'product', core: 'magenta', shell: 'cyan' }, { kind: 'core', color: 'raw' });
    case 'split': {
      const level = base(3, 3);
      level.sources = [{ at: { c: 0, r: 1 }, out: 'E', piece: { kind: 'core', color: 'raw' }, interval: 1 }];
      level.docks = [
        { at: { c: 2, r: 0 }, piece: { kind: 'core', color: 'raw' }, count: 9999 },
        { at: { c: 2, r: 2 }, piece: { kind: 'core', color: 'raw' }, count: 9999 },
      ];
      return {
        level,
        layout: new Map([
          [4, { kind: 'split', out: 'E' }],
          [1, { kind: 'rail', out: 'E' }],
          [7, { kind: 'rail', out: 'E' }],
        ]),
      };
    }
    case 'bridge': {
      const level = base(3, 3);
      level.sources = [
        { at: { c: 0, r: 1 }, out: 'E', piece: { kind: 'core', color: 'magenta' }, interval: 2 },
        { at: { c: 1, r: 0 }, out: 'S', piece: { kind: 'core', color: 'cyan' }, interval: 2 },
      ];
      level.docks = [
        { at: { c: 2, r: 1 }, piece: { kind: 'core', color: 'magenta' }, count: 9999 },
        { at: { c: 1, r: 2 }, piece: { kind: 'core', color: 'cyan' }, count: 9999 },
      ];
      return { level, layout: new Map([[4, { kind: 'bridge', out: 'E' }]]) };
    }
    case 'mixer': {
      const level = base(4, 2);
      level.sources = [
        { at: { c: 0, r: 0 }, out: 'E', piece: { kind: 'core', color: 'magenta' }, interval: 2 },
        { at: { c: 1, r: 1 }, out: 'E', piece: { kind: 'core', color: 'cyan' }, interval: 2 },
      ];
      level.docks = [{ at: { c: 3, r: 0 }, piece: { kind: 'core', color: 'violet' }, count: 9999 }];
      return {
        level,
        layout: new Map([
          [1, { kind: 'rail', out: 'E' }],
          [2, { kind: 'mixer', out: 'E' }],
          [6, { kind: 'rail', out: 'N' }],
        ]),
      };
    }
    default: {
      if (!PART_KINDS.includes(kind as PartKind) || !isSorter(kind as PartKind)) return null;
      const pair: Record<string, [PieceSpec, PieceSpec]> = {
        'sorter-magenta': [{ kind: 'core', color: 'magenta' }, { kind: 'core', color: 'cyan' }],
        'sorter-cyan': [{ kind: 'core', color: 'cyan' }, { kind: 'core', color: 'magenta' }],
        'sorter-violet': [{ kind: 'core', color: 'violet' }, { kind: 'core', color: 'magenta' }],
        'sorter-raw': [{ kind: 'core', color: 'raw' }, { kind: 'core', color: 'magenta' }],
        'sorter-core': [{ kind: 'core', color: 'raw' }, { kind: 'shell', color: 'raw' }],
        'sorter-shell': [{ kind: 'shell', color: 'raw' }, { kind: 'core', color: 'raw' }],
        'sorter-product': [{ kind: 'product', core: 'raw', shell: 'raw' }, { kind: 'core', color: 'raw' }],
      };
      const [match, other] = pair[kind]!;
      const level = base(4, 2);
      level.sources = [
        { at: { c: 0, r: 0 }, out: 'E', piece: match, interval: 2 },
        { at: { c: 1, r: 1 }, out: 'N', piece: other, interval: 2 },
      ];
      level.docks = [
        { at: { c: 3, r: 0 }, piece: match, count: 9999 },
        { at: { c: 2, r: 1 }, piece: other, count: 9999 },
      ];
      return {
        level,
        layout: new Map([
          [1, { kind: 'rail', out: 'E' }],
          [2, { kind: kind as PartKind, out: 'E' }],
        ]),
      };
    }
  }
}

/** Opens the card; any tap closes it. */
export function showInfo(host: HTMLElement, kind: string, name: string): void {
  host.querySelector('.info-card')?.remove();
  const overlay = document.createElement('div');
  overlay.className = 'info-card';
  overlay.setAttribute('role', 'dialog');
  const panel = document.createElement('div');
  panel.className = 'info-panel';
  const title = document.createElement('h2');
  title.textContent = t.partLabel[kind] ?? name;
  const text = document.createElement('p');
  text.textContent = t.partInfo[kind] ?? '';
  panel.append(title, text);

  const ex = example(kind);
  let frame = 0;
  if (ex) {
    const canvas = document.createElement('canvas');
    canvas.className = 'info-example';
    canvas.style.aspectRatio = `${ex.level.cols} / ${ex.level.rows}`;
    panel.append(canvas);
    const view = new FloorView(canvas, ex.level.cols, ex.level.rows);
    let sim = new Sim(ex.level, ex.layout);
    let acc = 0;
    let last = performance.now();
    const reduced = prefersReducedMotion();
    const loop = (now: number): void => {
      if (!canvas.isConnected) return;
      if (canvas.width <= 1) view.resize();
      acc += Math.min(100, now - last);
      last = now;
      while (acc >= BEAT) {
        acc -= BEAT;
        if (sim.beat >= 16) {
          sim = new Sim(ex.level, ex.layout);
          view.resetPieces();
        }
        sim.step();
        view.onBeat(sim);
      }
      view.draw({
        level: ex.level,
        layout: ex.layout,
        sim,
        progress: acc / BEAT,
        stroke: [],
        strokeErase: false,
        ghost: null,
        highlight: [],
        reducedMotion: reduced,
        time: now,
      });
      frame = requestAnimationFrame(loop);
    };
    requestAnimationFrame(() => {
      view.resize();
      frame = requestAnimationFrame(loop);
    });
  }
  overlay.append(panel);
  overlay.addEventListener('pointerup', () => {
    cancelAnimationFrame(frame);
    overlay.remove();
  });
  host.append(overlay);
}
