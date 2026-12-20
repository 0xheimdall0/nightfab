import type { CapacitorConfig } from '@capacitor/cli';

// The bundle identifier must never change: SideStore updates keep the save only
// when it stays the same.
const config: CapacitorConfig = {
  appId: 'dev.heimdall.nightfab',
  appName: 'Nightfab',
  webDir: 'dist',
  backgroundColor: '#080B10',
  ios: {
    contentInset: 'never',
    backgroundColor: '#080B10',
    scrollEnabled: false,
  },
};

export default config;
