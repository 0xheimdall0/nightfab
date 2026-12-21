import './style.css';
import { openBuildScreen } from './game/buildScreen';
import { openStress } from './game/stress';
import { LEVELS } from './levels';
import { preferencesStore } from './platform/device';
import { SaveStore, type Save } from './platform/save';
import { initSound, sfx } from './platform/sound';
import { DISTRICTS, levelsOf } from './districts';
import { openMapScreen } from './ui/mapScreen';
import { openScene } from './ui/scene';
import { openSettings } from './ui/settingsScreen';
import { openWorkshop } from './ui/workshopScreen';
import { openContracts } from './ui/contractsScreen';
import { contractFor, currentContract, type Series } from './game/contracts';

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  const store = new SaveStore(preferencesStore);
  let save: Save = await store.load();
  initSound(save.settings);
  // A soft tick for every button; the build screen plays its own sounds.
  root.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest?.('button');
    if (b && !b.closest('.tray, .controls')) sfx('tap');
  });
  let writing = Promise.resolve();
  const persist = (): void => {
    const snapshot = structuredClone(save);
    writing = writing.then(() => store.write(snapshot)).catch(() => undefined);
  };

  let welcomeBack = true;
  let shownDistrict: number | null = null;
  let placing: string | null = null;
  let leave: (() => void) | null = null;
  let failed = false;
  const show = (open: () => (() => void) | void): void => {
    leave?.();
    leave = null;
    try {
      leave = open() ?? null;
      failed = false;
    } catch (err) {
      // A screen that fails to open falls back to the map; the save is untouched.
      console.error(err);
      if (failed) throw err;
      failed = true;
      map();
      return;
    }
    // A short fade between screens (none with Reduce Motion, see style.css).
    const screen = root.firstElementChild;
    if (screen) {
      screen.classList.remove('enter');
      void (screen as HTMLElement).offsetWidth;
      screen.classList.add('enter');
    }
  };

  // A scene plays once: before the first job, and when a district is finished.
  const playScene = (id: string, then: () => void): void => {
    save.scenes.push(id);
    persist();
    openScene(id, then);
  };
  const afterLevel = (then: () => void): void => {
    const done = DISTRICTS.find((d) => {
      const idxs = levelsOf(LEVELS, d);
      return idxs.length > 0 && idxs.every((i) => save.levels[LEVELS[i]!.def.id]?.completed) && !save.scenes.includes(d.id);
    });
    if (done) playScene(done.id, then);
    else then();
  };

  const map = (): void =>
    show(() => {
      const stop = openMapScreen(root, {
        save,
        levels: LEVELS,
        welcomeBack,
        district: shownDistrict,
        showDistrict: (d) => {
          shownDistrict = d;
          map();
        },
        placing,
        donePlacing: () => {
          placing = null;
          workshop();
        },
        persist,
        openWorkshop: () => workshop(),
        openContracts: () => contracts(),
        openContract: (n) => contract(n),
        open: build,
        openSettings: settings,
        openStress: () => show(() => openStress(root, map)),
      });
      welcomeBack = false;
      if (!save.scenes.includes('intro') && !Object.values(save.levels).some((l) => l.completed)) playScene('intro', () => undefined);
      return stop;
    });

  const workshop = (): void =>
    show(() =>
      openWorkshop(root, {
        save,
        persist,
        onExit: map,
        place: (id) => {
          placing = id;
          map();
        },
      }),
    );

  const contracts = (): void =>
    show(() =>
      openContracts(root, {
        save,
        levels: LEVELS,
        persist,
        onExit: map,
        series: shownSeries,
        setSeries: (s) => {
          shownSeries = s;
          contracts();
        },
        open: contract,
      }),
    );

  let shownSeries: Series = 'ct';
  const contract = (n: number, series: Series = 'ct'): void => {
    shownSeries = series;
    const c = contractFor(save, LEVELS, n, series);
    if (!c) return contracts();
    save.lastLevel = c.level.def.id;
    welcomeBack = false;
    placing = null;
    show(() =>
      openBuildScreen(root, c.level, {
        save,
        persist,
        levels: LEVELS,
        levelNumber: n,
        hasNext: true,
        contract: { n, hard: series === 'hc' },
        onExit: contracts,
        onNext: () => contract(currentContract(save, series), series),
      }),
    );
  };

  const settings = (): void =>
    show(() =>
      openSettings(root, {
        save,
        persist,
        replace: (next) => {
          save = next;
          persist();
        },
        onExit: map,
      }),
    );

  const build = (index: number): void => {
    const level = LEVELS[index];
    if (!level) return map();
    save.lastLevel = level.def.id;
    welcomeBack = false;
    shownDistrict = null; // back on the map: show this factory's district
    placing = null;
    show(() =>
      openBuildScreen(root, level, {
        save,
        persist,
        levels: LEVELS,
        levelNumber: index + 1,
        hasNext: index + 1 < LEVELS.length,
        onExit: () => afterLevel(map),
        onNext: () => afterLevel(() => build(index + 1)),
      }),
    );
  };

  // Dev and test shortcuts: ?level=d9-03 opens a factory (?level=ct-4 a contract), ?stress the stress scene.
  const params = new URLSearchParams(location.search);
  const direct = params.get('level') ? LEVELS.findIndex((l) => l.def.id === params.get('level')) : -1;
  if (params.has('editor')) {
    // Developer-only level editor, loaded on demand.
    const { openEditor } = await import('./dev/editor');
    openEditor(root);
  } else if (params.has('stress')) show(() => openStress(root, map));
  else if (direct >= 0) build(direct);
  else if (/^(ct|hc)-\d+$/.test(params.get('level') ?? '')) contract(Number(params.get('level')!.slice(3)), params.get('level')!.slice(0, 2) as Series);
  else map();
}

void boot();
