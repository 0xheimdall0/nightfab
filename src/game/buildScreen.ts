/**
 * The build screen: the floor, the tray, the controls, and the game loop.
 *
 * Touch rules (also with a mouse):
 * - drag from an empty tile, a rail or a source: lay rails along the finger;
 * - drag from a machine: move it; drop it off the floor to remove it;
 * - tap a placed rail or machine: rotate it clockwise;
 * - tap a tray machine, then a tile (or drag it from the tray): place it;
 * - long-press anything: what it does;
 * - Erase tool: drag to remove.
 */

import { describeOrder } from './contracts';
import { districtOf, levelsOf } from '../districts';
import { sfx } from '../platform/sound';
import { floorTheme } from '../render/looks';
import { t } from '../i18n/en';
import { haptic, prefersReducedMotion } from '../platform/device';
import { newLevelProgress, recordResult, type Save } from '../platform/save';
import { FloorView } from '../render/floorView';
import { drawPiece } from '../render/pieces';
import { gridToLayout, layoutToGrid, type LoadedLevel } from '../sim/level';
import { Sim, layoutCost } from '../sim/sim';
import { PART_COST } from '../sim/types';
import { drawMachineIcon } from '../render/machines';
import type { Cell, Layout, PartKind } from '../sim/types';
import { icons } from '../ui/icons';
import {
  History,
  StrokeTracker,
  applyErase,
  applyStroke,
  canBuild,
  cellKey,
  inside,
  movePart,
  placePart,
  railRing,
  rotatePart,
  staticAt,
  type Tool,
} from './editor';
import { GOALS, runShift, towerIncome } from './economy';
import { showInfo } from './infoCard';
import { drawResultArt } from '../render/resultArt';

export const BEAT_MS = 400;
const FAST = 4;
const SIGN_MS = 4200;
const LONG_PRESS_MS = 450;
const DRAG_START_PX = 8;
/** Two taps on Erase within this time clear the floor. */
const DOUBLE_TAP_MS = 400;

export interface BuildContext {
  save: Save;
  persist(): void;
  levels: LoadedLevel[];
  levelNumber: number;
  hasNext: boolean;
  onExit(): void;
  onNext(): void;
  /** Set for an endless contract: its number. Contracts are not towers. */
  contract?: { n: number; hard: boolean };
}

type Mode = 'edit' | 'running' | 'paused';

type Gesture =
  | { kind: 'none' }
  | { kind: 'pending'; start: Cell; x: number; y: number; id: number }
  | { kind: 'stroke'; erase: boolean; base: Layout; tracker: StrokeTracker }
  | { kind: 'move'; from: Cell | null; part: { kind: PartKind; out: 'N' | 'E' | 'S' | 'W' }; x: number; y: number; lift: number };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

/** Machines float above a finger so it never hides them; not above a mouse. */
function liftFor(e: PointerEvent): number {
  return e.pointerType === 'mouse' ? 0 : 1.3;
}

/** Pointer capture can fail (e.g. synthetic events); input still works without it. */
function capture(node: Element, id: number): void {
  try {
    node.setPointerCapture(id);
  } catch {
    // ignore
  }
}

function iconButton(icon: string, label: string, className = 'icon-btn'): HTMLButtonElement {
  const b = el('button', className, icon);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  return b;
}

export function openBuildScreen(root: HTMLElement, level: LoadedLevel, ctx: BuildContext): () => void {
  const def = level.def;
  const progress = ctx.save.levels[def.id];
  const history = new History(progress ? gridToLayout(def, progress.layout) : new Map());
  let preview: Layout | null = null;
  let tool: Tool = 'rail';
  let mode: Mode = 'edit';
  let sim: Sim | null = null;
  let fast = false;
  let acc = 0;
  let gesture: Gesture = { kind: 'none' };
  let longPress = 0;
  let resultShown = false;
  const reducedMotion = prefersReducedMotion();
  const haptics = (kind: 'snap' | 'deliver'): void => {
    if (ctx.save.settings.haptics) void haptic(kind);
  };

  // ---------- DOM ----------
  const screen = el('section', 'build');
  const head = el('header', 'build-head');
  const back = iconButton(icons.back, t.back);
  const titles = el('div', 'titles');
  const district = districtOf(def.id);
  const localNumber = levelsOf(ctx.levels, district).findIndex((i) => ctx.levels[i]!.def.id === def.id) + 1 || ctx.levelNumber;
  titles.append(el('h1', '', def.title), el('p', '', ctx.contract ? (ctx.contract.hard ? t.contracts.hardNumber(ctx.contract.n) : t.contracts.number(ctx.contract.n)) : def.title === district.name ? t.factoryNumber(localNumber) : t.factoryOf(district.name, localNumber)));
  const order = el('div', 'order');
  const orderIcons = el('div', 'order-icons');
  const orderText = el('div', 'order-text');
  const orderCount = el('strong');
  orderText.append(el('span', '', t.order), orderCount);
  order.append(orderIcons, orderText);
  head.append(back, titles, order);

  // The dispatcher's line for this factory, and the free hint button.
  const briefRow = el('div', 'brief-row');
  const brief = el('p', 'brief dispatch');
  brief.setAttribute('aria-live', 'polite'); // lesson, hint and wrong-piece lines are read out
  const speaker = (line: HTMLElement, who: string, text: string): void => {
    const c = t.characters[who] ?? { name: t.dispatcher, color: '' };
    const tag = el('b');
    tag.textContent = c.name;
    if (c.color) {
      tag.style.color = c.color;
      tag.style.borderColor = c.color;
    }
    const span = el('span');
    span.textContent = text;
    line.replaceChildren(tag, span);
  };
  // The client's order, in their own voice.
  speaker(brief, level.from, def.brief);
  const hintB = el('button', 'hint-btn', `${icons.hint}<span>${t.hint}</span>`);
  hintB.type = 'button';
  briefRow.append(brief, hintB);
  const floorWrap = el('div', 'floor-wrap');
  const canvas = el('canvas', 'floor');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${def.title} floor`);
  const toast = el('div', 'toast');
  toast.hidden = true;
  const bubble = el('div', 'lesson-bubble');
  bubble.hidden = true;
  const hand = el('div', 'ghost-hand');
  hand.hidden = true;
  floorWrap.append(canvas, toast);
  // Lesson and hint messages take the dispatcher line's place, so they never cover the floor.
  briefRow.append(bubble);
  new MutationObserver(() => {
    brief.hidden = !bubble.hidden;
    hintB.hidden = !bubble.hidden;
  }).observe(bubble, { attributes: true, attributeFilter: ['hidden'] });
  screen.append(hand);

  const stats = el('div', 'stats');
  const speedV = el('b');
  const costV = el('b');
  const spaceV = el('b');
  const stat = (label: string, v: HTMLElement, unit?: string): HTMLElement => {
    const s = el('span');
    s.append(`${label} `, v);
    if (unit) s.append(` ${unit}`);
    return s;
  };
  stats.append(stat(t.speed, speedV, t.beats), stat(t.cost, costV), stat(t.space, spaceV, t.tiles));

  const trayBar = el('div', 'tray-bar');
  const tray = el('div', 'tray');
  trayBar.append(tray);
  const tools: Tool[] = [...def.tray, 'erase'];
  const toolButtons = new Map<Tool, HTMLButtonElement>();
  for (const k of tools) {
    const b = el('button', `tool tool-${k}`);
    b.type = 'button';
    b.dataset['tool'] = k;
    const icon = el('span', 'tool-icon');
    if (k === 'erase') icon.innerHTML = icons.erase;
    else {
      const c = el('canvas');
      c.width = 60;
      c.height = 60;
      const g = c.getContext('2d')!;
      g.setTransform(2, 0, 0, 2, 0, 0);
      drawMachineIcon(g, k, 15, 15, 11);
      icon.append(c);
    }
    const name = el('span', 'tool-name');
    name.textContent = t.parts[k] ?? k;
    if (k !== 'erase') name.append(' ', el('em', '', String(PART_COST[k])));
    b.append(icon, name);
    b.setAttribute('aria-label', t.partLabel[k] ?? t.parts[k] ?? k);
    toolButtons.set(k, b);
    // Erase stays in view at the end, however many machines the tray holds.
    (k === 'erase' ? trayBar : tray).append(b);
  }

  const controls = el('div', 'controls');
  const undoB = iconButton(icons.undo, t.undo);
  const redoB = iconButton(icons.redo, t.redo);
  const runB = el('button', 'run');
  runB.type = 'button';
  const sideB = iconButton(icons.fast, t.faster);
  controls.append(undoB, redoB, runB, sideB);

  screen.prepend(head, briefRow, floorWrap, stats, trayBar, controls);
  // A fade on the edge that still hides machines tells the tray scrolls.
  const trayFade = (): void => {
    tray.classList.toggle('more-right', tray.scrollLeft + tray.clientWidth < tray.scrollWidth - 2);
    tray.classList.toggle('more-left', tray.scrollLeft > 2);
  };
  tray.addEventListener('scroll', trayFade, { passive: true });
  requestAnimationFrame(trayFade);
  root.replaceChildren(screen);

  const view = new FloorView(canvas, def.cols, def.rows);
  view.setLook(ctx.save.workshop.floor, ctx.save.workshop.rail);
  floorWrap.style.background = floorTheme(ctx.save.workshop.floor).ground;
  // Resize at once (a deferred resize could clear the canvas after that
  // frame's draw); FloorView.resize does nothing when the size is unchanged.
  const ro = new ResizeObserver(() => view.resize());
  ro.observe(canvas);
  view.resize();

  // ---------- state helpers ----------
  const layout = (): Layout => preview ?? history.current;

  let saveTimer = 0;
  const persistLayout = (): void => {
    const entry = ctx.save.levels[def.id] ?? newLevelProgress();
    entry.layout = layoutToGrid(def, history.current);
    ctx.save.levels[def.id] = entry;
    ctx.save.lastLevel = def.id;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => ctx.persist(), 300);
  };

  const commit = (next: Layout): void => {
    preview = null;
    if (hintLayout && hintLayout.size < level.solutions[0]!.layout.size) clearHint();
    if (history.push(next)) {
      sim?.setLayout(history.current);
      persistLayout();
      // A ring of rails alone on the floor: something passes along it once.
      const ring = railRing(def, history.current);
      if (ring && !reducedMotion) sign = { cells: ring, start: performance.now() };
    }
    refresh();
  };
  let sign: { cells: Cell[]; start: number } | null = null;

  const totalOrdered = def.docks.reduce((n, d) => n + d.count, 0);
  for (const dock of def.docks) {
    const c = el('canvas', 'order-icon');
    c.width = 56;
    c.height = 56;
    const g = c.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    drawPiece(g, dock.piece, 14, 14, 30, { glow: false });
    orderIcons.append(c);
  }

  // ---------- hints and lessons ----------
  let hintLayout: Layout | null = null;
  let highlight: Cell[] = [];
  const progressEntry = () => {
    const entry = ctx.save.levels[def.id] ?? newLevelProgress();
    ctx.save.levels[def.id] = entry;
    return entry;
  };
  let lesson: { started: number; layoutAtStart: Layout } | null = null;
  const startLesson = (): void => {
    if (!level.lesson) return;
    lesson = { started: performance.now(), layoutAtStart: history.current };
    bubble.innerHTML = '';
    const text = el('span');
    text.textContent = level.lesson.text;
    const ok = el('button', 'secondary small', t.gotIt);
    ok.type = 'button';
    ok.addEventListener('click', endLesson);
    bubble.append(text, ok);
    bubble.hidden = false;
    highlight = level.lesson.cells ?? [];
    progressEntry().lessonSeen = true;
    ctx.persist();
  };
  const endLesson = (): void => {
    lesson = null;
    bubble.hidden = true;
    hand.hidden = true;
    highlight = [];
  };
  /** Moves the ghost finger: along the drag path, or from the tray tool to its tile. */
  const animateLesson = (now: number): void => {
    const l = level.lesson;
    if (!lesson || !l) return;
    // The lesson ends by itself once the player has built something.
    if (history.current !== lesson.layoutAtStart && (l.drag || l.tool)) {
      endLesson();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const host = screen.getBoundingClientRect();
    const cellPx = (c: Cell): { x: number; y: number } => ({
      x: rect.left - host.left + view.ox + (c.c + 0.5) * view.tile,
      y: rect.top - host.top + view.oy + (c.r + 0.5) * view.tile,
    });
    let pts: { x: number; y: number }[] = [];
    if (l.drag) pts = l.drag.map(cellPx);
    else if (l.tool && l.at) {
      const b = toolButtons.get(l.tool)?.getBoundingClientRect();
      if (b) pts = [{ x: b.left - host.left + b.width / 2, y: b.top - host.top + b.height / 2 }, cellPx(l.at)];
    }
    if (pts.length < 2) {
      hand.hidden = true;
      return;
    }
    const period = 900 + pts.length * 380;
    const tt = ((now - lesson.started) % (period + 900)) / period;
    hand.hidden = tt > 1.05;
    const k = Math.min(1, Math.max(0, tt)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(k));
    const f = reducedMotion ? 0 : k - i;
    const a = reducedMotion && tt > 0.5 ? pts[pts.length - 1]! : pts[i]!;
    const b = pts[i + 1]!;
    hand.style.transform = `translate(${a.x + (b.x - a.x) * f}px, ${a.y + (b.y - a.y) * f}px)`;
    hand.classList.toggle('pressing', !!l.drag || f > 0.85 || k < 0.15);
  };

  const showKeyPart = (): void => {
    const sol = level.solutions[0]!.layout;
    const keys = new Set(level.key.map((c) => cellKey(def, c)));
    hintLayout = new Map([...sol].filter(([idx]) => keys.has(idx)));
    highlight = level.key;
  };
  const showFull = (): void => {
    hintLayout = new Map(level.solutions[0]!.layout);
    highlight = [];
  };
  const clearHint = (): void => {
    hintLayout = null;
    if (!lesson) highlight = [];
  };

  const openHints = (): void => {
    screen.querySelector('.hint-sheet')?.remove();
    const entry = progressEntry();
    const overlay = el('div', 'hint-sheet');
    const panel = el('div', 'info-panel');
    panel.append(el('h2', '', t.hints.title), el('p', 'hint-free', t.hints.free));
    const nudge = el('p', 'hint-nudge');
    const step = (label: string, n: number, run: () => void): HTMLButtonElement => {
      const b = el('button', n === entry.hintStep + 1 ? 'primary' : 'secondary', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        entry.hintStep = Math.max(entry.hintStep, n);
        ctx.persist();
        run();
      });
      return b;
    };
    const close = (): void => overlay.remove();
    const b1 = step(t.hints.nudge, 1, () => {
      nudge.textContent = level.nudge;
      openHintsRefresh();
    });
    const b2 = step(t.hints.key, 2, () => {
      showKeyPart();
      close();
    });
    const b3 = step(t.hints.full, 3, () => {
      showFull();
      close();
      offerUse();
    });
    const openHintsRefresh = (): void => {
      for (const [b, n] of [[b1, 1], [b2, 2], [b3, 3]] as const) b.className = n === entry.hintStep + 1 ? 'primary' : 'secondary';
    };
    if (entry.hintStep >= 1) nudge.textContent = level.nudge;
    panel.append(b1, nudge, b2, b3);
    const extra = el('div', 'hint-extra');
    if (level.lesson) {
      const replay = el('button', 'secondary', t.hints.lesson);
      replay.type = 'button';
      replay.addEventListener('click', () => {
        close();
        startLesson();
      });
      extra.append(replay);
    }
    if (ctx.hasNext && !entry.completed) {
      const skip = el('button', 'secondary', t.hints.skip);
      skip.type = 'button';
      skip.addEventListener('click', () => {
        entry.skipped = true;
        ctx.persist();
        nudge.textContent = t.hints.skipDone;
      });
      extra.append(skip);
    }
    const closeB = el('button', 'secondary', t.hints.close);
    closeB.type = 'button';
    closeB.addEventListener('click', close);
    extra.append(closeB);
    panel.append(extra);
    overlay.append(panel);
    overlay.addEventListener('click', (e) => e.target === overlay && close());
    screen.append(overlay);
  };
  /** After showing a full solution: one button puts it on the floor (undoable). */
  const offerUse = (): void => {
    bubble.innerHTML = '';
    const use = el('button', 'primary small', t.hints.use);
    use.type = 'button';
    use.addEventListener('click', () => {
      commit(new Map(level.solutions[0]!.layout));
      clearHint();
      bubble.hidden = true;
    });
    const no = el('button', 'secondary small', t.hints.close);
    no.type = 'button';
    no.addEventListener('click', () => {
      clearHint();
      bubble.hidden = true;
    });
    bubble.append(use, no);
    bubble.hidden = false;
  };
  hintB.addEventListener('click', openHints);

  const refresh = (): void => {
    const l = layout();
    costV.textContent = String(layoutCost(l));
    spaceV.textContent = String(l.size);
    speedV.textContent = sim ? String(sim.beat) : '0';
    const delivered = sim ? sim.delivered.reduce((a, b) => a + b, 0) : 0;
    orderCount.textContent = t.orderCount(Math.min(delivered, totalOrdered), totalOrdered);
    order.setAttribute('aria-label', `${t.order}: ${describeOrder(def.docks)}. ${orderCount.textContent}`);
    undoB.disabled = !history.canUndo;
    redoB.disabled = !history.canRedo;
    for (const [k, b] of toolButtons) b.classList.toggle('selected', k === tool);
    const wrong = sim?.status === 'wrong';
    runB.innerHTML = `${mode === 'running' && !wrong ? icons.pause : icons.play}<span>${
      wrong ? t.resume : mode === 'running' ? t.pause : mode === 'paused' ? t.resume : t.run
    }</span>`;
    if (mode === 'edit') {
      sideB.innerHTML = fast ? icons.normal : icons.fast;
      sideB.setAttribute('aria-label', fast ? t.slower : t.faster);
    } else if (mode === 'paused' || wrong) {
      sideB.innerHTML = icons.reset;
      sideB.setAttribute('aria-label', t.stop);
    } else {
      sideB.innerHTML = fast ? icons.normal : icons.fast;
      sideB.setAttribute('aria-label', fast ? t.slower : t.faster);
    }
    if (wrong && sim?.wrong) {
      toast.textContent = sim.wrong.message;
      toast.hidden = false;
    } else toast.hidden = true;
  };

  const startRun = (): void => {
    sim = new Sim(def, history.current);
    sfx('run');
    view.resetPieces();
    acc = 0;
    resultShown = false;
    mode = 'running';
    refresh();
  };

  const stopRun = (): void => {
    sim = null;
    view.resetPieces();
    mode = 'edit';
    refresh();
  };

  runB.addEventListener('click', () => {
    if (mode === 'edit') startRun();
    else if (sim?.status === 'wrong') {
      sim.discardWrongPiece();
      mode = 'running';
    } else if (mode === 'running') mode = 'paused';
    else if (mode === 'paused') mode = 'running';
    refresh();
  });
  sideB.addEventListener('click', () => {
    if (mode === 'paused' || sim?.status === 'wrong') stopRun();
    else {
      fast = !fast;
      refresh();
    }
  });
  undoB.addEventListener('click', () => {
    if (history.undo()) {
      sfx('undo');
      sim?.setLayout(history.current);
      persistLayout();
    }
    refresh();
  });
  redoB.addEventListener('click', () => {
    if (history.redo()) {
      sfx('undo');
      sim?.setLayout(history.current);
      persistLayout();
    }
    refresh();
  });
  back.addEventListener('click', () => {
    cleanup();
    ctx.onExit();
  });

  // ---------- result ----------
  const showResult = (): void => {
    if (!sim || sim.completedAt === null) return;
    resultShown = true;
    endLesson();
    clearHint();
    const levelInfos = ctx.levels.map((l) => ({ id: l.def.id, targets: l.def.targets }));
    const before = ctx.save.levels[def.id]?.best ? { ...ctx.save.levels[def.id]!.best! } : null;
    const grid = layoutToGrid(def, history.current);
    const score = { speed: sim.completedAt, cost: layoutCost(history.current), space: history.current.size };
    const { improved, firstClear } = recordResult(ctx.save, def.id, grid, score);
    const shift = runShift(ctx.save, levelInfos, def.id, before, firstClear, { id: def.id, targets: def.targets });
    ctx.persist();
    haptics('deliver');
    sfx('complete');

    const index = ctx.levels.findIndex((l) => l.def.id === def.id);
    const income = towerIncome(index, ctx.save.levels[def.id]?.best ?? null, def.targets);
    const overlay = el('div', 'result');
    const art = el('canvas', 'result-art');
    const panel = el('div', 'result-panel');
    panel.append(el('h2', '', t.resultTitle));
    const line = el('p', 'result-line');
    line.textContent = ctx.contract ? (firstClear ? t.contracts.paid(def.title) : t.resultAgain(def.title)) : firstClear ? t.earnsLine(def.title, income.toLocaleString('en-US')) : t.resultAgain(def.title);
    panel.append(line);
    const shiftLine = el('p', shift.shift ? 'shift-line on' : 'shift-line');
    shiftLine.textContent = shift.shift ? t.shiftLine(shift.earned.toLocaleString('en-US')) : t.noShift;
    panel.append(shiftLine);
    const allMet = GOALS.every((g) => score[g] <= def.targets[g]);
    for (const goal of GOALS) {
      const met = score[goal] <= def.targets[goal];
      const row = el('div', `goal ${met ? 'met' : 'missed'}`);
      const unit = goal === 'speed' ? ` ${t.beats}` : goal === 'space' ? ` ${t.tiles}` : '';
      row.innerHTML = `<span class="goal-name">${t[goal]}</span><span class="goal-value"><b>${score[goal]}</b>${unit} <small>${t.goal} ${
        def.targets[goal]
      }</small></span>`;
      const bar = el('div', 'goal-bar');
      const fill = el('i');
      const ratio = Math.min(1, def.targets[goal] / Math.max(1, score[goal]));
      fill.style.width = `${Math.round(ratio * 100)}%`;
      const mark = el('u');
      bar.append(fill, mark);
      row.append(bar);
      if (shift.newGoals.includes(goal) && !firstClear) row.append(el('span', 'goal-badge', t.newGoal));
      else if (!firstClear && improved.includes(goal)) row.append(el('span', 'goal-badge dim', t.newBest));
      panel.append(row);
    }
    if (allMet) panel.append(el('p', 'all-goals', t.allGoals));
    if (level.reply) {
      const d = el('p', 'dispatch reply');
      speaker(d, level.from, level.reply);
      panel.append(d);
    } else if (!ctx.levels.every((l) => ctx.save.levels[l.def.id]?.completed)) {
      const d = el('p', 'dispatch');
      speaker(d, 'vey', t.dispatch.result);
      panel.append(d);
    }
    const actions = el('div', 'result-actions');
    const improveB = el('button', 'secondary', t.improve);
    improveB.type = 'button';
    const nextB = el('button', 'primary', ctx.contract ? t.contracts.next : ctx.hasNext ? t.nextFactory : t.backToDock);
    nextB.type = 'button';
    actions.append(improveB, nextB);
    panel.append(actions);
    overlay.append(art, panel);
    screen.append(overlay);
    drawResultArt(art, def.docks[0]!.piece, reducedMotion);
    improveB.addEventListener('click', () => {
      overlay.remove();
      stopRun();
    });
    nextB.addEventListener('click', () => {
      cleanup();
      if (ctx.hasNext) ctx.onNext();
      else ctx.onExit();
    });
    nextB.focus();
  };

  // ---------- input ----------
  const cellAtPoint = (clientX: number, clientY: number): { cell: Cell; fx: number; fy: number; x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const f = view.toCell(x, y);
    return { cell: { c: Math.floor(f.x), r: Math.floor(f.y) }, fx: f.x, fy: f.y, x, y };
  };

  const cancelLongPress = (): void => {
    window.clearTimeout(longPress);
    longPress = 0;
  };

  const tapCell = (cell: Cell): void => {
    if (!inside(def, cell)) return;
    const key = cellKey(def, cell);
    const part = history.current.get(key);
    if (tool !== 'rail' && tool !== 'erase') {
      if (!canBuild(def, cell)) return;
      if (part && part.kind === tool) commit(rotatePart(def, history.current, cell));
      else commit(placePart(def, history.current, cell, tool));
      haptics('snap');
      sfx(part && part.kind === tool ? 'rotate' : 'place');
      tool = 'rail';
      refresh();
      return;
    }
    if (tool === 'erase') {
      if (history.current.has(key)) sfx('erase');
      commit(applyErase(def, history.current, [cell]));
      return;
    }
    if (part) {
      commit(rotatePart(def, history.current, cell));
      haptics('snap');
      sfx('rotate');
    }
  };

  const infoFor = (cell: Cell): string | null => {
    if (!inside(def, cell)) return null;
    const part = history.current.get(cellKey(def, cell));
    if (part) return part.kind;
    return staticAt(def, cell);
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (gesture.kind !== 'none' || e.button > 0) return;
    capture(canvas, e.pointerId);
    const p = cellAtPoint(e.clientX, e.clientY);
    gesture = { kind: 'pending', start: p.cell, x: e.clientX, y: e.clientY, id: e.pointerId };
    longPress = window.setTimeout(() => {
      if (gesture.kind !== 'pending') return;
      const what = infoFor(p.cell);
      gesture = { kind: 'none' };
      if (what) showInfo(screen, what, t.parts[what] ?? what);
    }, LONG_PRESS_MS);
  });

  const beginDrag = (g: Extract<Gesture, { kind: 'pending' }>, e: PointerEvent): void => {
    cancelLongPress();
    const part = history.current.get(cellKey(def, g.start));
    if (tool !== 'erase' && part && part.kind !== 'rail' && inside(def, g.start)) {
      gesture = { kind: 'move', from: g.start, part: { ...part }, x: 0, y: 0, lift: liftFor(e) };
    } else {
      const tracker = new StrokeTracker();
      tracker.start(g.start);
      gesture = { kind: 'stroke', erase: tool === 'erase', base: history.current, tracker };
    }
    dragMove(e);
  };

  const dragMove = (e: PointerEvent): void => {
    const p = cellAtPoint(e.clientX, e.clientY);
    if (gesture.kind === 'stroke') {
      const before = gesture.tracker.path.length;
      if (gesture.tracker.move(p.fx, p.fy)) {
        const path = gesture.tracker.path;
        preview = gesture.erase ? applyErase(def, gesture.base, path) : applyStroke(def, gesture.base, path);
        if (path.length > before) {
          haptics('snap');
          sfx(gesture.erase ? 'erase' : 'rail');
        }
        refresh();
      }
    } else if (gesture.kind === 'move') {
      gesture.x = p.x;
      gesture.y = p.y;
      // The machine floats above the finger; it lands on the tile under its centre.
      const f = view.toCell(p.x, p.y - view.tile * gesture.lift);
      const target = { c: Math.floor(f.x), r: Math.floor(f.y) };
      const ok = inside(def, target) && canBuild(def, target);
      const prevTarget = ghostTarget;
      ghostTarget = ok ? target : null;
      if (ghostTarget && (!prevTarget || prevTarget.c !== ghostTarget.c || prevTarget.r !== ghostTarget.r)) haptics('snap');
    }
  };

  let ghostTarget: Cell | null = null;

  const onMove = (e: PointerEvent): void => {
    if (gesture.kind === 'pending') {
      if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > DRAG_START_PX) beginDrag(gesture, e);
      return;
    }
    if (gesture.kind === 'stroke' || gesture.kind === 'move') dragMove(e);
  };

  const onUp = (e: PointerEvent): void => {
    cancelLongPress();
    const g = gesture;
    gesture = { kind: 'none' };
    if (g.kind === 'pending') {
      tapCell(g.start);
    } else if (g.kind === 'stroke') {
      commit(preview ?? g.base);
    } else if (g.kind === 'move') {
      const target = ghostTarget;
      ghostTarget = null;
      if (g.from) {
        commit(movePart(def, history.current, g.from, target));
        sfx(target ? 'place' : 'erase');
      }
      refresh();
    }
    void e;
  };

  const onCancel = (): void => {
    cancelLongPress();
    gesture = { kind: 'none' };
    preview = null;
    ghostTarget = null;
    refresh();
  };

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);

  /** Erase tapped twice: the whole floor goes, in one undoable step. */
  const clearFloor = (): void => {
    tool = 'rail';
    if (history.current.size === 0) return refresh();
    commit(new Map());
    sfx('erase');
    haptics('snap');
    // One line where the brief was, with Undo; it goes away by itself.
    if (lesson) endLesson();
    bubble.innerHTML = '';
    const text = el('span', '', t.floorCleared);
    const undo = el('button', 'secondary small', t.undo);
    undo.type = 'button';
    undo.addEventListener('click', () => {
      undoB.click();
      bubble.hidden = true;
    });
    bubble.append(text, undo);
    bubble.hidden = false;
    window.clearTimeout(clearedTimer);
    clearedTimer = window.setTimeout(() => {
      if (bubble.contains(undo)) bubble.hidden = true;
    }, 4000);
  };
  let clearedTimer = 0;

  const selectTool = (k: Tool): void => {
    sfx('tap');
    tool = tool === k && k !== 'rail' ? 'rail' : k;
    refresh();
  };

  // Tray: tap to select (then tap a tile), long-press for info. No dragging
  // from the tray, so a finger can slide the tray sideways to see every part.
  // Erase tapped twice quickly clears the whole floor (undoable).
  let lastEraseTap = 0;
  for (const [k, b] of toolButtons) {
    let press: { x: number; y: number } | null = null;
    let infoShown = false;
    const stopPress = (): void => {
      press = null;
      cancelLongPress();
    };
    b.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      infoShown = false;
      press = { x: e.clientX, y: e.clientY };
      cancelLongPress();
      longPress = window.setTimeout(() => {
        if (!press) return;
        press = null;
        infoShown = true;
        showInfo(screen, k, t.parts[k] ?? k);
      }, LONG_PRESS_MS);
    });
    b.addEventListener('pointermove', (e) => {
      // A slide is a scroll of the tray, not a press.
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_START_PX) stopPress();
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(ev, stopPress);
    b.addEventListener('click', () => {
      if (infoShown) {
        infoShown = false;
        return;
      }
      if (k === 'erase') {
        const now = performance.now();
        if (now - lastEraseTap < DOUBLE_TAP_MS) {
          lastEraseTap = 0;
          clearFloor();
          return;
        }
        lastEraseTap = now;
      }
      selectTool(k);
    });
  }

  const onKey = (e: KeyboardEvent): void => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      (e.shiftKey ? redoB : undoB).click();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redoB.click();
    } else if (e.key === ' ' && document.activeElement === document.body) {
      e.preventDefault();
      runB.click();
    }
  };
  window.addEventListener('keydown', onKey);

  // ---------- loop ----------
  let frame = 0;
  let last = performance.now();
  let doneAt = 0;
  const loop = (now: number): void => {
    const dt = Math.min(100, now - last);
    last = now;
    if (sim && mode === 'running' && sim.status === 'running') {
      acc += dt * (fast ? FAST : 1);
      while (acc >= BEAT_MS && sim.status === 'running') {
        acc -= BEAT_MS;
        sim.step();
        view.onBeat(sim);
        const got = sim.departures.filter((d) => d.reason === 'delivered').length;
        if (got) {
          haptics('snap');
          sfx('deliver');
          ctx.save.delivered += got;
        }
        refresh();
      }
      if (sim.status !== 'running') {
        acc = BEAT_MS; // finish the last movement
        if (sim.status === 'complete') doneAt = now;
        if (sim.status === 'wrong') sfx('wrong');
        refresh();
      }
    }
    if (sim?.status === 'complete' && !resultShown && now - doneAt > 450) showResult();
    const g = gesture;
    view.draw({
      level: def,
      layout: layout(),
      sim,
      progress: sim ? acc / BEAT_MS : 0,
      stroke: g.kind === 'stroke' ? g.tracker.path : [],
      strokeErase: g.kind === 'stroke' && g.erase,
      ghost: g.kind === 'move' && (g.x || g.y) ? { part: g.part, x: g.x, y: g.y, target: ghostTarget, lift: g.lift } : null,
      highlight,
      hint: hintLayout,
      sign: sign && now - sign.start < SIGN_MS ? { cells: sign.cells, t: (now - sign.start) / SIGN_MS } : null,
      reducedMotion,
      time: now,
    });
    animateLesson(now);
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  const cleanup = (): void => {
    cancelAnimationFrame(frame);
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onHide);
    window.clearTimeout(saveTimer);
    persistLayout();
    ctx.persist();
  };

  persistLayout();
  ctx.persist(); // right away: "where I was" must survive the app being closed at once
  // Leaving the app (home button, app switcher) flushes any pending save.
  const onHide = (): void => {
    if (document.visibilityState !== 'hidden') return;
    window.clearTimeout(saveTimer);
    ctx.persist();
  };
  document.addEventListener('visibilitychange', onHide);
  refresh();
  if (level.lesson && !progress?.lessonSeen && history.current.size === 0) requestAnimationFrame(startLesson);
  return cleanup;
}

export { canBuild };
