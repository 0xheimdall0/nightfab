/**
 * Versioned save game, stored through a small key-value interface so the same
 * code runs against Capacitor Preferences (iOS: UserDefaults, web: localStorage)
 * and against an in-memory store in tests.
 *
 * Rules:
 * - every save carries a `version`; older versions are migrated on load;
 * - before each write, the previous good save is copied to a backup key;
 * - if the main save is missing or unreadable, the backup is used.
 */

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export const SAVE_KEY = 'nightfab.save';
export const BACKUP_KEY = 'nightfab.save.backup';
export const SAVE_VERSION = 1;

export interface Save {
  version: typeof SAVE_VERSION;
  /** Milestone 0 test counter. */
  counter: number;
}

export function defaultSave(): Save {
  return { version: SAVE_VERSION, counter: 0 };
}

type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * migrations[n] turns a version-n save into a version-(n+1) save.
 * Version 0 is the unversioned prototype format `{ count: number }`.
 */
const migrations: Record<number, Migration> = {
  0: (old) => ({ version: 1, counter: typeof old['count'] === 'number' ? old['count'] : 0 }),
};

/** Returns a valid current save, or null if the data cannot be understood. */
export function migrate(raw: unknown): Save | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  let data = raw as Record<string, unknown>;
  let version = typeof data['version'] === 'number' ? data['version'] : 0;
  if (!Number.isInteger(version) || version < 0 || version > SAVE_VERSION) return null;
  while (version < SAVE_VERSION) {
    const step = migrations[version];
    if (!step) return null;
    data = step(data);
    version += 1;
  }
  return validate(data);
}

function validate(data: Record<string, unknown>): Save | null {
  const counter = data['counter'];
  if (typeof counter !== 'number' || !Number.isFinite(counter) || counter < 0) return null;
  return { version: SAVE_VERSION, counter: Math.floor(counter) };
}

function parse(text: string | null): Save | null {
  if (text === null) return null;
  try {
    return migrate(JSON.parse(text));
  } catch {
    return null;
  }
}

export class SaveStore {
  constructor(private readonly kv: KeyValueStore) {}

  async load(): Promise<Save> {
    const main = parse(await this.kv.get(SAVE_KEY));
    if (main) return main;
    const backup = parse(await this.kv.get(BACKUP_KEY));
    return backup ?? defaultSave();
  }

  async write(save: Save): Promise<void> {
    const previous = await this.kv.get(SAVE_KEY);
    if (parse(previous)) await this.kv.set(BACKUP_KEY, previous as string);
    await this.kv.set(SAVE_KEY, JSON.stringify(save));
  }
}
