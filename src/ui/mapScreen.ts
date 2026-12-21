/**
 * The company screen: the Dock 9 map. One obvious next step, in yellow: the
 * next tower and the big button. Credits and income at the top.
 */

import { GOALS, goalsMet, shiftIncome, towerIncome } from '../game/economy';
import { t } from '../i18n/en';
import { prefersReducedMotion } from '../platform/device';
import type { Save } from '../platform/save';
import { decorSpots, drawCityMap, layoutMap, type TowerState, type TowerView } from '../render/cityMap';
import { DISTRICTS, districtOf, levelsOf, type District } from '../districts';
import { decorOf, placeDecor } from '../game/workshop';
import { contractsOpen, currentContract } from '../game/contracts';
import { sfx } from '../platform/sound';
import type { LoadedLevel } from '../sim/level';
import { icons } from './icons';

declare const __APP_VERSION__: string;
declare const __BUILD_NUMBER__: string;

export function isOpen(levels: readonly LoadedLevel[], save: Save, i: number): boolean {
  if (i === 0) return true;
  const prev = save.levels[levels[i - 1]!.def.id];
  return !!prev && (prev.completed || prev.skipped);
}

/** The next job: the first open factory not finished and not skipped; else the first skipped one. */
export function nextJob(levels: readonly LoadedLevel[], save: Save): number {
  const fresh = levels.findIndex((l, i) => isOpen(levels, save, i) && !save.levels[l.def.id]?.completed && !save.levels[l.def.id]?.skipped);
  if (fresh >= 0) return fresh;
  return levels.findIndex((l) => !save.levels[l.def.id]?.completed);
}

/** Every factory of the district (default: Dock 9, the first) is finished. */
export function districtDone(levels: readonly LoadedLevel[], save: Save, district: District = DISTRICTS[0]!): boolean {
  return levelsOf(levels, district).every((i) => save.levels[levels[i]!.def.id]?.completed);
}

export interface MapContext {
  save: Save;
  levels: LoadedLevel[];
  /** Show "where you were" once, on the first screen after launch. */
  welcomeBack: boolean;
  /** District to show; default: the one holding the next job. */
  district: number | null;
  showDistrict(index: number): void;
  /** A decoration being placed from the Workshop, or null. */
  placing: string | null;
  donePlacing(): void;
  persist(): void;
  openWorkshop(): void;
  openContracts(): void;
  /** Open contract n directly (the next step once every factory is online). */
  openContract(n: number): void;
  open(index: number): void;
  openSettings(): void;
  openStress(): void;
}

const fmt = (n: number): string => n.toLocaleString('en-US');

export function openMapScreen(root: HTMLElement, ctx: MapContext): () => void {
  const { save, levels } = ctx;
  const next = nextJob(levels, save);
  const last = save.lastLevel ? levels.findIndex((l) => l.def.id === save.lastLevel) : -1;
  const resume = ctx.welcomeBack && last >= 0 && !save.levels[levels[last]!.def.id]?.completed ? last : -1;
  const target = resume >= 0 ? resume : next;

  // Which district: asked for, else the one with the next job.
  const dIndex = ctx.district ?? Math.max(0, DISTRICTS.indexOf(districtOf(levels[target >= 0 ? target : 0]?.def.id ?? 'd9-')));
  const district = DISTRICTS[dIndex]!;
  const idxs = levelsOf(levels, district);
  const done = idxs.filter((i) => save.levels[levels[i]!.def.id]?.completed).length;
  const unlocked = (d: number): boolean => {
    const first = levelsOf(levels, DISTRICTS[d]!)[0];
    return first !== undefined && isOpen(levels, save, first);
  };

  const screen = document.createElement('section');
  screen.className = 'map';

  const head = document.createElement('header');
  head.className = 'map-head';
  head.innerHTML = `
    <div class="map-title"><h1></h1><p>${t.factoriesOnline(done, idxs.length)}</p></div>
    <div class="map-credits"><strong>${fmt(save.credits)} <span>cr</span></strong><p>${t.perShift(fmt(shiftIncome(save, levels.map((l) => ({ id: l.def.id, targets: l.def.targets })))))}</p></div>`;
  const gear = document.createElement('button');
  gear.type = 'button';
  gear.className = 'icon-btn';
  gear.setAttribute('aria-label', t.settings);
  gear.innerHTML = icons.gear;
  gear.addEventListener('click', ctx.openSettings);
  head.append(gear);
  head.querySelector('h1')!.textContent = district.name;
  // Buttons on the map's top edge to the neighbouring open districts.
  const nav = document.createElement('nav');
  nav.className = 'district-nav';
  const arrow = (d: number, label: string, icon: string, side: 'prev' | 'next'): void => {
    if (d < 0 || d >= DISTRICTS.length || !unlocked(d)) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `district-arrow ${side}`;
    b.setAttribute('aria-label', `${label}: ${DISTRICTS[d]!.name}`);
    const name = document.createElement('span');
    name.textContent = DISTRICTS[d]!.name;
    b.innerHTML = icon;
    if (side === 'prev') b.append(name);
    else b.prepend(name);
    b.addEventListener('click', () => ctx.showDistrict(d));
    nav.append(b);
  };
  arrow(dIndex - 1, t.prevDistrict, icons.back, 'prev');
  arrow(dIndex + 1, t.nextDistrict, icons.forward, 'next');

  // One line from the dispatcher: where you were, or what to do here.
  const line = document.createElement('p');
  line.className = 'dispatch';
  const say = resume >= 0 ? t.welcomeBack(levels[resume]!.def.title) : !districtDone(levels, save) ? t.dispatch.map : district.tagline;
  if (say) line.innerHTML = `<b>${t.dispatcher}</b><span>${say}</span>`;
  else line.hidden = true;

  // Placing a decoration: an instruction and a Done button instead.
  const placing = ctx.placing;
  const decor = decorOf(save, district.id);
  let placeBar: HTMLElement | null = null;
  if (placing) {
    placeBar = document.createElement('div');
    placeBar.className = 'place-bar';
    const p = document.createElement('p');
    const name = t.workshop.items[placing]?.name ?? placing;
    const anyDone = idxs.some((i) => save.levels[levels[i]!.def.id]?.completed);
    p.textContent = anyDone ? t.workshop.placeLine(name) : t.workshop.noSpots;
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'primary';
    done.textContent = t.workshop.done;
    done.addEventListener('click', ctx.donePlacing);
    placeBar.append(p, done);
  }

  const scroller = document.createElement('div');
  scroller.className = 'map-scroll';
  const canvas = document.createElement('canvas');
  canvas.className = 'map-canvas';
  const labels = document.createElement('div');
  labels.className = 'map-labels';
  scroller.append(canvas, labels);

  const foot = document.createElement('div');
  foot.className = 'map-foot';
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'primary big';
  // Once every factory is online, the next step is the contract on offer.
  const contractNext = target < 0 && contractsOpen(save, levels) ? currentContract(save) : 0;
  go.textContent =
    target >= 0 ? (resume >= 0 ? t.continueTo(levels[target]!.def.title) : t.buildNext(levels[target]!.def.title)) : contractNext ? t.contracts.take(contractNext) : t.allDone;
  go.disabled = target < 0 && !contractNext;
  go.addEventListener('click', () => (target >= 0 ? ctx.open(target) : contractNext && ctx.openContract(contractNext)));

  const tabs = document.createElement('nav');
  tabs.className = 'tabs';
  const tab = (icon: string, label: string, active: boolean, locked: string | null, open?: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tab${active ? ' active' : ''}${locked ? ' locked' : ''}`;
    b.innerHTML = `${icon}<span>${label}</span>`;
    if (locked) {
      b.setAttribute('aria-label', `${label}, ${locked}`);
      b.addEventListener('click', () => {
        line.hidden = false;
        line.innerHTML = `<b>${t.dispatcher}</b><span>${locked}</span>`;
      });
    } else if (open) b.addEventListener('click', open);
    return b;
  };
  tabs.append(
    tab(icons.tower, t.tabs.company, true, null),
    tab(icons.contract, t.tabs.contracts, false, districtDone(levels, save) ? null : t.locked.contracts, ctx.openContracts),
    tab(icons.workshop, t.tabs.workshop, false, null, ctx.openWorkshop),
  );
  const version = document.createElement('p');
  version.className = 'version';
  version.textContent = `v${__APP_VERSION__} (${__BUILD_NUMBER__})`;
  let hold = 0;
  version.addEventListener('pointerdown', () => (hold = window.setTimeout(ctx.openStress, 1200)));
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) version.addEventListener(ev, () => window.clearTimeout(hold));
  foot.append(go, tabs, version);

  const view = document.createElement('div');
  view.className = 'map-view';
  view.append(scroller);
  if (nav.childElementCount) view.append(nav);
  if (placeBar) {
    line.hidden = true;
    go.hidden = true;
    screen.append(head, placeBar, view, foot);
  } else screen.append(head, line, view, foot);
  root.replaceChildren(screen);
  // Long district names shrink until they fit beside the credits.
  const title = head.querySelector('h1')!;
  for (let size = 34; size > 22 && title.scrollWidth > title.clientWidth; size -= 2) title.style.fontSize = `${size - 2}px`;

  // ---- map: one tower per factory of this district (k local, i global) ----
  const states: TowerView[] = idxs.map((i) => {
    const l = levels[i]!;
    const p = save.levels[l.def.id];
    let state: TowerState = 'locked';
    if (p?.completed) state = 'done';
    else if (i === next) state = 'next';
    else if (isOpen(levels, save, i)) state = 'open';
    return { state, goals: goalsMet(p?.best ?? null, l.def.targets).length };
  });

  let map = layoutMap(scroller.clientWidth || 360, idxs.length);
  const reduced = prefersReducedMotion();
  const placeLabels = (): void => {
    labels.replaceChildren();
    labels.style.height = `${map.height}px`;
    const firstLocked = states.findIndex((st) => st.state === 'locked');
    map.towers.forEach((p, k) => {
      const st = states[k]!;
      if (st.state === 'locked' && k !== firstLocked) return;
      const i = idxs[k]!;
      const level = levels[i]!;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `map-label label-${st.state}`;
      const right = p.x < map.width / 2;
      b.style.top = `${p.y - 4}px`;
      if (right) b.style.left = `${p.x + 30}px`;
      else b.style.right = `${map.width - p.x + 30}px`;
      const progress = save.levels[level.def.id];
      let sub = '';
      if (st.state === 'done') {
        const marks = GOALS.map((g) => `<i class="${goalsMet(progress?.best ?? null, level.def.targets).includes(g) ? 'on' : ''}"></i>`).join('');
        sub = `${t.perShift(fmt(towerIncome(i, progress?.best ?? null, level.def.targets)))}<span class="marks">${marks}</span>`;
      } else if (st.state === 'next') sub = t.levelState.next;
      else if (st.state === 'open') sub = progress?.skipped ? t.levelState.skipped : t.levelState.open;
      else sub = t.levelState.locked;
      b.innerHTML = `<b>${level.def.title}</b><small>${sub}</small>`;
      if (st.state === 'locked') b.disabled = true;
      else b.addEventListener('click', () => ctx.open(i));
      labels.append(b);
    });
  };

  let frame = 0;
  const draw = (now: number): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = scroller.clientWidth;
    if (w && Math.abs(w - map.width) > 1) {
      map = layoutMap(w, idxs.length);
      placeLabels();
    }
    const W = Math.round(map.width * dpr);
    const H = Math.round(map.height * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
      canvas.style.width = `${map.width}px`;
      canvas.style.height = `${map.height}px`;
    }
    const c = canvas.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawCityMap(c, map, states, {
      time: now,
      reducedMotion: reduced,
      style: district.style,
      // A finished district is lit; after the Crown's scene, every district of
      // the story is (The Sprawl, beyond the old city, only once it is done).
      districtLit: done === idxs.length || (save.scenes.includes('cr') && district.id !== 'sw'),
      morse: district.id === 'd9',
      binary: district.id === 'd9' ? save.delivered : null,
      decor,
      freeSpots: placing ? states.flatMap((st, k) => (st.state === 'done' ? [k] : [])) : [],
    });
    if (!reduced) frame = requestAnimationFrame(draw);
  };
  placeLabels();
  frame = requestAnimationFrame((now) => {
    draw(now);
    // Bring the next job (or the district's first open tower) into view.
    const k = Math.max(0, idxs.indexOf(target));
    const focus = map.towers[k];
    if (focus) scroller.scrollTop = Math.max(0, focus.y - scroller.clientHeight / 2);
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (placing) {
      // Tap a spot next to a finished factory: put the decoration up, or take it down.
      const spots = decorSpots(map);
      let hit = -1;
      let near = 30;
      spots.forEach((p, k) => {
        const d = Math.hypot(p.x - x, p.y - 12 - y);
        if (d < near && states[k]?.state === 'done') {
          near = d;
          hit = k;
        }
      });
      if (hit < 0) return;
      placeDecor(save, district.id, hit, decor.get(hit) === placing ? null : placing);
      const now = decorOf(save, district.id);
      decor.clear();
      for (const [k, v] of now) decor.set(k, v);
      sfx(decor.has(hit) ? 'place' : 'erase');
      ctx.persist();
      return;
    }
    let best = -1;
    let dist = 44;
    map.towers.forEach((p, k) => {
      const d = Math.hypot(p.x - x, p.y - 30 - y);
      if (d < dist && states[k]!.state !== 'locked') {
        dist = d;
        best = idxs[k]!;
      }
    });
    if (best >= 0) ctx.open(best);
  });

  return () => cancelAnimationFrame(frame);
}
