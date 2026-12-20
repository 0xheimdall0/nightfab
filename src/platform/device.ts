import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import type { KeyValueStore } from './save';

/** Capacitor Preferences: UserDefaults on iOS, localStorage in the browser. */
export const preferencesStore: KeyValueStore = {
  async get(key) {
    const { value } = await Preferences.get({ key });
    return value;
  },
  async set(key, value) {
    await Preferences.set({ key, value });
  },
};

export type HapticKind = 'snap' | 'deliver';

/** Haptics never throw: no vibration hardware simply means no vibration. */
export async function haptic(kind: HapticKind): Promise<void> {
  try {
    await Haptics.impact({ style: kind === 'snap' ? ImpactStyle.Light : ImpactStyle.Heavy });
  } catch {
    // Desktop browsers have no haptics.
  }
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
