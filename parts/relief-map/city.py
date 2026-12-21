"""The city tier of the relief map prep (ADR-003, ADR-004), called by prep.prepare.

OpenStreetMap from Geofabrik's smallest extract holding the area (a dated monthly file, read with
pyosmium): streets by class, water areas and rivers, the sea from the coastline, buildings and the
municipalities. Inside Estonia, Maa- ja Ruumiamet's LoD2 buildings (per municipality) and 5 m
terrain model (per 1:10 000 map sheet) take the place of OSM buildings and GLO-30; elsewhere the
terrain is Copernicus GLO-30. Every download is cached under build/<spec cache>/ and read in a
fixed order, so a re-run gives the same files byte for byte. No OSM-derived file enters the repo:
a city's data is written to build/ or a client's project.
"""
from __future__ import annotations

import json
import math
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import numpy as np
import osmium
import osmium.filter
import rasterio
import shapely
from rasterio import features
from rasterio.transform import from_origin
from rasterio.warp import transform as warp_points
from scipy.ndimage import maximum_filter
from shapely.geometry import LineString, Point, Polygon, box as box_shape, shape
from shapely.ops import polygonize, unary_union

import prep
from prep import PrepError, lines, parts

ws = prep.ws

GEOFABRIK_INDEX = "https://download.geofabrik.de/index-v1.json"
MAARUUM = "https://geoportaal.maaruum.ee/index.php?lang_id=2&plugin_act=otsing{3}&andmetyyp={0}&dl=1&f={1}&page_id={2}"
DTM_SHEET_M = 5000  # a 1:10 000 map sheet of the terrain model
ESTONIA = "EPSG:3301"
MAARUUM_CREDIT = "Map data by Republic of Estonia Land and Spatial Development Board: {0}"
OSM_CREDIT = "© OpenStreetMap contributors, ODbL, openstreetmap.org/copyright"

# a street class's width on the ground, metres; a class narrower than STREET_KEEP_MM at the scale is
# left out, the rest are drawn at least two nozzle lines wide
STREETS = {
    "motorway": 24, "trunk": 20, "primary": 16, "secondary": 13, "tertiary": 11,
    "motorway_link": 8, "trunk_link": 8, "primary_link": 8, "secondary_link": 8, "tertiary_link": 8,
    "unclassified": 8, "residential": 8, "living_street": 7, "pedestrian": 7, "service": 5,
}
STREET_KEEP_MM = 0.5
WATER = {("natural", "water"), ("landuse", "reservoir"), ("landuse", "basin"), ("waterway", "riverbank")}
RIVERS = {"river", "canal"}
OSM_FILTERS = {  # what read_osm takes, for the report
    "streets": "highway in STREETS, not area=yes, not in a tunnel",
    "water": "natural=water, landuse=reservoir|basin, waterway=riverbank areas; the sea right of natural=coastline",
    "rivers": "waterway=river|canal, not in a tunnel",
    "buildings": "building=* areas but building=no; height, else building:levels x 3 m, else 9 m",
    "municipalities": "boundary=administrative, admin_level=7",
}
LEVEL_M, LEVELS = 3.0, 3  # a building with no height: three levels of three metres
BAND_MM = 0.3  # roofs are banded by their absolute height
ROOF_MIN_MM = 0.6  # every roof stands at least this far above the ground under it
JOIN_MM = 0.5  # footprints this close join into one block
BLOCK_MIN_MM = 1.0  # a block or tower narrower than this at any height is left out
STREET_CLEAR_MM = 0.4  # streets keep this far from a building
SNAP_MM = 0.01

NS = {
    "core": "http://www.opengis.net/citygml/2.0",
    "bldg": "http://www.opengis.net/citygml/building/2.0",
    "gen": "http://www.opengis.net/citygml/generics/2.0",
    "gml": "http://www.opengis.net/gml",
}


# ---------------------------------------------------------------- sources

def fetch_text(url: str) -> str:
    with urllib.request.urlopen(prep.request(url), timeout=120) as response:
        return response.read().decode("utf-8", "replace")


def extract(src: prep.Sources, spec: dict, lonlat) -> tuple[Path, dict]:
    """The smallest Geofabrik extract whose region holds the area's box, as a dated monthly file:
    the spec's pins.osm_date, else the newest first-of-month file in its folder (pin the date the
    report names to rebuild the same map later)."""
    index = src.get("geofabrik_index", "geofabrik-index-v1.json", GEOFABRIK_INDEX)
    area = box_shape(*lonlat)
    best = None
    for feature in json.loads(index.read_text(encoding="utf-8"))["features"]:
        if feature.get("geometry") and "pbf" in feature["properties"].get("urls", {}):
            region = shape(feature["geometry"])
            if region.contains(area) and (best is None or region.area < best[0]):
                best = (region.area, feature["properties"])
    if best is None:
        raise PrepError("no Geofabrik extract holds the whole area")
    props = best[1]
    folder, latest = props["urls"]["pbf"].rsplit("/", 1)
    stem = latest.removesuffix("-latest.osm.pbf")
    date = spec.get("pins", {}).get("osm_date")
    if not date:
        listing = fetch_text(folder + "/")
        dates = sorted(set(re.findall(rf"(?<![\w-]){re.escape(stem)}-(\d{{4}}01)\.osm\.pbf", listing)))
        if not dates:
            raise PrepError(f"Geofabrik keeps no monthly file of {stem}")
        date = dates[-1]
    name = f"{stem}-{date}.osm.pbf"
    path = src.get("osm", name, f"{folder}/{name}")
    if path is None:
        raise PrepError(f"Geofabrik has no {name}")
    return path, {"extract": props["id"], "date": f"20{date[:2]}-{date[2:4]}-{date[4:]}", "file": name}


def dtm_sheet(e_m: float, n_m: float) -> int:
    """The 1:10 000 map sheet (5 x 5 km) holding a point in L-EST97 metres: northing and easting in
    100 km less 59 and 2, their 10 km digits, then the quarter, 1 SW, 2 SE, 3 NW, 4 NE."""
    n, e = int(n_m // 1000), int(e_m // 1000)
    quarter = 1 + (e % 10 >= 5) + 2 * (n % 10 >= 5)
    return int(f"{n // 100 - 59}{e // 100 - 2}{n // 10 % 10}{e // 10 % 10}{quarter}")


def dtm_tiles(src: prep.Sources, bounds, m: prep.Map) -> list[Path]:
    """Maa- ja Ruumiamet's 5 m terrain model, the map sheets under the grid; a sheet the service
    does not have is open sea."""
    x0, y0, x1, y1 = prep.grid_lonlat(bounds, m, ESTONIA)
    tiles = []
    for n in range(int(y0 // DTM_SHEET_M), int(y1 // DTM_SHEET_M) + 1):
        for e in range(int(x0 // DTM_SHEET_M), int(x1 // DTM_SHEET_M) + 1):
            sheet = dtm_sheet(e * DTM_SHEET_M, n * DTM_SHEET_M)
            name = f"{sheet}_dtm_5m.tif"
            path = src.get(f"dtm/{sheet}", name, MAARUUM.format("dem_5m_geotiff", name, 664, f"&kaardiruut={sheet}"),
                           accept=tiff_or_no_sheet)
            if path is None:
                continue
            with rasterio.open(path) as d:
                if tuple(round(v) for v in d.bounds) != (e * DTM_SHEET_M, n * DTM_SHEET_M,
                                                          (e + 1) * DTM_SHEET_M, (n + 1) * DTM_SHEET_M):
                    raise PrepError(f"map sheet {sheet} is not where its number says")
            tiles.append(path)
    if not tiles:
        raise PrepError("no terrain model sheet covers the area")
    return tiles


def tiff_or_no_sheet(head: bytes) -> bool | None:
    """The service answers a sheet it does not have, open sea, with a page."""
    if head[:4] in (b"II*\0", b"MM\0*"):
        return True
    return False if b"Map sheet not found" in head else None


# ---------------------------------------------------------------- OpenStreetMap

def read_osm(pbf: Path, lonlat, buildings: bool) -> dict:
    """The area's streets, coastline, rivers, water areas, municipalities and, when asked, its
    buildings, in lon/lat, each list in OSM id order."""
    area = box_shape(*lonlat)
    shapely.prepare(area)
    lon0, lat0, lon1, lat1 = lonlat
    keys = ("highway", "natural", "waterway", "water", "landuse", "building", "boundary")
    wkb = osmium.geom.WKBFactory()
    found: dict = {"streets": [], "coast": [], "rivers": [], "water": [], "buildings": [], "municipalities": []}
    processor = (osmium.FileProcessor(str(pbf)).with_areas(osmium.filter.KeyFilter(*keys))
                 .with_filter(osmium.filter.KeyFilter(*keys)))
    for obj in processor:
        tags = obj.tags
        if obj.is_way():
            kind = None
            if tags.get("highway") in STREETS and tags.get("area") != "yes" and tags.get("tunnel") in (None, "no"):
                kind = "streets"
            elif tags.get("natural") == "coastline":
                kind = "coast"
            elif tags.get("waterway") in RIVERS and tags.get("tunnel") in (None, "no"):
                kind = "rivers"
            if kind is None:
                continue
            try:
                coords = [(n.lon, n.lat) for n in obj.nodes]
            except osmium.InvalidLocationError:
                continue
            xs, ys = [c[0] for c in coords], [c[1] for c in coords]
            if len(coords) < 2 or max(xs) < lon0 or min(xs) > lon1 or max(ys) < lat0 or min(ys) > lat1:
                continue
            found[kind].append((obj.id, tags.get("highway", ""), LineString(coords), {}))
        elif obj.is_area():
            water = any((k, tags.get(k)) in WATER for k in ("natural", "landuse", "waterway"))
            building = buildings and tags.get("building") not in (None, "no")
            municipality = tags.get("boundary") == "administrative" and tags.get("admin_level") == "7"
            if not (water or building or municipality):
                continue
            try:
                geom = shapely.from_wkb(wkb.create_multipolygon(obj))
            except RuntimeError:
                continue
            if not area.intersects(geom):
                continue
            if water:
                found["water"].append((obj.id, "", geom, {}))
            if building:
                found["buildings"].append((obj.id, "", geom, {"height": osm_height(tags)}))
            if municipality:
                found["municipalities"].append((obj.id, tags.get("name", ""), geom, {}))
    for items in found.values():
        items.sort(key=lambda item: item[0])
    return found


def osm_height(tags) -> float:
    """A building's height in metres from height or building:levels, else LEVELS levels."""
    for key, per in (("height", 1.0), ("building:levels", LEVEL_M)):
        value = re.match(r"\s*(\d+(?:\.\d+)?)", tags.get(key, "") or "")
        if value and float(value.group(1)) > 0:
            return float(value.group(1)) * per
    return LEVELS * LEVEL_M


# ---------------------------------------------------------------- LoD2 buildings

def lod2_buildings(src: prep.Sources, municipalities: list[str], box3301) -> tuple[list, str]:
    """Maa- ja Ruumiamet's LoD2 buildings of the municipalities, those whose box meets box3301:
    (gml id, footprint in L-EST97, height in metres) in id order, and the data's date. The
    footprint is the roofs seen from above; the height the roofs' mean, area-weighted, over the
    building's lowest point, so a spire does not raise a whole church."""
    x0, y0, x1, y1 = box3301
    found, date = {}, ""
    for name in municipalities:
        file = f"hooned_lod2-{name.replace(' ', '_')}-citygml.zip"
        quoted = urllib.parse.quote(file)
        path = src.get(f"lod2/{name}", quoted, MAARUUM.format("hooned_lod2", quoted, 837, ""), accept=zip_file)
        if path is None:
            raise PrepError(f"Maa- ja Ruumiamet has no LoD2 file {file}")
        with zipfile.ZipFile(path) as archive:
            members = [n for n in sorted(archive.namelist()) if n.lower().endswith((".gml", ".xml"))]
            if not members:
                raise PrepError(f"{file} holds no CityGML")
            for member in members:
                stamp = archive.getinfo(member).date_time
                date = max(date, f"{stamp[0]:04d}-{stamp[1]:02d}-{stamp[2]:02d}")
                with archive.open(member) as stream:
                    for gid, polygons in iter_buildings(stream):
                        pts = [p for ring, _ in polygons for p in ring]
                        if max(p[0] for p in pts) < x0 or min(p[0] for p in pts) > x1 \
                                or max(p[1] for p in pts) < y0 or min(p[1] for p in pts) > y1:
                            continue
                        building = footprint_height(polygons)
                        if building:
                            found[gid] = building
    return [(gid, *found[gid]) for gid in sorted(found)], date


def zip_file(head: bytes) -> bool | None:
    """The service answers a file it does not have with a page."""
    return True if head[:4] == b"PK\x03\x04" else None


def iter_buildings(stream):
    """(gml id, polygons) of each building of type 10 and 20, as khe-makett reads them: each
    polygon its exterior ring of (x, y, z) and its interior rings."""
    building = f"{{{NS['bldg']}}}Building"
    member = f"{{{NS['core']}}}cityObjectMember"
    root = None
    for event, elem in ET.iterparse(stream, events=("start", "end")):
        if event == "start":
            root = elem if root is None else root
            continue
        if elem.tag == member:
            elem.clear()
            root.clear()
            continue
        if elem.tag != building:
            continue
        tyyp = next((a.findtext("gen:value", default="0", namespaces=NS) for a in elem.findall("gen:intAttribute", NS)
                     if a.attrib.get("name") == "tyyp"), "0")
        if tyyp in ("10", "20"):
            polygons = []
            for poly in elem.iter(f"{{{NS['gml']}}}Polygon"):
                exterior = [ring(pos) for pos in poly.findall("gml:exterior//gml:posList", NS)]
                if exterior and exterior[0]:
                    holes = [r for r in (ring(pos) for pos in poly.findall("gml:interior//gml:posList", NS)) if r]
                    polygons.append((exterior[0], holes))
            if polygons:
                yield elem.attrib.get(f"{{{NS['gml']}}}id", ""), polygons
        elem.clear()


def ring(pos) -> list:
    """A posList's points as (easting, northing, height): L-EST97 writes northing first."""
    v = [float(t) for t in (pos.text or "").split()]
    return list(zip(v[1::3], v[0::3], v[2::3])) if len(v) >= 12 else []


def footprint_height(polygons) -> tuple[Polygon, float] | None:
    roofs, weight, z_sum = [], 0.0, 0.0
    z0 = min(p[2] for ring, _ in polygons for p in ring)
    for ring, holes in polygons:
        # a roof: its outline seen from above has area (a wall's has almost none) and it stands
        # above the lowest point (a floor does not)
        nz = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2
        if abs(nz) < 0.2 * polygon_area_3d(ring) or min(p[2] for p in ring) < z0 + 1.0:
            continue
        flat = Polygon([(p[0], p[1]) for p in ring], [[(p[0], p[1]) for p in hole] for hole in holes])
        if not flat.is_valid:
            flat = flat.buffer(0)
        if flat.area < 0.05:
            continue
        roofs.append(flat)
        weight += flat.area
        z_sum += flat.area * sum(p[2] for p in ring) / len(ring)
    if not roofs:
        return None
    return unary_union(roofs).buffer(0), z_sum / weight - z0


def polygon_area_3d(ring) -> float:
    sx = sy = sz = 0.0
    for a, b in zip(ring, ring[1:] + ring[:1]):
        sx += a[1] * b[2] - a[2] * b[1]
        sy += a[2] * b[0] - a[0] * b[2]
        sz += a[0] * b[1] - a[1] * b[0]
    return math.sqrt(sx * sx + sy * sy + sz * sz) / 2


# ---------------------------------------------------------------- geometry

def to_crs(geoms: list, src_crs: str, dst_crs: str) -> list:
    """Geometries moved between coordinate systems in one call."""
    if not geoms:
        return []
    def move(xy):
        xs, ys = warp_points(src_crs, dst_crs, xy[:, 0].tolist(), xy[:, 1].tolist())
        return np.column_stack([xs, ys])
    return list(shapely.transform(np.array(geoms, dtype=object), move))


def sea(coast: list, outline) -> Polygon:
    """The sea inside the outline: the faces the coastline cuts the box into, each on the right of
    the coastline (OSM keeps the land on a way's left)."""
    pieces = [piece for ln in coast for piece in lines(ln.intersection(outline)) if piece.length > 1]
    if not pieces:
        return Polygon()
    faces = list(polygonize(unary_union([outline.boundary, *pieces])))
    votes = [0] * len(faces)
    for piece in pieces:
        half, d = piece.length / 2, min(1.0, piece.length / 4)
        a, b = piece.interpolate(half - d), piece.interpolate(half + d)
        norm = math.hypot(b.x - a.x, b.y - a.y) or 1.0
        rx, ry = (b.y - a.y) / norm, -(b.x - a.x) / norm  # the right of the way's direction
        mid = piece.interpolate(half)
        for side, vote in ((0.5, 1), (-0.5, -1)):
            point = Point(mid.x + side * rx, mid.y + side * ry)
            for i, face in enumerate(faces):
                if face.contains(point):
                    votes[i] += vote
    return unary_union([face for face, vote in zip(faces, votes) if vote > 0])


def streets(found: list, projected: list, m: prep.Map, outline, line_mm: float) -> tuple[object, dict]:
    """The streets, each class at its width on the ground and at least line_mm; the classes too
    narrow at the scale are left out. projected: the found lines in the map's metres."""
    k = 1000 / m.scale  # map mm per metre
    kept, dropped, by_width = [], [], {}
    for cls, width_m in STREETS.items():
        (kept if width_m * k >= STREET_KEEP_MM else dropped).append(cls)
    for (_, cls, _, _), line in zip(found, projected):
        if cls in kept:
            by_width.setdefault(max(STREETS[cls] * k, line_mm), []).append(line)
    drawn = [unary_union(ls).buffer(w / 2 * m.mm, cap_style="flat") for w, ls in sorted(by_width.items())]
    shape_ = unary_union(drawn).intersection(outline).simplify(0.05 * m.mm) if drawn else Polygon()
    return shape_, {"kept": kept, "dropped": dropped, "ways": len(found)}


def building_levels(blds: list, ground_z: np.ndarray, bounds, m: prep.Map, cell_m: float, exaggeration: float,
                    outline) -> list:
    """Buildings as nested levels: [(top_mm, footprint in metres)], each level every building
    whose roof reaches it, joined, opened and kept inside the one below.
    The ground under a footprint is the highest cell it touches or borders, since the relief's
    surface runs between cell centres. Where a level's roof would still stand on higher ground
    (a block joined across a slope), that bit of roof is left out: it would be under the ground."""
    if not blds:
        return []
    k = 1000 / m.scale
    transform = from_origin(bounds[0], bounds[3], cell_m, cell_m)
    labels = features.rasterize([(fp, i + 1) for i, (_, fp, _) in enumerate(blds)], out_shape=ground_z.shape,
                                all_touched=True, transform=transform, dtype="int32")
    ground = np.zeros(len(blds) + 1, dtype=np.int64)
    np.maximum.at(ground, labels.ravel(), ground_z.ravel().astype(np.int64))
    tops = []
    for i, (_, fp, height) in enumerate(blds):
        if ground[i + 1] == 0:  # under no cell: the cell at its middle
            c = fp.representative_point()
            r = min(max(int((bounds[3] - c.y) // cell_m), 0), ground_z.shape[0] - 1)
            col = min(max(int((c.x - bounds[0]) // cell_m), 0), ground_z.shape[1] - 1)
            ground[i + 1] = ground_z[r, col]
        roof = ground[i + 1] / 100 + max(height * k * exaggeration, ROOF_MIN_MM)
        tops.append(round(math.ceil(roof / BAND_MM - 1e-9) * BAND_MM, 2))
    order = sorted(set(tops))
    raw, acc = {}, Polygon()
    for top in reversed(order):  # every building whose roof reaches this level, from the top down
        acc = unary_union([acc, *[fp for (_, fp, _), t in zip(blds, tops) if t == top]])
        raw[top] = acc
    # mitred, so a block keeps its corners and the levels' walls meet where their buildings do
    mitre = {"join_style": "mitre", "mitre_limit": 2.0}
    join, block = JOIN_MM / 2 * m.mm, BLOCK_MIN_MM / 2 * m.mm
    levels, below = [], outline
    for top in order:
        level = raw[top].buffer(join, **mitre).buffer(-join, **mitre).buffer(-block, **mitre).buffer(block, **mitre)
        level = level.intersection(below)
        level = unary_union([p for p in parts(level) if p.area >= (BLOCK_MIN_MM * m.mm) ** 2])
        if level.is_empty:
            break
        levels.append([top, level])
        below = level
    # a roof's ledge narrower than two nozzle lines beside a higher roof goes down to the roof below
    ledge = prep.OPEN_MM * m.mm
    for i in range(len(levels) - 2, -1, -1):
        above = levels[i + 1][1]
        roof = levels[i][1].difference(above).buffer(-ledge, **mitre).buffer(ledge, **mitre)
        levels[i][1] = unary_union([above, roof]).intersection(levels[i][1])
    # from the top down, so each level is weighed against the level above as it will stay
    for i in range(len(levels) - 1, -1, -1):
        top, level = levels[i]
        high = ground_z > round((top - ROOF_MIN_MM) * 100)
        if high.any():
            cells = unary_union([shape(g) for g, v in features.shapes(high.astype("uint8"), mask=high, transform=transform)])
            above = levels[i + 1][1] if i + 1 < len(levels) else Polygon()
            levels[i][1] = level.difference(cells.difference(above))
    return [(top, level) for top, level in levels if not level.is_empty]


def roofs(levels: list) -> list:
    """Each level's roof, what no higher level covers: [(top_mm, roof)]."""
    return [(top, level.difference(levels[i + 1][1]) if i + 1 < len(levels) else level)
            for i, (top, level) in enumerate(levels)]


def snap(geometry):
    """Polygons on a SNAP_MM grid."""
    return unary_union(parts(shapely.set_precision(shapely.make_valid(geometry), SNAP_MM)))


def roof_problems(tops_roofs: list, ground_z: np.ndarray, bounds, cell_m: float) -> list[str]:
    """Each roof stands ROOF_MIN_MM above the ground under it, the ground as building_levels reads it."""
    problems = []
    for top, roof in tops_roofs:
        under = prep.mask(roof, bounds, ground_z.shape, cell_m)
        if under.any() and ground_z[under].max() / 100 > top - ROOF_MIN_MM + 0.005:
            problems.append(f"a roof at {top} mm stands on ground at {ground_z[under].max() / 100} mm")
    return problems


# ---------------------------------------------------------------- the map

def prepare(spec: dict, out: Path, preview_png: Path | None = None) -> dict:
    data = out / "data"
    data.mkdir(parents=True, exist_ok=True)
    src = prep.Sources(ws.BUILD / spec["cache"])
    area, layers = spec["area"], spec["layers"]
    lat, lon = area["centre"]
    size_km = area.get("size_km") or [2 * area["radius_km"]] * 2
    m = prep.Map(spec, (lon, lat, lon, lat))
    (cx,), (cy,) = warp_points("EPSG:4326", m.crs, [lon], [lat])
    hw, hh = size_km[0] * 500, size_km[1] * 500
    outline = box_shape(cx - hw, cy - hh, cx + hw, cy + hh)
    frame_w = spec["frame"]["width_mm"]
    if m.scale is None:
        m.fit_scale(2 * max(hw, hh), spec["size_mm"], frame_w)
    MM = m.mm
    frame = outline.buffer(frame_w * MM, join_style="mitre")
    g = spec["grid"]
    cell_mm, cell_m = g["cell_mm"], g["cell_mm"] * MM
    bounds = prep.grid_bounds(frame, m, cell_mm, g["pad_mm"])
    lonlat = prep.grid_lonlat(outline.bounds, m)

    pbf, osm = extract(src, spec, lonlat)
    estonia = osm["extract"] == "estonia"
    found = read_osm(pbf, lonlat, buildings=layers["buildings"] and not estonia)

    def project(items):
        return to_crs([item[2] for item in items], "EPSG:4326", m.crs)

    shapes = {"outline": outline, "land": outline, "frame": frame}
    sea_ = sea(project(found["coast"]), outline)
    line_mm = layers["border_mm"]
    water = unary_union([*[shapely.clip_by_rect(p.buffer(0), *outline.bounds) for p in project(found["water"])], sea_])
    if layers["water"]:
        shapes["water"] = unary_union([p for p in parts(water) if p.area >= (line_mm * MM) ** 2 * 4])
    if layers["rivers"]:
        drawn = unary_union(project(found["rivers"])).difference(water).intersection(outline)
        drawn = unary_union([ln for ln in lines(drawn) if ln.length >= 3 * line_mm * MM])
        shapes["rivers"] = drawn.buffer(line_mm / 2 * MM) if not drawn.is_empty else Polygon()
    street_report = {}
    if layers["streets"]:
        shapes["streets"], street_report = streets(found["streets"], project(found["streets"]), m, outline, line_mm)

    # the terrain: the land over sea level, the sea flat at the coast's floor
    if estonia:
        tiles, dem = dtm_tiles(src, bounds, m), "maaruum-dtm-5m"
    else:
        tiles, dem = prep.dem_tiles(src, "glo30", prep.grid_lonlat(bounds, m)), "glo30"
    h = prep.heights(tiles, bounds, m, cell_mm, spec["relief"]["smooth_cells"], nodata=True)
    land_cells = prep.mask(outline.difference(sea_), bounds, h.shape, cell_m)
    if not land_cells.any():
        raise PrepError("the area is all sea")
    hmin, hmax = float(h[land_cells].min()), float(h[land_cells].max())
    # true to scale, flattened to top_mm where the ground rises more
    per_m = min(1000 / m.scale, spec["relief"]["top_mm"] / (hmax - hmin)) if hmax > hmin else 0.0
    floor = g["base_mm"] + g["coast_mm"]
    z = np.where(land_cells, floor + (h - hmin) * per_m, floor)
    z = np.round(z * 100).astype(np.int32)

    levels, bands, problems, building_report, lod2_date = [], [], [], {}, ""
    if layers["buildings"]:
        if estonia:
            names = sorted({name for _, name, _, _ in found["municipalities"] if name})
            x0, y0, x1, y1 = prep.grid_lonlat(outline.bounds, m, ESTONIA)
            raw, lod2_date = lod2_buildings(src, names, (x0 - 50, y0 - 50, x1 + 50, y1 + 50))
            footprints = to_crs([fp for _, fp, _ in raw], ESTONIA, m.crs)
            blds = [(gid, fp, height) for (gid, _, height), fp in zip(raw, footprints)]
            building_report = {"source": "maaruum-lod2", "municipalities": names}
        else:
            blds = [(oid, fp, extra["height"]) for (oid, _, _, extra), fp in zip(found["buildings"], project(found["buildings"]))]
            building_report = {"source": "osm"}
        blds = [(gid, fp.intersection(outline), height) for gid, fp, height in blds if fp.intersects(outline)]
        blds = [(gid, fp.simplify(0.1 * MM), height) for gid, fp, height in blds if fp.area > 0]
        ground_z = maximum_filter(z, size=3)
        levels = building_levels(blds, ground_z, bounds, m, cell_m, layers["exaggeration"], outline)
        bands = roofs(levels)
        problems = roof_problems(bands, ground_z, bounds, cell_m)
        building_report.update({"buildings": len(blds), "levels": len(levels),
                                "top_mm": levels[-1][0] if levels else 0})
        if layers["streets"] and levels:
            shapes["streets"] = shapes["streets"].difference(levels[0][1].buffer(STREET_CLEAR_MM * MM))
    if "streets" in shapes:  # clipped at the edge, met at a sharp angle or cut by a building: no slivers
        shapes["streets"] = prep.open_layer(shapes["streets"], layers["border_mm"], MM)
    prep.settle_inlays(shapes, layers["border_mm"], MM)

    coarse = g["coarse"]
    prep.write_dat(data / "land.dat", z)
    prep.write_dat(data / "land-coarse.dat", z[::-1][::coarse, ::coarse][::-1])
    # snapped to a 0.01 mm grid: vertices closer than that, which differences leave, make OpenSCAD's
    # booleans over the whole map merge them and leave lumps
    mm_shapes = {k: snap(prep.in_mm(geom, bounds, m, cell_m)) for k, geom in shapes.items()}
    bands = [(top, roof) for top, roof in ((top, snap(prep.in_mm(r, bounds, m, cell_m))) for top, r in bands)
             if not roof.is_empty]
    ny, nx = z.shape
    keyholes = []
    if spec["keyholes"]:
        room = mm_shapes["outline"]
        keyholes = prep.place_keyholes(room, room.bounds[1] + spec["keyhole_top"] * (room.bounds[3] - room.bounds[1]))
    points = prep.control_points(spec, box_shape(*lonlat), m, bounds, cell_m)
    inlays = [k for k in prep.INLAYS if k in mm_shapes]
    credits = [OSM_CREDIT]
    if estonia:
        data_ = "5 m terrain model" + (f", LoD2 buildings {lod2_date[8:]}.{lod2_date[5:7]}.{lod2_date[:4]}" if lod2_date else "")
        credits.append(MAARUUM_CREDIT.format(data_))
    else:
        credits.append(prep.NOTICE["glo30"])
    lines_ = prep.back_lines(spec, credits, mm_shapes["outline"])
    prep.write_shapes(data, spec, m, bounds, nx, ny, points, keyholes, mm_shapes, inlays, bands, lines_)

    fx0, fy0, fx1, fy1 = mm_shapes["frame"].bounds
    record = {
        "spec": spec["id"], "area": area, "name": spec.get("title", spec["id"]), "scale": f"1:{m.scale}",
        "crs": m.crs, "dem": dem, "cell_mm": cell_mm, "cell_m": cell_m, "smooth_cells": spec["relief"]["smooth_cells"],
        "grid_bounds_m": list(bounds), "grid_cells": [nx, ny], "base_mm": g["base_mm"], "coast_mm": g["coast_mm"],
        "top_mm": spec["relief"]["top_mm"], "h_min_m": round(hmin, 1), "h_max_m": round(hmax, 1),
        "z_unit_mm": 0.01,
        "z_max_mm": round(float(z.max()) / 100, 2), "frame": spec["frame"], "border_mm": layers["border_mm"],
        "inlay_layers": inlays, "framed_size_mm": [round(fx1 - fx0, 1), round(fy1 - fy0, 1)],
        "base_pieces": len(parts(mm_shapes["outline"])),
        "sea_cm2": round(prep.in_mm(sea_, bounds, m, cell_m).area / 100, 1), "keyholes": keyholes,
        "tm_points": points, "back_lines": lines_, "roof_problems": problems,
        "report": {"osm": {**osm, "filters": OSM_FILTERS}, "streets": street_report, "buildings": building_report,
                   "terrain": {"exaggeration": round(per_m * m.scale / 1000, 3)}},
        "sources": src.record(),
    }
    (data / "prep.json").write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    if preview_png:
        masks = {"land": prep.mask(outline, bounds, h.shape, cell_m),
                 **{k: prep.mask(shapes[k], bounds, h.shape, cell_m) for k in ("frame", "outline", *inlays)}}
        if levels:
            masks["buildings"] = prep.mask(levels[0][1], bounds, h.shape, cell_m)
            tops = features.rasterize([(level, round(top * 100)) for top, level in levels], out_shape=h.shape,
                                      transform=from_origin(bounds[0], bounds[3], cell_m, cell_m), dtype="int32")
            z = np.where(tops > 0, tops, z)
        prep.preview(preview_png, z, masks, cell_mm, prep.layer_colours(spec))
    return record
