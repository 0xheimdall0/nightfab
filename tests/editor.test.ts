import { describe, expect, it } from 'vitest';
import { History, StrokeTracker, applyErase, applyStroke, movePart, placePart, railRing, rotatePart } from '../src/game/editor';
import { layoutToGrid, loadLevel } from '../src/sim/level';
import type { Layout } from '../src/sim/types';

const EMPTY = '.. .. .. .. .. .. ..';
const rows = (first: string[]): string[] => [...first, ...Array.from({ length: 8 - first.length }, () => EMPTY)];
const level = loadLevel({
  id: 't',
  title: 'T',
  brief: 'T',
  map: rows(['A> .. .. .. ## .. D1']),
  sources: { A: { piece: 'core raw', interval: 1 } },
  docks: { '1': { piece: 'core raw', count: 1 } },
  tray: ['rail', 'tint-magenta'],
  targets: { speed: 1, cost: 1, space: 1 },
  nudge: 'n',
  solutions: [{ name: 's', grid: rows(['A> .. .. .. ## .. D1']) }],
}).def;

const grid = (layout: Layout): string => layoutToGrid(level, layout).slice(0, 2).join(' | ');
const cells = (...cs: [number, number][]) => cs.map(([c, r]) => ({ c, r }));

describe('rail strokes', () => {
  it('lays rails pointing along the stroke, the last one going straight on', () => {
    const l = applyStroke(level, new Map(), cells([1, 0], [2, 0], [2, 1]));
    expect(grid(l)).toBe('A> r> rv .. ## .. D1 | .. .. rv .. .. .. ..');
  });

  it('may start on a source and stops at a blocked tile or a dock', () => {
    expect(grid(applyStroke(level, new Map(), cells([0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0])))).toBe(
      'A> r> r> r> ## .. D1 | .. .. .. .. .. .. ..',
    );
  });

  it('a stroke that starts off the floor or on a fixed tile begins at the first free tile', () => {
    expect(grid(applyStroke(level, new Map(), cells([-1, 1], [0, 1], [1, 1])))).toBe('A> .. .. .. ## .. D1 | r> r> .. .. .. .. ..');
    expect(grid(applyStroke(level, new Map(), cells([4, 0], [4, 1], [5, 1])))).toBe('A> .. .. .. ## .. D1 | .. .. .. .. r> r> ..');
  });

  it('redirects existing rails it crosses, and keeps a machine kind', () => {
    let l: Layout = new Map([[1, { kind: 'tint-magenta', out: 'S' }]]);
    l = applyStroke(level, l, cells([1, 1], [1, 0], [2, 0]));
    expect(grid(l)).toBe('A> m> r> .. ## .. D1 | .. r^ .. .. .. .. ..');
  });

  it('drawing back over a rail reverses it', () => {
    const forward = applyStroke(level, new Map(), cells([1, 0], [2, 0], [3, 0]));
    const back = applyStroke(level, forward, cells([3, 0], [2, 0], [1, 0]));
    expect(grid(back)).toBe('A> r< r< r< ## .. D1 | .. .. .. .. .. .. ..');
  });

  it('erases along a path', () => {
    const l = applyStroke(level, new Map(), cells([1, 0], [2, 0], [3, 0]));
    expect(grid(applyErase(level, l, cells([2, 0], [3, 0])))).toBe('A> r> .. .. ## .. D1 | .. .. .. .. .. .. ..');
  });
});

describe('machines', () => {
  it('a machine placed after a rail continues its flow; on a rail it keeps the rail direction', () => {
    const rails = applyStroke(level, new Map(), cells([1, 0], [1, 1]));
    expect(placePart(level, rails, { c: 1, r: 2 }, 'tint-magenta').get(2 * 7 + 1)).toEqual({ kind: 'tint-magenta', out: 'S' });
    expect(grid(placePart(level, rails, { c: 1, r: 0 }, 'tint-magenta'))).toBe('A> mv .. .. ## .. D1 | .. rv .. .. .. .. ..');
  });

  it('cannot be placed on fixed tiles; rotates clockwise; dropping off the floor removes it', () => {
    expect(placePart(level, new Map(), { c: 4, r: 0 }, 'rail').size).toBe(0);
    const one = placePart(level, new Map(), { c: 2, r: 2 }, 'tint-magenta', 'N');
    expect([...rotatePart(level, one, { c: 2, r: 2 }).values()][0]?.out).toBe('E');
    const moved = movePart(level, one, { c: 2, r: 2 }, { c: 3, r: 3 });
    expect(moved.has(3 * 7 + 3)).toBe(true);
    expect(movePart(level, one, { c: 2, r: 2 }, null).size).toBe(0);
  });
});

describe('history', () => {
  it('undoes and redoes without limit, and ignores no-op changes', () => {
    const h = new History(new Map());
    for (let i = 1; i <= 50; i++) h.push(placePart(level, h.current, { c: i % 7, r: 3 + Math.floor(i / 7) % 5 }, 'rail', 'E'));
    expect(h.push(h.current)).toBe(false);
    let undos = 0;
    while (h.undo()) undos++;
    expect(h.current.size).toBe(0);
    expect(undos).toBeGreaterThan(0);
    while (h.redo()) undos--;
    expect(undos).toBe(0);
  });
});

describe('stroke tracker', () => {
  it('fills skipped cells, ignores border wobble, and retracing shortens the path', () => {
    const t = new StrokeTracker(0.2);
    t.start({ c: 1, r: 1 });
    expect(t.move(2.1, 1.5)).toBe(false); // just over the border: still in (1,1)
    t.move(4.5, 1.5); // a fast swipe skips cells
    expect(t.path).toEqual(cells([1, 1], [2, 1], [3, 1], [4, 1]));
    t.move(2.5, 1.5); // back
    expect(t.path).toEqual(cells([1, 1], [2, 1]));
  });
});

describe('rail ring', () => {
  const ring = (): Layout => {
    const l: Layout = new Map();
    const put = (c: number, r: number, out: 'N' | 'E' | 'S' | 'W'): void => void l.set(r * 7 + c, { kind: 'rail', out });
    put(1, 2, 'E');
    put(2, 2, 'E');
    put(3, 2, 'S');
    put(3, 3, 'S');
    put(3, 4, 'W');
    put(2, 4, 'W');
    put(1, 4, 'N');
    put(1, 3, 'N');
    return l;
  };

  it('finds a closed ring of rails alone on the floor', () => {
    expect(railRing(level, ring())?.length).toBe(8);
  });

  it('ignores open lines, small loops and floors with machines', () => {
    const open = ring();
    open.set(3 * 7 + 1, { kind: 'rail', out: 'W' });
    expect(railRing(level, open)).toBeNull();
    const machine = ring();
    machine.set(2 * 7 + 2, { kind: 'tint-magenta', out: 'E' });
    expect(railRing(level, machine)).toBeNull();
    const extra = ring();
    extra.set(6 * 7 + 6, { kind: 'rail', out: 'N' });
    expect(railRing(level, extra)).toBeNull();
  });
});
