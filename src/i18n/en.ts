/** All interface text lives here so other languages can be added later. */
export const en = {
  title: 'Nightfab',
  subtitle: 'Dock 9 test bench',
  counterLabel: 'Saved counter',
  counterButton: 'Add one',
  vibrateButton: 'Vibrate',
  version: (version: string, build: string) => `Version ${version}, build ${build}`,
};

export type Strings = typeof en;
export const t: Strings = en;
