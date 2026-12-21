import { describe, expect, it } from 'vitest';
import { kitFor, makeContract } from '../src/game/contracts';
import { Sim, evaluate } from '../src/sim/sim';

const kits = [['d9'], ['d9', 'gr'], ['d9', 'gr', 'sp'], ['d9', 'gr', 'sp', 'cr']].map((d) => kitFor(d));

describe('contracts', () => {
  for (const kit of kits) {
    it(`every contract can be built (kit ${kit.split(',').length} machines)`, () => {
      const templates = new Set<string>();
      for (let n = 1; n <= 40; n++) {
        const c = makeContract(n, kit);
        expect(c, `contract ${n}`).not.toBeNull();
        const level = c!.level;
        templates.add(c!.template);
        const score = evaluate(level.def, level.solutions[0]!.layout);
        expect(score, `contract ${n} (${c!.template})`).not.toBeNull();
        expect(score!.speed).toBeLessThanOrEqual(level.def.targets.speed);
        // The tray holds every machine the solution uses.
        for (const part of level.solutions[0]!.layout.values()) expect(level.def.tray).toContain(part.kind);
        // Only machines of the kit.
        for (const k of level.def.tray) if (k !== 'rail') expect(kit.split(',')).toContain(k);
      }
      expect(templates.size).toBeGreaterThan(1);
    });
  }

  it('is the same contract every time', () => {
    const a = makeContract(7, kits[3]!)!;
    const b = makeContract(7, kits[3]!)!;
    expect(b.level.def).toEqual(a.level.def);
    expect([...b.level.solutions[0]!.layout]).toEqual([...a.level.solutions[0]!.layout]);
  });

  it('needs at least the Dock 9 machines', () => {
    expect(makeContract(1, '')).toBeNull();
  });

  it('an empty floor never fills the order', () => {
    const c = makeContract(3, kits[1]!)!;
    const sim = new Sim(c.level.def, new Map());
    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.status).not.toBe('complete');
  });
});

import { contractFor, contractTitle, contractsOpen, currentContract, describeOrder, pastContracts } from '../src/game/contracts';
import { LEVELS } from '../src/levels';
import { defaultSave, newLevelProgress } from '../src/platform/save';

describe('contracts in a save', () => {
  const finishDock9 = () => {
    const save = defaultSave();
    for (const l of LEVELS.filter((x) => x.def.id.startsWith('d9-'))) save.levels[l.def.id] = { ...newLevelProgress(), completed: true };
    return save;
  };

  it('stay closed until Dock 9 is done', () => {
    const save = defaultSave();
    expect(contractsOpen(save, LEVELS)).toBe(false);
    expect(contractFor(save, LEVELS, 1)).toBeNull();
    expect(contractsOpen(finishDock9(), LEVELS)).toBe(true);
  });

  it('keep the kit they were offered with', () => {
    const save = finishDock9();
    const first = contractFor(save, LEVELS, 1)!;
    const kit = save.contracts.kits['1'];
    expect(kit).toMatch(/^tint-magenta,tint-cyan,fuse;/);
    // Finishing Glass Row later does not change contract 1.
    for (const l of LEVELS.filter((x) => x.def.id.startsWith('gr-'))) save.levels[l.def.id] = { ...newLevelProgress(), completed: true };
    expect(contractFor(save, LEVELS, 1)!.level.def).toEqual(first.level.def);
    expect(contractFor(save, LEVELS, 2)!.level.def.tray.every((k) => k !== 'mixer')).toBe(true);
  });

  it('come from clients already met, never a stranger', () => {
    const save = finishDock9();
    const met = new Set(LEVELS.filter((l) => l.def.id.startsWith('d9-')).map((l) => l.from));
    for (let n = 1; n <= 20; n++) expect(met.has(contractFor(save, LEVELS, n)!.level.from)).toBe(true);
  });

  it('move on when finished or skipped', () => {
    const save = finishDock9();
    expect(currentContract(save)).toBe(1);
    save.levels['ct-1'] = { ...newLevelProgress(), completed: true };
    save.levels['ct-2'] = { ...newLevelProgress(), skipped: true };
    expect(currentContract(save)).toBe(3);
    expect(pastContracts(save)).toEqual([2, 1]);
  });

  it('have names and readable orders', () => {
    expect(contractTitle(4)).toBe(contractTitle(4));
    expect(contractTitle(4)).not.toBe(contractTitle(5));
    expect(describeOrder([{ at: { c: 0, r: 0 }, piece: { kind: 'core', color: 'magenta' }, count: 5 }])).toBe('5 magenta cores');
    expect(describeOrder([{ at: { c: 0, r: 0 }, piece: { kind: 'product', core: 'violet', shell: 'raw' }, count: 3 }])).toBe('3 × violet core in plain shell');
  });
});

import { hardOpen, makeContract as make } from '../src/game/contracts';

describe('hard contracts', () => {
  const all = kitFor(['d9', 'gr', 'sp', 'cr', 'sw'], ['vey', 'pip']);
  it('every hard contract can be built, with two docks', () => {
    for (let n = 1; n <= 40; n++) {
      const c = make(n, all, true);
      expect(c, `hard ${n}`).not.toBeNull();
      expect(c!.level.def.id).toBe(`hc-${n}`);
      expect(c!.level.def.docks.length).toBeGreaterThanOrEqual(2);
      expect(evaluate(c!.level.def, c!.level.solutions[0]!.layout)).not.toBeNull();
    }
  });

  it('open once The Crown is done, and are numbered apart from standard ones', () => {
    const save = defaultSave();
    for (const l of LEVELS.filter((x) => /^(d9|gr|sp)-/.test(x.def.id))) save.levels[l.def.id] = { ...newLevelProgress(), completed: true };
    expect(hardOpen(save, LEVELS)).toBe(false);
    expect(contractFor(save, LEVELS, 1, 'hc')).toBeNull();
    for (const l of LEVELS.filter((x) => x.def.id.startsWith('cr-'))) save.levels[l.def.id] = { ...newLevelProgress(), completed: true };
    expect(contractFor(save, LEVELS, 1, 'hc')!.level.def.id).toBe('hc-1');
    save.levels['hc-1'] = { ...newLevelProgress(), completed: true };
    expect(currentContract(save, 'hc')).toBe(2);
    expect(currentContract(save)).toBe(1);
  });
});
