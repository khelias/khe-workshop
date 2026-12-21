#!/usr/bin/env python3
"""Prepare a relief map's height grid and shapes from its spec and open data (ADR-003, ADR-004).

Run by hand from the repo root through map.py, never in the check or CI:

  uv run --no-project --python 3.12 --with numpy==2.5.5 --with rasterio==1.5.2 \
    --with pyshp==3.2.0 --with shapely==2.2.0 --with scipy==1.18.1 --with pillow==13.0.0 \
    --with osmium==4.4.0 python -I parts/relief-map/map.py build <spec.json> --out <dir>

Downloads go to build/<spec cache>/; a cached file is used as it is, so the same downloads
give the same files byte for byte. Writes <out>/data/: land.dat, land-coarse.dat, shapes.scad
and prep.json. The country and admin1 tiers are here; the city tier is in city.py.
"""
from __future__ import annotations

import json
import math
import struct
import textwrap
import sys
import urllib.error
import urllib.request
import zipfile
import zlib
from pathlib import Path

import numpy as np
import rasterio
import shapefile
import shapely
from rasterio.features import rasterize
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform as warp_points, transform_geom
from scipy.ndimage import gaussian_filter
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Point, Polygon, box as box_shape, mapping, shape
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import workshop as ws  # noqa: E402  the standard library only, so it loads under uv too

NE = "https://naciscdn.org/naturalearth/10m/{0}/{1}.zip"
NE_LAYERS = {
    "countries": ("cultural", "ne_10m_admin_0_countries"),
    "provinces": ("cultural", "ne_10m_admin_1_states_provinces"),
    "lakes": ("physical", "ne_10m_lakes"),
    "lakes_europe": ("physical", "ne_10m_lakes_europe"),
    "rivers": ("physical", "ne_10m_rivers_lake_centerlines"),
    "rivers_europe": ("physical", "ne_10m_rivers_europe"),
}
DEM = {  # one-degree tiles from the AWS open data registry; a tile missing there is open sea
    "glo90": ("https://copernicus-dem-90m.s3.amazonaws.com/{0}/{0}.tif", "Copernicus_DSM_COG_30_{1}_00_{2}_00_DEM"),
    "glo30": ("https://copernicus-dem-30m.s3.amazonaws.com/{0}/{0}.tif", "Copernicus_DSM_COG_10_{1}_00_{2}_00_DEM"),
}
NOTICE = {  # articles 6b and 6c of the Copernicus DEM licence, which a model made from it carries (ADR-003)
    dem: f"produced using Copernicus WorldDEM-{dem[3:]} © DLR e.V. 2010-2014 and © Airbus Defence and Space "
         "GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The "
         "organisations in charge of the Copernicus programme by law or by delegation do not incur any "
         f"liability for any use of the Copernicus WorldDEM-{dem[3:]}"
    for dem in DEM
}
METHOD = "github.com/khelias/khe-workshop, parts/relief-map"  # where the method of a map's data is offered
BACK_CHAR_MM = 2.0  # a character's mean advance at the library's back_cap
GLO30_BELOW_M = 250  # a grid cell under this much ground takes GLO-30 instead of GLO-90 (ADR-003)
KEYHOLE_BOX_MM = (16.0, 28.0)  # room a keyhole slot needs, with its head at the bottom
KEYHOLE_HEAD_MM = 6.0  # the head's centre above the room's lower edge
NEIGHBOUR_REACH_MM = 100  # pinned neighbours are clipped this far round the land, as Poland's first build did
INLAYS = ("borders", "streets", "rivers", "water")  # flush layers prep draws, the first winning where two meet
# what a cut leaves is opened at this radius: strips under 0.72 mm go, lines drawn at 0.8 mm and
# simplified by 0.02 stay, and the result, simplified by 0.01, passes the thin probe's 0.7 mm
OPEN_MM = 0.36


class PrepError(SystemExit):
    pass


# ---------------------------------------------------------------- downloads

def request(url: str) -> urllib.request.Request:
    return urllib.request.Request(url, headers={"User-Agent": "khe-workshop relief-map prep"})


def download(url: str, path: Path, accept=None) -> bool:
    """Fetch url to path unless path is there; False when the server has no such file, which is
    remembered beside it, so an open-sea tile is asked for once. accept(head) judges a server that
    answers a missing file with a page: True keeps it, False marks it missing, None stops."""
    missing = path.with_name(path.name + ".missing")
    if path.exists():
        return True
    if missing.exists():
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")
    try:
        with urllib.request.urlopen(request(url), timeout=600) as response, partial.open("wb") as out:
            while chunk := response.read(1 << 20):
                out.write(chunk)
    except urllib.error.HTTPError as error:
        partial.unlink(missing_ok=True)
        if error.code in (403, 404):
            missing.touch()
            return False
        raise
    if accept:
        with partial.open("rb") as f:
            head = f.read(400)
        verdict = accept(head)
        if verdict is not True:
            partial.unlink()
            if verdict is None:
                raise PrepError(f"{path.name}: the server answered {head[:200]!r}")
            missing.touch()
            return False
    partial.replace(path)
    return True


class Sources:
    """The downloads a map read, in the order read, for prep.json."""

    def __init__(self, cache: Path):
        self.cache = cache
        self.used: dict[str, tuple[Path, str]] = {}

    def get(self, key: str, name: str, url: str, accept=None) -> Path | None:
        path = self.cache / name
        if not download(url, path, accept):
            return None
        self.used[key] = (path, url)
        return path

    def shapes(self, layer: str, keep=None, bbox=None):
        """A Natural Earth layer's records and geometries, only those keep() takes and whose box meets bbox."""
        kind, stem = NE_LAYERS[layer]
        path = self.get(layer, f"{stem}.zip", NE.format(kind, stem))
        if path is None:
            raise PrepError(f"Natural Earth has no {stem}")
        return read_zip_shapes(path, stem, keep, bbox)

    def record(self) -> dict:
        return {key: {"file": path.name, "url": url, "bytes": path.stat().st_size, "sha256": ws.sha256(path)}
                for key, (path, url) in self.used.items()}


def read_zip_shapes(path: Path, stem: str, keep=None, bbox=None):
    """The records and geometries of one shapefile inside a zip, as (dict, shapely geometry), in file
    order; keep(record) and bbox (lon0, lat0, lon1, lat1) skip the rest before a geometry is built."""
    with zipfile.ZipFile(path) as archive:
        members = {Path(name).suffix.lower(): name for name in archive.namelist() if Path(name).stem == stem}
        reader = shapefile.Reader(shp=archive.open(members[".shp"]), dbf=archive.open(members[".dbf"]),
                                  shx=archive.open(members[".shx"]), encoding="utf-8")
        names = [field[0] for field in reader.fields[1:]]
        found = []
        for item in reader.iterShapeRecords():
            shp, rec = item.shape, dict(zip(names, item.record))
            if shp.shapeType == 0 or (keep and not keep(rec)):
                continue
            if bbox and (shp.bbox[0] > bbox[2] or shp.bbox[2] < bbox[0] or shp.bbox[1] > bbox[3] or shp.bbox[3] < bbox[1]):
                continue
            found.append((rec, shape(shp.__geo_interface__)))
        return found


# ---------------------------------------------------------------- geometry

def parts(geometry) -> list[Polygon]:
    if geometry.is_empty:
        return []
    if isinstance(geometry, Polygon):
        return [geometry]
    return [g for g in getattr(geometry, "geoms", []) if isinstance(g, Polygon)]


def lines(geometry) -> list[LineString]:
    if geometry.is_empty:
        return []
    if isinstance(geometry, LineString):
        return [geometry]
    return [g for item in getattr(geometry, "geoms", []) for g in lines(item)]


class Map:
    """A spec's projection and scale, and the conversions to map millimetres."""

    def __init__(self, spec: dict, lonlat_bounds: tuple[float, float, float, float]):
        """A transverse Mercator on GRS80, centred on the area unless the spec sets it; a spec's crs
        names the same projection for PROJ (Poland's EPSG:2180), the parameters drive OpenSCAD's check."""
        proj = spec["projection"]
        centre = {"lon0": round((lonlat_bounds[0] + lonlat_bounds[2]) / 2, 2),
                  "lat0": round((lonlat_bounds[1] + lonlat_bounds[3]) / 2, 2), "k0": 1.0, "x0": 0.0, "y0": 0.0}
        self.tm = {k: float(proj.get(k, d)) for k, d in centre.items()}
        t = self.tm
        self.crs = proj.get("crs") or (f"+proj=tmerc +lat_0={t['lat0']} +lon_0={t['lon0']} +k={t['k0']} "
                                       f"+x_0={t['x0']} +y_0={t['y0']} +ellps=GRS80 +units=m +no_defs")
        self.scale = spec.get("scale")

    @property
    def mm(self) -> float:
        """Projected metres per map millimetre."""
        return self.scale / 1000

    def project(self, geometry):
        return shape(transform_geom("EPSG:4326", self.crs, mapping(geometry))).buffer(0)

    def project_line(self, geometry):
        return shape(transform_geom("EPSG:4326", self.crs, mapping(geometry)))

    def fit_scale(self, extent_m: float, size_mm: float, margin_mm: float) -> None:
        """The smallest round scale (two significant digits) at which extent_m and its margins fit size_mm."""
        raw = extent_m * 1000 / (size_mm - 2 * margin_mm)
        step = 10 ** max(0, math.floor(math.log10(raw)) - 1)
        self.scale = int(math.ceil(raw / step) * step)


def keep_pieces(geometry, rule: str, min_m2: float):
    pieces = sorted(parts(geometry), key=lambda p: p.area, reverse=True)
    if not pieces:
        raise PrepError("the area has no land")
    if rule == "largest":
        return pieces[0]
    return unary_union([p for p in pieces if p.area >= min_m2] or pieces[:1])


def build_vectors(spec: dict, src: Sources) -> tuple[Map, dict]:
    area = spec["area"]
    pins = spec.get("pins", {})
    countries = src.shapes("countries")
    provinces = None
    if area["kind"] == "admin1" or spec["layers"]["borders"] == "admin1":
        provinces = src.shapes("provinces", keep=lambda rec: rec.get("adm0_a3") == area["adm0_a3"])

    own = [(rec, g) for rec, g in countries if rec.get("ADM0_A3") == area["adm0_a3"]]
    if not own:
        raise PrepError(f"Natural Earth has no country with ADM0_A3 {area['adm0_a3']}")
    if area["kind"] == "country":
        raw = unary_union([g for _, g in own])
        name = own[0][0]["ADMIN"]
    else:
        match = [(rec, g) for rec, g in provinces if rec.get("name") == area["name"]]
        if not match:
            names = sorted(rec.get("name") for rec, _ in provinces)
            raise PrepError(f"no admin-1 region {area['name']!r} in {area['adm0_a3']}; there are: {', '.join(names)}")
        raw = unary_union([g for _, g in match])
        name = area["name"]
    m = Map(spec, raw.bounds)
    projected = m.project(raw)
    frame_w, grow = spec["frame"]["width_mm"], spec["frame"]["grow_mm"]
    if m.scale is None:
        x0, y0, x1, y1 = projected.bounds
        m.fit_scale(max(x1 - x0, y1 - y0), spec["size_mm"], frame_w + grow)
    MM = m.mm

    land = keep_pieces(projected, spec["land"], spec["min_piece_mm2"] * MM * MM)
    if spec["land"] == "largest":
        land = Polygon(land.exterior).simplify(0.05 * MM)
    else:
        land = unary_union([Polygon(p.exterior).simplify(0.05 * MM) for p in parts(land)])

    # the land the ledge must keep off: the other countries, and for a region the rest of its own
    if pins.get("neighbours"):
        reach = land.buffer(NEIGHBOUR_REACH_MM * MM)
        neighbours = unary_union([m.project(unary_union([g for rec, g in countries if rec.get("ADMIN") == n]))
                                  for n in pins["neighbours"]]).intersection(reach)
    else:
        reach = land.buffer((grow + 0.1) * MM)
        lon0, lat0, lon1, lat1 = raw.bounds
        near = [g for rec, g in countries if rec.get("ADM0_A3") != area["adm0_a3"]
                and not (g.bounds[0] > lon1 + 1 or g.bounds[2] < lon0 - 1 or g.bounds[1] > lat1 + 1 or g.bounds[3] < lat0 - 1)]
        if area["kind"] == "admin1":
            near.append(unary_union([g for _, g in own]).difference(raw))
        neighbours = unary_union([m.project(g) for g in near]).intersection(reach) if near else Polygon()
    neighbours = neighbours.difference(land)

    kind = spec["frame"]["kind"]
    if kind == "outline":
        ledge = land.buffer(grow * MM).difference(neighbours)
        joined = unary_union([land, ledge])
        if spec["land"] == "largest":
            outline = max(parts(joined), key=lambda p: p.area)
        else:
            join = spec["frame"]["join_mm"] * MM / 2
            joined = joined.buffer(join).buffer(-join) if join else joined
            pieces = parts(joined)
            if len(pieces) > 1:
                raise PrepError(f"the land stays in {len(pieces)} pieces after joining gaps of "
                                f"{spec['frame']['join_mm']} mm: use rect")
            outline = pieces[0]
        outline = Polygon(outline.exterior).simplify(0.05 * MM)
        if not outline.buffer(0.1 * MM).contains(land):
            raise PrepError("some land lies outside the outline")
        frame = outline.buffer(frame_w * MM).simplify(0.05 * MM)
    else:
        x0, y0, x1, y1 = land.bounds
        g = grow * MM
        outline = box_shape(x0 - g, y0 - g, x1 + g, y1 + g)
        frame = outline.buffer(frame_w * MM, join_style="mitre")

    shapes = {"land": land, "outline": outline, "frame": frame}
    border_mm = spec["layers"]["border_mm"]
    inset = land.buffer(-(border_mm / 2 + 0.2) * MM)
    regions = []
    if spec["layers"]["borders"] == "admin1":
        regions = [m.project(g) for rec, g in provinces]
        borders = unary_union([p.boundary for p in regions]).intersection(inset)
        shapes["borders"] = borders.buffer(border_mm / 2 * MM).simplify(0.02 * MM)
    elif spec["layers"]["borders"] == "admin2":
        raise PrepError("admin2 borders: no country is wired yet whose geoBoundaries record is CC BY or ODbL (ADR-003)")
    shapely.prepare(raw)
    if spec["layers"]["water"]:
        lakes = [m.project(g) for layer in ("lakes", "lakes_europe")
                 for rec, g in src.shapes(layer, bbox=raw.bounds) if raw.intersects(g)]
        water = unary_union(lakes).intersection(land.buffer(-0.4 * MM)) if lakes else Polygon()
        water = unary_union([p for p in parts(water) if p.area >= (border_mm * MM) ** 2 * 4])
        shapes["water"] = water.simplify(0.02 * MM)
    if spec["layers"]["rivers"]:
        rivers = [m.project_line(g) for layer in ("rivers", "rivers_europe")
                  for rec, g in src.shapes(layer, bbox=raw.bounds) if raw.intersects(g)]
        river_lines = unary_union(rivers).intersection(inset) if rivers else LineString()
        drawn = unary_union([ln for ln in lines(river_lines) if ln.length >= 3 * border_mm * MM])
        shapes["rivers"] = drawn.buffer(border_mm / 2 * MM).simplify(0.02 * MM) if not drawn.is_empty else Polygon()
    settle_inlays(shapes, border_mm, MM)
    return m, {"shapes": shapes, "raw": raw, "name": name, "regions": len(regions)}


def settle_inlays(shapes: dict, border_mm: float, mm: float) -> None:
    """One inlay layer wins where two meet, in INLAYS' order (a bridge's street over the river); the
    marks win over all in OpenSCAD. A layer another one cut is opened, so the cut leaves no strip or
    speck too thin to print."""
    order = [k for k in INLAYS if k in shapes]
    for i, key in enumerate(order):
        whole = shapes[key]
        for above in order[:i]:
            shapes[key] = shapes[key].difference(shapes[above].buffer(0.2 * mm))
        if whole.area - shapes[key].area > 1e-6 * mm * mm:
            shapes[key] = open_layer(shapes[key], border_mm, mm)


def open_layer(geometry, border_mm: float, mm: float):
    """A layer with no strip under 0.72 mm (OPEN_MM) and no speck under four border widths squared."""
    opened = geometry.buffer(-OPEN_MM * mm).buffer(OPEN_MM * mm)
    kept = [p for p in parts(opened) if p.area >= (border_mm * mm) ** 2 * 4]
    return unary_union(kept).simplify(0.01 * mm) if kept else Polygon()


# ---------------------------------------------------------------- grid and heights

def grid_bounds(frame, m: Map, cell_mm: float, pad_mm: float) -> tuple[float, float, float, float]:
    """The grid on whole cells of the projection, round the frame with pad_mm to spare."""
    cell_m = cell_mm * m.mm
    x0, y0, x1, y1 = frame.bounds
    pad = pad_mm * m.mm
    return (float(np.floor((x0 - pad) / cell_m) * cell_m), float(np.floor((y0 - pad) / cell_m) * cell_m),
            float(np.ceil((x1 + pad) / cell_m) * cell_m), float(np.ceil((y1 + pad) / cell_m) * cell_m))


def dem_tiles(src: Sources, dem: str, lonlat) -> list[Path]:
    url, stem = DEM[dem]
    lon0, lat0, lon1, lat1 = lonlat
    tiles = []
    for lat in range(math.floor(lat0), math.floor(lat1) + 1):
        for lon in range(math.floor(lon0), math.floor(lon1) + 1):
            ns = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}"
            ew = f"{'E' if lon >= 0 else 'W'}{abs(lon):03d}"
            name = stem.format(None, ns, ew)
            path = src.get(f"dem/{name}", f"{name}.tif", url.format(name))
            if path is not None:
                tiles.append(path)
    if not tiles:
        raise PrepError("no elevation tile covers the area")
    return tiles


def heights(tiles: list[Path], bounds, m: Map, cell_mm: float, smooth: float, nodata: bool = False) -> np.ndarray:
    """The ground in metres on the grid. With nodata, the tiles' no-data cells (the sea off a
    terrain model's sheet) stay out of the averages and read 0; without, as Poland was built."""
    cell_m = cell_mm * m.mm
    x0, y0, x1, y1 = bounds
    nx, ny = round((x1 - x0) / cell_m), round((y1 - y0) / cell_m)
    sources = [rasterio.open(p) for p in tiles]
    try:
        if nodata:
            value = sources[0].nodata
            mosaic, transform = merge(sources, nodata=value)
            out = np.full((ny, nx), np.nan, dtype=np.float32)
            reproject(mosaic[0], out, src_transform=transform, src_crs=sources[0].crs, src_nodata=value,
                      dst_transform=from_origin(x0, y1, cell_m, cell_m), dst_crs=m.crs, dst_nodata=np.nan,
                      resampling=Resampling.average)
            out = np.nan_to_num(out, nan=0.0)
        else:
            mosaic, transform = merge(sources)
            out = np.zeros((ny, nx), dtype=np.float32)
            reproject(mosaic[0], out, src_transform=transform, src_crs=sources[0].crs,
                      dst_transform=from_origin(x0, y1, cell_m, cell_m), dst_crs=m.crs, resampling=Resampling.average)
    finally:
        for s in sources:
            s.close()
    return gaussian_filter(np.clip(out, 0.0, None), smooth).astype(np.float32)


def mask(geometry, bounds, shape_rc, cell_m: float) -> np.ndarray:
    polys = parts(geometry)
    if not polys:
        return np.zeros(shape_rc, dtype=bool)
    return rasterize([(mapping(p), 1) for p in polys], out_shape=shape_rc,
                     transform=from_origin(bounds[0], bounds[3], cell_m, cell_m), dtype="uint8").astype(bool)


def write_dat(path: Path, block: np.ndarray) -> None:
    # OpenSCAD's surface() puts the first row at y = 0, so the southern row goes first
    lines_ = [" ".join(str(v) for v in row) for row in block[::-1]]
    path.write_text("\n".join(lines_) + "\n", encoding="ascii")


def origin(bounds, cell_m: float) -> tuple[float, float]:
    """The south-west cell centre, the map's (0, 0), in projected metres."""
    return bounds[0] + cell_m / 2, bounds[1] + cell_m / 2


def in_mm(geometry, bounds, m: Map, cell_m: float):
    k = 1 / m.mm
    ox, oy = origin(bounds, cell_m)
    return affine_transform(geometry, [k, 0, 0, k, -ox * k, -oy * k])


def scad_polygon(name: str, geometry) -> str:
    """A shape as OpenSCAD points and paths, holes as further paths (polygon() treats them even-odd)."""
    points, paths = [], []
    for poly in parts(geometry):
        for ring in [poly.exterior, *poly.interiors]:
            coords = [(round(x, 3), round(y, 3)) for x, y in list(ring.coords)[:-1]]
            paths.append(list(range(len(points), len(points) + len(coords))))
            points.extend(coords)
    pts = ",".join(f"[{x},{y}]" for x, y in points)
    pths = ",".join("[" + ",".join(str(i) for i in p) + "]" for p in paths)
    return f"{name}_points = [{pts}];\n{name}_paths = [{pths}];\n"


def scad_layers(names: list[str]) -> str:
    """layer2d(name): each inlay layer's polygon, for the library."""
    body = "".join(f'    {"else " if i else ""}if (name == "{n}") polygon({n}_points, {n}_paths);\n'
                   for i, n in enumerate(names))
    return "module layer2d(name) {\n" + body + "}\n"


def scad_bands(bands: list[tuple[float, str]]) -> str:
    """building_bands: [top_mm, index] per band of roofs, and building_band2d(i) their footprints."""
    rows = ",".join(f"[{top},{i}]" for i, (top, _) in enumerate(bands))
    body = "".join(f'    {"else " if i else ""}if (i == {i}) polygon(band{i}_points, band{i}_paths);\n'
                   for i in range(len(bands)))
    return f"building_bands = [{rows}];\nmodule building_band2d(i) {{\n{body}}}\n"


def back_lines(spec: dict, credits: list[str], outline_mm) -> list[str]:
    """The text debossed into the back when the spec asks: the sources' credits and the method
    (ODbL 4.6), wrapped to lines as wide as the back holds (the library asserts they fit)."""
    if not spec["layers"]["back_text"]:
        return []
    x0, _, x1, _ = outline_mm.bounds
    chars = max(20, int((x1 - x0 - 14) / BACK_CHAR_MM))
    out = []
    for credit in [*credits, f"Made with {METHOD}"]:
        out.extend(textwrap.wrap(credit, chars))
    return out


def write_shapes(data: Path, spec: dict, m: Map, bounds, nx: int, ny: int, points, keyholes, mm_shapes: dict,
                 inlays: list[str], bands: list[tuple[float, object]], lines_: list[str]) -> None:
    """data/shapes.scad: the grid's numbers, the projection, the polygons, the building bands and the back text."""
    g, frame = spec["grid"], spec["frame"]
    cell_mm = g["cell_mm"]
    ox, oy = origin(bounds, cell_mm * m.mm)
    tm = m.tm
    (data / "shapes.scad").write_text(
        "// Generated by parts/relief-map/prep.py; do not edit. Map millimetres, the south-west cell centre at [0, 0].\n"
        f"cell_mm = {cell_mm};\ncoarse = {g['coarse']};\nbase_mm = {g['base_mm']};\ncoast_mm = {g['coast_mm']};\n"
        f"border_mm = {spec['layers']['border_mm']};\ngrid_cells = [{nx}, {ny}];\nmap_scale = {m.scale};\n"
        f"origin_m = [{ox}, {oy}];\n"
        f"tm = [{tm['lat0']}, {tm['lon0']}, {tm['k0']}, {tm['x0']}, {tm['y0']}];\n"
        f"tm_points = {json.dumps(points)};\nkeyholes = {json.dumps(keyholes)};\n"
        f"frame_kind = \"{frame['kind']}\";\nframe_w = {frame['width_mm']};\nframe_h = {frame['height_mm']};\n"
        f"back_lines = {json.dumps(lines_, ensure_ascii=False)};\n"
        + "".join(scad_polygon(k, mm_shapes[k]) for k in ("outline", "land", *inlays))
        + scad_layers(inlays) + "".join(scad_polygon(f"band{i}", shape_) for i, (_, shape_) in enumerate(bands))
        + scad_bands(bands),
        encoding="utf-8")


def place_keyholes(room_mm, top_mm: float) -> list[list[float]]:
    """Two keyholes at one height, as high as the room allows below top_mm, near a quarter in from each side."""
    inner = room_mm.buffer(-3.0)
    shapely.prepare(inner)
    w, h = KEYHOLE_BOX_MM
    x0, y0, x1, y1 = room_mm.bounds
    targets = [x0 + 0.3 * (x1 - x0), x0 + 0.7 * (x1 - x0)]
    for y in np.arange(top_mm - h, y0, -0.5):
        found = []
        for target in targets:
            candidates = sorted(np.arange(target - 40, target + 40.5, 0.5), key=lambda v: abs(v - target))
            x = next((x for x in candidates if inner.contains(box_shape(x - w / 2, y, x + w / 2, y + h))), None)
            if x is None:
                break
            found.append(x)
        if len(found) == 2:
            return [[round(float(x), 3), round(float(y + KEYHOLE_HEAD_MM), 3)] for x in found]
    raise PrepError("no room for the keyholes")


def control_points(spec: dict, raw, m: Map, bounds, cell_m: float) -> list[list[float]]:
    if spec.get("pins", {}).get("control_points"):
        latlons = spec["pins"]["control_points"]
    else:  # the centre and four points halfway to the corners of the area's box
        lon0, lat0, lon1, lat1 = raw.bounds
        cx, cy = (lon0 + lon1) / 2, (lat0 + lat1) / 2
        latlons = [[cy, cx]] + [[cy + dy * (lat1 - lat0) / 4, cx + dx * (lon1 - lon0) / 4]
                                for dx in (-1, 1) for dy in (-1, 1)]
    out = []
    for lat, lon in latlons:
        x, y = warp_points("EPSG:4326", m.crs, [lon], [lat])
        p = in_mm(Point(x[0], y[0]), bounds, m, cell_m)
        out.append([lat, lon, round(p.x, 3), round(p.y, 3)])
    return out


# ---------------------------------------------------------------- preview

def png(path: Path, rgb: np.ndarray) -> None:
    height, width, _ = rgb.shape
    raw = b"".join(b"\0" + rgb[r].astype(np.uint8).tobytes() for r in range(height))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def preview(path: Path, z: np.ndarray, masks: dict, cell_mm: float, colours: dict) -> None:
    zz = z / 100.0
    gy, gx = np.gradient(zz, cell_mm)
    shade = np.clip(0.8 + 0.5 * (-gx + gy) / np.sqrt(1 + gx ** 2 + gy ** 2), 0.45, 1.2)
    rgb = np.full(zz.shape + (3,), 60.0)
    for key in ("frame", "outline", "land", "water", "rivers", "streets", "borders", "buildings"):
        if key not in masks:
            continue
        colour = np.array(colours[key], dtype=float)
        if key in ("land", "buildings"):
            rgb[masks[key]] = colour * shade[masks[key], None]
        else:
            rgb[masks[key]] = colour
    png(path, np.clip(rgb, 0, 255))


def hex_rgb(value: str) -> list[int]:
    return [int(value[i:i + 2], 16) for i in (1, 3, 5)]


def layer_colours(spec: dict) -> dict:
    slot = {layer: p["slot"] for p in spec["parts"] for layer in p["layers"]}
    colour = {layer: hex_rgb(spec["colours"][str(s)]) for layer, s in slot.items()}
    base = colour["base"]
    return {"frame": [int(c * 0.85) for c in base], "outline": base, **colour}


# ---------------------------------------------------------------- the map

def grid_lonlat(bounds, m: Map, crs: str = "EPSG:4326") -> tuple[float, float, float, float]:
    """The grid's box in longitude and latitude, or in crs, from its edges' points."""
    x0, y0, x1, y1 = bounds
    xs = [x0 + (x1 - x0) * i / 8 for i in range(9)]
    ys = [y0 + (y1 - y0) * i / 8 for i in range(9)]
    edge_x = xs + xs + [x0] * 9 + [x1] * 9
    edge_y = [y0] * 9 + [y1] * 9 + ys + ys
    lons, lats = warp_points(m.crs, crs, edge_x, edge_y)
    return min(lons), min(lats), max(lons), max(lats)


def prepare(spec: dict, out: Path, preview_png: Path | None = None) -> dict:
    """Write out/data/ for a spec; return prep.json's record. A city is city.py's."""
    if spec["area"]["kind"] == "city":
        try:
            import city
        except ModuleNotFoundError as error:
            if error.name != "city":
                raise
            raise PrepError("the city tier is not in this version of the generator") from None
        return city.prepare(spec, out, preview_png)
    data = out / "data"
    data.mkdir(parents=True, exist_ok=True)
    src = Sources(ws.BUILD / spec["cache"])
    m, v = build_vectors(spec, src)
    g = spec["grid"]
    cell_mm, cell_m = g["cell_mm"], g["cell_mm"] * m.mm
    shapes = v["shapes"]
    bounds = grid_bounds(shapes["frame"], m, cell_mm, g["pad_mm"])

    dem = "glo30" if cell_m < GLO30_BELOW_M else "glo90"
    # the tiles under the grid, or the ones the spec pins (Poland's, so its data stays as printed)
    tiles = dem_tiles(src, dem, spec.get("pins", {}).get("dem_bounds") or grid_lonlat(bounds, m))
    h = heights(tiles, bounds, m, cell_mm, spec["relief"]["smooth_cells"])
    land = mask(shapes["land"], bounds, h.shape, cell_m)
    hmax = float(h[land].max())
    if hmax <= 0:  # land all at sea level: flat, not a division by zero
        curve = np.zeros_like(h)
    else:
        curve = np.sqrt(h / hmax) if spec["relief"]["curve"] == "sqrt" else h / hmax
    floor = g["base_mm"] + g["coast_mm"]
    z = np.where(land, floor + curve * spec["relief"]["top_mm"], floor)
    z = np.round(z * 100).astype(np.int32)  # hundredths of a millimetre
    coarse = g["coarse"]
    write_dat(data / "land.dat", z)
    write_dat(data / "land-coarse.dat", z[::-1][::coarse, ::coarse][::-1])

    mm_shapes = {k: in_mm(geom, bounds, m, cell_m) for k, geom in shapes.items()}
    ny, nx = z.shape
    keyholes = []
    if spec["keyholes"]:
        room = mm_shapes["land"] if spec["frame"]["kind"] == "outline" else mm_shapes["outline"]
        top = room.bounds[1] + spec["keyhole_top"] * (room.bounds[3] - room.bounds[1])
        keyholes = place_keyholes(room, top)
    points = control_points(spec, v["raw"], m, bounds, cell_m)
    inlays = [k for k in INLAYS if k in mm_shapes]
    credits = [NOTICE[dem], "Natural Earth"]
    lines_ = back_lines(spec, credits, mm_shapes["outline"])
    write_shapes(data, spec, m, bounds, nx, ny, points, keyholes, mm_shapes, inlays, [], lines_)

    metres = h[land]
    fx0, fy0, fx1, fy1 = mm_shapes["frame"].bounds
    record = {
        "spec": spec["id"], "area": spec["area"], "name": v["name"], "scale": f"1:{m.scale}", "crs": m.crs,
        "dem": dem, "cell_mm": cell_mm, "cell_m": cell_m, "smooth_cells": spec["relief"]["smooth_cells"],
        "grid_bounds_m": list(bounds), "grid_cells": [nx, ny],
        "base_mm": g["base_mm"], "coast_mm": g["coast_mm"], "top_mm": spec["relief"]["top_mm"],
        "curve": spec["relief"]["curve"], "h_max_m": round(hmax, 1), "z_unit_mm": 0.01,
        "z_max_mm": round(float(z.max()) / 100, 2),
        "land_height_m": {f"p{q}": round(float(np.percentile(metres, q)), 1) for q in (25, 50, 75, 90, 99, 100)},
        "frame": spec["frame"], "border_mm": spec["layers"]["border_mm"], "inlay_layers": inlays,
        "framed_size_mm": [round(fx1 - fx0, 1), round(fy1 - fy0, 1)],
        "land_pieces": len(parts(mm_shapes["land"])), "base_pieces": len(parts(mm_shapes["outline"])),
        "regions": v["regions"], "land_area_cm2": round(mm_shapes["land"].area / 100, 1),
        "keyholes": keyholes, "tm_points": points, "back_lines": lines_, "sources": src.record(),
    }
    (data / "prep.json").write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    if preview_png:
        masks = {"land": land, **{k: mask(shapes[k], bounds, h.shape, cell_m) for k in ("frame", "outline", *inlays)}}
        preview(preview_png, z, masks, cell_mm, layer_colours(spec))
    return record
