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

## Milestone 1: does it feel good? (done: feedback applied in v0.1.1)

- Simulation with rails, tint, fuse, fair merges, loops, jams, wrong pieces,
  edits mid-run; 61 unit tests.
- Level format + schema; 5 Dock 9 levels with stored solutions.
- Build screen like the mockup: drag rails (no magnifier: the user disliked it;
  haptic tick per tile), tap to rotate, tray place/drag, Erase, long-press card
  with a running example, undo/redo, run/pause/fast/stop, wrong-piece message,
  jam highlight, simple result panel, level list, save v2.
- Stress scene: 56 pieces (floor maximum). Headless WebKit on the PC: draw
  ~3.5 ms/frame; frame rate limited by its software renderer. Needs a check on
  the iPhone.
- Targets currently equal the stored solutions (no trade-offs yet): to revisit
  with the 10 levels of milestone 2.

## Milestone 2: the full loop (done, v0.2.0)

- Dock 9 map (isometric, towers lit per goal, energy line, next job in yellow,
  welcome-back line, tabs with Contracts/Workshop locked), credits and shifts.
- Result screen like the mockup (dark panel), shift line, goal bars.
- 10 levels; levels 2, 6 and 8 have speed/cost/space trade-offs.
- Hints in three steps, skip, lessons with a ghost finger, dispatcher lines.
- Settings: vibration, export/import save. Save v3 with migration from v2.
- 87 unit tests, 9 browser tests (stable over 6 repeats).

## Milestone 3: more machines and districts (built, waiting for feedback)

- Machines: Split, Bridge, seven Sorters (magenta, cyan, violet, raw, core,
  shell, product), Press, Mixer (instead of Buffer), Recycler. Simulation
  rewritten with named slots per tile; each machine has a long-press example.
- Developer level editor at `?editor`.
- Districts: Glass Row, The Spillway, The Crown, each with its own city look;
  the map shows one district, with buttons to the other open ones.
- 30 new levels (40 in all), each with a nudge and stored solutions; new
  machines get a lesson. Crosswind (cr-07) has a speed/cost trade-off.
- 215 unit tests, 11 browser tests.

Next: milestone 4 (story, city, sound, workshop).
