import { DISTRICTS } from './districts';
import { loadLevel, type LoadedLevel } from './sim/level';

const files = import.meta.glob<{ default: unknown }>('../levels/*.json', { eager: true });

const districtRank = (id: string): number => {
  const i = DISTRICTS.findIndex((d) => id.startsWith(`${d.id}-`));
  return i < 0 ? DISTRICTS.length : i;
};

/** All levels in play order: by district, then by id. Throws at startup if a file is broken. */
export const LEVELS: LoadedLevel[] = Object.keys(files)
  .map((path) => loadLevel(files[path]!.default))
  .sort((a, b) => districtRank(a.def.id) - districtRank(b.def.id) || a.def.id.localeCompare(b.def.id));

export function levelById(id: string): LoadedLevel | undefined {
  return LEVELS.find((l) => l.def.id === id);
}
