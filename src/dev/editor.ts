/**
 * Developer-only level editor (open with ?editor in a browser; not reachable in
 * the app). The level is edited as its JSON file; the floor and every stored
 * solution are previewed and scored live by the real simulation. "Play" opens
 * the level on the build screen; back here, "Add my layout" stores what you
 * built as a new solution. "Set targets" takes the best score of each goal.
 */

import { openBuildScreen } from '../game/buildScreen';
import { LEVELS } from '../levels';
import { defaultSave } from '../platform/save';
import { FloorView } from '../render/floorView';
import { loadLevel, type LoadedLevel } from '../sim/level';
import { evaluate } from '../sim/sim';

const EMPTY_ROW = '.. .. .. .. .. .. ..';

function blankLevel(): Record<string, unknown> {
  return {
    id: 'new-01',
    title: 'New factory',
    brief: 'One line from the dispatcher.',
    map: ['A> .. .. .. .. .. ..', ...Array.from({ length: 6 }, () => EMPTY_ROW), '.. .. .. .. .. .. D1'],
    sources: { A: { piece: 'core raw', interval: 2 } },
    docks: { '1': { piece: 'core raw', count: 5 } },
    tray: ['rail'],
    targets: { speed: 99, cost: 99, space: 99 },
    nudge: 'A nudge.',
    solutions: [{ name: 'first', grid: ['A> .. .. .. .. .. ..', ...Array.from({ length: 6 }, () => EMPTY_ROW), '.. .. .. .. .. .. D1'] }],
  };
}

export function openEditor(root: HTMLElement): void {
  const save = defaultSave();
  const stored = localStorage.getItem('nightfab.editor');
  let json = stored ?? JSON.stringify(blankLevel(), null, 2);

  const render = (): void => {
    const screen = document.createElement('section');
    screen.className = 'editor';
    screen.innerHTML = `
      <header><h1>Level editor</h1><select class="pick"><option value="">Load a level…</option>${LEVELS.map(
        (l) => `<option value="${l.def.id}">${l.def.id} ${l.def.title}</option>`,
      ).join('')}<option value="__new">New blank level</option></select></header>
      <div class="editor-body">
        <textarea class="src" spellcheck="false"></textarea>
        <div class="side">
          <canvas class="preview"></canvas>
          <p class="status"></p>
          <ol class="scores"></ol>
          <div class="buttons">
            <button type="button" class="secondary play">Play</button>
            <button type="button" class="secondary add">Add my layout</button>
            <button type="button" class="secondary targets">Set targets</button>
            <button type="button" class="primary copy">Copy JSON</button>
          </div>
        </div>
      </div>`;
    root.replaceChildren(screen);
    const src = screen.querySelector<HTMLTextAreaElement>('.src')!;
    const status = screen.querySelector<HTMLElement>('.status')!;
    const scores = screen.querySelector<HTMLElement>('.scores')!;
    const canvas = screen.querySelector<HTMLCanvasElement>('.preview')!;
    src.value = json;
    const view = new FloorView(canvas, 7, 8);
    let loaded: LoadedLevel | null = null;

    const update = (): void => {
      json = src.value;
      localStorage.setItem('nightfab.editor', json);
      try {
        loaded = loadLevel(JSON.parse(json));
        status.textContent = 'Valid level.';
        status.className = 'status ok';
      } catch (e) {
        loaded = null;
        status.textContent = e instanceof Error ? e.message.slice(0, 400) : String(e);
        status.className = 'status bad';
      }
      scores.replaceChildren();
      if (!loaded) return;
      for (const s of loaded.solutions) {
        const sc = evaluate(loaded.def, s.layout);
        const li = document.createElement('li');
        li.textContent = sc ? `${s.name}: speed ${sc.speed}, cost ${sc.cost}, space ${sc.space}` : `${s.name}: does not fill the order`;
        li.className = sc ? '' : 'bad';
        scores.append(li);
      }
      view.resize();
      view.draw({
        level: loaded.def,
        layout: loaded.solutions[0]?.layout ?? new Map(),
        sim: null,
        progress: 0,
        stroke: [],
        strokeErase: false,
        ghost: null,
        highlight: [],
        reducedMotion: true,
        time: 0,
      });
    };
    src.addEventListener('input', update);
    requestAnimationFrame(update);

    screen.querySelector<HTMLSelectElement>('.pick')!.addEventListener('change', async (e) => {
      const id = (e.target as HTMLSelectElement).value;
      if (id === '__new') src.value = JSON.stringify(blankLevel(), null, 2);
      else if (id) {
        const files = import.meta.glob<{ default: unknown }>('../../levels/*.json', { eager: true });
        const file = Object.entries(files).find(([p]) => p.endsWith(`/${id}.json`));
        if (file) src.value = JSON.stringify(file[1].default, null, 2);
      }
      update();
    });

    screen.querySelector('.play')!.addEventListener('click', () => {
      if (!loaded) return;
      const level = loaded;
      openBuildScreen(root, level, {
        save,
        persist: () => undefined,
        levels: [level],
        levelNumber: 1,
        hasNext: false,
        onExit: render,
        onNext: render,
      });
    });

    screen.querySelector('.add')!.addEventListener('click', () => {
      if (!loaded) return;
      const played = save.levels[loaded.def.id]?.layout;
      if (!played) {
        status.textContent = 'Play the level first, then come back.';
        return;
      }
      const data = JSON.parse(json) as { solutions: { name: string; grid: string[] }[] };
      data.solutions.push({ name: `solution ${data.solutions.length + 1}`, grid: played });
      src.value = JSON.stringify(data, null, 2);
      update();
    });

    screen.querySelector('.targets')!.addEventListener('click', () => {
      if (!loaded) return;
      const results = loaded.solutions.map((s) => evaluate(loaded!.def, s.layout)).filter((x) => x !== null);
      if (results.length === 0) return;
      const data = JSON.parse(json) as { targets: Record<string, number> };
      for (const g of ['speed', 'cost', 'space'] as const) data.targets[g] = Math.min(...results.map((r) => r[g]));
      src.value = JSON.stringify(data, null, 2);
      update();
    });

    screen.querySelector('.copy')!.addEventListener('click', () => {
      void navigator.clipboard?.writeText(src.value);
      status.textContent = 'Copied. Save it as levels/<id>.json.';
    });
  };
  render();
}
