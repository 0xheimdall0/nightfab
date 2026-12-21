import { describe, expect, it } from 'vitest';
import { BACKUP_KEY, SAVE_KEY, SaveStore, defaultSave, migrate, recordResult, type KeyValueStore } from '../src/platform/save';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    async get(key) {
      return data[key] ?? null;
    },
    async set(key, value) {
      data[key] = value;
    },
  };
}

const grid = ['A> r> D1'];

describe('migrate', () => {
  it('accepts a current save and keeps readable level entries', () => {
    const save = { ...defaultSave(), levels: { 'd9-01': { layout: grid, completed: true, best: { speed: 3, cost: 2, space: 1 }, bestLayouts: {} } } };
    expect(migrate(save)?.levels['d9-01']?.best).toEqual({ speed: 3, cost: 2, space: 1 });
  });

  it('upgrades milestone 1 saves (version 2), keeping progress and adding the economy', () => {
    const v2 = { version: 2, levels: { 'd9-01': { layout: grid, completed: true, best: { speed: 3, cost: 2, space: 1 }, bestLayouts: {} } }, settings: { haptics: false }, lastLevel: 'd9-01' };
    const out = migrate(v2);
    expect(out?.version).toBe(5);
    expect(out?.levels['d9-01']).toMatchObject({ completed: true, skipped: false, hintStep: 0, lessonSeen: false });
    expect(out?.settings.haptics).toBe(false);
    expect(out?.credits).toBe(0);
  });

  it('upgrades milestone 2 saves (version 3), adding sound, workshop and story defaults', () => {
    const v3 = { version: 3, levels: {}, settings: { haptics: true }, lastLevel: null, credits: 500, shifts: 4 };
    const out = migrate(v3);
    expect(out?.credits).toBe(500);
    expect(out?.settings).toEqual({ haptics: true, effects: true, music: true });
    expect(out?.workshop).toEqual({ owned: [], floor: 'standard', rail: 'standard', decor: {} });
    expect(out?.scenes).toEqual([]);
    expect(out?.delivered).toBe(0);
    expect(out?.contracts).toEqual({ kits: {} });
  });

  it('keeps workshop, scenes and switches, and drops unreadable parts of them', () => {
    const save = {
      ...defaultSave(),
      settings: { haptics: true, effects: false, music: false },
      workshop: { owned: ['floor-rust', 7, 'floor-rust'], floor: 'floor-rust', rail: 3, decor: { 'gr:2': 'decor-sign', 'gr:3': 9 } },
      scenes: ['d9'],
      delivered: 42,
    };
    const out = migrate(save);
    expect(out?.settings).toEqual({ haptics: true, effects: false, music: false });
    expect(out?.workshop.owned).toEqual(defaultSave().workshop.owned);
    expect(out?.workshop.floor).toBe('floor-rust');
    expect(out?.workshop.rail).toBe('standard');
    expect(out?.workshop.decor).toEqual({ 'gr:2': 'decor-sign' });
    expect(out?.scenes).toEqual(['d9']);
    expect(out?.delivered).toBe(42);
  });

  it('upgrades milestone 0 saves (version 1) and the unversioned prototype', () => {
    expect(migrate({ version: 1, counter: 4 })).toEqual(defaultSave());
    expect(migrate({ count: 7 })).toEqual(defaultSave());
  });

  it('drops a damaged level entry but keeps the rest', () => {
    const save = { ...defaultSave(), levels: { good: { layout: grid, completed: true, best: null, bestLayouts: {} }, bad: { layout: 5 } } };
    const out = migrate(save);
    expect(Object.keys(out?.levels ?? {})).toEqual(['good']);
  });

  it('rejects garbage and saves from the future', () => {
    expect(migrate(null)).toBeNull();
    expect(migrate([1, 2])).toBeNull();
    expect(migrate({ version: 1, counter: -3 })).toBeNull();
    expect(migrate({ version: 99 })).toBeNull();
  });
});

describe('SaveStore', () => {
  it('starts from the default save when nothing is stored', async () => {
    expect(await new SaveStore(memoryStore()).load()).toEqual(defaultSave());
  });

  it('round-trips a save', async () => {
    const store = new SaveStore(memoryStore());
    const save = defaultSave();
    save.lastLevel = 'd9-02';
    await store.write(save);
    expect((await store.load()).lastLevel).toBe('d9-02');
  });

  it('keeps the previous save as a backup and falls back to it', async () => {
    const kv = memoryStore();
    const store = new SaveStore(kv);
    const a = defaultSave();
    a.lastLevel = 'a';
    await store.write(a);
    const b = defaultSave();
    b.lastLevel = 'b';
    await store.write(b);
    expect(JSON.parse(kv.data[BACKUP_KEY] ?? 'null').lastLevel).toBe('a');
    kv.data[SAVE_KEY] = '{broken';
    expect((await store.load()).lastLevel).toBe('a');
  });

  it('never overwrites a good backup with a corrupt main save', async () => {
    const good = JSON.stringify({ ...defaultSave(), lastLevel: 'good' });
    const kv = memoryStore({ [SAVE_KEY]: '{broken', [BACKUP_KEY]: good });
    await new SaveStore(kv).write(defaultSave());
    expect(kv.data[BACKUP_KEY]).toBe(good);
  });
});

describe('recordResult', () => {
  it('remembers the best value and layout per goal, from different factories', () => {
    const save = defaultSave();
    const first = recordResult(save, 'l', ['fast'], { speed: 10, cost: 50, space: 9 });
    expect(first).toEqual({ firstClear: true, improved: ['speed', 'cost', 'space'] });
    const second = recordResult(save, 'l', ['cheap'], { speed: 14, cost: 30, space: 9 });
    expect(second).toEqual({ firstClear: false, improved: ['cost'] });
    expect(save.levels['l']?.best).toEqual({ speed: 10, cost: 30, space: 9 });
    expect(save.levels['l']?.bestLayouts).toEqual({ speed: ['fast'], cost: ['cheap'], space: ['fast'] });
    // Running the same solution again improves nothing.
    expect(recordResult(save, 'l', ['fast'], { speed: 10, cost: 50, space: 9 }).improved).toEqual([]);
  });
});
