/**
 * Milestone 1 stand-in for the district map: the list of Dock 9 factories.
 * The next factory to build is the one yellow thing on the screen.
 */

import { t } from '../i18n/en';
import type { Save } from '../platform/save';
import type { LoadedLevel } from '../sim/level';
import { icons } from './icons';

declare const __APP_VERSION__: string;
declare const __BUILD_NUMBER__: string;

export function nextLevelIndex(levels: LoadedLevel[], save: Save): number {
  const i = levels.findIndex((l) => !save.levels[l.def.id]?.completed);
  return i;
}

export function openLevelList(
  root: HTMLElement,
  levels: LoadedLevel[],
  save: Save,
  open: (index: number) => void,
  openStress: () => void,
): void {
  const screen = document.createElement('section');
  screen.className = 'home';
  const done = levels.filter((l) => save.levels[l.def.id]?.completed).length;
  const next = nextLevelIndex(levels, save);

  const head = document.createElement('header');
  head.className = 'home-head';
  head.innerHTML = `<h1>${t.districtName}</h1><p>${t.factoriesOnline(done, levels.length)}</p>`;

  const list = document.createElement('ol');
  list.className = 'level-list';
  levels.forEach((level, i) => {
    const progress = save.levels[level.def.id];
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    const state = progress?.completed ? 'done' : i === next ? 'next' : 'open';
    b.className = `level level-${state}`;
    const best = progress?.best;
    const marks = best
      ? (['speed', 'cost', 'space'] as const)
          .map((g) => `<i class="${best[g] <= level.def.targets[g] ? 'on' : ''}" title="${t[g]}"></i>`)
          .join('')
      : '';
    b.innerHTML = `<span class="level-num">${String(i + 1).padStart(2, '0')}</span><span class="level-title">${level.def.title}<small>${
      t.levelState[state]
    }</small></span><span class="level-marks">${state === 'done' ? icons.check : ''}${marks ? `<span class="marks">${marks}</span>` : ''}</span>`;
    b.addEventListener('click', () => open(i));
    li.append(b);
    list.append(li);
  });

  const foot = document.createElement('footer');
  foot.className = 'home-foot';
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'primary big';
  const target = next >= 0 ? next : levels.length - 1;
  go.textContent = next >= 0 ? t.continueTo(levels[next]!.def.title) : t.allDone;
  go.addEventListener('click', () => open(target));
  const version = document.createElement('p');
  version.className = 'version';
  version.textContent = `v${__APP_VERSION__} (${__BUILD_NUMBER__})`;
  // Developer stress test: long-press the version line.
  let hold = 0;
  version.addEventListener('pointerdown', () => (hold = window.setTimeout(openStress, 1200)));
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) version.addEventListener(ev, () => window.clearTimeout(hold));
  foot.append(go, version);

  screen.append(head, list, foot);
  root.replaceChildren(screen);
}
