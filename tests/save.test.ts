import { describe, expect, it } from 'vitest';
import { BACKUP_KEY, SAVE_KEY, SaveStore, defaultSave, migrate, type KeyValueStore } from '../src/platform/save';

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

describe('migrate', () => {
  it('accepts a current save', () => {
    expect(migrate({ version: 1, counter: 4 })).toEqual({ version: 1, counter: 4 });
  });

  it('upgrades the unversioned prototype format', () => {
    expect(migrate({ count: 7 })).toEqual({ version: 1, counter: 7 });
  });

  it('rejects garbage and saves from the future', () => {
    expect(migrate(null)).toBeNull();
    expect(migrate([1, 2])).toBeNull();
    expect(migrate({ version: 1, counter: -3 })).toBeNull();
    expect(migrate({ version: 99, counter: 1 })).toBeNull();
  });
});

describe('SaveStore', () => {
  it('starts from the default save when nothing is stored', async () => {
    expect(await new SaveStore(memoryStore()).load()).toEqual(defaultSave());
  });

  it('round-trips a save', async () => {
    const kv = memoryStore();
    const store = new SaveStore(kv);
    await store.write({ version: 1, counter: 12 });
    expect(await store.load()).toEqual({ version: 1, counter: 12 });
  });

  it('keeps the previous save as a backup', async () => {
    const kv = memoryStore();
    const store = new SaveStore(kv);
    await store.write({ version: 1, counter: 1 });
    await store.write({ version: 1, counter: 2 });
    expect(JSON.parse(kv.data[BACKUP_KEY] ?? 'null')).toEqual({ version: 1, counter: 1 });
  });

  it('falls back to the backup when the main save is corrupt', async () => {
    const kv = memoryStore({ [SAVE_KEY]: '{broken', [BACKUP_KEY]: JSON.stringify({ version: 1, counter: 5 }) });
    expect(await new SaveStore(kv).load()).toEqual({ version: 1, counter: 5 });
  });

  it('never overwrites a good backup with a corrupt main save', async () => {
    const kv = memoryStore({ [SAVE_KEY]: '{broken', [BACKUP_KEY]: JSON.stringify({ version: 1, counter: 5 }) });
    await new SaveStore(kv).write({ version: 1, counter: 6 });
    expect(JSON.parse(kv.data[BACKUP_KEY] ?? 'null')).toEqual({ version: 1, counter: 5 });
  });
});
