import { describe, expect, it } from 'vitest';
import { PART_KINDS } from '../src/sim/types';
import { loadLevel } from '../src/sim/level';
import { Sim, evaluate, wrongPieceMessage } from '../src/sim/sim';
import type { Layout } from '../src/sim/types';

const EMPTY = '.. .. .. .. .. .. ..';

/** Builds a level from a map (rows padded with empty rows) and one solution grid. */
function make(opts: {
  map: string[];
  layout: string[];
  sources?: Record<string, { piece: string; interval: number }>;
  docks?: Record<string, { piece: string; count: number }>;
}): { sim: Sim; layout: Layout; level: ReturnType<typeof loadLevel>['def'] } {
  const pad = (rows: string[]): string[] => [...rows, ...Array.from({ length: 8 - rows.length }, () => EMPTY)];
  const loaded = loadLevel({
    id: 'test',
    title: 'Test',
    brief: 'Test',
    map: pad(opts.map),
    sources: opts.sources ?? { A: { piece: 'core raw', interval: 1 } },
    docks: opts.docks ?? { '1': { piece: 'core raw', count: 3 } },
    tray: [...PART_KINDS],
    targets: { speed: 1, cost: 0, space: 0 },
    nudge: 'n',
    solutions: [{ name: 's', grid: pad(opts.layout) }],
  });
  const layout = loaded.solutions[0]!.layout;
  return { sim: new Sim(loaded.def, layout), layout, level: loaded.def };
}

function run(sim: Sim, beats: number): void {
  for (let i = 0; i < beats; i++) sim.step();
}

describe('rails', () => {
  it('moves a piece one tile per beat and delivers it', () => {
    const { sim } = make({
      map: ['A> .. .. D1 .. .. ..'],
      layout: ['A> r> r> D1 .. .. ..'],
      docks: { '1': { piece: 'core raw', count: 1 } },
    });
    sim.step(); // beat 1: source emits
    expect(sim.pieceAt({ c: 0, r: 0 })).toBeDefined();
    sim.step(); // beat 2: piece on first rail
    expect(sim.pieceAt({ c: 1, r: 0 })).toBeDefined();
    sim.step(); // beat 3: second rail
    expect(sim.pieceAt({ c: 2, r: 0 })).toBeDefined();
    sim.step(); // beat 4: dock
    expect(sim.status).toBe('complete');
    expect(sim.completedAt).toBe(4);
  });

  it('moves a full line of pieces together, like a train', () => {
    const { sim } = make({
      map: ['A> .. .. .. .. .. D1'],
      layout: ['A> r> r> r> r> r> D1'],
      docks: { '1': { piece: 'core raw', count: 4 } },
    });
    // Interval 1 keeps the line full: one delivery per beat once it arrives.
    run(sim, 7);
    expect(sim.delivered[0]).toBe(1);
    run(sim, 3);
    expect(sim.delivered[0]).toBe(4);
    expect(sim.completedAt).toBe(10);
  });

  it('never swaps two rails that point at each other', () => {
    const { sim } = make({ map: ['A> .. .. D1 .. .. ..'], layout: ['A> r> r< D1 .. .. ..'] });
    sim.place({ c: 2, r: 0 }, { kind: 'core', color: 'raw' });
    run(sim, 5);
    expect(sim.pieceAt({ c: 1, r: 0 })).toBeDefined();
    expect(sim.pieceAt({ c: 2, r: 0 })).toBeDefined();
    expect(sim.delivered[0]).toBe(0);
  });

  it('turns a closed loop of full rails instead of locking it', () => {
    // A 2×2 loop, every tile full: everything moves each beat.
    const { sim } = make({
      map: ['A> .. .. .. .. .. D1'],
      layout: ['A> .. .. .. .. .. D1', '.. rv r< .. .. .. ..', '.. r> r^ .. .. .. ..'],
    });
    const cells = [
      { c: 1, r: 1 },
      { c: 1, r: 2 },
      { c: 2, r: 2 },
      { c: 2, r: 1 },
    ];
    for (const cell of cells) sim.place(cell, { kind: 'core', color: 'raw' });
    const before = cells.map((c) => sim.pieceAt(c)!.id);
    sim.step();
    const after = cells.map((c) => sim.pieceAt(c)!.id);
    // Each piece moved to the next tile of the loop.
    expect(after).toEqual([before[3], before[0], before[1], before[2]]);
  });
});

describe('merging', () => {
  it('alternates fairly between two full inputs', () => {
    // A comes from the west, B from the north; both are always ready, so the
    // merge tile must take them in turn.
    const { sim } = make({
      map: ['.. .. Bv .. .. .. ..', 'A> .. .. .. .. .. D1'],
      layout: ['.. .. Bv .. .. .. ..', 'A> r> r> r> r> r> D1'],
      sources: { A: { piece: 'core raw', interval: 1 }, B: { piece: 'core raw', interval: 1 } },
      docks: { '1': { piece: 'core raw', count: 99 } },
    });
    const origin = new Map<number, string>();
    const seen: string[] = [];
    for (let i = 0; i < 16; i++) {
      sim.step();
      const a = sim.pieceAt({ c: 0, r: 1 });
      const b = sim.pieceAt({ c: 2, r: 0 });
      if (a) origin.set(a.id, 'A');
      if (b) origin.set(b.id, 'B');
      const p = sim.pieceAt({ c: 2, r: 1 });
      if (p) seen.push(origin.get(p.id) ?? '?');
    }
    const tail = seen.slice(-8);
    expect(new Set(tail)).toEqual(new Set(['A', 'B']));
    for (let i = 1; i < tail.length; i++) expect(tail[i]).not.toBe(tail[i - 1]);
  });

  it('gives a lone input every beat (the turn skips an empty side)', () => {
    const { sim } = make({
      map: ['.. .. Bv .. .. .. ..', 'A> .. .. .. .. .. D1'],
      layout: ['.. .. Bv .. .. .. ..', 'A> r> r> r> r> r> D1'],
      sources: { A: { piece: 'core raw', interval: 1 }, B: { piece: 'core raw', interval: 20 } },
      docks: { '1': { piece: 'core raw', count: 10 } },
    });
    run(sim, 60);
    // Alone, A delivers its first piece on beat 7 and then one every beat.
    expect(sim.completedAt).toBeLessThanOrEqual(16);
  });
});

describe('blocked outputs and jams', () => {
  it('waits at a dead end and lights the rail that causes it, not the queue', () => {
    const { sim } = make({ map: ['A> .. .. .. .. .. D1'], layout: ['A> r> r> r> .. .. D1'] });
    run(sim, 10);
    expect(sim.status).toBe('running');
    expect(sim.jams()).toEqual([{ c: 3, r: 0 }]);
  });

  it('continues as soon as the output is freed by an edit, without losing pieces', () => {
    const { sim, layout } = make({ map: ['A> .. .. .. .. .. D1'], layout: ['A> r> r> r> .. .. D1'] });
    run(sim, 10);
    const queued = sim.pieces().length;
    const fixed = new Map(layout);
    fixed.set(4, { kind: 'rail', out: 'E' });
    fixed.set(5, { kind: 'rail', out: 'E' });
    sim.setLayout(fixed);
    expect(sim.pieces().length).toBe(queued);
    run(sim, 10);
    expect(sim.status).toBe('complete');
    expect(sim.jams()).toEqual([]);
  });

  it('a source holds its piece while its exit is blocked', () => {
    const { sim } = make({ map: ['A> .. .. .. .. .. D1'], layout: ['A> .. .. .. .. .. D1'] });
    run(sim, 5);
    expect(sim.pieces().length).toBe(1);
  });
});

describe('edits during a run', () => {
  it('removing a rail removes the piece on it and nothing else', () => {
    const { sim, layout } = make({ map: ['A> .. .. .. .. .. D1'], layout: ['A> r> r> r> r> r> D1'] });
    run(sim, 4); // pieces on cols 0..3
    const edited = new Map(layout);
    edited.delete(2);
    sim.setLayout(edited);
    expect(sim.pieceAt({ c: 2, r: 0 })).toBeUndefined();
    expect(sim.pieceAt({ c: 3, r: 0 })).toBeDefined();
  });

  it('rotating a rail keeps its piece and sends it the new way', () => {
    const { sim, layout } = make({
      map: ['A> .. .. .. .. .. ..', '.. .. D1 .. .. .. ..'],
      layout: ['A> r> r> r> .. .. ..', '.. .. D1 .. .. .. ..'],
      docks: { '1': { piece: 'core raw', count: 1 } },
    });
    run(sim, 3); // a piece is on col 2
    const edited = new Map(layout);
    edited.set(2, { kind: 'rail', out: 'S' });
    sim.setLayout(edited);
    expect(sim.pieceAt({ c: 2, r: 0 })).toBeDefined();
    sim.step();
    expect(sim.status).toBe('complete');
  });

  it('is deterministic: the same layout gives the same result', () => {
    const level = make({ map: ['A> .. .. .. .. .. D1'], layout: ['A> r> r> r> r> r> D1'] });
    const a = evaluate(level.level, level.layout);
    const b = evaluate(level.level, level.layout);
    expect(a).toEqual(b);
    expect(a).not.toBeNull();
  });
});

describe('machines', () => {
  it('tint colours a loose piece as it enters', () => {
    const { sim } = make({
      map: ['A> .. .. D1 .. .. ..'],
      layout: ['A> r> m> D1 .. .. ..'],
      docks: { '1': { piece: 'core magenta', count: 2 } },
    });
    run(sim, 3);
    expect(sim.pieceAt({ c: 2, r: 0 })?.spec).toEqual({ kind: 'core', color: 'magenta' });
    run(sim, 3);
    expect(sim.status).toBe('complete');
  });

  it('fuse joins one core and one shell into a product', () => {
    const { sim } = make({
      map: ['A> .. .. .. D1 .. ..', '.. .. .. .. .. .. ..', 'B> .. .. .. .. .. ..'],
      layout: ['A> r> r> f> D1 .. ..', '.. .. .. r^ .. .. ..', 'B> r> r> r^ .. .. ..'],
      sources: { A: { piece: 'core magenta', interval: 1 }, B: { piece: 'shell cyan', interval: 1 } },
      docks: { '1': { piece: 'product magenta/cyan', count: 3 } },
    });
    run(sim, 20);
    expect(sim.status).toBe('complete');
  });

  it('fuse refuses a product, and the jam lights the fuse', () => {
    const { sim } = make({
      map: ['A> .. .. .. D1 .. ..'],
      layout: ['A> r> r> f> D1 .. ..'],
    });
    sim.place({ c: 2, r: 0 }, { kind: 'product', core: 'raw', shell: 'raw' });
    run(sim, 4);
    expect(sim.jams()).toContainEqual({ c: 3, r: 0 });
  });

  it('tint refuses a product', () => {
    const { sim } = make({ map: ['A> .. .. D1 .. .. ..'], layout: ['A> r> m> D1 .. .. ..'] });
    sim.place({ c: 1, r: 0 }, { kind: 'product', core: 'raw', shell: 'raw' });
    run(sim, 4);
    expect(sim.pieceAt({ c: 1, r: 0 })?.spec.kind).toBe('product');
  });
});

describe('wrong pieces', () => {
  it('pause the run at the dock with one sentence, and resume after discarding', () => {
    const { sim } = make({
      map: ['A> .. .. D1 .. .. ..'],
      layout: ['A> r> r> D1 .. .. ..'],
      docks: { '1': { piece: 'core magenta', count: 2 } },
    });
    run(sim, 4);
    expect(sim.status).toBe('wrong');
    expect(sim.wrong?.message).toBe('This core is still untinted');
    expect(sim.wrong?.at).toEqual({ c: 3, r: 0 });
    const beat = sim.beat;
    sim.step();
    expect(sim.beat).toBe(beat); // paused
    sim.discardWrongPiece();
    expect(sim.status).toBe('running');
  });

  it('messages say what is wrong in plain words', () => {
    expect(wrongPieceMessage({ kind: 'shell', color: 'raw' }, { kind: 'product', core: 'magenta', shell: 'cyan' })).toBe(
      'This shell still needs to be fused',
    );
    expect(wrongPieceMessage({ kind: 'shell', color: 'raw' }, { kind: 'shell', color: 'cyan' })).toBe('This shell is still untinted');
    expect(wrongPieceMessage({ kind: 'core', color: 'cyan' }, { kind: 'core', color: 'magenta' })).toBe(
      'This core is cyan; the order needs magenta',
    );
    expect(wrongPieceMessage({ kind: 'core', color: 'raw' }, { kind: 'shell', color: 'raw' })).toBe('This is a core; the order needs shells');
  });
});

describe('milestone 3 machines', () => {
  const all = { tray: undefined };
  void all;

  it('split sends pieces left and right in turn', () => {
    // Split at (3,1) facing E: it sends to its left (north) and right (south) in turn.
    const { sim } = make({
      map: ['.. .. .. .. .. .. ..', 'A> .. .. .. .. .. ..', '.. .. .. .. .. .. ..', '.. .. .. .. .. .. D1'],
      layout: ['.. .. .. r> r> r> ..', 'A> r> r> s> .. .. ..', '.. .. .. r> r> r> ..', '.. .. .. .. .. .. D1'],
      docks: { '1': { piece: 'core raw', count: 99 } },
    });
    // Track which way pieces leave the split (3,1): up to (3,0) or down to (3,2).
    const seen: string[] = [];
    let up = new Set<number>();
    let down = new Set<number>();
    for (let i = 0; i < 14; i++) {
      sim.step();
      const u = sim.pieceAt({ c: 3, r: 0 });
      const d = sim.pieceAt({ c: 3, r: 2 });
      if (u && !up.has(u.id)) {
        up.add(u.id);
        seen.push('up');
      }
      if (d && !down.has(d.id)) {
        down.add(d.id);
        seen.push('down');
      }
    }
    expect(seen.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    up = new Set();
    down = new Set();
  });

  it('split skips a blocked side', () => {
    // The top output is a dead end; once it is full, everything goes down.
    const { sim } = make({
      map: ['.. .. .. .. .. .. ..', 'A> .. .. .. .. .. ..', '.. .. .. .. .. .. ..', '.. .. .. D1 .. .. ..'],
      layout: ['.. .. .. r^ .. .. ..', 'A> r> r> s> .. .. ..', '.. .. .. rv .. .. ..', '.. .. .. D1 .. .. ..'],
      docks: { '1': { piece: 'core raw', count: 8 } },
    });
    run(sim, 40);
    expect(sim.status).toBe('complete');
  });

  it('bridge lets two lines cross without mixing', () => {
    const { sim } = make({
      map: ['.. .. .. Bv .. .. ..', '.. .. .. .. .. .. ..', 'A> .. .. .. .. .. D1', '.. .. .. .. .. .. ..', '.. .. .. D2 .. .. ..'],
      layout: ['.. .. .. Bv .. .. ..', '.. .. .. rv .. .. ..', 'A> r> r> b> r> r> D1', '.. .. .. rv .. .. ..', '.. .. .. D2 .. .. ..'],
      sources: { A: { piece: 'core magenta', interval: 1 }, B: { piece: 'core cyan', interval: 1 } },
      docks: { '1': { piece: 'core magenta', count: 6 }, '2': { piece: 'core cyan', count: 6 } },
    });
    run(sim, 30);
    expect(sim.status).toBe('complete');
  });

  it('sorter sends its filter straight on and the rest to its right', () => {
    const { sim } = make({
      map: ['.. .. .. .. .. .. ..', 'A> .. .. .. .. .. D1', '.. .. .. .. .. .. ..', '.. .. .. D2 .. .. ..'],
      layout: ['.. .. .. .. .. .. ..', 'A> r> m> M> r> r> D1', '.. .. .. rv .. .. ..', '.. .. .. D2 .. .. ..'],
      sources: { A: { piece: 'core raw', interval: 1 } },
      docks: { '1': { piece: 'core magenta', count: 4 }, '2': { piece: 'core cyan', count: 1 } },
    });
    run(sim, 20);
    expect(sim.delivered[0]).toBeGreaterThanOrEqual(4);
    expect(sim.delivered[1]).toBe(0); // nothing went right: all were magenta
    expect(sim.status).toBe('running');
  });

  it('press turns a core into a shell', () => {
    const { sim } = make({ map: ['A> .. .. D1 .. .. ..'], layout: ['A> r> p> D1 .. .. ..'], docks: { '1': { piece: 'shell raw', count: 3 } } });
    run(sim, 12);
    expect(sim.status).toBe('complete');
  });

  it('mixer makes one violet piece from a magenta and a cyan one, shaped like the magenta one', () => {
    const { sim } = make({
      map: ['A> .. .. .. D1 .. ..', '.. .. .. .. .. .. ..', 'B> .. .. .. .. .. ..'],
      layout: ['A> m> r> x> D1 .. ..', '.. .. .. r^ .. .. ..', 'B> c> r> r^ .. .. ..'],
      sources: { A: { piece: 'shell raw', interval: 1 }, B: { piece: 'core raw', interval: 1 } },
      docks: { '1': { piece: 'shell violet', count: 3 } },
    });
    run(sim, 20);
    expect(sim.status).toBe('complete');
  });

  it('recycler turns any piece into a raw one; a product becomes a raw core', () => {
    const { sim } = make({ map: ['A> .. .. D1 .. .. ..'], layout: ['A> r> y> D1 .. .. ..'], docks: { '1': { piece: 'core raw', count: 2 } } });
    sim.place({ c: 1, r: 0 }, { kind: 'product', core: 'magenta', shell: 'cyan' });
    run(sim, 3);
    expect(sim.delivered[0]).toBeGreaterThanOrEqual(1);
    expect(sim.status).not.toBe('wrong');
  });

  it('no part takes a piece through one of its outputs', () => {
    // A rail pointing into a split's output side stays put.
    const { sim } = make({ map: ['A> .. .. .. .. .. D1'], layout: ['A> .. .. sv r< .. D1'] });
    sim.place({ c: 4, r: 0 }, { kind: 'core', color: 'raw' });
    run(sim, 3);
    expect(sim.pieceAt({ c: 4, r: 0 })).toBeDefined();
  });
});
