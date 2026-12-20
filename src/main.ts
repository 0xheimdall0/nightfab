import './style.css';
import { openBuildScreen } from './game/buildScreen';
import { openStress } from './game/stress';
import { LEVELS } from './levels';
import { preferencesStore } from './platform/device';
import { SaveStore, type Save } from './platform/save';
import { openLevelList } from './ui/levelList';

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  const store = new SaveStore(preferencesStore);
  const save: Save = await store.load();
  let writing = Promise.resolve();
  const persist = (): void => {
    const snapshot = structuredClone(save);
    writing = writing.then(() => store.write(snapshot)).catch(() => undefined);
  };

  const home = (): void => openLevelList(root, LEVELS, save, build, () => openStress(root, home));
  const build = (index: number): void => {
    const level = LEVELS[index];
    if (!level) return home();
    save.lastLevel = level.def.id;
    openBuildScreen(root, level, {
      save,
      persist,
      levelNumber: index + 1,
      hasNext: index + 1 < LEVELS.length,
      onExit: home,
      onNext: () => build(index + 1),
    });
  };

  // Dev and test shortcut: ?level=d9-03 opens a factory directly.
  const wanted = new URLSearchParams(location.search).get('level');
  const direct = wanted ? LEVELS.findIndex((l) => l.def.id === wanted) : -1;
  if (new URLSearchParams(location.search).has('stress')) openStress(root, home);
  else if (direct >= 0) build(direct);
  else home();
}

void boot();
