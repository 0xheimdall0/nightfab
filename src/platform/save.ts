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
export const SAVE_VERSION = 3;

export interface ScoreRecord {
  speed: number;
  cost: number;
  space: number;
}

export interface LevelProgress {
  /** The layout as left by the player (grid text, see sim/level.ts). */
  layout: string[];
  completed: boolean;
  /** Best value reached for each goal, possibly by different factories. */
  best: ScoreRecord | null;
  /** The layout that reached each best value. */
  bestLayouts: Partial<Record<keyof ScoreRecord, string[]>>;
  /** Skipped for now: the next factory opens anyway. */
  skipped: boolean;
  /** How many hint steps have been shown (0 to 3). Free, no penalty. */
  hintStep: number;
  /** The level's lesson was played once (it can always be replayed). */
  lessonSeen: boolean;
}

export function newLevelProgress(): LevelProgress {
  return { layout: [], completed: false, best: null, bestLayouts: {}, skipped: false, hintStep: 0, lessonSeen: false };
}

export interface Settings {
  haptics: boolean;
}

export interface Save {
  version: typeof SAVE_VERSION;
  levels: Record<string, LevelProgress>;
  settings: Settings;
  /** Last level opened, to offer "continue". */
  lastLevel: string | null;
  /** Earned by towers on each shift; only buys pleasant things. */
  credits: number;
  /** Shifts run so far. */
  shifts: number;
}

export function defaultSave(): Save {
  return { version: SAVE_VERSION, levels: {}, settings: { haptics: true }, lastLevel: null, credits: 0, shifts: 0 };
}

type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * migrations[n] turns a version-n save into a version-(n+1) save.
 * Version 0: unversioned prototype `{ count }`. Version 1: milestone 0 `{ counter }`.
 * Version 2: milestone 1 (levels, settings). Version 3: milestone 2 (economy, hints).
 */
const migrations: Record<number, Migration> = {
  0: (old) => ({ version: 1, counter: typeof old['count'] === 'number' ? old['count'] : 0 }),
  // The milestone 0 test counter has no meaning in the game; nothing else existed.
  1: () => ({ ...defaultSave(), version: 2 }),
  // Version 3 adds credits, shifts, skip, hint and lesson state: defaults fill them.
  2: (old) => ({ ...old, version: 3 }),
};

/** Returns a valid current save, or null if the data cannot be understood. */
export function migrate(raw: unknown): Save | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  let data = raw as Record<string, unknown>;
  let version = typeof data['version'] === 'number' ? data['version'] : 0;
  if (!Number.isInteger(version) || version < 0 || version > SAVE_VERSION) return null;
  if (version === 1 && !validCounter(data)) return null;
  while (version < SAVE_VERSION) {
    const step = migrations[version];
    if (!step) return null;
    data = step(data);
    version += 1;
  }
  return validate(data);
}

function validCounter(data: Record<string, unknown>): boolean {
  const c = data['counter'];
  return typeof c === 'number' && Number.isFinite(c) && c >= 0;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isGrid = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function readScore(v: unknown): ScoreRecord | null {
  if (!isObj(v) || !isNum(v['speed']) || !isNum(v['cost']) || !isNum(v['space'])) return null;
  return { speed: v['speed'], cost: v['cost'], space: v['space'] };
}

/** Keeps whatever is readable; a damaged level entry is dropped, not the whole save. */
function validate(data: Record<string, unknown>): Save | null {
  if (data['version'] !== SAVE_VERSION || !isObj(data['levels'])) return null;
  const save = defaultSave();
  for (const [id, entry] of Object.entries(data['levels'])) {
    if (!isObj(entry) || !isGrid(entry['layout'])) continue;
    const bestLayouts: LevelProgress['bestLayouts'] = {};
    if (isObj(entry['bestLayouts'])) {
      for (const goal of ['speed', 'cost', 'space'] as const) {
        const g = entry['bestLayouts'][goal];
        if (isGrid(g)) bestLayouts[goal] = g;
      }
    }
    const hintStep = entry['hintStep'];
    save.levels[id] = {
      layout: entry['layout'],
      completed: entry['completed'] === true,
      best: readScore(entry['best']),
      bestLayouts,
      skipped: entry['skipped'] === true,
      hintStep: isNum(hintStep) ? Math.min(3, Math.floor(hintStep)) : 0,
      lessonSeen: entry['lessonSeen'] === true,
    };
  }
  if (isObj(data['settings'])) save.settings.haptics = data['settings']['haptics'] !== false;
  if (typeof data['lastLevel'] === 'string') save.lastLevel = data['lastLevel'];
  if (isNum(data['credits'])) save.credits = Math.floor(data['credits']);
  if (isNum(data['shifts'])) save.shifts = Math.floor(data['shifts']);
  return save;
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

/** Reads a save file chosen by the player (export/import). Returns null if it is not a Nightfab save. */
export function parseSaveFile(text: string): Save | null {
  return parse(text);
}

/** Records a finished run. Returns which goals got a new best. */
export function recordResult(
  save: Save,
  levelId: string,
  layout: string[],
  score: ScoreRecord,
): { firstClear: boolean; improved: (keyof ScoreRecord)[] } {
  const entry = save.levels[levelId] ?? { ...newLevelProgress(), layout };
  const firstClear = !entry.completed;
  const improved: (keyof ScoreRecord)[] = [];
  const best = entry.best ?? { ...score };
  for (const goal of ['speed', 'cost', 'space'] as const) {
    if (!entry.best || score[goal] < entry.best[goal]) {
      best[goal] = score[goal];
      entry.bestLayouts[goal] = layout;
      improved.push(goal);
    }
  }
  entry.best = best;
  entry.completed = true;
  save.levels[levelId] = entry;
  return { firstClear, improved };
}
