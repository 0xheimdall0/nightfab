/**
 * All sound is synthesized with Web Audio: no files, nothing downloaded.
 *
 * - The audio context starts on the first touch or key press (browsers and iOS
 *   only allow sound after a gesture).
 * - `navigator.audioSession.type = 'ambient'` (iOS 16.4+) makes the app follow
 *   the silent switch and mix with other audio; older iOS apps are ambient by
 *   default in a Capacitor web view.
 * - Effects and music have their own switches; both stop while the app is in
 *   the background.
 * - Music is a slow generated loop: four soft pad chords and a few sparse
 *   plucked notes through a delay. Quiet on purpose.
 */

export type Effect =
  | 'tap'
  | 'rail'
  | 'place'
  | 'rotate'
  | 'erase'
  | 'undo'
  | 'run'
  | 'deliver'
  | 'complete'
  | 'wrong'
  | 'buy'
  | 'line';

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let fxGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let effectsOn = true;
let musicOn = true;
let musicTimer = 0;
let musicRunning = false;
let deliverStep = 0;

const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);

function audio(): Ctx | null {
  if (ctx) return ctx;
  const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
  } catch {
    // not supported
  }
  ctx = new AC();
  fxGain = ctx.createGain();
  fxGain.gain.value = 0.9;
  fxGain.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(ctx.destination);
  return ctx;
}

/** Call once at start: unlocks audio on the first gesture and pauses it in the background. */
export function initSound(settings: { effects: boolean; music: boolean }): void {
  effectsOn = settings.effects;
  musicOn = settings.music;
  const unlock = (): void => {
    const c = audio();
    if (!c) return;
    void c.resume();
    if (musicOn) startMusic();
  };
  window.addEventListener('pointerdown', unlock, { once: false, passive: true });
  window.addEventListener('keydown', unlock, { once: false });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.visibilityState === 'hidden') {
      stopMusic();
      void ctx.suspend();
    } else {
      void ctx.resume();
      if (musicOn) startMusic();
    }
  });
}

export function setSound(settings: { effects: boolean; music: boolean }): void {
  effectsOn = settings.effects;
  musicOn = settings.music;
  if (!ctx) return;
  if (musicOn) startMusic();
  else stopMusic();
}

// ---------- effects ----------

function tone(
  c: Ctx,
  opts: { type?: OscillatorType; freq: number; to?: number; at?: number; dur: number; gain: number; attack?: number; filter?: number },
): void {
  const t0 = c.currentTime + (opts.at ?? 0);
  const osc = c.createOscillator();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + opts.dur);
  const g = c.createGain();
  const a = opts.attack ?? 0.004;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.gain, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
  let node: AudioNode = osc;
  if (opts.filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = opts.filter;
    osc.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(fxGain!);
  osc.start(t0);
  osc.stop(t0 + opts.dur + 0.02);
}

function noise(c: Ctx, dur: number, gain: number, cutoff: number): void {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f);
  f.connect(g);
  g.connect(fxGain!);
  src.start();
}

// D minor pentatonic, rising with each delivery of a run.
const DELIVER_NOTES = [74, 77, 79, 81, 84, 86, 89, 91];

export function sfx(effect: Effect): void {
  if (!effectsOn) return;
  const c = ctx;
  if (!c || c.state !== 'running') return;
  switch (effect) {
    case 'tap':
      tone(c, { freq: 1300, to: 900, dur: 0.05, gain: 0.035 });
      break;
    case 'rail':
      tone(c, { type: 'triangle', freq: 500 + Math.random() * 40, dur: 0.035, gain: 0.04 });
      break;
    case 'place':
      tone(c, { type: 'square', freq: 220, dur: 0.09, gain: 0.05, filter: 1400 });
      tone(c, { type: 'triangle', freq: 660, at: 0.03, dur: 0.1, gain: 0.04 });
      break;
    case 'rotate':
      tone(c, { type: 'triangle', freq: 820, to: 1040, dur: 0.045, gain: 0.04 });
      break;
    case 'erase':
      noise(c, 0.07, 0.12, 1800);
      break;
    case 'undo':
      tone(c, { type: 'triangle', freq: 900, to: 600, dur: 0.06, gain: 0.035 });
      break;
    case 'run':
      deliverStep = 0;
      tone(c, { type: 'sawtooth', freq: 110, to: 220, dur: 0.18, gain: 0.04, filter: 900 });
      break;
    case 'deliver': {
      const n = DELIVER_NOTES[Math.min(deliverStep, DELIVER_NOTES.length - 1)]!;
      deliverStep += 1;
      tone(c, { freq: midi(n), dur: 0.35, gain: 0.06 });
      tone(c, { freq: midi(n + 12), dur: 0.12, gain: 0.015 });
      break;
    }
    case 'complete':
      [62, 69, 74, 81].forEach((n, i) => tone(c, { type: 'triangle', freq: midi(n), at: i * 0.09, dur: 0.6, gain: 0.06 }));
      break;
    case 'wrong':
      tone(c, { type: 'square', freq: 180, dur: 0.14, gain: 0.05, filter: 700 });
      tone(c, { type: 'square', freq: 135, at: 0.13, dur: 0.22, gain: 0.05, filter: 600 });
      break;
    case 'buy':
      tone(c, { freq: midi(88), dur: 0.12, gain: 0.04 });
      tone(c, { freq: midi(93), at: 0.08, dur: 0.25, gain: 0.04 });
      break;
    case 'line':
      tone(c, { type: 'triangle', freq: midi(81), dur: 0.08, gain: 0.025 });
      break;
  }
}

// ---------- music ----------

// Dm9, Bbmaj7, Fmaj7, C(add9): low and soft.
const CHORDS = [
  [50, 57, 60, 64],
  [46, 53, 57, 62],
  [41, 48, 52, 57],
  [48, 55, 59, 62],
];
const CHORD_S = 9;
const PLUCKS = [69, 72, 74, 76, 79, 81];

let delay: DelayNode | null = null;
let chordIndex = 0;
let nextChordAt = 0;
let nextPluckAt = 0;

function startMusic(): void {
  const c = ctx;
  if (!c || musicRunning || !musicGain) return;
  musicRunning = true;
  musicGain.gain.cancelScheduledValues(c.currentTime);
  musicGain.gain.setTargetAtTime(0.32, c.currentTime, 1.5);
  if (!delay) {
    delay = c.createDelay(1);
    delay.delayTime.value = 0.42;
    const fb = c.createGain();
    fb.gain.value = 0.35;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2200;
    delay.connect(f);
    f.connect(fb);
    fb.connect(delay);
    f.connect(musicGain);
  }
  nextChordAt = c.currentTime + 0.1;
  nextPluckAt = c.currentTime + 3;
  const tick = (): void => {
    if (!musicRunning) return;
    schedule(c);
    musicTimer = window.setTimeout(tick, 500);
  };
  tick();
}

function stopMusic(): void {
  musicRunning = false;
  window.clearTimeout(musicTimer);
  if (ctx && musicGain) {
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
  }
}

function schedule(c: Ctx): void {
  const ahead = c.currentTime + 1.5;
  while (nextChordAt < ahead) {
    pad(c, CHORDS[chordIndex % CHORDS.length]!, nextChordAt);
    chordIndex += 1;
    nextChordAt += CHORD_S;
  }
  while (nextPluckAt < ahead) {
    pluck(c, PLUCKS[Math.floor(Math.random() * PLUCKS.length)]!, nextPluckAt);
    nextPluckAt += 1.6 + Math.random() * 3.2;
  }
}

function pad(c: Ctx, notes: number[], t0: number): void {
  const dur = CHORD_S + 3;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(380, t0);
  f.frequency.linearRampToValueAtTime(720, t0 + dur / 2);
  f.frequency.linearRampToValueAtTime(380, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(0.05, t0 + 3);
  g.gain.setValueAtTime(0.05, t0 + dur - 3.5);
  g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
  f.connect(g);
  g.connect(musicGain!);
  for (const n of notes) {
    for (const detune of [-7, 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midi(n);
      o.detune.value = detune;
      o.connect(f);
      o.start(t0);
      o.stop(t0 + dur + 0.1);
    }
  }
}

function pluck(c: Ctx, n: number, t0: number): void {
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.value = midi(n);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
  o.connect(g);
  g.connect(musicGain!);
  if (delay) g.connect(delay);
  o.start(t0);
  o.stop(t0 + 1.5);
}
