import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { loadLevel } from '../src/sim/level';
import { evaluate } from '../src/sim/sim';

describe('level files', () => {
  it('there are levels', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(5);
  });

  for (const level of LEVELS) {
    describe(level.def.id, () => {
      const scores = level.solutions.map((s) => ({ name: s.name, score: evaluate(level.def, s.layout) }));

      if (process.env['REPORT']) {
        console.log(level.def.id, JSON.stringify(scores.map((s) => [s.name, s.score])), 'targets', JSON.stringify(level.def.targets));
      }

      it('every stored solution fills the order', () => {
        for (const s of scores) expect(s.score, s.name).not.toBeNull();
      });

      for (const goal of ['speed', 'cost', 'space'] as const) {
        it(`some stored solution reaches the ${goal} target`, () => {
          const best = Math.min(...scores.map((s) => s.score?.[goal] ?? Infinity));
          expect(best).toBeLessThanOrEqual(level.def.targets[goal]);
        });
      }
    });
  }
});

describe('level schema', () => {
  const base = {
    id: 'x',
    title: 'X',
    brief: 'X',
    map: ['A> .. D1 .. .. .. ..', ...Array.from({ length: 7 }, () => '.. .. .. .. .. .. ..')],
    sources: { A: { piece: 'core raw', interval: 1 } },
    docks: { '1': { piece: 'core raw', count: 1 } },
    tray: ['rail'],
    targets: { speed: 1, cost: 1, space: 1 },
    nudge: 'n',
    solutions: [{ name: 's', grid: ['A> r> D1 .. .. .. ..', ...Array.from({ length: 7 }, () => '.. .. .. .. .. .. ..')] }],
  };

  it('accepts a valid level', () => {
    expect(() => loadLevel(base)).not.toThrow();
  });

  it('rejects unknown fields, bad pieces and wrong sizes', () => {
    expect(() => loadLevel({ ...base, extra: 1 })).toThrow();
    expect(() => loadLevel({ ...base, docks: { '1': { piece: 'core pink', count: 1 } } })).toThrow();
    expect(() => loadLevel({ ...base, map: base.map.slice(1) })).toThrow(/8 rows/);
  });

  it('rejects a solution that moves a source or uses a part not in the tray', () => {
    const moved = structuredClone(base);
    moved.solutions[0]!.grid[0] = '.. A> D1 .. .. .. ..';
    expect(() => loadLevel(moved)).toThrow(/must be/);
    const tinted = structuredClone(base);
    tinted.solutions[0]!.grid[0] = 'A> m> D1 .. .. .. ..';
    expect(() => loadLevel(tinted)).toThrow(/not in the tray/);
  });
});
