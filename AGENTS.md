# khe-workshop

Workspace-wide rules (push, review, docs, estate ADRs) are in [khe-workspace
`AGENTS.md`](https://github.com/khelias/khe-workspace/blob/main/AGENTS.md).

The household's 3D-printable parts as public OpenSCAD source, their checks and
the room Riiul (Shelf in English). Why the repo is public and how its two rooms are published:
[estate ADR-056](https://github.com/khelias/khe-architecture/blob/main/decisions/056-the-workshop-publishes-its-own-rooms.md).
This repo's own decisions: [docs/decisions/](docs/decisions/).

A push to `main` is live at khe.ee/workshop a few minutes after `ci.yml` has passed: a GitHub-hosted
job builds the room, khe-homelab's shared `publish-site.yml`, pinned by commit in `ci.yml`, commits it to the
branch `site`, and khe.ee's server fetches it from there. The way back is a revert commit. The private room takes the newest commit whose whole
`ci.yml` run passed, by the next morning (khe-workshop-data).

## Commands

- `python3 scripts/check.py` - runs the scripts' own tests (`scripts/test_*.py`, the
  relief map specs among them), renders every export, checks the mesh, the bed, that
  nothing starts printing in the air, and the probes, verifies published parts and
  searches the repo for private terms.
  Exit 0 on a pass, 1 on a failure naming the part, 2 when OpenSCAD is missing.
  On the platform `build.json` names, the STL files and `check.json` compare byte for
  byte; on another, under the same OpenSCAD version, the STL surfaces compare within
  0.001 mm (a few small patches may be triangulated differently) and `check.json`
  without its hashes and triangle counts, numbers within 0.001.
- `python3 scripts/build.py` - writes `published/` for parts marked published.
- `python3 scripts/plate.py <id> <plate> [--json]` - where each copy of a `batch` plate
  stands on the bed, from the published files; `--json` is the layout khe-meta's
  `k2_slice.py --parts --layout` slices.
- `python3 scripts/replay.py <gcode> --part <id> [--plate <plate>]` - turns printed
  G-code into `build/replay/<id>.bin.gz`, or `<id>-<plate>.bin.gz` for one plate of a
  part with `plates` (required there, refused without), within 1.5 MB, from the
  part's or the plate's replay settings, with each tool's colour for a plate with `colours`. G-code stays out of git.
- `python3 scripts/plate_data.py <slice.gcode.3mf> <project folder>` - writes what the private
  room shows of a sliced plate into khe-workshop-data, `plates/<slice>.bin.gz` and `.png`; a
  slice without its filaments' colours is drawn grey.
- `python3 scripts/project3mf.py <id> [<plate>] <orca project>` - writes one of a part's
  `project_3mf` entries, `published/<id>.3mf`, or `<id>-<plate>.3mf` for one that names a plate,
  from the Orca project khe-meta's `k2_slice.py --project` saves when it slices that plate's
  exports: the colour parts in place, a layer colour change if any, the K2 settings, the
  printer's identity left out (ADR-001 point 3). Each entry of `project_3mf` is
  `{"exports": [...]}`, with the `plate` it is when there are several and `"layer_tools": true`
  for a colour change at a layer.
- `python3 scripts/portal_build.py over-the-edge <out>` - the English game alone as a zip for a game
  portal ([ADR-006](docs/decisions/006-games-also-ship-to-portals.md)). Upload is by hand.
- `uv run --with playwright==1.55.0 --with imageio-ffmpeg==0.6.0 python scripts/clip.py <out>` - Over the
  Edge's four short films, CrazyGames' two preview videos and three covers, played in the installed Chrome.
  The files stay out of git.
- `python3 scripts/site_build.py <out> [--preview] [--base /workshop/ [--shell]]` - writes the
  room's pages. `--preview` includes unpublished parts that have a replay and
  names the ones it leaves out; without it the build verifies
  each published part's files and proof and fails when none is published. `--base` gives
  root-relative URLs in the pages and the modules' imports, `?v=` on the data files, and no
  language link, since the site header switches language. `--shell` is the room as khe.ee
  serves it: `scripts/shell.mjs`, run with Node, fills the marker comments (`khe:head`, `khe:header`,
  `khe:footer`, `khe:consent`) with the family header and footer from the repo's own
  `node_modules/@khelias/ui` (`npm ci` first), the language redirect and khe.ee's consent
  banner, and gives every linked file its hash, since the server caches them for 30 days. Each page has its share card,
  `sitemap.xml` lists them, and an STL no page links stays out. From
  khe.ee it uses `/assets/analytics-consent.js` and `/share/workshop.jpg`, which khe-sites builds. `<out>` must be empty.
- `python3 scripts/site_build.py <out> --projects ../khe-workshop-data` - writes the
  private room instead: every project there grouped by state, each with its model
  (its own `model` in colours with a Parts view, else its public part, else the biggest
  STL in its `model/`) or its card, beside it its plates as rows, its prints from
  the printer's record and its latest decisions (`projects_site.py`, styles in
  `web/private/`). A row shows that slice on the stage from the project's `plates/`
  data (`plate_data.py`), those that wait for the printer first and the others folded;
  the build fails on a waiting slice without it. With `costs.json` in the data folder the room shows euros: each job and
  each waiting slice, by its `time` and `grams` or else those in its plate data, costs its filament (at `filament_eur_per_kg`,
  or the project's own, named by its `filament_name`) plus electricity (at `printer_watts` and
  `eur_per_kwh`), each rounded to whole cents once, so every sum adds up. Tiles, rows and print
  rows show what was spent, a tile or a project with waiting slices what is expected
  ("eeldatav", summed only when every slice has a price), and the index ends with the Kulu overview (`#kulu`): the total of every job not
  ignored, month by month, and its filament and electricity with their prices, the wattage called
  an estimate while `costs.json` lists it in `estimated`. Without the file there is no euro text. An unpublished part is rendered with OpenSCAD. The public build
  never reads that repo. `scripts/shell.mjs` gives it the same header and footer, without
  inline scripts, which its CSP refuses. What needs Node or OpenSCAD comes from a kit: `--kit <dir>` takes a
  ready one, else the build makes its own first. Its index is "Ootab printerit" (every project with waiting slices),
  "Pooleli ja ideed", "Valmis" and "Loobutud", with how many plates wait at its head and on each project.
  All but the last stand in a cabinet each ("What the index shows"); where 3D cannot run a project is a
  square tile of its `card.jpg`, else of its first plate. One with neither is a plain row under them. The
  tiles are two up on a phone and four from 860px: an exception to the
  family's grids of two columns and one below 760px (estate ADR-035 point 5).
- `python3 scripts/site_build.py <out> --make-kit` - writes that kit: `assets/shell/`, `shell.json`, the header and
  footer by language with `{root}` for the way up to the room's folder, and `parts/`, the meshes of the parts not published. CI commits it to the
  branch `site` beside `workshop/`, and khe-workshop-data's deploy builds the private room with it at home, where
  only Python runs ([estate ADR-001](https://github.com/khelias/khe-architecture/blob/main/decisions/001-repo-per-product.md)).
- `PLAYWRIGHT_PATH=<khe-retk>/node_modules/playwright node scripts/card.mjs <id> [--view parts --at 1000]` -
  writes a published part's card picture, `published/card.jpg`, shown beside its plates and on an index without its shelf
  picture: its stage at 1120 x 700 in the Model view unless `--view` names another
  (ADR-001 point 3). By hand only, never in the check or CI; retake it in the commit
  that changes the part's stage export or its colours. `<id> --plates` writes the pictures of
  its plates instead, each at 320 x 320 (at most 40 KB). With `--projects
  <khe-workshop-data> <project id>` it writes that project's `card.jpg`, the private
  room's tile, at 800 x 800 from a build of that one project, optionally from
  `--stl <file>[:#rrggbb]` meshes and turned by `--drag dx,dy`
  (khe-workshop-data `AGENTS.md` "The card").
- `uv run ... python -I scripts/shelf.py --all | <id>` (the pinned line is in its docstring) - writes
  `published/shelf.bin.gz`, a part as it is drawn in hand and in the private room's cabinet, simplified from the published STLs.
  By hand only; run it again when `check.py` says that it was made from other files. With `--projects <khe-workshop-data> <id>`
  it writes that project's `model/shelf.bin.gz` for the private room instead, from its own `model`, or from its
  public part while that is not published, rendered here.
- `PLAYWRIGHT_PATH=... node web/test/browser.mjs <built room> [--pictures <folder>]` - checks either room's index
  in Chromium, and with `WEBKIT` in Safari's engine, from 320 to 1920 px: things come to hand, and each failure
  leaves a page that works. The public room's checks, the game's among them, are in `browser-public.mjs`. By hand,
  after a change to `picture*.js`, `hand*.js`, `shelf.js`, `over-the-edge.js`, `blind-scale*.js`, `khe-calendar*.js`, `estonia-puzzle*.js`, `laying*.js`, `windmill*.js`, `game.js`, `shapes.js`, `main.js`, `first.js` or their styles.
- `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python
  scripts/shelf_picture.py` - draws the public index's shelf into `web/shelf/`, eight pictures and their
  manifest, in about two minutes; `-- --look <file.png> --shape wide --time day` is a quick look. Each part has
  a function there that stands it in use on its shelf. `scripts/game_picture.py` draws Over the Edge's pieces
  into `web/game/` the same way. By hand only, outside the sandbox, with khe-sites beside this checkout
  (`blender_parts.py`). The check fails when a part was added, removed or changed since.
- `python3 parts/over-the-edge/tasks.py`, then `python3 parts/over-the-edge/cards.py` - prove the game's tasks
  and write `tasks.json`, and print the cards into `published/` with Chrome (`npm ci` first). By hand.
- `python3 scripts/game_shapes.py [<id>]` - writes the shapes of a part played live, Blind Scale, the KHE calendar, the Estonia puzzle or Windmill, from its
  source's mode `shape`, or the Estonia puzzle's from the modes its exports use; for Blind Scale and Windmill then `PLAYWRIGHT_PATH=... node parts/<id>/rules.mjs` writes, from `rules.json` and
  the game's own board, the pictures of its rules and their PDFs (`npm ci` first; `scripts/printed_rules.mjs` holds what the two share).
  By hand, after a change to the part, its rules or `<id>-scene.js`.
- `python3 scripts/test_khe_calendar.py --all` - counts the solutions of all 2604 dates against the calendar's `counts.json`,
  in about two minutes, after a change to its `layout.scad`; the check counts 40, and all 372 of version 1.
- `python3 scripts/preview.py <dir>/part.json --out <file>.html [--lang en]` - one
  self-contained page of the room's stage for a part from outside the repo: a
  `part.json` of ready STL `items`, each with an `id` and a `colour`, an optional
  `gcode` and `facts`. The modules, three.js and the data are inlined, and the replay
  records each tool's colour (`replay.py --tool-colours`). Its stage zooms with a plain wheel,
  comes close and pans (`closeUp` in the stage config); the room's wheel scrolls the page and
  shows the stage's hint to zoom with Ctrl or Cmd. It is a private preview
  before a print (khe-meta's `k2_slice.py` writes one with every slice): it never
  enters the room or a public build, and an external part never becomes a part of
  the repo, so ADR-001 does not apply to it.
- `node --test web/test/*.test.mjs` - the decoder, the slider, the loaders, the parts
  view's paths, the camera fit, the pinch zoom, a `--base` build of the published parts
  (plus a made-up draft part in `web/test/fixtures/draft-part/`), the room as khe.ee serves it, the private room of
  made-up projects in `web/test/fixtures/data/` and a preview of an external part.
- `npm run -s lint` - the family design check over both rooms (`web/src/`, `web/shell/`, `web/private/`
  and their builders), against an empty baseline.
- `parts/<id>/data/prep.py` - prepares a part's data from open sources, by hand, with
  the pinned `uv run` command in its docstring; never part of the check or CI
  ([ADR-003](docs/decisions/003-parts-may-carry-data-prepared-from-open-sources.md)).
- `parts/relief-map/map.py validate|build|sheet` - the relief map generator
  ([ADR-004](docs/decisions/004-relief-maps-are-generated-from-a-spec.md)): a map is a
  spec (`map.json`, schema `spec.schema.json`), and `build <spec> [--out DIR]` prepares its
  data and writes its entry `.scad` (`--out`, default the part's folder for a part's
  `map.json`, else `build/maps/<id>/`), and its colour exports, preview, probes and
  `map-report.json` into `build/maps/<id>/`. `sheet <work dir>... --palettes <file>`
  renders each passing build's colour parts in each palette with Blender (4.2 or newer,
  not pinned) into one picture. Run by hand under the `uv run` line in `prep.py`'s
  docstring, never in the check or CI; `validate` needs only the standard library.

The scripts in `scripts/` use the Python standard library and OpenSCAD only, except
`shelf.py`, run by hand with pinned numpy and fast-simplification (ADR-001 point 3), the three
that Blender's own Python runs (`shelf_picture.py`, `game_picture.py`, `blender_parts.py`), and three
in Node: `card.mjs` and `printed_rules.mjs`, run by hand with Playwright, and `shell.mjs`, which
every `--shell` build and every kit runs. A part's `data/prep.py` may use pinned third-party
packages (ADR-003).

## Layout

- `parts/<id>/part.json` - titles, story, licence, credit, exports, probes, proof
- `parts/<id>/<id>.scad` - the public source; it may `include` another part's source,
  whose mode dispatch then sits behind `if (!library)` with the including part setting
  `library` (ADR-001 point 2). The source hash in `build.json` covers every included or used
  file, fonts too, and the page links each OpenSCAD file.
- `parts/<id>/data/` - a part's prepared data and the script that makes it, committed
  (ADR-003); downloads go to `build/`. A generated relief map's part (`poland-relief`) has
  its `map.json` and the entry `.scad` map.py writes instead of a script of its own.
- `parts/relief-map/` - the relief map generator and its library, not a part (no
  `part.json`; ADR-004): `prep.py` the country and admin-1 tiers, `city.py` the city tier
  (OpenStreetMap from Geofabrik, and Maa- ja Ruumiamet's LoD2 and terrain inside Estonia),
  `examples/` the proof maps
- `parts/<id>/published/` - generated, only for a published part
- `scripts/` - the check and the builders; `workshop.py` holds what they share
- `fonts/` - fonts a part loads by path (`use <...ttf>`), so every platform renders the same text:
  Familjen Grotesk SemiBold under its `OFL.txt`, from
  `github.com/Familjen-Sthlm/Familjen-Grotesk` at `de7dfe09`, SHA-256 `f24fba62882e8f0d19b53b5fd554ac1b01b14ede25a2a8a95de64fe56a156d8e`; Barlow Condensed Bold under its
  `BarlowCondensed-OFL.txt`, from `github.com/google/fonts` `ofl/barlowcondensed` at `89f5431f`, SHA-256
  `e476562ec9c1e16cf16475895b511f08c804f438cc9a9f80a44ea50a0eeb5b65`
- `web/src/` - the room: plain ES modules and CSS, served as they are
- `web/shell/` - what both rooms add to the family header: `shell.css` (the room's accent) and
  `shell.js` (the theme toggle and the languages), and the public room's home screen icons, drawn from the package's `menu/workshop.svg`; `scripts/shell.mjs` writes them into `assets/shell/`
  with the package's header, footer, pictures and typeface
- `web/private/` - the private room's extra styles, copied only into that build
- `web/vendor/three/` - three.js as published on npm; only `OrbitControls.js` and the three
  files in `lines/` have their import path rewritten, because the page uses no import map
- `build/` - generated and ignored: check results, replays, previews

## What the index shows

The public index is a picture of the landing's workshop box from the inside, every published part but earlier versions in use on its shelves
(ADR-001 point 3), in the order `SHELVES` in `shelf_picture.py` has them, the newest first in line. `Site.shelf()` lays a link over each thing from `web/shelf/shelf.json`, so the
page works without JavaScript or WebGL; CSS picks the day's or the night's picture, by the site's theme switch and the system, and the
narrow one below 640 px (`NARROW_SHELF` in `site_build.py`, the same width in `room.css`). A pressed thing comes to hand in 3D over
the picture (`picture.js`, `picture-hand.js`), a game with "Mängi" as its first button, its place emptied behind it, and turns and comes apart along its `assembly` paths; three.js
and the part's data load then, or when the mouse or the keyboard rests on it, and a press that fails or takes 4 seconds follows the link. A build whose parts are not
those of the picture, as `--preview`'s are, shows a card per part instead and says so. A game also has a "Mängi" link at the end of its name board, straight to `#game` on its page, only its sign where the place is
narrow (`data-short`, `data-short-wide`).

A part's `shelf` in `part.json` is how it stands in the private room's cabinet and in hand: its `size` (its longest side, 0.2 to 0.9 of a place, less for one too deep to leave its name in sight), `"lean": true` for
a flat one against the wall, and an optional `turn` in radians. A part's display colours are
filaments we own but not always its own print's: the operator picked them so that neighbours differ (2026-12-22).

The private room has a live cabinet for each group (`shelf.js`, its numbers in `shelf-layout.js`), since its server has no Blender. Its three shapes
(5, 3 or 2 parts on a shelf) are `--columns` in `room.css` and `SHELF_COLUMNS` in `projects_site.py`. Its tiles stay in the page: `first.js` picks the cabinets
before the first paint, and the tiles show without JavaScript or WebGL 2, with a data saver or a slow connection, on an error, or when the first does not stand in
6 seconds. The first opens as the landing's box does; the others
just stand once the page comes near them, and one far from it gives its graphics memory back. When any of them fails, the whole page goes back to tiles. A project stands as its own
`model/shelf.bin.gz`, else as its published part unless it has a `model` of its own, else as a framed picture, its card or first plate; data
made from something else than the project draws now counts as none, and the build says so. In hand it also shows its waiting
plates with their time and price, and its `builds` link.
In either room a thing in hand is an entry in the browser's history (`kheHand` in `history.state`, `hand-history.js`), so Back puts it back.

## What a part's page shows

In this order: the name, the links between its versions if it has several, its one-line `summary`, the game of a part with `"game": true`, the stage, the downloads, how to
make one's own version of a part with `parameters`, the story of at most three sentences, one line of print facts,
and last the licence with the `credit` and its links. The check's results and `proof.use` stay in
the repo ([ADR-002](docs/decisions/002-the-print-and-its-use-are-the-proof.md) point 1).

- The downloads are the 3MF per plate, the STL of a part with one model, `<id>-stl.zip` with every
  published export (`site_build.py` packs it, fit tests in `test/`), any export with
  `"link": true`, and the source. `link` is for an STL that no 3MF holds and the texts promise.
- `documents` are a part's PDFs, each a `title` and a `file` in et and en, offered before its other files.
- Six parts have a `game`, whose words and markup are in `game.py` and whose script is `web/src/<id>.js`, for an earlier version the newest one's, with what they share in `game.js`. On a phone a game with its buttons fits one window under the header (`--rest`, `--least` and `--most` in `room.css`).
  For a finger each has a button beside its status line that gives it the whole window (`fullWindow` in `game.js`, `data-big` in `room.css`), and the
  whole screen too where the browser allows it, which no browser on an iPhone does. There the room is put on the home screen, where it opens without the browser's bars: `scripts/shell.mjs` writes its manifest for each
  language, with the icons in `web/shell/`. It has no service worker, so it needs the network. Over the Edge plays
  `tasks.json` with the pictures in `web/game/`, and `over-the-edge-rules.js` says whether a tower stands, by the rule
  `tasks.py` proves the tasks with (a test holds the two equal). Everything on its picture is placed in cm from the
  cliff's edge. Solved tasks stay in the browser's `localStorage`.
  On khe.ee it fetches `step/start.txt` at the first plank moved and `step/first.txt` at the first tower that stands, each once per
  load, which khe-homelab `scripts/players.py` counts from the server's log.
- Blind Scale is played against an owl in live 3D: `blind-scale-scene.js` draws the shapes in `web/game/blind-scale.json`, only while
  on the screen, and `blind-scale-rules.js` holds the rules and the owl, who reasons only from what the scale has said. The first
  game explains itself; that it did is all `localStorage` keeps. Without WebGL the page opens the rules.
- The KHE calendar opens on the device's own date. Both versions are played with the same code: `VERSIONS` in
  `khe-calendar-scene.js` says how each stands and looks, the rest follows from its board. The board and pieces come from the part's `layout.scad` through the page's config,
  `khe-calendar-rules.js` finds the ways a piece lies and the hints, and `khe-calendar-scene.js` draws, a frame only when something
  moves. A touch that starts on a piece holds it and any other scrolls the page. `localStorage` keeps the pieces of ten days, under the part's id.
  What it shares with the Estonia puzzle is in `laying.js` (dragging, turning, the keyboard) and `laying-scene.js` (the table, the pieces, the hand).
- The Estonia puzzle stands whole for a second, then its loose pieces hop out, so the player sees where each belongs. `ROUNDS` in
  `estonia-puzzle-rules.js` says which are loose in its seven rounds, 3 to all 9, and the hint needs no search, since the cut has one solution.
  The cube on the tray's floor is drawn faint, so that a hole reads as one. `localStorage` `khe-estonia-puzzle` keeps the round, the game's number and the laid pieces.
- Windmill is played against a miller or by two at one screen. `windmill-rules.js` holds the rules and the miller, who plays games on in
  his head, `windmill-scene.js` draws the board in a meadow, only while on the screen, and the mills start where `layouts.json` in the part
  puts them, places that were even when programs played them. A drag turns the board. Nothing is kept in the browser.
- A plate's `note` shows under the stage in the Print view and while that plate is picked.
- `Site.stage()` gives the stage its `size`, the box of the `stage_items`, before they load: a flat
  part opens seen from above (`startAngles` in `frame.js`) and is square on a phone.
- The stage fetches gzipped copies of its STLs (`pack_meshes`, `<name>.stl.gz`, about a quarter of the size), each
  once; the downloads stay plain. A part with `stage_items` and no `stage_export` (a project's own `model`, a
  preview) is those items joined in the browser, so no file holds the whole again.
- The Print view draws lines as wide as the extrusion, or hairlines when the finished print would
  draw more than `WIDE_LINES` of them (`stage.js`). On a phone the finished layers are drawn as
  their surfaces, with every other layer of support, and the newest four in full, so fewer parts pass the limit there.

## Family data stays out

Everything here is public for good. The family's stamp text, slicer projects,
G-code and printed files stay in the private working layer, the
`khe-workshop-data` repo; the one exception is a published part's 3MF
projects (ADR-001 point 3), which hold no printer identity. The check searches
every file, the members of a 3MF or zip too, for the private terms
(`../khe-workshop-data/public-terms.txt`) and, in text files, for the private names
as whole words (`public-words.txt` beside it), and it says so when a list is
missing. Before any push, search the history too:

```bash
git log -p --all | grep -i -c -f ../khe-workshop-data/public-terms.txt
git log -p --all | grep -i -w -c -f ../khe-workshop-data/public-words.txt
```

Each must print 0. A failure message never repeats a term or a name.

## Adding or publishing a part

A probe is a render whose result is declared in `part.json`: `clear` (nothing
collides), `contact` (something does) or `value` (an `echo` of `log_key` is at
least `min`). A `clear` probe with `max_mm3` also passes when the render encloses at
most that volume: regions cut from one solid touch, and their faces in common leave
sheets that enclose nothing. So a `contact` probe that has to prove a bite, as a joint's ribs', names its `min_mm3`. A part with non-manifold edges declares how many and why
(`allowed_nonmanifold_edges` and `allowed_nonmanifold_reason`), or one export does in its
own entry, so the allowance does not reach the part's other exports.

A part printed in several colours at once exports each colour region apart. Such an
export names `"object": "<export id>"`, the export of the whole half it prints in: the
check skips its air-start check and runs that on the object, with the object's own
bed. An export with `"check_only": true` is rendered and checked but neither
published nor offered as a download, as the objects are. `clear` probes prove the
regions do not overlap and fill the object exactly.

A replay covers `replay.first_layer` (default 1) to `last_layer`, so layers that
held family text are left out at either end; `before_label` and `after_label` name
what the room shows in their place, on the stage plate only. A replay that leaves
layers out needs a `note` saying which and why (ADR-002). `stage_inlay` names an
export the stage draws inside the stage mesh in the colour printed below the replay.
`replay.tolerance` (1/100 mm, default 2) merges more for a replay over its budget, and
an export's `defines` may lower `$fn` or a mesh resolution for a part over its 10 MB
budget ([ADR-001](docs/decisions/001-published-parts-carry-their-proof.md)).

A part printed on several plates lists `plates` instead of `replay`, in print order:
each an `id`, a `title` in et and en, the replay settings above and an optional
display `colour` (`#rrggbb`), or `colours`, one per tool, for a plate printed in several; they
win over the G-code's, since the slicer's filament colours are often unset or of another shade. At most one plate has `stage: true`, the one that
prints `stage_export` alone; only it carries `before_label`, `after_label` and the
part's `stage_inlay`, and the stage draws the ghost and the model's top and base
with it. The Print view plays the plates one after another, each printed in its own
place in one row, and the heading over their rows sums them. Beside the stage, under it on
a phone, the page lists the whole and each plate with its picture, `published/plate-<id>.jpg` (`card.mjs <id> --plates`;
retake it with the plate's replay); a pressed plate is the Print view of that one alone (`pick` in `stage.js`). An export with `"test": true` goes into
the zip's `test/` folder.

A part made of several pieces may declare an `assembly`: a tab `label` in et and en,
the slider's `start` (0 to 1) and `items`, each an export by id or its own `defines`
(rendered to `assembly-<item>.stl`, checked for a clean closed mesh but not as a
print), a display `colour` and an optional `path` of `[t, dx, dy, dz]` rows, t
rising from 0 to 1, linear between rows. The room then adds a fourth view, Parts,
where one slider moves every item along its path (ADR-001). A part printed in several
colours at once may name `stage_items`, the assembly items the Model and Cut views draw
in their colours in place of the one-colour `stage_export`; the stage is framed by
them together, and they fill the cut. In the Model view the camera may go below the part, and the
bed hides while it does.

A part may also list `batch` plates for the room's fifth view, Plate: each an `id`, a
`title` in et and en, the assembly `items` one copy is made of, a `pitch` in mm and,
once sliced, `sliced: {seconds, changes}`, copied by hand from the sliced file
(ADR-001 point 3). `plate_layout` in `workshop.py` is the one layout, a centred grid
at the pitch with as many copies as fit on the bed with their brims, which the check
keeps inside the bed and apart, and which the room and `plate.py` both use.

An earlier version of a published part names that part in `"version_of": "<id>"` (ADR-001 point 3). It is published as any part is, but has no
`shelf`, no `shelf.bin.gz` and no place in `shelf_picture.py`. The pages of all the versions link to each other under the newest one's name,
numbered in the order of their ids, the newest last.

Drafts are private: the private room shows them. A part not printed yet is
published as a draft only on the operator's word
([ADR-002](docs/decisions/002-the-print-and-its-use-are-the-proof.md) point 3):
`"draft": true` beside `published: true` and no `proof`. Once it is sliced it has its `plates` or
`replay` as a printed part does, from the slice of its published exports, and so a Print view; before
that, or while a trial print may still change its shape, it needs a `stage_colour` for its model. Its page carries the draft label; it leaves
draft when the proof is added and `draft` removed. A re-slice of its exports makes its replay and plate
pictures again. While a project's slices wait, the private room shows those, not the draft's `plates`.

A published part names its `kind`, `own` or `remix` (a part whose shape comes from
another model, with its `credit`), and its `card`, `card.jpg` (`scripts/card.mjs`). It
may list `parameters`, each a `name` its main `.scad` assigns at top level, that
value's `default` and a `label` in et and en: its page then shows them with the
OpenSCAD Customizer and the repository's zip.

A printed part's replay comes from the G-code of its real print or, once it has been
printed, from a slice of its published exports with the K2 settings, its `note` saying
so when the printed copy differed
([ADR-005](docs/decisions/005-the-replay-may-be-the-slice-of-the-published-version.md)).

To publish a part: run the check, set `published: true` and fill `proof`
(`printed` as `YYYY-MM-DD`, `use` in et and en, an optional `photo`;
[ADR-002](docs/decisions/002-the-print-and-its-use-are-the-proof.md)), write the
replay, run `scripts/build.py`, `scripts/shelf.py` (with `shelf` in `part.json`) and, for a part with `project_3mf`, `scripts/project3mf.py`,
write its card picture and, for a part on several plates, their pictures (`card.mjs <id> --plates`),
give it a place in `scripts/shelf_picture.py` and draw the shelf again, then run the check again.

## CI and automated writers

`.github/workflows/ci.yml` runs the design check, the check and the tests on a
GitHub-hosted runner, with OpenSCAD from its checksummed Linux AppImage, extracted
once. A new OpenSCAD version changes `OPENSCAD_VERSION` and `OPENSCAD_SHA256` there
in the same commit as a rebuilt `published/`, since the check requires the version
`build.json` names.

Renovate ([estate
ADR-007](https://github.com/khelias/khe-architecture/blob/main/decisions/007-automated-writers.md))
automerges GitHub Actions minor and patch updates, digests and pins
(`renovate.json`) once a release is three days old, never `@khelias/ui`. The way back is to revert its commit on `main` and push.

This repo never starts a print and sends the printer nothing but read requests.
