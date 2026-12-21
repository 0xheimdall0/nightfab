/**
 * A short story scene: lines appear one at a time, each with its speaker's
 * name tag. Tap anywhere or "Next" for the next line; "Skip" ends it at once.
 * The last line's button says "Continue" and is the only yellow one.
 */

import { t } from '../i18n/en';
import { sfx } from '../platform/sound';

export function openScene(id: string, onDone: () => void): void {
  const scene = t.scenes[id];
  if (!scene) {
    onDone();
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'scene';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', scene.title);
  const head = document.createElement('div');
  head.className = 'scene-head';
  const title = document.createElement('h2');
  title.textContent = scene.title;
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'secondary scene-skip';
  skip.textContent = t.sceneSkip;
  head.append(title, skip);
  const log = document.createElement('div');
  log.className = 'scene-log';
  log.setAttribute('aria-live', 'polite');
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'secondary scene-next';
  overlay.append(head, log, next);
  document.body.append(overlay);

  let shown = 0;
  const finish = (): void => {
    overlay.remove();
    onDone();
  };
  const step = (): void => {
    if (shown >= scene.lines.length) {
      finish();
      return;
    }
    const [who, text] = scene.lines[shown]!;
    const c = t.characters[who] ?? { name: who, color: '#9DB6C0' };
    const line = document.createElement('p');
    line.className = 'scene-line dispatch';
    const tag = document.createElement('b');
    tag.textContent = c.name;
    tag.style.color = c.color;
    tag.style.borderColor = c.color;
    const span = document.createElement('span');
    span.textContent = text;
    line.append(tag, span);
    for (const old of log.children) old.classList.add('old');
    log.append(line);
    line.scrollIntoView({ block: 'end' });
    shown += 1;
    sfx('line');
    const last = shown >= scene.lines.length;
    next.textContent = last ? t.sceneDone : t.sceneNext;
    next.className = last ? 'primary scene-next' : 'secondary scene-next';
  };
  next.addEventListener('click', (e) => {
    e.stopPropagation();
    step();
  });
  skip.addEventListener('click', (e) => {
    e.stopPropagation();
    finish();
  });
  log.addEventListener('click', step);
  step();
  next.focus();
}
