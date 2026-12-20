# ADR-003: A part may carry data prepared from open sources

- **Status:** Accepted (2026-11-21); on 2026-12-20 point 3 extended with the Poland relief map's sources, a surface model at its scale
- **Related:** [ADR-001](001-published-parts-carry-their-proof.md), [estate ADR-043](https://github.com/khelias/khe-architecture/blob/main/decisions/043-household-parts-are-public-source-built-into-khe-sites.md)

## Context

The Estonia relief map is the first part whose shape comes from measured data, not
from dimensions written in OpenSCAD: the height of the land, the coastline, the
lakes and the state border. Reading a countrywide elevation raster, rasterising
polygons and resampling them needs libraries the Python standard library does not
have, while the check and CI run on the standard library and OpenSCAD only.

The sources have to allow a public derivative. Copernicus GLO-30 is a surface
model, so forests would read as hills at the map's height exaggeration, and a
raster made from OpenStreetMap is likely a derived database under the ODbL's
share-alike terms.

## Decision

1. **A part may commit data that a script in its own `data/` folder prepares from
   open sources.** The script may use third-party packages, pinned by version in
   the command that runs it (`uv run --no-project --python 3.12 --with
   <package>==<version> ...`). It runs by hand, never in `scripts/check.py` or CI.
2. **The check and OpenSCAD read only the committed result.** The script records
   what it read (file names, sizes, SHA-256) and the scale it used beside its
   output, and running it again on the same downloads gives the same files byte
   for byte.
3. **The relief map's sources** are the Estonian Land and Spatial Development
   Board's (Maa- ja Ruumiamet) whole-Estonia terrain model at 25 m, its county
   polygons and the Estonian Topographic Database's whole standing waters, under
   [its open data licence](https://geoportaal.maaruum.ee/opendata-licence), which
   allows derivatives and publication with a reference to the licensor, the data
   and its date; and Natural Earth's 1:10m country polygons, in the public domain,
   used only to keep the sea off neighbouring land and to cut the border lakes
   (Peipsi, the Narva reservoir), which the county polygons leave out whole, at
   the state border. The part's `credit` names them
   in that form.

   **The Poland relief map's sources** are Copernicus DEM GLO-90 (the 1-degree
   tiles from its AWS open data registry), under
   [its licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)
   (read for GLO-30, whose text GLO-90's follows), free, worldwide and limited to
   no purpose, so prints made from it may be sold, which allows reproduction,
   distribution and adaptation with its notice ("produced using
   Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH
   2014-2018 provided under COPERNICUS by the European Union and ESA; all rights
   reserved") and its sentence that the organisations in charge of the Copernicus
   programme do not incur any liability for any use of it; and Natural Earth's
   1:10m countries and 1:10m admin-1 (the voivodeship borders), in the public domain.
   GLO-90 is a surface model, but at 1 : 2 900 000 a cell is 1.45 km, averaged and
   smoothed, so most forest edges blur. On the map's square-root height curve a 20 m
   canopy still stands about 0.26 mm over 100 m land and 0.43 mm over 30 m land, two
   to four 0.12 mm layers, and up to about 1 mm on the lowest coast and the Vistula
   delta; the operator chose that surface from renders. Poland's bare-ground model
   (GUGiK NMT) is published as 1 m sheets, and a 100 m grid of it was published in
   2015; neither was checked for this map, so a bare-ground re-run is left open.

## Alternatives considered

- **Standard library only.** A GeoTIFF reader and a polygon rasteriser written
  for one part would be the largest and least checked code in the repo.
- **Copernicus GLO-30 or OpenStreetMap.** Ruled out above for Estonia; its 90 m
  instance, GLO-90, is used for Poland, where the scale blurs most forest edges.

## Consequences

- The prepared data is committed, so the check, CI and the room need nothing new.
- Updating a source is a re-run of the script and a commit of its output, which
  changes the part's renders.
