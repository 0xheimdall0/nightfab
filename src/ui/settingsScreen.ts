import { t } from '../i18n/en';
import { parseSaveFile, type Save } from '../platform/save';
import { exportSaveFile, pickSaveFile } from '../platform/saveFile';
import { setSound } from '../platform/sound';
import { openScene } from './scene';
import { icons } from './icons';

export interface SettingsContext {
  save: Save;
  persist(): void;
  /** Replace the whole save (after import). */
  replace(save: Save): void;
  onExit(): void;
}

export function openSettings(root: HTMLElement, ctx: SettingsContext): void {
  const s = t.settingsScreen;
  const screen = document.createElement('section');
  screen.className = 'settings';

  const head = document.createElement('header');
  head.className = 'settings-head';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'icon-btn';
  back.setAttribute('aria-label', s.back);
  back.innerHTML = icons.back;
  back.addEventListener('click', ctx.onExit);
  const h1 = document.createElement('h1');
  h1.textContent = t.settings;
  head.append(back, h1);

  const status = document.createElement('p');
  status.className = 'settings-status';
  status.setAttribute('role', 'status');

  const row = (label: string, control: HTMLElement): HTMLElement => {
    const r = document.createElement('div');
    r.className = 'settings-row';
    const l = document.createElement('span');
    l.textContent = label;
    r.append(l, control);
    return r;
  };

  const toggle = (key: 'haptics' | 'effects' | 'music'): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toggle';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', s[key]);
    const paint = (): void => {
      const on = ctx.save.settings[key];
      b.setAttribute('aria-checked', String(on));
      b.textContent = on ? s.on : s.off;
      b.classList.toggle('on', on);
    };
    paint();
    b.addEventListener('click', () => {
      ctx.save.settings[key] = !ctx.save.settings[key];
      paint();
      setSound(ctx.save.settings);
      ctx.persist();
    });
    return b;
  };

  const help = document.createElement('p');
  help.className = 'settings-help';
  help.textContent = s.saveHelp;

  const exp = document.createElement('button');
  exp.type = 'button';
  exp.className = 'secondary';
  exp.textContent = s.exportSave;
  exp.addEventListener('click', () => {
    exportSaveFile(JSON.stringify(ctx.save, null, 1)).then(
      () => (status.textContent = s.exportDone),
      () => undefined, // share sheet dismissed
    );
  });

  const imp = document.createElement('button');
  imp.type = 'button';
  imp.className = 'secondary';
  imp.textContent = s.importSave;
  imp.addEventListener('click', async () => {
    const text = await pickSaveFile();
    if (text === null) return;
    const loaded = parseSaveFile(text);
    if (!loaded) {
      status.textContent = s.importBad;
      return;
    }
    confirmBox(screen, s.importConfirm, () => {
      ctx.replace(loaded);
      status.textContent = s.importDone;
    });
  });

  const saves = document.createElement('div');
  saves.className = 'settings-saves';
  saves.append(help, exp, imp);

  // Scenes already seen, in story order.
  const story = document.createElement('div');
  story.className = 'settings-saves';
  const seen = Object.keys(t.scenes).filter((id) => ctx.save.scenes.includes(id));
  if (seen.length) {
    const h = document.createElement('p');
    h.className = 'settings-help';
    h.textContent = `${s.story}. ${s.storyHelp}`;
    story.append(h);
    for (const id of seen) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'secondary';
      b.textContent = t.scenes[id]!.title;
      b.addEventListener('click', () => openScene(id, () => undefined));
      story.append(b);
    }
  } else story.hidden = true;

  screen.append(head, row(s.haptics, toggle('haptics')), row(s.effects, toggle('effects')), row(s.music, toggle('music')), saves, story, status);
  root.replaceChildren(screen);
}

function confirmBox(host: HTMLElement, question: string, yes: () => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'info-card';
  const panel = document.createElement('div');
  panel.className = 'info-panel';
  const p = document.createElement('p');
  p.textContent = question;
  const actions = document.createElement('div');
  actions.className = 'result-actions';
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'secondary';
  no.textContent = t.hints.close;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'primary';
  ok.textContent = t.settingsScreen.importSave;
  actions.append(no, ok);
  panel.append(p, actions);
  overlay.append(panel);
  host.append(overlay);
  no.addEventListener('click', () => overlay.remove());
  ok.addEventListener('click', () => {
    overlay.remove();
    yes();
  });
}
