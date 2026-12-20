#!/usr/bin/env python3
"""Prepare the Poland relief map's height grid and shapes from open data (ADR-003).

Run by hand from the repo root, never in the check or CI:

  uv run --no-project --python 3.12 --with numpy==2.5.5 --with rasterio==1.5.2 \
    --with pyshp==3.2.0 --with shapely==2.2.0 --with scipy==1.18.1 \
    python -I parts/poland-relief/data/prep.py [--download] [--preview PNG]

--download fetches the sources into build/poland-relief/; without it the cached
files are used and only missing ones are fetched. The outputs beside this script
are rewritten, and the same downloads give the same files byte for byte.
"""
from __future__ import annotations

import argparse
import json
import struct
import sys
import urllib.request
import zipfile
import zlib
from pathlib import Path

import numpy as np
import rasterio
import shapefile
from rasterio.features import rasterize
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform as warp_points, transform_geom
from scipy.ndimage import gaussian_filter
import shapely
from shapely.geometry import Point, Polygon, mapping, shape
from shapely.geometry import box as box_shape
from shapely.affinity import affine_transform
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / "scripts"))
import workshop as ws  # noqa: E402  the standard library only, so it loads under uv too

CACHE = ws.BUILD / "poland-relief"

DEM_URL = "https://copernicus-dem-90m.s3.amazonaws.com/{0}/{0}.tif"
DEM_TILES = [f"Copernicus_DSM_COG_30_N{lat:02d}_00_E{lon:03d}_00_DEM" for lat in range(49, 55) for lon in range(14, 25)]
SOURCES = {
    "countries": ("ne_10m_admin_0_countries.zip",
                  "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries.zip"),
    "provinces": ("ne_10m_admin_1_states_provinces.zip",
                  "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_1_states_provinces.zip"),
    **{f"dem/{t}": (f"{t}.tif", DEM_URL.format(t)) for t in DEM_TILES},
}

CRS = "EPSG:2180"  # PUWG 1992, Poland's transverse Mercator grid
SCALE = 2_900_000  # 1 mm on the map is 2.9 km
MM = SCALE / 1000  # metres per map millimetre
CELL_MM = 0.5
CELL_M = CELL_MM * MM
SMOOTH_CELLS = 1.2  # the surface model's speckle (forests, towns) smoothed away at this sigma
BASE_MM = 3.0  # the ledge's top; the land stands on it
COAST_MM = 0.6  # the step from the ledge to the lowest land
TOP_MM = 12.0  # the highest land above the land floor; heights follow a square root, so lowland hills read
GROW_MM = 0.4  # one line round the coast, over water only, so spits as thin as Hel stand on a printable base
FRAME_MM = 5.0  # the frame round the outline, a brim that stays on
BORDER_MM = 0.8  # the voivodeship borders' width
COARSE = 2  # the exports' grid is every second cell, so an export stays within its budget (ADR-001)
PAD_MM = 3.0  # grid beyond the frame
KEYHOLE_BOX_MM = (16.0, 28.0)  # room a keyhole slot needs under land, with its head at the bottom
KEYHOLE_HEAD_MM = 6.0  # the head's centre above the room's lower edge
KEYHOLE_TOP = 0.7  # the keyholes' rooms end at most this far up the map, clear of a north-west label
NEIGHBOURS = ("Germany", "Czechia", "Slovakia", "Ukraine", "Belarus", "Lithuania", "Russia")
TM_POINTS = ((52.2297, 21.0122), (53.4285, 14.5528), (54.35, 18.65), (49.18, 20.09), (50.06, 23.6))


def fetch(download: bool) -> dict[str, Path]:
    CACHE.mkdir(parents=True, exist_ok=True)
    paths = {}
    for key, (name, url) in SOURCES.items():
        path = CACHE / name
        if download or not path.exists():
            request = urllib.request.Request(url, headers={"User-Agent": "khe-workshop prep"})
            partial = path.with_name(path.name + ".part")
            with urllib.request.urlopen(request, timeout=600) as response, partial.open("wb") as out:
                while chunk := response.read(1 << 20):
                    out.write(chunk)
            partial.replace(path)
        paths[key] = path
    return paths


def read_zip_shapes(path: Path, stem: str):
    """The records and geometries of one shapefile inside a zip, as (dict, shapely geometry)."""
    with zipfile.ZipFile(path) as archive:
        members = {Path(name).suffix.lower(): name for name in archive.namelist() if Path(name).stem == stem}
        reader = shapefile.Reader(shp=archive.open(members[".shp"]), dbf=archive.open(members[".dbf"]),
                                  shx=archive.open(members[".shx"]), encoding="utf-8")
        names = [field[0] for field in reader.fields[1:]]
        return [(dict(zip(names, rec)), shape(shp.__geo_interface__))
                for rec, shp in zip(reader.records(), reader.shapes())]


def parts(geometry) -> list[Polygon]:
    if geometry.is_empty:
        return []
    if isinstance(geometry, Polygon):
        return [geometry]
    return [g for g in getattr(geometry, "geoms", []) if isinstance(g, Polygon)]


def projected(geometry):
    return shape(transform_geom("EPSG:4326", CRS, mapping(geometry))).buffer(0)


def build_vectors(paths: dict[str, Path]) -> dict:
    countries = read_zip_shapes(paths["countries"], "ne_10m_admin_0_countries")
    def country(name: str):
        return projected(unary_union([g for rec, g in countries if rec.get("ADMIN") == name]))
    poland = country("Poland")
    land = max(parts(poland), key=lambda p: p.area)
    land = Polygon(land.exterior).simplify(0.05 * MM)
    neighbours = unary_union([country(n) for n in NEIGHBOURS]).intersection(land.buffer(100 * MM))
    neighbours = neighbours.difference(land)
    ledge = land.buffer(GROW_MM * MM).difference(neighbours)
    outline = max(parts(unary_union([land, ledge])), key=lambda p: p.area)
    outline = Polygon(outline.exterior).simplify(0.05 * MM)
    if not outline.buffer(0.1 * MM).contains(land):
        raise SystemExit("some land lies outside the outline")
    frame = outline.buffer(FRAME_MM * MM).simplify(0.05 * MM)

    provinces = [projected(g) for rec, g in read_zip_shapes(paths["provinces"], "ne_10m_admin_1_states_provinces")
                 if rec.get("adm0_a3") == "POL"]
    if len(provinces) != 16:
        raise SystemExit(f"{len(provinces)} voivodeships, not 16")
    lines = unary_union([p.boundary for p in provinces]).intersection(land.buffer(-(BORDER_MM / 2 + 0.2) * MM))
    borders = lines.buffer(BORDER_MM / 2 * MM).simplify(0.02 * MM)
    return {"land": land, "outline": outline, "frame": frame, "borders": borders}


def grid_bounds(frame) -> tuple[float, float, float, float]:
    """The grid on whole cells of the national grid, round the frame with PAD_MM to spare."""
    x0, y0, x1, y1 = frame.bounds
    pad = PAD_MM * MM
    return (float(np.floor((x0 - pad) / CELL_M) * CELL_M), float(np.floor((y0 - pad) / CELL_M) * CELL_M),
            float(np.ceil((x1 + pad) / CELL_M) * CELL_M), float(np.ceil((y1 + pad) / CELL_M) * CELL_M))


def heights(tiles: list[Path], bounds) -> np.ndarray:
    x0, y0, x1, y1 = bounds
    nx, ny = round((x1 - x0) / CELL_M), round((y1 - y0) / CELL_M)
    sources = [rasterio.open(p) for p in tiles]
    try:
        mosaic, transform = merge(sources)
        out = np.zeros((ny, nx), dtype=np.float32)
        reproject(mosaic[0], out, src_transform=transform, src_crs=sources[0].crs,
                  dst_transform=from_origin(x0, y1, CELL_M, CELL_M), dst_crs=CRS, resampling=Resampling.average)
    finally:
        for s in sources:
            s.close()
    return gaussian_filter(np.clip(out, 0.0, None), SMOOTH_CELLS).astype(np.float32)


def mask(geometry, bounds, shape_rc) -> np.ndarray:
    return rasterize([(mapping(p), 1) for p in parts(geometry)], out_shape=shape_rc,
                     transform=from_origin(bounds[0], bounds[3], CELL_M, CELL_M), dtype="uint8").astype(bool)


def write_dat(path: Path, block: np.ndarray) -> None:
    # OpenSCAD's surface() puts the first row at y = 0, so the southern row goes first
    lines = [" ".join(str(v) for v in row) for row in block[::-1]]
    path.write_text("\n".join(lines) + "\n", encoding="ascii")


def origin(bounds) -> tuple[float, float]:
    """The south-west cell centre, the map's (0, 0), in national grid metres."""
    return bounds[0] + CELL_M / 2, bounds[1] + CELL_M / 2


def in_mm(geometry, bounds):
    """National grid metres to map millimetres (see origin)."""
    k = 1 / MM
    ox, oy = origin(bounds)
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


def place_keyholes(land_mm, top_mm: float) -> list[list[float]]:
    """Two keyholes at one height, as high as land allows below top_mm, near a quarter in from each side."""
    inner = land_mm.buffer(-3.0)
    shapely.prepare(inner)
    w, h = KEYHOLE_BOX_MM
    x0, y0, x1, y1 = land_mm.bounds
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
    raise SystemExit("no room for the keyholes under land")


def png(path: Path, rgb: np.ndarray) -> None:
    height, width, _ = rgb.shape
    raw = b"".join(b"\0" + rgb[r].astype(np.uint8).tobytes() for r in range(height))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def preview(path: Path, z: np.ndarray, masks: dict) -> None:
    zz = z / 100.0
    gy, gx = np.gradient(zz, CELL_MM)
    shade = np.clip(0.8 + 0.5 * (-gx + gy) / np.sqrt(1 + gx ** 2 + gy ** 2), 0.45, 1.2)
    rgb = np.full(zz.shape + (3,), 60.0)
    rgb[masks["frame"]] = [181, 55, 58]
    rgb[masks["outline"]] = [215, 90, 92]
    rgb[masks["land"]] = np.array([238, 236, 230]) * shade[masks["land"], None]
    rgb[masks["borders"]] = [181, 55, 58]
    png(path, np.clip(rgb, 0, 255))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--preview", type=Path)
    args = parser.parse_args()
    paths = fetch(args.download)
    v = build_vectors(paths)
    bounds = grid_bounds(v["frame"])

    h = heights([paths[k] for k in paths if k.startswith("dem/")], bounds)
    land = mask(v["land"], bounds, h.shape)
    hmax = float(h[land].max())
    curve = np.sqrt(h / hmax)
    z = np.where(land, BASE_MM + COAST_MM + curve * TOP_MM, BASE_MM + COAST_MM)
    z = np.round(z * 100).astype(np.int32)  # hundredths of a millimetre
    write_dat(HERE / "land.dat", z)
    write_dat(HERE / "land-coarse.dat", z[::-1][::COARSE, ::COARSE][::-1])

    g = {k: in_mm(geom, bounds) for k, geom in v.items()}
    ny, nx = z.shape
    keyholes = place_keyholes(g["land"], g["land"].bounds[1] + KEYHOLE_TOP * (g["land"].bounds[3] - g["land"].bounds[1]))
    tm_points = []
    for lat, lon in TM_POINTS:
        x, y = warp_points("EPSG:4326", CRS, [lon], [lat])
        p = in_mm(Point(x[0], y[0]), bounds)
        tm_points.append([lat, lon, round(p.x, 3), round(p.y, 3)])
    (HERE / "shapes.scad").write_text(
        "// Generated by data/prep.py; do not edit. Map millimetres, the south-west cell centre at [0, 0].\n"
        f"cell_mm = {CELL_MM};\ncoarse = {COARSE};\nbase_mm = {BASE_MM};\ncoast_mm = {COAST_MM};\n"
        f"border_mm = {BORDER_MM};\ngrid_cells = [{nx}, {ny}];\nmap_scale = {SCALE};\n"
        f"origin_m = [{origin(bounds)[0]}, {origin(bounds)[1]}];\n"
        f"tm_points = {json.dumps(tm_points)};\nkeyholes = {json.dumps(keyholes)};\n"
        + "".join(scad_polygon(k, g[k]) for k in ("outline", "land", "borders")),
        encoding="ascii")

    metres = h[land]
    fx0, fy0, fx1, fy1 = g["frame"].bounds
    record = {
        "scale": f"1:{SCALE}", "crs": CRS, "cell_mm": CELL_MM, "cell_m": CELL_M, "smooth_cells": SMOOTH_CELLS,
        "grid_bounds_m": list(bounds), "grid_cells": [nx, ny],
        "base_mm": BASE_MM, "coast_mm": COAST_MM, "top_mm": TOP_MM, "curve": "sqrt(h / h_max)",
        "h_max_m": round(hmax, 1), "z_unit_mm": 0.01, "z_max_mm": round(float(z.max()) / 100, 2),
        "land_height_m": {f"p{q}": round(float(np.percentile(metres, q)), 1) for q in (25, 50, 75, 90, 99, 100)},
        "land_share_at_or_above_m": {str(t): round(float((metres >= t).mean()), 4) for t in (100, 200, 300, 500, 1000)},
        "grow_mm": GROW_MM, "frame_mm": FRAME_MM, "border_mm": BORDER_MM,
        "framed_size_mm": [round(fx1 - fx0, 1), round(fy1 - fy0, 1)],
        "land_area_cm2": round(g["land"].area / 100, 1), "keyholes": keyholes, "tm_points": tm_points,
        "sources": {key: {"file": path.name, "url": SOURCES[key][1], "bytes": path.stat().st_size,
                          "sha256": ws.sha256(path)} for key, path in paths.items()},
    }
    (HERE / "prep.json").write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    if args.preview:
        masks = {"land": land, **{k: mask(v[k], bounds, h.shape) for k in ("frame", "outline", "borders")}}
        preview(args.preview, z, masks)
    print(json.dumps({k: record[k] for k in ("h_max_m", "z_max_mm", "framed_size_mm", "keyholes")}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
