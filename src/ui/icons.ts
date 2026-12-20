/** Hand-drawn line icons (SVG, 24×24, stroke = currentColor). No emoji. */

const svg = (body: string, fill = false): string =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="${fill ? 'currentColor' : 'none'}" stroke="${
    fill ? 'none' : 'currentColor'
  }" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter">${body}</svg>`;

export const icons = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  undo: svg('<path d="M9 7H5V3"/><path d="M5 7c2.5-2.6 5.4-3.6 8.4-2.9 3.8.9 6.1 4.8 5.2 8.6-.8 3.3-3.8 5.6-7.1 5.4"/>'),
  redo: svg('<path d="M15 7h4V3"/><path d="M19 7c-2.5-2.6-5.4-3.6-8.4-2.9-3.8.9-6.1 4.8-5.2 8.6.8 3.3 3.8 5.6 7.1 5.4"/>'),
  play: svg('<path d="M7 4l13 8-13 8z"/>', true),
  pause: svg('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>', true),
  fast: svg('<path d="M3 5l8 7-8 7zM12 5l8 7-8 7z"/>', true),
  normal: svg('<path d="M7 5l10 7-10 7z"/>', true),
  reset: svg('<rect x="6" y="6" width="12" height="12"/>', true),
  rail: svg('<path d="M3 12h16"/><path d="M14 6l6 6-6 6"/>'),
  drop: svg('<path d="M12 3c3.5 4.5 6 7.6 6 10.6A6 6 0 0 1 6 13.6C6 10.6 8.5 7.5 12 3z"/>', true),
  fuse: svg('<path d="M5 8l3-3h8l3 3v8l-3 3H8l-3-3z"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>'),
  erase: svg('<path d="M5 5l14 14M19 5L5 19"/>'),
  check: svg('<path d="M4 12l5 5L20 6"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
};
