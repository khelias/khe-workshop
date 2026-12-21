# ADR-004: Relief maps are generated from a spec

- **Status:** Accepted (2026-12-20)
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
   `sheet`), the renderer for the sheets (`render.py`) and `examples/*.json`. It has no
   `part.json`, so the check does not treat it as a part. `map.py` runs by hand under the
   same pinned `uv run` line as every prep (ADR-003 point 1), never in the check, so
   `scripts/` stays standard library and OpenSCAD only. Poland stays the one public part
   built from a spec (`parts/poland-relief/map.json`, its data committed); the proof maps
   are example specs built into `build/maps/<id>/`, so no OpenStreetMap-derived data enters
   the public repo and the check's time stays. A client's map is a spec in its
   khe-workshop-data project, built with `--out` into it. ADR-001 point 2 now lets a part
   include the relief-map library, which is not a part, and point 4 puts the library and
   examples under CC BY-NC 4.0, since prints of them may be sold.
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
   (no drawn layer piece an opening at 0.7 mm takes over 0.5 mm²) and `marks`; `pieces`,
   `colours` (at most four slots), `roofs` and `label_glyphs` (the back text too) in `map.py`.
   Streets, rivers and borders are at least 0.8 mm wide or dropped by class; a layer cut by
   another, and the streets, are opened so no strip under 0.72 mm stays; buildings within
   0.5 mm are joined, then a block under 1 mm is dropped; an `outline` frame whose land stays
   in several pieces stops with "use rect". A room's model over 10 MB or a render over 10
   minutes fails the build: a city's model grid is every fourth cell, and a city on a slope
   may need a coarser `grid.cell_mm` (Innsbruck's 0.6).
5. **Estonia stays hand-built.** Its terrain model, projection, keys and layer colours are
   printed and in use; a later Estonia map for a client is a spec.
6. **The LoD2 reading is copied, not imported**: khe-makett is private and its tiles are
   massing meshes; the map needs footprints and heights. It streams the CityGML with
   `iterparse` as khe-makett does.
7. **The sheet is part of the generator** (`map.py sheet`), so a choice is made from pictures.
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

Filled in by the run: the ISO and ADM0 codes read from Natural Earth, the proof maps'
sizes and times, and the slicer figures.
