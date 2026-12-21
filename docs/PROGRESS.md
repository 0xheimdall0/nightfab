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

## Milestone 3: more machines and districts (done, v0.3.0)

- Machines: Split, Bridge, seven Sorters (magenta, cyan, violet, raw, core,
  shell, product), Press, Mixer (instead of Buffer), Recycler. Simulation
  rewritten with named slots per tile; each machine has a long-press example.
- Developer level editor at `?editor`.
- Districts: Glass Row, The Spillway, The Crown, each with its own city look;
  the map shows one district, with buttons to the other open ones.
- 30 new levels (40 in all), each with a nudge and stored solutions; new
  machines get a lesson. Crosswind (cr-07) has a speed/cost trade-off.
- 215 unit tests, 11 browser tests.

## Milestone 4: story, city, sound (done, v0.4.0)

- Story: every factory's order comes from a named client (Vey, Pip, Kessler,
  Mr. Halden, Sister Orla, and one more), with a reply on the result screen.
  An intro scene and one scene per finished district; Settings replays them.
  Secrets and Easter eggs: see docs/SPOILERS.md only.
- City: streets and buildings light up around finished factories (more for
  each goal); a finished district lights fully.
- Workshop (map tab): floor themes, rail styles, city decorations placed on
  spots next to finished factories. Cosmetic only; save v4.
- Sound: synthesized effects and a quiet generated ambient loop, each with a
  switch in Settings; follows the silent switch (audio session "ambient").
- 223 unit tests, 13 browser tests.
- Feedback applied in 0.5.0: Erase stays in view with a long tray, richer
  machine icons, pieces pass under bridge decks.

## Milestone 5: endless contracts (done, v0.5.0)

- Contracts tab opens when Dock 9 is done. Contract n is generated from n and
  the kit fixed when it was first offered (machines of finished districts,
  clients already met), so it never changes. 11 recipes (tint, fuse, split,
  press, mix, recycle and combinations), harder ones come in as n grows.
- The generator builds a working factory first, then keeps it only if the
  simulation fills the order; that factory is the hint and sets the targets.
  1,200 generated contracts checked, about 1-3 ms each.
- A contract pays a shift on first clear and on each new goal, like a factory;
  it is not a tower. Skip works as for factories. Save v5 keeps the kits.
- 235 unit tests, 15 browser tests.

## Milestone 6: polish (built, v1.0.0, waiting for feedback)

- Every screen audited at iPhone SE (375 × 667) and Pro Max (430 × 932) sizes:
  no sideways overflow, text ≥ 13 px, buttons ≥ 44 px; SE checks are now
  browser tests.
- Once every factory is online, the map's yellow button takes the next
  contract (it used to be a dead "Every factory is online" button).
- Build header: title and subtitle stay on one line; "Factory 10" when the
  factory has its district's name.
- Short fade between screens (off with Reduce Motion). A screen that fails to
  open falls back to the map.
- VoiceOver: the floor is labelled as an image, the order box reads what is
  ordered, lesson/hint/wrong-piece lines are announced.
- Canvas resize moved to the next frame (no more ResizeObserver loop warning).
- Performance: stress scene draws 56 pieces (floor maximum) in about 2.3 ms a
  frame in headless WebKit; JS bundle 272 kB (85 kB gzipped), fully offline.
- 235 unit tests, 19 browser tests (stable over 4 repeats).

All six milestones are built.

## 1.1.1 (user's requests after 1.0; 1.1.0 stopped in CI)

- Tray: tap a part, then a tile; dragging from the tray is gone, so the tray
  slides sideways under a finger. Long-press still shows what a part does.
- Erase tapped twice clears the whole floor (one undoable step, "Floor
  cleared." with an Undo button).
- Pieces redrawn: energy cells, armoured shells, cells locked in frames;
  colour-blind marks kept.
- The canvas resizes at once again and skips same-size resizes (the 1.0
  deferred resize could leave the floor blank for a frame; CI caught it).
- 235 unit tests, 20 browser tests.

## 1.2.0 (user's request: harder levels)

- The Sprawl: a fifth district of 10 hard levels after The Crown, mixing every
  machine (four-lane splits, double mixers, merges through one gap sorted apart
  again, crossings with bridges, salvage). Goals are the stored solutions'
  scores. Its own city look and an end scene.
- Hard contracts: a Standard / Hard switch on the Contracts screen; hard ones
  open once The Crown is done and put two big recipes with two docks on one
  crowded floor. 200 generated and checked (none failing, at most ~13 ms each).
- 277 unit tests, 22 browser tests.

