/**
 * Contracts: the endless orders after Dock 9. One contract on offer (the
 * yellow button), finished ones below to open again for more goals.
 */

import { contractFor, contractId, contractsOpen, contractTitle, currentContract, pastContracts, type Series } from '../game/contracts';
import { GOALS, goalsMet } from '../game/economy';
import { t } from '../i18n/en';
import type { Save } from '../platform/save';
import { drawPiece } from '../render/pieces';
import { gridToLayout, type LoadedLevel } from '../sim/level';
import { icons } from './icons';

export interface ContractsContext {
  save: Save;
  levels: LoadedLevel[];
  persist(): void;
  onExit(): void;
  /** Standard or hard contracts on screen. */
  series: Series;
  setSeries(series: Series): void;
  open(n: number, series: Series): void;
}

/** Finished contracts listed at most (newest first). */
const LIST_MAX = 40;

const fmt = (n: number): string => n.toLocaleString('en-US');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function openContracts(root: HTMLElement, ctx: ContractsContext): void {
  const c = t.contracts;
  const { save } = ctx;
  const screen = el('section', 'settings contracts');

  const head = el('header', 'settings-head');
  const back = el('button', 'icon-btn');
  back.type = 'button';
  back.setAttribute('aria-label', t.back);
  back.innerHTML = icons.back;
  back.addEventListener('click', ctx.onExit);
  const credits = el('strong', 'workshop-credits');
  credits.innerHTML = `${fmt(save.credits)} <span>cr</span>`;
  head.append(back, el('h1', '', c.title), credits);

  // Standard / Hard switch.
  const series = ctx.series;
  const hard = series === 'hc';
  const switcher = el('div', 'contract-switch');
  switcher.setAttribute('role', 'group');
  for (const [s, label] of [
    ['ct', c.standard],
    ['hc', c.hard],
  ] as const) {
    const b = el('button', `contract-switch-btn${s === series ? ' on' : ''}`, label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(s === series));
    b.addEventListener('click', () => s !== series && ctx.setSeries(s));
    switcher.append(b);
  }
  const number = (k: number): string => (hard ? c.hardNumber(k) : c.number(k));

  const n = currentContract(save, series);
  const contract = contractFor(save, ctx.levels, n, series);
  ctx.persist(); // the kit of the contract on offer is now fixed
  if (!contract) {
    screen.append(head, switcher, el('p', 'settings-help', hard && contractsOpen(save, ctx.levels) ? c.hardLocked : t.locked.contracts));
    root.replaceChildren(screen);
    return;
  }
  const level = contract.level;
  const def = level.def;

  // The contract on offer.
  const card = el('article', 'contract-card');
  const top = el('div', 'contract-top');
  const who = t.characters[level.from] ?? { name: t.dispatcher, color: '' };
  const tag = el('b', 'contract-client', who.name);
  if (who.color) {
    tag.style.color = who.color;
    tag.style.borderColor = who.color;
  }
  top.append(tag, el('span', 'contract-number', number(n)));
  const order = el('div', 'contract-order');
  for (const dock of def.docks) {
    const item = el('span', 'contract-piece');
    const canvas = el('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const g = canvas.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    drawPiece(g, dock.piece, 16, 16, 34, { glow: false });
    item.append(canvas, el('b', '', `× ${dock.count}`));
    order.append(item);
  }
  const goals = el('p', 'contract-goals');
  goals.innerHTML = `${t.speed} <b>${def.targets.speed}</b> ${t.beats} · ${t.cost} <b>${def.targets.cost}</b> · ${t.space} <b>${def.targets.space}</b> ${t.tiles}`;
  card.append(top, el('h2', '', def.title), el('p', 'contract-brief', def.brief), order, goals);

  const progress = save.levels[def.id];
  const started = !!progress && gridToLayout(def, progress.layout).size > 0;
  const go = el('button', 'primary big', started ? (hard ? c.resumeHard(n) : c.resume(n)) : hard ? c.takeHard(n) : c.take(n));
  go.type = 'button';
  go.addEventListener('click', () => ctx.open(n, series));

  screen.append(head, switcher, el('p', 'settings-help', hard ? c.hardHelp : c.help), card, go);

  // Finished ones, to open again.
  const list = el('div', 'workshop-list contract-list');
  list.append(el('h2', '', c.finished));
  const past = pastContracts(save, series).slice(0, LIST_MAX);
  if (past.length === 0) list.append(el('p', 'settings-help', c.none));
  for (const k of past) {
    const p = save.levels[contractId(k, series)];
    const row = el('button', 'contract-row');
    row.type = 'button';
    const name = el('span', 'contract-row-name');
    name.append(el('small', '', number(k)), el('b', '', contractTitle(hard ? k + 300 : k)));
    const marks = el('span', 'contract-marks');
    if (p?.completed) {
      const targets = contractFor(save, ctx.levels, k, series)?.level.def.targets;
      const met = targets ? goalsMet(p.best, targets) : [];
      for (const goal of GOALS) {
        const m = el('i', met.includes(goal) ? 'met' : '');
        m.title = t[goal];
        marks.append(m);
      }
      marks.setAttribute('aria-label', `${met.length} of 3 goals`);
    } else marks.append(el('em', '', c.skipped));
    row.append(name, marks);
    row.addEventListener('click', () => ctx.open(k, series));
    list.append(row);
  }
  screen.append(list);
  root.replaceChildren(screen);
}
