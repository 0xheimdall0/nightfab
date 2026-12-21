# Nightfab

Cyberpunk factory puzzle game for iPhone (portrait), also playable in a desktop
browser. The full brief lives with the user; key rules are summarised under
"Decisions" below. Current state: `docs/PROGRESS.md`.

## Commands

| What | Command |
|---|---|
| Dev server (desktop browser) | `npm run dev` |
| Typecheck | `npm run typecheck` |
| Unit tests (Vitest) | `npm test` |
| Browser tests at iPhone size (Playwright WebKit) | `npm run e2e` (first time: `npx playwright install webkit`) |
| Production web build | `npm run build` |
| Screenshots at iPhone size + render app icon | `npm run preview -- --host 127.0.0.1` then `node scripts/shots.mjs` |
| Release | bump `version` in package.json, commit, `git tag vX.Y.Z`, `git push --follow-tags` |

`npx cap sync ios` only works fully on macOS (it creates symlinks that Windows
refuses); CI runs it. Never commit with failing tests.

## Structure

- `src/main.ts`: entry point and screen switching; `src/i18n/en.ts`: **all**
  interface text. `?level=d9-03` opens a level, `?stress` the stress scene
  (also: long-press the version line on the home screen), `?editor` the
  developer level editor (`src/dev/editor.ts`: live preview, scores, play,
  "Set targets", copy JSON).
- `src/districts.ts`: the five districts (Dock 9 `d9-`, Glass Row `gr-`, The
  Spillway `sp-`, The Crown `cr-`, The Sprawl `sw-`: hard epilogue), their map
  styles; level order follows it.
- `src/sim/`: the deterministic simulation (`sim.ts`, rules in its header),
  level file format and schema (`level.ts`), types. Plain TS, no DOM.
- `levels/*.json`: level files (grid text format, see `src/sim/level.ts`), each
  with stored solutions; `tests/levels.test.ts` proves every target is reached.
  `REPORT=1 npx vitest run tests/levels.test.ts` prints solution scores.
- `src/game/`: build screen (`buildScreen.ts`: input, loop, result),
  pure editing logic with undo (`editor.ts`), long-press card (`infoCard.ts`),
  stress scene (`stress.ts`).
- `src/ui/`: map screen (`mapScreen.ts`: next job, unlocks, labels, tabs),
  settings (vibration, save export/import), icons.
- `src/game/economy.ts`: credits and shifts (rules in its header);
  `src/game/workshop.ts`: catalogue and rules of cosmetics;
  `src/game/contracts.ts`: endless contract generator (rules in its header),
  `src/ui/contractsScreen.ts`;
  `src/ui/workshopScreen.ts`, `src/render/looks.ts` (floor themes, rail styles).
- Story: level files carry `from` (client) and `reply`; characters and scenes
  live in `src/i18n/en.ts`; `src/ui/scene.ts` plays scenes.
- `src/platform/sound.ts`: Web Audio effects and ambient loop (no files).
- `src/render/cityMap.ts` (isometric district, style per district),
  `machines.ts` (machine icons for floor and tray), `resultArt.ts`.
- `src/platform/saveFile.ts`: export (share sheet in the app, download in a
  browser) and import (file picker).
- `docs/SPOILERS.md`: story bible. Never describe its secrets to the user.
- `src/platform/`: save (versioned, migrations, backup) and device (haptics,
  Capacitor Preferences, Reduce Motion).
- `src/render/`: canvas drawing; `floorView.ts` (static layer cached, pieces
  as sprites, 2x pixel cap), `pieces.ts` (shapes + colour-blind marks),
  `palette.ts`.
- `tests/`: Vitest; `e2e/`: Playwright at iPhone 15 size.
- `ios/`: Capacitor 9 iOS project (Swift Package Manager). Portrait only,
  iPhone only, forced dark.
- `assets/icon.svg` → `assets/icon-1024.png` (rendered by `scripts/shots.mjs`,
  copied into `ios/App/App/Assets.xcassets/AppIcon.appiconset/`).
- `altstore/source.json`: SideStore/AltStore source, updated by CI on release
  through `scripts/update-source.mjs`.
- `.github/workflows/ios.yml`: tests, then unsigned IPA on the `xcode-27`
  runner, then GitHub Release and source update (tags only).

## Decisions

- Stack: Vite 8, TypeScript 7 (strict), Capacitor 9 (needs Xcode 27, iOS 16+),
  Canvas 2D (no PixiJS unless measurements require it).
- Bundle id `dev.heimdall.nightfab` forever. Build number = GitHub run number;
  version = package.json version, must match the tag.
- Repo is public: no Apple ID, certificate, token or personal data. Commits use
  the GitHub noreply email.
- Save: Capacitor Preferences (UserDefaults on iOS), key `nightfab.save`,
  previous good save in `nightfab.save.backup`, `version` field + migrations.
- Font: Chakra Petch (OFL), latin subset bundled in `src/assets/fonts/`.
- Colours: yellow `#E6FF3B` only where the player can act; cyan and magenta
  mostly for pieces. No text under 13 px, touch targets ≥ 44 px.
- Controls: tap a placed machine rotates it; drag it off the floor removes it;
  long-press anywhere shows what it does. Tray (v1.1, user's request): tap a
  part then tap a tile, no dragging from the tray, so the tray slides
  sideways. Erase tapped twice (400 ms) clears the floor, with Undo offered.
- Pieces (v1.1): core = glowing energy cell in a notched rim, shell = hollow
  chamfered armour frame with rivets, product = the cell held in the frame.
- Mockup "Daily" tab → "Contracts", visible but locked until district 1 is done.
- Result screen: dark panel, beaten goals cyan, missed goals grey, "Next
  factory" the only yellow button.
- Speed is one live beat counter; perf measured with a 100+ piece stress scene
  (the 7×8 floor holds at most 56).
- Story secrets go only in `docs/SPOILERS.md`; never describe them to the user.
- Rails flow the way they were drawn (chevrons show it); drawing back over a
  rail reverses it. A tile never takes input from the tile it outputs to.
- Tint: one tray item per colour (Tint magenta, Tint cyan); tap only rotates.
- Fuse: takes one core and one shell from any non-output side, outputs the
  product on its output side.
- Orders count matching pieces in any order; a wrong piece pauses the run with
  one sentence.
- Beat = 400 ms, fast = 4x. Speed score = beat on which the order completes.
- Colour-blind marks: magenta diamond, cyan bar, violet ring, raw none.
- Placing a machine from the tray returns the tool to Rail. An Erase tool exists
  for rails (machines can also be dragged off the floor).
- Fuse outline is light, not yellow (yellow = act here); docks stay yellow as
  in the mockup.
- Rail tiles take the colour of the last piece that crossed them.
- Save v2: per level layout grid, completed, best per goal and its layout.
  Save v4 adds sound switches, workshop, scenes seen and delivered count.
  Save v5 adds contract kits (`contracts.kits[n]` = "machines;clients").
- No magnifier while drawing (tried in v0.1.0, the user disliked it).
- Economy: tower income = 40 + 10 x level index + 20 per goal reached there.
  A shift (all towers pay) passes on a first clear or a goal reached for the
  first time on that level. Contracts count as levels for shifts but are not
  towers (they add no income).
- Unlocks: a factory opens when the previous one is finished or skipped.
  Next job = first open one neither finished nor skipped.
- Hints: nudge (level `nudge`), key part (level `key`, default the first
  solution's machines), full solution with "Use this factory" (undoable).
- Lessons (level `lesson`): ghost finger for `drag`/`tool`+`at`, or highlighted
  `cells`; auto on first visit to an empty floor, replay from Hints. Lesson and
  hint messages replace the dispatcher line, never cover the floor.
- Dispatcher Vey speaks one line on the map/result until Dock 9 is done; the
  build screen shows each level's `brief` as her line.
- The save is written at once when a factory opens and when the app goes to
  the background; layout edits are batched (300 ms).
- Machines (milestone 3, user's choice): Split, Bridge, Sorter, Press, Mixer
  (replaces Buffer), Recycler. Sorters: one tray item per filter (colour or
  shape), like tints.
- Split: outputs left and right of its facing, in turn, skipping a full side.
  Sorter: match straight on, the rest to its right; colour filters match loose
  pieces only. Mixer: violet piece with the magenta piece's shape. Recycler: a
  product becomes a raw core. Bridge: no direction.
- Districts: one map per district, arrows on the map's top edge to the other
  open ones. A district opens through the last level of the previous one.
  Each district introduces its machines one level at a time (Glass Row: Split,
  Bridge, Sorters; Spillway: Press, Mixer; Crown: Recycler).
- Milestone 4 (user's choices): the story comes through the line above the
  floor (each factory's client, named, with one reply line on the result) and
  short scenes between districts, no inbox. Workshop sells floor themes, rail
  styles and city decorations (cosmetic only). Sound: synthesized effects plus
  a quiet ambient loop, separate switches. Finished factories light the
  streets and buildings around them.
- Contracts (milestone 5): id `ct-n`, progress in `save.levels`, generated and
  verified by simulation; clients only among those already met (not
  `null`); `?level=ct-4` opens one. Erase is pinned outside the
  scrolling tray.
- Polish (milestone 6): when all factories are done, the map's yellow button
  opens the next contract. Screens fade in (180 ms, none with Reduce Motion);
  `show()` in main.ts falls back to the map if a screen throws. Size tests
  round boxes (the fade gives sub-pixel heights).
- Hard content (v1.2, user's choice): The Sprawl, 10 handmade hard levels after
  The Crown (all machines, no new ones; never lit until done, even after the
  ending scene; scene `sw` when finished). Hard contracts `hc-n` (kits key
  `hc-n`), open once The Crown is done: two big recipes, two docks, 5-9
  blocked tiles. Contracts screen has a Standard / Hard switch.
