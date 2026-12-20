# Progress

## Milestone 0: on the phone first (in progress)

v0.0.1 installed and working on the iPhone (20 Dec 2026). v0.0.2 tests the update path.

Done:
- Vite + TypeScript + Capacitor 9 app: title, one piece moving on a rail loop,
  Vibrate button, saved counter, version and build number.
- Versioned save with backup and migration, unit-tested.
- Playwright tests at iPhone size: counter survives reload; button and text
  sizes.
- iOS project: portrait, iPhone only, dark, app icon, dark splash.
- GitHub Actions: tests, unsigned IPA on `xcode-27`, Release, source update.
- `docs/INSTALL.md` for SideStore.

Waiting on the user:
- Install through SideStore, test the counter and vibration on the iPhone.
- Install an update (second release) and check the counter is kept.

Next: milestone 1 (simulation, Rail, Tint, Fuse, 5 levels, build screen).
