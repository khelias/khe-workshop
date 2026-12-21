# ADR-004: Relief maps are generated from a spec

- **Status:** Accepted (2026-12-20); on 2026-12-21 point 4 says the `marks` probe checks the marks' inlay and the back text stays out of the room's models and the probes, point 7 how the sheet is made, and the Notes are filled in
- **Related:** [ADR-001](001-published-parts-carry-their-proof.md), [ADR-003](003-parts-may-carry-data-prepared-from-open-sources.md), [estate ADR-043](https://github.com/khelias/khe-architecture/blob/main/decisions/043-household-parts-are-public-source-built-into-khe-sites.md)

## Context

The Poland relief map took a day: sources and their licence, a projection, a sheet of
colour variants, a heart moved off a lagoon, a re-slice. Most of it is the same for every
map, and its prep and its OpenSCAD were already country-neutral apart from their
constants. The operator wants any country, region or city, built once. Selling maps waits
for the Taskukodu launch, so the generator serves gifts now and an order page later.

## Decision

1. **One generator, `parts/relief-map/`; a map is a spec.** The folder holds the OpenSCAD
   library (`relief-map.scad`), the prep (`prep.py`), the spec's schema and standard-library
   validator (`spec.schema.json`, `spec.py`), the command (`map.py`: `validate`, `build`,
   `sheet`), the sheet (`sheet.py`, with its Blender script `render.py`) and
   `examples/*.json`. It has no `part.json`, so the check does not treat it as a part.
   `map.py` runs by hand under the same pinned `uv run` line as every prep (ADR-003 point
   1), never in the check, so `scripts/` stays standard library and OpenSCAD only. Poland
   stays the one public part built from a spec (`parts/poland-relief/map.json`, its data
   committed); the proof maps are example specs built into `build/maps/<id>/`, so no
   OpenStreetMap-derived data enters the public repo and the check's time stays. A client's
   map is a spec in its khe-workshop-data project, built with `--out` into it. ADR-001 point
   2 now lets a part include the relief-map library, which is not a part, and point 4 puts
   the library and examples under CC BY-NC 4.0, since prints of them may be sold.
2. **The spec is the contract an order page fills** (`spec_version: 1`): the area (country
   by Natural Earth `ADM0_A3`, admin-1 by name, or a city by centre and size), the size, the
   frame, the grid and relief, the layers, the marks (hearts and names), the colour parts
   with their filament slots, the projection and the cache folder. `spec.py` validates it
   and stops naming the field. Changing the generator never needs a change to an order page.
3. **OpenSCAD stays the modeller** (ADR-001), fed by prep's polygons. Buildings are banded by
   their roof's absolute height (0.3 mm bands, over the highest ground cell they touch or
   border); each band is the roofs at that height, apart from every other band's, extruded
   from the base, and the building part keeps what stands above the relief, so it starts at
   the ground. A ledge narrower than 0.72 mm beside a higher roof goes down to the roof below,
   and a roof that a block joined across a slope would put under the ground is left out.
   Streets are cut from the land only, clear of buildings: a building wins over a street.
   The entry file prep writes defines the data's own modules before it includes the library,
   so relative paths resolve beside the data wherever it lives.
4. **Printability is checked** (probes in the library, checks in `map.py`): no overlap (by
   signed volume, since coinciding faces leave sheets of either sign), the
   parts' volumes adding up to the map's (`tiling`, since a boolean of the parts against the
   map leaves lumps where a city's thousands of faces coincide, though the parts tile exactly
   in any small box; it misses a part reaching out of the map by exactly as much as another
   leaves a hole, which Poland's part check still catches), bed margin, label fits, `thin`
   (no drawn layer piece an opening at 0.7 mm takes over 0.5 mm²; the marks, whose letters
   print at the label's cap height, and the buildings, which prep joins and drops below
   1 mm, left out) and `marks` (the marks leave an inlay); `pieces`,
   `colours` (at most four slots), `roofs` and `label_glyphs` (the back text too) in `map.py`.
   Streets, rivers and borders are at least 0.8 mm wide or dropped by class; a layer cut by
   another, and the streets, are opened so no strip under 0.72 mm stays; buildings within
   0.5 mm are joined, then a block under 1 mm is dropped; an `outline` frame whose land stays
   in several pieces stops with "use rect". A room's model over 10 MB or a render over 10
   minutes fails the build (the room's models and the probes leave out the back text, which
   only the print carries): a city's model grid is every fourth cell, and a city on a slope
   may need a coarser `grid.cell_mm` (Innsbruck's 0.6).
5. **Estonia stays hand-built.** Its terrain model, projection, keys and layer colours are
   printed and in use; a later Estonia map for a client is a spec.
6. **The LoD2 reading is copied, not imported**: khe-makett is private and its tiles are
   massing meshes; the map needs footprints and heights. It streams the CityGML with
   `iterparse` as khe-makett does.
7. **The sheet is part of the generator** (`map.py sheet`), so a choice is made from pictures.
   Blender renders each build's colour parts as they are printed (`stl/`), each in its slot's
   colour in every palette, so the picture shows the print's geometry, not a copy of it.
   Blender runs by hand beside the `uv run` line and is not pinned: a picture, not a check.
8. **Sources and licences** are ADR-003's: a city's OpenStreetMap data is read from the
   smallest Geofabrik extract holding the area, a dated first-of-month file (`pins.osm_date`
   holds one), never a public Overpass instance. Inside Estonia the buildings are Maa- ja
   Ruumiamet's LoD2 file of each municipality the area meets (OSM's `admin_level=7`) and the
   terrain its 5 m model by 1:10 000 map sheet, so no national archive is downloaded. OSM
   maps carry "© OpenStreetMap contributors" and openstreetmap.org/copyright debossed into
   the back (`back_text`), with the terrain's credit, and name this repo as the method.

## Alternatives considered

- **A part per country by hand**, as Poland and Estonia: every map repeats a day's work.
- **Python `manifold3d` as khe-makett does**: refused for ADR-001, which makes OpenSCAD the
  source language.
- **Every proof map a committed part**: refused for the check's time and the ODbL.

## Consequences

- A new map is a spec, `map.py build` and a look at the preview; the sheet picks colours.
- The check does not run the generator, so a break shows when a map is built; Poland's
  `.dat` files are compared against the commit before the move, and its spec test and the
  example specs run in the check (`scripts/test_relief_spec.py`).
- ADR-001 point 2 and 4 and estate ADR-043 are extended in place (see their Status lines).

## Notes from the build

Natural Earth names Austria `AUT` and Tirol an admin-1 of it, `Tirol`; `POL` is the record
named Poland. France (`FRA`) and Norway (`NOR`) have no `ISO_A3` (-99), so a spec names
`ADM0_A3`. Each proof map is
248 mm on its longer side, prepared from the cache in the seconds below, and sliced on
2026-12-21 in its spec's colours with `k2_slice.py --parts --layout <one position at 0, 0>
--no-brim --filaments 4` (OrcaSlicer 2.5.1), not printed. Grams are land, buildings, frame
and inlays, water.

| Map | Framed, mm | Prep, s | Print | Grams | Changes | Flush, g |
|---|---|---|---|---|---|---|
| Austria | 239 x 127 | 2.8 | 5 h 29 min | 40.0, -, 23.4, 0.3 | 95 | 54.7 |
| Tirol | 246 x 140 | 1.6 | 5 h 22 min | 52.4, -, 60.7, 0.1 | 49 | 28.3 |
| Tallinn, streets | 241 x 241 | 12.3 | 5 h 5 min | 46.9, -, 86.6, 7.7 | 19 | 10.6 |
| Tallinn, buildings | 241 x 241 | 33.6 | 8 h 2 min | 48.0, 17.4, 85.0, 7.7 | 29 | 15.5 |
| Innsbruck, streets | 241 x 241 | 55.5 | 6 h 52 min | 71.7, -, 81.1, 1.5 | 49 | 26.7 |
| Innsbruck, buildings | 241 x 241 | 90.0 | 10 h 41 min | 73.4, 17.6, 79.3, 1.5 | 88 | 46.6 |

Small water costs most in a country: Austria's lakes and rivers weigh 0.3 g and bring 46 of
its 95 changes and about 26 g of the flush, so a gift map may leave water off or print it in
the frame's colour.
