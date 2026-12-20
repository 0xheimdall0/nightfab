/**
 * Developer stress scene: every floor tile is a rail in one closed loop, every
 * rail holds a piece (56, the floor's maximum), all moving every beat at the
 * fast speed. Shows frame rate and draw time. Open with ?stress, or by
 * long-pressing the version line on the home screen.
 */

import { FloorView } from '../render/floorView';
import { dirBetween } from '../sim/grid';
import { Sim } from '../sim/sim';
import type { Cell, Color, Layout, LevelDef } from '../sim/types';

export function openStress(root: HTMLElement, onExit: () => void): void {
  const cols = 7;
  const rows = 8;
  const level: LevelDef = {
    id: 'stress',
    title: 'Stress',
    brief: '',
    cols,
    rows,
    blocked: [],
    sources: [],
    // An unreachable dock keeps the run going forever.
    docks: [{ at: { c: -9, r: -9 }, piece: { kind: 'core', color: 'raw' }, count: 1 }],
    tray: ['rail'],
    targets: { speed: 1, cost: 1, space: 1 },
  };
  // A loop through every cell: snake through columns 1..6, return up column 0.
  const path: Cell[] = [];
  for (let r = 0; r < rows; r++) {
    const cs = r % 2 === 0 ? [1, 2, 3, 4, 5, 6] : [6, 5, 4, 3, 2, 1];
    if (r === 0) path.push({ c: 0, r: 0 });
    for (const c of cs) path.push({ c, r });
  }
  for (let r = rows - 1; r >= 1; r--) path.push({ c: 0, r });
  const layout: Layout = new Map();
  path.forEach((cell, i) => {
    const next = path[(i + 1) % path.length]!;
    layout.set(cell.r * cols + cell.c, { kind: 'rail', out: dirBetween(cell, next)! });
  });
  const sim = new Sim(level, layout);
  const colors: Color[] = ['raw', 'magenta', 'cyan', 'violet'];
  path.forEach((cell, i) => {
    const color = colors[i % 4]!;
    sim.place(cell, i % 3 === 0 ? { kind: 'product', core: color, shell: colors[(i + 1) % 4]! } : { kind: i % 2 ? 'core' : 'shell', color });
  });

  const screen = document.createElement('section');
  screen.className = 'build';
  const info = document.createElement('p');
  info.className = 'brief';
  info.style.display = 'block';
  const wrap = document.createElement('div');
  wrap.className = 'floor-wrap';
  const canvas = document.createElement('canvas');
  canvas.className = 'floor';
  wrap.append(canvas);
  const back = document.createElement('button');
  back.className = 'secondary';
  back.textContent = 'Back';
  back.addEventListener('click', () => {
    cancelAnimationFrame(frame);
    onExit();
  });
  screen.append(info, wrap, back);
  root.replaceChildren(screen);

  const view = new FloorView(canvas, cols, rows);
  view.resize();
  new ResizeObserver(() => view.resize()).observe(canvas);
  sim.step();
  view.onBeat(sim);

  const BEAT = 100;
  let acc = 0;
  let last = performance.now();
  let frames = 0;
  let drawTotal = 0;
  let windowStart = last;
  let frame = 0;
  const loop = (now: number): void => {
    acc += Math.min(100, now - last);
    last = now;
    while (acc >= BEAT) {
      acc -= BEAT;
      sim.step();
      view.onBeat(sim);
    }
    const t0 = performance.now();
    view.draw({ level, layout, sim, progress: acc / BEAT, stroke: [], strokeErase: false, ghost: null, loupe: null, highlight: [], reducedMotion: false, time: now });
    drawTotal += performance.now() - t0;
    frames++;
    if (now - windowStart >= 1000) {
      const fps = (frames * 1000) / (now - windowStart);
      info.textContent = `${sim.pieces().length} pieces moving · ${fps.toFixed(0)} fps · draw ${(drawTotal / frames).toFixed(2)} ms/frame`;
      (window as unknown as { __stress?: unknown }).__stress = { fps, draw: drawTotal / frames, pieces: sim.pieces().length };
      frames = 0;
      drawTotal = 0;
      windowStart = now;
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);
}
