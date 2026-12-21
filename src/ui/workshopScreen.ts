/**
 * The Workshop: buy and use floor themes and rail styles, buy decorations and
 * go to the map to place them. Every item shows a small preview.
 */

import { ITEMS, buy, equip, inUse, owns, type Item } from '../game/workshop';
import { t } from '../i18n/en';
import type { Save } from '../platform/save';
import { sfx } from '../platform/sound';
import { drawDecor } from '../render/cityMap';
import { FloorView } from '../render/floorView';
import { floorTheme } from '../render/looks';
import type { Layout, LevelDef } from '../sim/types';
import { icons } from './icons';

export interface WorkshopContext {
  save: Save;
  persist(): void;
  onExit(): void;
  /** Go to the map to place this decoration. */
  place(id: string): void;
}

const fmt = (n: number): string => n.toLocaleString('en-US');

// A 3x2 loop of rails, to show floors and rails together.
const PREVIEW: LevelDef = {
  id: 'preview',
  title: '',
  brief: '',
  cols: 3,
  rows: 2,
  blocked: [],
  sources: [],
  docks: [],
  tray: [],
  targets: { speed: 1, cost: 1, space: 1 },
};
const PREVIEW_LAYOUT: Layout = new Map([
  [0, { kind: 'rail', out: 'E' }],
  [1, { kind: 'rail', out: 'E' }],
  [2, { kind: 'rail', out: 'S' }],
  [5, { kind: 'rail', out: 'W' }],
  [4, { kind: 'rail', out: 'W' }],
  [3, { kind: 'rail', out: 'N' }],
]);

export function openWorkshop(root: HTMLElement, ctx: WorkshopContext): void {
  const w = t.workshop;
  const screen = document.createElement('section');
  screen.className = 'settings workshop';

  const head = document.createElement('header');
  head.className = 'settings-head';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'icon-btn';
  back.setAttribute('aria-label', t.back);
  back.innerHTML = icons.back;
  back.addEventListener('click', ctx.onExit);
  const h1 = document.createElement('h1');
  h1.textContent = w.title;
  const credits = document.createElement('strong');
  credits.className = 'workshop-credits';
  head.append(back, h1, credits);

  const help = document.createElement('p');
  help.className = 'settings-help';
  help.textContent = w.help;

  const list = document.createElement('div');
  list.className = 'workshop-list';
  screen.append(head, help, list);
  root.replaceChildren(screen);

  const previews: (() => void)[] = [];
  const render = (): void => {
    credits.innerHTML = `${fmt(ctx.save.credits)} <span>cr</span>`;
    list.replaceChildren();
    previews.length = 0;
    for (const [kind, title] of [
      ['floor', w.floors],
      ['rail', w.rails],
      ['decor', w.decor],
    ] as const) {
      const h2 = document.createElement('h2');
      h2.textContent = title;
      list.append(h2);
      for (const item of ITEMS.filter((i) => i.kind === kind)) list.append(card(item));
    }
    for (const p of previews) p();
  };

  const card = (item: Item): HTMLElement => {
    const info = w.items[item.id] ?? { name: item.id, about: '' };
    const row = document.createElement('div');
    row.className = 'workshop-item';
    const canvas = document.createElement('canvas');
    canvas.className = 'workshop-preview';
    const text = document.createElement('div');
    text.className = 'workshop-text';
    const name = document.createElement('b');
    name.textContent = info.name;
    const about = document.createElement('span');
    about.textContent = info.about;
    text.append(name, about);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'secondary';
    const owned = owns(ctx.save, item.id);
    if (!owned) {
      const short = ctx.save.credits < item.price;
      b.textContent = short ? w.need(fmt(item.price)) : w.buy(fmt(item.price));
      b.disabled = short;
      b.setAttribute('aria-label', `${w.buy(fmt(item.price))}: ${info.name}`);
      b.addEventListener('click', () => {
        if (buy(ctx.save, item.id) !== 'bought') return;
        sfx('buy');
        if (item.kind !== 'decor') equip(ctx.save, item.id);
        ctx.persist();
        render();
      });
    } else if (item.kind === 'decor') {
      b.textContent = w.place;
      b.setAttribute('aria-label', `${w.place}: ${info.name}`);
      b.addEventListener('click', () => ctx.place(item.id));
    } else if (inUse(ctx.save, item)) {
      b.textContent = w.inUse;
      b.disabled = true;
      b.classList.add('in-use');
    } else {
      b.textContent = w.use;
      b.setAttribute('aria-label', `${w.use}: ${info.name}`);
      b.addEventListener('click', () => {
        equip(ctx.save, item.id);
        ctx.persist();
        render();
      });
    }
    row.append(canvas, text, b);
    previews.push(() => drawPreview(canvas, item));
    return row;
  };

  const drawPreview = (canvas: HTMLCanvasElement, item: Item): void => {
    if (item.kind === 'decor') {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const g = canvas.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#0B1117';
      g.fillRect(0, 0, rect.width, rect.height);
      drawDecor(g, item.id, rect.width / 2, rect.height - 8, 0, true);
      return;
    }
    const view = new FloorView(canvas, 3, 2);
    const floor = item.kind === 'floor' ? (item.price ? item.id : 'standard') : ctx.save.workshop.floor;
    const rail = item.kind === 'rail' ? (item.price ? item.id : 'standard') : ctx.save.workshop.rail;
    view.setLook(floor, rail);
    canvas.style.background = floorTheme(floor).ground;
    view.resize();
    view.draw({
      level: PREVIEW,
      layout: PREVIEW_LAYOUT,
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

  render();
}
