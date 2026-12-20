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

import { t } from '../i18n/en';
import { haptic, prefersReducedMotion } from '../platform/device';
import { recordResult, type Save } from '../platform/save';
import { FloorView } from '../render/floorView';
import { drawPiece } from '../render/pieces';
import { gridToLayout, layoutToGrid, type LoadedLevel } from '../sim/level';
import { Sim, layoutCost } from '../sim/sim';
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
  rotatePart,
  staticAt,
  type Tool,
} from './editor';
import { showInfo } from './infoCard';

export const BEAT_MS = 400;
const FAST = 4;
const LONG_PRESS_MS = 450;
const DRAG_START_PX = 8;

export interface BuildContext {
  save: Save;
  persist(): void;
  levelNumber: number;
  hasNext: boolean;
  onExit(): void;
  onNext(): void;
}

type Mode = 'edit' | 'running' | 'paused';

type Gesture =
  | { kind: 'none' }
  | { kind: 'pending'; start: Cell; x: number; y: number; id: number; fromTray: PartKind | null }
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
  titles.append(el('h1', '', def.title), el('p', '', t.factoryOf(t.districtName, ctx.levelNumber)));
  const order = el('div', 'order');
  const orderIcon = el('canvas', 'order-icon');
  orderIcon.width = 56;
  orderIcon.height = 56;
  const orderText = el('div', 'order-text');
  const orderCount = el('strong');
  orderText.append(el('span', '', t.order), orderCount);
  order.append(orderIcon, orderText);
  head.append(back, titles, order);

  const brief = el('p', 'brief', def.brief);
  const floorWrap = el('div', 'floor-wrap');
  const canvas = el('canvas', 'floor');
  canvas.setAttribute('aria-label', `${def.title} floor`);
  const toast = el('div', 'toast');
  toast.hidden = true;
  floorWrap.append(canvas, toast);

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

  const tray = el('div', 'tray');
  const tools: Tool[] = [...def.tray, 'erase'];
  const toolButtons = new Map<Tool, HTMLButtonElement>();
  const PART_ICON: Record<Tool, string> = {
    rail: icons.rail,
    'tint-magenta': icons.drop,
    'tint-cyan': icons.drop,
    fuse: icons.fuse,
    erase: icons.erase,
  };
  const PART_PRICE: Partial<Record<Tool, number>> = { rail: 2, 'tint-magenta': 20, 'tint-cyan': 20, fuse: 30 };
  for (const k of tools) {
    const b = el('button', `tool tool-${k}`);
    b.type = 'button';
    b.dataset['tool'] = k;
    const price = PART_PRICE[k];
    b.innerHTML = `<span class="tool-icon">${PART_ICON[k]}</span><span class="tool-name">${t.parts[k] ?? k}${
      price !== undefined ? ` <em>${price}</em>` : ''
    }</span>`;
    b.setAttribute('aria-label', `${t.parts[k] ?? k}${k === 'tint-magenta' ? ' magenta' : k === 'tint-cyan' ? ' cyan' : ''}`);
    toolButtons.set(k, b);
    tray.append(b);
  }

  const controls = el('div', 'controls');
  const undoB = iconButton(icons.undo, t.undo);
  const redoB = iconButton(icons.redo, t.redo);
  const runB = el('button', 'run');
  runB.type = 'button';
  const sideB = iconButton(icons.fast, t.faster);
  controls.append(undoB, redoB, runB, sideB);

  screen.append(head, brief, floorWrap, stats, tray, controls);
  root.replaceChildren(screen);

  const view = new FloorView(canvas, def.cols, def.rows);
  const ro = new ResizeObserver(() => view.resize());
  ro.observe(canvas);
  view.resize();

  // ---------- state helpers ----------
  const layout = (): Layout => preview ?? history.current;

  let saveTimer = 0;
  const persistLayout = (): void => {
    const entry = ctx.save.levels[def.id] ?? { layout: [], completed: false, best: null, bestLayouts: {} };
    entry.layout = layoutToGrid(def, history.current);
    ctx.save.levels[def.id] = entry;
    ctx.save.lastLevel = def.id;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => ctx.persist(), 300);
  };

  const commit = (next: Layout): void => {
    preview = null;
    if (history.push(next)) {
      sim?.setLayout(history.current);
      persistLayout();
    }
    refresh();
  };

  const totalOrdered = def.docks.reduce((n, d) => n + d.count, 0);
  const firstDock = def.docks[0]!;

  const drawOrderIcon = (): void => {
    const c = orderIcon.getContext('2d')!;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 28, 28);
    drawPiece(c, firstDock.piece, 14, 14, 30, { glow: false });
  };
  drawOrderIcon();

  const refresh = (): void => {
    const l = layout();
    costV.textContent = String(layoutCost(l));
    spaceV.textContent = String(l.size);
    speedV.textContent = sim ? String(sim.beat) : '0';
    const delivered = sim ? sim.delivered.reduce((a, b) => a + b, 0) : 0;
    orderCount.textContent = t.orderCount(Math.min(delivered, totalOrdered), totalOrdered);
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
      sim?.setLayout(history.current);
      persistLayout();
    }
    refresh();
  });
  redoB.addEventListener('click', () => {
    if (history.redo()) {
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
    const grid = layoutToGrid(def, history.current);
    const score = { speed: sim.completedAt, cost: layoutCost(history.current), space: history.current.size };
    const { improved, firstClear } = recordResult(ctx.save, def.id, grid, score);
    ctx.persist();
    haptics('deliver');

    const overlay = el('div', 'result');
    const panel = el('div', 'result-panel');
    panel.append(el('h2', '', t.resultTitle), el('p', 'result-line', t.resultLine(def.title)));
    const allMet = (['speed', 'cost', 'space'] as const).every((g) => score[g] <= def.targets[g]);
    for (const goal of ['speed', 'cost', 'space'] as const) {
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
      bar.append(fill);
      row.append(bar);
      if (!firstClear && improved.includes(goal)) row.append(el('span', 'goal-badge', t.newBest));
      panel.append(row);
    }
    if (allMet) panel.append(el('p', 'all-goals', t.allGoals));
    const actions = el('div', 'result-actions');
    const improveB = el('button', 'secondary', t.improve);
    improveB.type = 'button';
    const nextB = el('button', 'primary', ctx.hasNext ? t.nextFactory : t.backToDock);
    nextB.type = 'button';
    actions.append(improveB, nextB);
    panel.append(actions);
    overlay.append(panel);
    screen.append(overlay);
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
      tool = 'rail';
      refresh();
      return;
    }
    if (tool === 'erase') {
      commit(applyErase(def, history.current, [cell]));
      return;
    }
    if (part) {
      commit(rotatePart(def, history.current, cell));
      haptics('snap');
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
    gesture = { kind: 'pending', start: p.cell, x: e.clientX, y: e.clientY, id: e.pointerId, fromTray: null };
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
    if (g.fromTray) {
      gesture = { kind: 'move', from: null, part: { kind: g.fromTray, out: 'E' }, x: 0, y: 0, lift: liftFor(e) };
    } else if (tool !== 'erase' && part && part.kind !== 'rail' && inside(def, g.start)) {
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
        if (path.length > before) haptics('snap');
        refresh();
      }
      // A finger hides what it touches: show it magnified above. A mouse doesn't.
      loupe = e.pointerType === 'mouse' ? null : { x: p.x, y: p.y };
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

  let loupe: { x: number; y: number } | null = null;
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
    loupe = null;
    if (g.kind === 'pending') {
      if (g.fromTray) selectTool(g.fromTray);
      else tapCell(g.start);
    } else if (g.kind === 'stroke') {
      commit(preview ?? g.base);
    } else if (g.kind === 'move') {
      const target = ghostTarget;
      ghostTarget = null;
      if (g.from) commit(movePart(def, history.current, g.from, target));
      else if (target) {
        commit(placePart(def, history.current, target, g.part.kind));
        tool = 'rail';
      }
      refresh();
    }
    void e;
  };

  const onCancel = (): void => {
    cancelLongPress();
    gesture = { kind: 'none' };
    preview = null;
    loupe = null;
    ghostTarget = null;
    refresh();
  };

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);

  const selectTool = (k: Tool): void => {
    tool = tool === k && k !== 'rail' ? 'rail' : k;
    refresh();
  };

  // Tray: tap to select, drag onto the floor to place, long-press for info.
  for (const [k, b] of toolButtons) {
    b.addEventListener('pointerdown', (e) => {
      if (gesture.kind !== 'none' || e.button > 0) return;
      capture(b, e.pointerId);
      gesture = { kind: 'pending', start: { c: -1, r: -1 }, x: e.clientX, y: e.clientY, id: e.pointerId, fromTray: k === 'rail' || k === 'erase' ? null : k };
      longPress = window.setTimeout(() => {
        if (gesture.kind !== 'pending') return;
        gesture = { kind: 'none' };
        showInfo(screen, k, t.parts[k] ?? k);
      }, LONG_PRESS_MS);
    });
    b.addEventListener('pointermove', (e) => {
      if (gesture.kind === 'pending' && gesture.fromTray) onMove(e);
      else if (gesture.kind === 'move') dragMove(e);
    });
    b.addEventListener('pointerup', (e) => {
      if (gesture.kind === 'pending' && !gesture.fromTray) {
        cancelLongPress();
        gesture = { kind: 'none' };
        selectTool(k);
        return;
      }
      onUp(e);
    });
    b.addEventListener('pointercancel', onCancel);
    b.addEventListener('click', (e) => {
      // Keyboard activation (pointer clicks are handled above).
      if (e.detail === 0) selectTool(k);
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
        if (sim.departures.some((d) => d.reason === 'delivered')) haptics('snap');
        refresh();
      }
      if (sim.status !== 'running') {
        acc = BEAT_MS; // finish the last movement
        if (sim.status === 'complete') doneAt = now;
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
      loupe: g.kind === 'stroke' ? loupe : null,
      highlight: [],
      reducedMotion,
      time: now,
    });
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  const cleanup = (): void => {
    cancelAnimationFrame(frame);
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    window.clearTimeout(saveTimer);
    persistLayout();
    ctx.persist();
  };

  persistLayout();
  refresh();
  return cleanup;
}

export { canBuild };
