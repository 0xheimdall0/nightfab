import './style.css';
import { t } from './i18n/en';
import { haptic, preferencesStore } from './platform/device';
import { SaveStore, type Save } from './platform/save';
import { startDemo } from './render/demo';

declare const __APP_VERSION__: string;
declare const __BUILD_NUMBER__: string;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  const store = new SaveStore(preferencesStore);
  let save: Save = await store.load();

  const header = el('header', '');
  header.append(el('h1', 'title', t.title), el('p', 'subtitle', t.subtitle));

  const canvas = el('canvas', 'demo');
  canvas.setAttribute('aria-hidden', 'true');

  const panel = el('section', 'panel');
  const value = el('span', 'value', String(save.counter));
  value.dataset['testid'] = 'counter';
  panel.append(el('span', 'label', t.counterLabel), value);

  const vibrate = el('button', 'secondary', t.vibrateButton);
  vibrate.type = 'button';
  vibrate.addEventListener('click', () => void haptic('deliver'));

  const add = el('button', 'primary', t.counterButton);
  add.type = 'button';
  add.addEventListener('click', () => {
    save = { ...save, counter: save.counter + 1 };
    value.textContent = String(save.counter);
    void haptic('snap');
    void store.write(save);
  });

  const actions = el('div', 'actions');
  actions.append(vibrate, add);

  const version = el('p', 'version', t.version(__APP_VERSION__, __BUILD_NUMBER__));

  root.append(header, canvas, panel, actions, version);
  startDemo(canvas);
}

void boot();
