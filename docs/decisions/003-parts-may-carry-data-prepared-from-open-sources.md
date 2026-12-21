# ADR-003: A part may carry data prepared from open sources

- **Status:** Accepted (2026-11-21); on 2026-12-20 point 3 extended with the Poland relief map's sources, a surface model at its scale; on 2026-12-20 points 1 and 3 extended for the relief map generator (`parts/relief-map/`, [ADR-004](004-relief-maps-are-generated-from-a-spec.md)): a shared prep, and the tiers' sources, GLO-30 and OpenStreetMap among them; on 2026-12-21 the Context names the generator's use of OpenStreetMap and point 3 says prep refuses admin-2 until a source has a clear licence
- **Related:** [ADR-001](001-published-parts-carry-their-proof.md), [ADR-004](004-relief-maps-are-generated-from-a-spec.md), [estate ADR-043](https://github.com/khelias/khe-architecture/blob/main/decisions/043-household-parts-are-public-source-built-into-khe-sites.md)

## Context

The Estonia relief map is the first part whose shape comes from measured data, not
from dimensions written in OpenSCAD: the height of the land, the coastline, the
lakes and the state border. Reading a countrywide elevation raster, rasterising
polygons and resampling them needs libraries the Python standard library does not
have, while the check and CI run on the standard library and OpenSCAD only.

The sources have to allow a public derivative. Copernicus GLO-30 is a surface
model, so forests would read as hills at the map's height exaggeration, and a
raster made from OpenStreetMap is likely a derived database under the ODbL's
share-alike terms. The relief map generator (ADR-004) reads OpenStreetMap for cities, so
its data builds into `build/` and only the print, a Produced Work, leaves it (point 3).

## Decision

1. **A part may commit data that a script in its own `data/` folder prepares from
   open sources.** The script may use third-party packages, pinned by version in
   the command that runs it (`uv run --no-project --python 3.12 --with
   <package>==<version> ...`). It runs by hand, never in `scripts/check.py` or CI.
   Relief maps share one prep, `parts/relief-map/prep.py`, which a part's map spec
   drives (amended 2026-12-20, ADR-004); a spec for a place whose data is not ours to
   commit (OpenStreetMap) builds into `build/`, never into the repo.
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

   **The relief map generator's sources** (amended 2026-12-20; each read at its source
   on that day). The tier decides which are used:

   - *Copernicus GLO-30 and GLO-90*, the same licence document
     ([COP-DEM-GLO-30 licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)):
     reproduction, distribution and adaptation, free, worldwide, without limit in time; an
     adapted model carries "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and
     © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European
     Union and ESA; all rights reserved" (article 6b, with 90 for GLO-90) and the sentence
     that the organisations in charge of the programme do not incur any liability (6c).
     No ban on commercial use.
   - *Natural Earth*, 1:10m countries, admin-1, lakes and rivers: public domain, "for
     personal, educational, and commercial purposes", no credit needed
     ([terms](https://www.naturalearthdata.com/about/terms-of-use/)). The page notes that the
     European rivers and lakes came from the EC JRC for a world base map; the blanket
     public-domain statement covers all its data, and the credit "Natural Earth" is given
     anyway.
   - *geoBoundaries gbOpen* ([geoboundaries.org](https://www.geoboundaries.org/)): its
     homepage says licences "compatible with CC-BY 4.0 or ODbL" and asks the credit
     "geoBoundaries". The Austria ADM2 record
     ([API](https://www.geoboundaries.org/api/current/gbOpen/AUT/ADM2/)) says CC BY-SA 2.0,
     with a Twitter post as its licence source, over a BEV layer. A share-alike licence with
     an unclear source is not taken for prints that are sold, so **no admin-2 borders are
     used for Austria**; the spec allows `admin2` and prep refuses it until a source with a
     clear CC BY, ODbL or public-domain licence is added.
   - *OpenStreetMap*, ODbL 1.0 ([text](https://opendatacommons.org/licenses/odbl/1-0/),
     [Produced Work guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline),
     [attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)):
     commercial use is explicitly in the licence rights (3.1). A print is a Produced Work
     (the guideline lists a map in a physically printed work; a 3D print is the same
     reading), which needs the notice that the content comes from the database under the
     ODbL (4.3) and the credit "© OpenStreetMap contributors", with
     openstreetmap.org/copyright for goods. If a Derivative Database is publicly used, 4.6
     asks that the method of making it be offered: the public `prep.py` and `examples/` are
     that method. No file made from OSM data is committed to the public repo. The
     guideline's gloss that the underlying database is published with a Produced Work is the
     stricter reading; the method and the credit are our answer, and a map sold in numbers
     reopens this.
   - *Where the OpenStreetMap data comes from*: [Geofabrik](https://download.geofabrik.de/)'s
     country extracts (`.osm.pbf`, the same ODbL data), read with pyosmium and cached with
     their date and SHA-256, not the public Overpass instances: their
     [usage policy](https://wiki.openstreetmap.org/wiki/Overpass_API) allows no commercial
     apps, and a map may be sold (operator's choice, 2026-12-20).
   - *Maa- ja Ruumiamet's* LoD2 buildings, terrain model and ETAK, all under its
     [open data licence](https://geoportaal.maaruum.ee/opendata-licence) (2025-01-01): the
     right to produce derivatives, adapt and combine, and use them "for commercial or
     non-commercial purposes"; the credit names the licensor, the data and its date ("Map
     data by Republic of Estonia Land and Spatial Development Board 01.01.2025"), and the
     licence's address goes with redistributed data. The whole-country LoD2 CityGML is a
     321 MB download and the 25 m terrain a 343 MB one, but both come smaller: LoD2 per
     municipality (Tallinn's 33 MB) and the 5 m terrain per 1:10 000 map sheet (about
     4 MB), which the city tier reads. ETAK (1.2 GB) is not needed: OSM's coastline gives
     the sea.
   - *Tier rules.* Country: GLO-90. Admin-1: GLO-30 where a cell is under 250 m of ground.
     City: OpenStreetMap, and inside Estonia the Maa- ja Ruumiamet data. A surface model
     holds forests and buildings, so a city on GLO-30 is smoothed and low in exaggeration.

## Alternatives considered

- **Standard library only.** A GeoTIFF reader and a polygon rasteriser written
  for one part would be the largest and least checked code in the repo.
- **The public Overpass API for city data.** The simplest, but its usage policy allows no
  commercial apps.
- **Copernicus GLO-30 or OpenStreetMap.** Ruled out above for Estonia, whose terrain
  model is bare ground and whose shapes have an official source; its 90 m instance,
  GLO-90, is used for Poland, where the scale blurs most forest edges. Since 2026-12-20
  both are allowed under the tier rules above, GLO-30 where a cell is small and OSM for
  streets, water and buildings where no official source exists, with the credits and
  methods the licences ask for.

## Consequences

- The prepared data is committed, so the check, CI and the room need nothing new.
- Updating a source is a re-run of the script and a commit of its output, which
  changes the part's renders.
