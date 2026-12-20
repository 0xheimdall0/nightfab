import { loadLevel, type LoadedLevel } from './sim/level';

const files = import.meta.glob<{ default: unknown }>('../levels/*.json', { eager: true });

/** All levels, sorted by id (d9-01, d9-02, ...). Throws at startup if a file is broken. */
export const LEVELS: LoadedLevel[] = Object.keys(files)
  .sort()
  .map((path) => loadLevel(files[path]!.default));

export function levelById(id: string): LoadedLevel | undefined {
  return LEVELS.find((l) => l.def.id === id);
}
