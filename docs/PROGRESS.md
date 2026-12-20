# Progress

## Milestone 0: on the phone first (done, 20 Dec 2026)

v0.0.1 installed through SideStore and working on the iPhone; updating to v0.0.2
from SideStore kept the saved counter. Full chain verified.

Done:
- Vite + TypeScript + Capacitor 9 app: title, one piece moving on a rail loop,
  Vibrate button, saved counter, version and build number.
- Versioned save with backup and migration, unit-tested.
- Playwright tests at iPhone size: counter survives reload; button and text
  sizes.
- iOS project: portrait, iPhone only, dark, app icon, dark splash.
- GitHub Actions: tests, unsigned IPA on `xcode-27`, Release, source update.
- `docs/INSTALL.md` for SideStore.

SideStore notes: LocalDevVPN left the App Store; WireGuard + EMProxy and the
Anisette sign-in fix are in docs/INSTALL.md.

Next: milestone 1 (simulation, Rail, Tint, Fuse, 5 levels, build screen).
