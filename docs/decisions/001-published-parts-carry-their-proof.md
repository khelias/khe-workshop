# ADR-001: Published parts carry their proof, in OpenSCAD, with generated data committed

- **Status:** Accepted (2026-12-02); point 1 superseded by [ADR-002](002-the-print-and-its-use-are-the-proof.md); point 3's budget raised from 5 to 10 MB on 2026-11-19, for the yarn bowl, before anything depended on the number; point 3 extended to assembly renders on 2026-11-24, for the Soma egg, and to one replay per plate on 2026-11-24, for a part printed on several plates; on 2026-11-24, for the star egg, point 2 lets a part include another part's source, point 3 adds a part's plate figures, recorded by hand, and point 4 adds the star egg's licence; on 2026-12-02 point 4 names the rule for a model whose prints are sold, for the relief egg; on 2026-12-20, for the poker chip, point 2 lets a source import a mesh committed beside it, point 3 adds a part's 3MF project and point 4 lets a part remix a downloaded model under that model's terms; on 2026-12-20, for the room's Vitriin design, point 3 adds a part's card picture; on 2026-12-20, for the capsule tower and the Soma and relief eggs, point 3 makes the 3MF project one per plate; on 2026-12-20, for the relief map generator ([ADR-004](004-relief-maps-are-generated-from-a-spec.md)), point 2 lets a part include the relief-map library, which is not a part, and point 4 puts that library and its examples under CC BY-NC 4.0; on 2026-12-21, for the KHE calendar, point 4 lets a model of our own be NC before any of its prints are sold; on 2026-12-21, for the shorter part page, point 3 names what the room build adds, the zip of a part's STL files, and adds a committed picture of each plate; on 2026-12-22 point 3 sends a print file that would pass the budget to a GitHub release; on 2026-12-22, for the index's cabinet, point 3 adds a part's cabinet data; on 2026-12-23, for the public index drawn in Blender and Over the Edge's page, point 3 adds the shelf's pictures, a game's pictures and a part's documents, and point 4 names the game's licence; on 2026-12-23, for Blind Scale, point 3 adds the shapes and the rules' pictures of a game played live, and point 4 names its licence, and the same day point 3 does so for the KHE calendar, whose pieces are dragged onto its board; on 2026-12-24 points 3 and 4 do so for Windmill, whose gears turn; on 2026-12-25 point 3 lets a part be an earlier version of another, for the KHE calendar's first; on 2026-12-28 point 3 names the Estonia puzzle, played as the calendar is; for where a replay comes from see [ADR-005](005-the-replay-may-be-the-slice-of-the-published-version.md)
- **Related:** [estate ADR-056](https://github.com/khelias/khe-architecture/blob/main/decisions/056-the-workshop-publishes-its-own-rooms.md)

## Context

This repo holds parts we print ourselves, designed here or remixed from openly
licensed models, and a room that shows them.
A model on a page claims that the part works, so the page needs something behind
that claim. The parts also need one source language, a way to get print data to
the page, and licences that respect where each shape came from.

## Decision

1. **A part is published only with proof.** `published: true` requires a photo of
   the real print and a recorded use. Without them a part stays in the repo as
   source and does not appear in the room.
2. **OpenSCAD is the source language.** Both first parts are written in it, its
   renders can be compared byte for byte, and it can later run the same source in
   a visitor's browser. A part may `include` another part's source, so a shape such
   as the Soma egg's curve, thread and pieces exists once; the included file draws
   nothing of its own behind a `library` flag, the source hash in `build.json`
   covers every file the source includes or uses, and the page links each
   OpenSCAD file. A source may also `import()` a mesh committed beside it, the
   downloaded model a remix starts from (point 4); the source hash covers it and
   the page links it beside the OpenSCAD files. A part may include the relief-map
   library (`parts/relief-map/relief-map.scad`), which has no `part.json` and is not
   a part; the included-source hash covers it (ADR-004).
3. **Generated page data is committed per published part, within 10 MB.** G-code
   cannot be made in CI, because CI has no slicer and the printer's own config
   stays private. The STL files, the replay and the check results are written locally by
   `scripts/build.py`, and the check proves they match the source. A part printed
   on several plates declares `plates` in `part.json` and commits one replay per
   plate, `published/replay-<plate>.bin.gz`, each within the replay's 1.5 MB, the
   part as a whole within the same budget. A part that
   declares an `assembly` in `part.json` also commits a render of each item that
   is not an export, `published/assembly-<item>.stl`: its pieces in place, shown in
   the room's parts view and never offered as a download, within the same budget.
   The budget is there because every rebuild adds a full copy to the history and
   the page loads the part's STL when it opens. A public print file, or a part's
   `published/`, that would pass 10 MB goes to a GitHub release of this repo
   instead and the page links there; a public film goes to YouTube
   ([estate ADR-055](https://github.com/khelias/khe-architecture/blob/main/decisions/055-large-files-stay-out-of-git.md),
   amended 2026-12-22). A part's `batch` plates may carry
   `sliced` figures, time and colour changes, copied by hand from the sliced file,
   since CI cannot slice; no check stands behind them. A part with
   `project_3mf` also commits a 3MF project per plate it prints on, `<id>.3mf` for
   one, `<id>-<plate>.3mf` for several, made locally from the slicer's project as
   the replay is from G-code: its objects with their colour parts in place, a
   colour change at a layer where it has one, our process and filament settings and the slicer's stock K2
   preset, never the printer's identity (host, keys, serial, address). It carries the
   settings because Orca crashes on its own 3MF without them; another printer's
   owner opens it as geometry only, or takes the colour STLs. The check
   proves each one's meshes match the exports and searches inside it, within the same
   budget. Every published part also commits its card picture, `published/card.jpg`
   (1120 x 700, at most 300 KB), the picture of it beside its plates, on an index without its shelf and where its page is shared: the Model view of
   its own stage, or another of its views, taken by hand with `scripts/card.mjs` and
   Playwright, never in the check or CI, which only requires the file and its size.
   It is retaken in the commit that changes the part's stage export or its colours
   (amended 2026-12-20). A part printed on several plates also commits a picture of each,
   `published/plate-<plate>.jpg` (320 x 320, at most 40 KB), taken the same way of that plate alone
   (amended 2026-12-21). The room build itself adds one download per part, `<id>-stl.zip`:
   the published STL files, fit tests in its folder `test/`. It is packed from the
   committed files on each build with fixed dates and order, so the same files give the
   same zip, and it is never committed (amended 2026-12-21). Every published part also
   commits `published/shelf.bin.gz` (at most 300 kB), the part as
   the index's cabinet draws it: the parts view's items simplified from its STL files by hand
   with `scripts/shelf.py`; the public index loads it when the part is pressed or rested on, so the 2 MB limit on all of them together went on 2026-12-23. It names the hash of each
   STL it was made from, so the check refuses it once one of them changes (amended 2026-12-22).
   The public index itself is a picture: `web/shelf/`, eight pictures of the shelf with every published part in use on it
   (wide and narrow, by day and by night, with its things and without, at most 200 kB each), lit in Blender by hand with
   `scripts/shelf_picture.py`, since no browser draws that light live. `web/game/` is the same for a part whose page is
   also a game: its printed pieces, drawn with `scripts/game_picture.py`. Blind Scale, the KHE calendar, in both its versions, the Estonia puzzle and Windmill are played in live 3D instead, since a scale tips, pieces turn in the hand and gears turn each other:
   `web/game/<id>.json` holds each shape of theirs once (at most 450 kB each, by `scripts/game_shapes.py`), and beside Blind Scale's and Windmill's are
   the pictures of their rules (at most 60 kB each). Each folder names the hash of every STL it shows,
   and the check refuses it once a part is added, removed or changed. So a new part needs a place on the shelf, made on a
   machine with Blender, before it is published. An earlier version of a part, `version_of` in its `part.json`, has its own proof, files and page,
   but is reached from the newest version's page and not from the shelf, so it needs no place there and no `shelf.bin.gz`. The KHE calendar's
   first version is one: those who have it look for its page (amended 2026-12-25). A part may also commit `documents`, PDFs of at most 700 kB in Estonian and
   English, such as a game's cards, within its 10 MB (amended 2026-12-23).
4. **Licences are per part.** The tools are MIT and our own models CC BY 4.0. The
   U6-LR holder is CC BY-NC 4.0 with credit, because its twist-lock was measured
   from Printables model 789473 by Peter H, which is CC BY-NC. A model whose
   prints are sold is CC BY-NC 4.0 too, so NC keeps selling them the household's:
   the star egg and the relief egg. So is one whose sale the operator wants to keep
   for the household before any print of it is sold, since a licence once given cannot be
   narrowed: the KHE calendar, the Estonia puzzle, Over the Edge, Blind Scale and Windmill. A part may remix a downloaded model when the
   model's licence allows adapting and sharing it: never one marked ND or carrying
   no licence. The part then keeps the model's terms (SA stays SA, NC stays NC),
   credits its author with a link, and commits the mesh it uses with a
   `SOURCE.md` naming the author, the URL, the licence and how the file was made.
   The poker chip is CC BY-SA 4.0, a remix of OptimalObjects' Thingiverse model
   6946415. The relief map library and its examples are CC BY-NC 4.0 too, since prints of
   them may be sold (ADR-004).

## Alternatives considered

- **build123d as the source language.** It has good agent tooling, but both parts
  already exist in OpenSCAD and were printed from that source.
- **Generating page data in CI.** That would need the slicer and its profiles on
  the runner.
- **One licence for everything.** A single permissive licence would misstate the
  holder's terms.
- **No remixes in the public repo.** It kept out downloaded files whose licence
  invites sharing, and the U6-LR holder already rests on another author's work.

## Consequences

- A part cannot appear in the room as finished until it has really been printed
  and used; before that it appears only as a labelled draft (ADR-002 point 3).
- A published part's files must be rebuilt whenever its source changes, and under
  the OpenSCAD version recorded in its `build.json`.
- The repo grows by at most 10 MB per published part, each time it is rebuilt.
