"""Shared helpers for the workshop scripts: parts, OpenSCAD renders and STL meshes."""
from __future__ import annotations

import datetime
import functools
import gzip
import hashlib
import itertools
import json
import math
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import zipfile
import zlib
from collections import Counter
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import replay as replay_format

ROOT = Path(__file__).resolve().parent.parent
PARTS = ROOT / "parts"
BUILD = ROOT / "build"
CHECK_RESULTS = BUILD / "check"
REPLAYS = BUILD / "replay"
BED_MM = 260.0
BRIM_MM = 5.0  # the K2 profile's outer brim, which a plate's copies keep clear of each other
PUBLISHED_BUDGET = 10 * 1024 * 1024
CARD_BUDGET = 300 * 1024  # a part's picture for its plates, for sharing and for an index of cards, published/card.jpg
PLATE_BUDGET = 40 * 1024  # the picture of one plate beside the stage, published/plate-<id>.jpg
SHELF_BUDGET = 300 * 1024  # a part as the index's cabinet draws it, published/shelf.bin.gz
SHELF_FILE = "shelf.bin.gz"
SHELF_MAGIC = b"KHESHLF1"
SHELF_PICTURES = Path("web/shelf")  # the public index's shelf, drawn by scripts/shelf_picture.py
SHELF_PICTURE_BUDGET = 200 * 1024  # each of them
GAME_PICTURES = Path("web/game")  # the pieces a part's page plays with, drawn by scripts/game_picture.py
GAME_LIGHTS = ("day", "evening", "night")
GAME_PICTURE_BUDGET = 120 * 1024  # each of them
LIVE_GAMES = ("blind-scale", "estonia-puzzle", "khe-calendar", "khe-calendar-v1", "windmill")  # played live in 3D with their shapes, web/game/<id>.json, by scripts/game_shapes.py
GAME_SHAPES_BUDGET = 450 * 1024
GAME_STEP_BUDGET = 60 * 1024  # a picture of a step of a live game's rules, by its parts/<id>/rules.mjs
DOCUMENT_BUDGET = 700 * 1024  # a PDF a part offers besides its models
# A model or a plate whose own colour nobody recorded.
STL_COLOUR = "#9aa3a8"
# The name of a sliced file of one plate; what the room draws of it has the same name before this.
SLICE = ".gcode.3mf"

_PROBLEM = re.compile(r"^.*\b(?:WARNING|ERROR)\b.*$", re.M)


class OpenScadMissing(RuntimeError):
    pass


@functools.cache
def openscad() -> str:
    path = shutil.which("openscad")
    if not path:
        raise OpenScadMissing("OpenSCAD is not on PATH. Install it with: brew install --cask openscad@snapshot")
    return path


def require_openscad() -> bool:
    """Print the install hint and return False when OpenSCAD is missing; the caller exits 2."""
    try:
        openscad()
    except OpenScadMissing as missing:
        print(missing, file=sys.stderr)
        return False
    return True


@functools.cache
def openscad_version() -> str:
    run = subprocess.run([openscad(), "--version"], capture_output=True, text=True)
    return (run.stdout + run.stderr).strip().rsplit(" ", 1)[-1]


def platform_tag() -> str:
    """Where a render ran; renders compare byte for byte only on the same one."""
    return f"{sys.platform}-{platform.machine()}"


def load_parts() -> list[dict]:
    parts = []
    for path in sorted(PARTS.glob("*/part.json")):
        part = json.loads(path.read_text(encoding="utf-8"))
        part["_dir"] = path.parent
        parts.append(part)
    return parts


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


_INCLUDE = re.compile(r"^\s*(?:include|use)\s*<([^>]+)>", re.M)
_IMPORT = re.compile(r"\bimport\s*\(\s*\"([^\"]+)\"")


def loaded_files(part: dict) -> list[Path]:
    """The part's source and every file it includes, uses or imports, fonts and meshes too, in the order
    first met."""
    found: list[Path] = []
    todo = [part["_dir"] / part["source"]]
    while todo:
        path = todo.pop(0).resolve()
        if path in found:
            continue
        if not path.is_relative_to(ROOT.resolve()) or not path.exists():
            raise SystemExit(f"FAIL {part['id']}: {path.name} is not a file in this repo; a part loads only files beside it")
        found.append(path)
        if path.suffix == ".scad":
            text = path.read_text(encoding="utf-8")
            todo += [path.parent / name for name in _INCLUDE.findall(text) + _IMPORT.findall(text)]
    return found


def source_files(part: dict) -> list[Path]:
    """The files of a part's source a page links: its OpenSCAD files, its own first, and what they
    import (ADR-001 point 2), without the fonts."""
    return [path for path in loaded_files(part) if path.suffix.casefold() not in (".ttf", ".otf")]


def source_sha256(part: dict) -> str:
    """The source's own hash, or for a source that loads other files, a hash over each file's path
    from the repo and hash, so a change in an included file or a font rebuilds the part."""
    files = loaded_files(part)
    if len(files) == 1:
        return sha256(files[0])
    listing = "".join(f"{path.relative_to(ROOT.resolve()).as_posix()} {sha256(path)}\n" for path in files)
    return hashlib.sha256(listing.encode("utf-8")).hexdigest()


@dataclass
class Render:
    log: str
    empty: bool
    problems: list[str]


def render(source: Path, out: Path, defines: dict) -> Render:
    args = [openscad(), "--backend=manifold", "--export-format=binstl", "-o", str(out)]
    for key, value in defines.items():
        args += ["-D", f"{key}={json.dumps(value, ensure_ascii=False)}"]
    run = subprocess.run(args + [str(source)], capture_output=True, encoding="utf-8", errors="replace",
                         env={**os.environ, "LC_ALL": "C.UTF-8"})
    log = run.stdout + run.stderr
    problems = _PROBLEM.findall(log)
    empty = "top level object is empty" in log.lower()
    if run.returncode and not problems and not empty:
        problems = [f"openscad exited {run.returncode}"]
    return Render(log, empty, problems)


@dataclass
class Mesh:
    triangles: int
    nonmanifold_edges: int
    size: tuple[float, float, float]
    volume_cm3: float
    volume_mm3: float


def facets(path: Path):
    """Each facet of a binary STL as its nine vertex coordinates."""
    data = path.read_bytes()
    count = struct.unpack_from("<I", data, 80)[0]
    if len(data) != 84 + 50 * count:
        raise ValueError(f"{path.name} is not a binary STL")
    return struct.iter_unpack("<12x9f2x", memoryview(data)[84:])


def read_mesh(path: Path) -> Mesh:
    edges: Counter = Counter()
    low = [float("inf")] * 3
    high = [float("-inf")] * 3
    volume = 0.0
    kept = 0
    for values in facets(path):
        a, b, c = values[:3], values[3:6], values[6:]
        if a == b or b == c or a == c:
            continue
        kept += 1
        for vertex in (a, b, c):
            for axis in range(3):
                low[axis] = min(low[axis], vertex[axis])
                high[axis] = max(high[axis], vertex[axis])
        for start, end in ((a, b), (b, c), (c, a)):
            edges[(start, end)] += 1
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0])
                   + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    bad = {frozenset(edge) for edge, seen in edges.items() if seen != 1 or edges.get((edge[1], edge[0])) != 1}
    size = tuple(round(high[axis] - low[axis], 3) for axis in range(3)) if kept else (0.0, 0.0, 0.0)
    return Mesh(kept, len(bad), size, round(abs(volume) / 1000, 1), abs(volume))


def triangles(path: Path) -> Counter:
    """The facets with vertices in micrometres, each turned to start at its lowest vertex so the
    winding stays, counted: equal for the same mesh rendered on another platform. As in
    read_mesh, a facet with two equal vertices is left out."""
    found: Counter = Counter()
    for values in facets(path):
        corners = [tuple(round(value * 1000) for value in values[n:n + 3]) for n in (0, 3, 6)]
        if len(set(corners)) < 3:
            continue
        first = corners.index(min(corners))
        found[tuple(corners[first:] + corners[:first])] += 1
    return found


SURFACE_TOLERANCE_UM = 1
_CELL_UM = 4000
_SAMPLE_UM = 500


def sub(u, v) -> list:
    return [x - y for x, y in zip(u, v)]


def _dot(u, v) -> float:
    return sum(x * y for x, y in zip(u, v))


def _point_triangle(p: tuple, tri: tuple) -> float:
    """The distance from a point to a triangle (Ericson, Real-Time Collision Detection 5.1.5)."""
    a, b, c = tri
    ab, ac, ap, bp, cp = sub(b, a), sub(c, a), sub(p, a), sub(p, b), sub(p, c)
    d1, d2 = _dot(ab, ap), _dot(ac, ap)
    d3, d4 = _dot(ab, bp), _dot(ac, bp)
    d5, d6 = _dot(ab, cp), _dot(ac, cp)
    va, vb, vc = d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2
    if d1 <= 0 and d2 <= 0:
        q = a
    elif d3 >= 0 and d4 <= d3:
        q = b
    elif d6 >= 0 and d5 <= d6:
        q = c
    elif vc <= 0 and d1 >= 0 and d3 <= 0:
        q = [a[i] + d1 / (d1 - d3) * ab[i] for i in range(3)]
    elif vb <= 0 and d2 >= 0 and d6 <= 0:
        q = [a[i] + d2 / (d2 - d6) * ac[i] for i in range(3)]
    elif va <= 0 and d4 - d3 >= 0 and d5 - d6 >= 0:
        w = (d4 - d3) / ((d4 - d3) + (d5 - d6))
        q = [b[i] + w * (c[i] - b[i]) for i in range(3)]
    elif va + vb + vc <= 0:
        q = min((a, b, c), key=lambda corner: math.dist(p, corner))
    else:
        v, w = vb / (va + vb + vc), vc / (va + vb + vc)
        q = [a[i] + ab[i] * v + ac[i] * w for i in range(3)]
    return math.dist(p, q)


def _open_edges(patch: list[tuple]) -> Counter:
    """The directed edges no facet of the patch turns back on, so the winding counts."""
    edges = Counter((t[i], t[(i + 1) % 3]) for t in patch for i in range(3))
    return edges - Counter({(end, start): seen for (start, end), seen in edges.items()})


def _samples(tri: tuple):
    """Points over the facet, no more than _SAMPLE_UM apart along its edges."""
    x, y, z = tri
    steps = max(2, math.ceil(max(math.dist(x, y), math.dist(y, z), math.dist(z, x)) / _SAMPLE_UM))
    for i in range(steps + 1):
        for j in range(steps + 1 - i):
            u, v = i / steps, j / steps
            yield tuple(x[k] * (1 - u - v) + y[k] * u + z[k] * v for k in range(3))


def same_surface(a: Path, b: Path) -> bool:
    """Two STL files describe one surface within SURFACE_TOLERANCE_UM. Another platform's
    floating point can triangulate a few small patches differently, so the facets that differ
    must close the same holes, and points sampled over each patch must lie within the
    tolerance of the other."""
    first, second = triangles(a), triangles(b)
    one, other = list((first - second).elements()), list((second - first).elements())
    # A few patches, not a different mesh, which would take minutes to sample; a small mesh may differ in more of its facets.
    if len(one) + len(other) > max(sum(first.values()) // 20, 500) or _open_edges(one) != _open_edges(other):
        return False
    for patch, against in ((one, other), (other, one)):
        grid = _grid(against)
        if not all(any(_point_triangle(point, near) <= SURFACE_TOLERANCE_UM for near in grid.get(_cell(point), ()))
                   for tri in patch for point in _samples(tri)):
            return False
    return True


def _cell(point) -> tuple:
    return tuple(int(value // _CELL_UM) for value in point)


def _grid(tris: list[tuple]) -> dict:
    """Each triangle under every cell its box, grown by the tolerance, touches, so a point finds
    every triangle within the tolerance in its own cell."""
    grid: dict = {}
    for tri in tris:
        low = _cell([min(v[k] for v in tri) - SURFACE_TOLERANCE_UM for k in range(3)])
        high = _cell([max(v[k] for v in tri) + SURFACE_TOLERANCE_UM for k in range(3)])
        for cell in itertools.product(*(range(low[k], high[k] + 1) for k in range(3))):
            grid.setdefault(cell, []).append(tri)
    return grid


def published_exports(part: dict) -> list[dict]:
    """The exports a page offers and published/ holds; a `check_only` export is rendered by the check alone."""
    return [export for export in part["exports"] if not export.get("check_only")]


def export_problems(part: dict) -> list[str]:
    """What is wrong with the exports' `object`, `check_only` and `link` fields."""
    by_id = {export["id"]: export for export in part["exports"]}
    problems = []
    for export in part["exports"]:
        if "check_only" in export and not isinstance(export["check_only"], bool):
            problems.append(f"{export['id']}: check_only is true or false")
        if "link" in export and not isinstance(export["link"], bool):
            problems.append(f"{export['id']}: link is true or false")
        if "object" not in export:
            continue
        named = by_id.get(export["object"])
        if named is None:
            problems.append(f"{export['id']}: object names no export {export['object']!r}")
        elif "object" in named:
            problems.append(f"{export['id']}: object {named['id']} is itself part of an object")
    return problems


def rendered_items(part: dict) -> list[dict]:
    """The assembly items rendered from their own defines; an export item reuses the export's file."""
    return [item for item in (part.get("assembly") or {}).get("items", []) if "defines" in item]


def view_items(part: dict) -> list[dict]:
    """The parts view's items and the stage's inlay."""
    inlay = part.get("stage_inlay")
    return [*(part.get("assembly") or {}).get("items", []), *([{"id": inlay, "export": inlay}] if inlay else [])]


def shelf_items(part: dict) -> list[dict]:
    """What the cabinet draws of a part: the parts view's items, else the stage's one mesh, and the inlay in it."""
    whole = part.get("stage_export")
    return [*([] if part.get("assembly") else [{"id": whole, "export": whole}]), *view_items(part)]


def file_origins(folder: Path, names: list[str]) -> list[dict]:
    """What cabinet data made from STLs says of each: its file and hash."""
    return [{"file": name, "sha256": sha256(folder / name)} for name in names]


def project_origins(folder: Path, project: dict, part: dict | None) -> dict | None:
    """What a project's own cabinet data is made from: the STLs of its `model`, else the source of its public part and
    each item's defines while that part is not published; None when it has neither."""
    if "model" in project:
        return {"items": file_origins(folder, [item["file"] for item in project["model"]["items"]])}
    if not part or part.get("published"):
        return None
    exports = {export["id"]: export for export in part["exports"]}
    return {"source": source_sha256(part), "items": [
        {"file": item_file(part, item), "defines": item["defines"] if "defines" in item else exports[item["export"]]["defines"]}
        for item in shelf_items(part)]}


def made_from(path: Path) -> dict:
    """What cabinet data says it was made from, as shelf.py wrote it. A file that is not whole raises a ValueError."""
    try:
        gzip.decompress(path.read_bytes())  # to its end, so a file cut short is refused too
        head = replay_format.read_meta(path, SHELF_MAGIC)
        items = [{key: value for key, value in item.items() if key not in ("vertices", "triangles")} for item in head["items"]]
    except (OSError, EOFError, ValueError, KeyError, struct.error, zlib.error) as broken:
        raise ValueError(str(broken)) from None
    return {**({"source": head["source"]} if "source" in head else {}), "items": items}


def is_shelf_place(shelf: object) -> bool:
    """Whether `shelf` says how a thing stands: its size in a shelf's place, leaning or not, and its turn."""
    return (isinstance(shelf, dict) and not set(shelf) - {"size", "lean", "turn"}
            and isinstance(shelf.get("size"), (int, float)) and 0.2 <= shelf["size"] <= 0.9
            and isinstance(shelf.get("lean", False), bool) and isinstance(shelf.get("turn", 0), (int, float)))


def on_shelf(part: dict) -> bool:
    """Whether a published part stands on the index's shelf: an earlier version of another is reached from that one's page."""
    return "version_of" not in part


def newest_id(part: dict) -> str:
    """The part a page's versions go by, whose game they share: the one this is an earlier version of, else itself."""
    return part.get("version_of", part["id"])


def versions(part: dict, parts: list[dict]) -> list[dict]:
    """The versions of a thing among `parts`, the newest first; only it stands on the shelf."""
    newest = newest_id(part)
    return sorted((other for other in parts if newest_id(other) == newest), key=lambda other: (on_shelf(other), other["id"]), reverse=True)


def version_problems(parts: list[dict]) -> list[str]:
    """Why a part's `version_of` does not lead to a page: it names no published part, or one that is an earlier version itself."""
    newest = {part["id"] for part in parts if part.get("published") and on_shelf(part)}
    return [f"{part['id']}: version_of names no published part that is the newest of its versions"
            for part in parts if part.get("published") and newest_id(part) not in newest]


def shelf_problems(part: dict) -> list[str]:
    """What is wrong with a published part's place in the cabinet: how it stands, and its mesh data."""
    if not is_shelf_place(part.get("shelf")):
        return ['shelf needs a size from 0.2 to 0.9 of a shelf\'s place, and may have "lean": true and a turn in radians']
    path = part["_dir"] / "published" / SHELF_FILE
    if not path.is_file():
        return [f"published/{SHELF_FILE} is missing; run scripts/shelf.py {part['id']}"]
    if path.stat().st_size > SHELF_BUDGET:
        return [f"published/{SHELF_FILE} is over {SHELF_BUDGET} bytes"]
    try:
        origins = [(item["file"], item["sha256"]) for item in made_from(path)["items"]]
    except (ValueError, KeyError) as broken:
        return [f"published/{SHELF_FILE} cannot be read: {broken}"]
    files = [item_file(part, item) for item in shelf_items(part)]
    if [name for name, _ in origins] != files or any(
            (part["_dir"] / "published" / name).is_file() and sha256(part["_dir"] / "published" / name) != digest
            for name, digest in origins):
        return [f"published/{SHELF_FILE} was made from other files; run scripts/shelf.py {part['id']}"]
    return []


def shelf_picture_names(shapes: Iterable[str]) -> list[str]:
    """The files of the public index's shelf: each shape by day and by night, with its things and without."""
    return [f"{shape}-{time}{empty}.webp" for shape in shapes for time in ("day", "night") for empty in ("", "-empty")]


def shelf_picture() -> dict:
    """Where each part is on the public index's pictures, and the STLs they were drawn from; empty before there are any."""
    path = ROOT / SHELF_PICTURES / "shelf.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {"shapes": {}, "stl": {}}


def shelf_picture_problems(parts: list[dict]) -> list[str]:
    """Why the public index cannot show `parts` on its shelf: the pictures are of other parts or older STLs, or not there."""
    manifest = shelf_picture()
    again = f"; run scripts/shelf_picture.py and commit {SHELF_PICTURES}/"
    if not manifest["shapes"]:
        return [f"the index has no picture of its shelf{again}"]
    drawn, wanted = set(manifest["stl"]), {part["id"] for part in parts if on_shelf(part)}
    problems = [f"the shelf's picture {what} {', '.join(sorted(ids))}{again}"
                for what, ids in (("lacks", wanted - drawn), ("still shows", drawn - wanted)) if ids]
    for part in parts:
        if old := older_stls(part, manifest):
            problems.append(f"the shelf's picture shows an older {part['id']} ({', '.join(old)}){again}")
    return problems + picture_problems(SHELF_PICTURES, shelf_picture_names(manifest["shapes"]), SHELF_PICTURE_BUDGET, again)


def older_stls(part: dict, manifest: dict) -> list[str]:
    """The part's STLs that a picture's `manifest` was drawn from and that are others now."""
    return [name for name, digest in manifest["stl"].get(part["id"], {}).items()
            if not (file := part["_dir"] / "published" / name).is_file() or sha256(file) != digest]


def picture_problems(folder: Path, names: Iterable[str], budget: int, again: str) -> list[str]:
    files = {name: ROOT / folder / name for name in names}
    return [*(f"{folder}/{name} is missing{again}" for name, file in files.items() if not file.is_file()),
            *(f"{folder}/{name} is over {budget} bytes" for name, file in files.items() if file.is_file() and file.stat().st_size > budget)]


def game_shapes(part: dict) -> str:
    """The file in web/game/ of the shapes a part is played with live."""
    return f"{part['id']}.json"


def game_step(part: dict, name: str) -> str:
    """The file in web/game/ of a rule's picture."""
    return f"{part['id']}-{name}.jpg"


def game_problems(part: dict) -> list[str]:
    """What is wrong with what a part with `game` is played with: its shapes, or its pictures and tasks."""
    if not part.get("game"):
        return []
    live = part["id"] in LIVE_GAMES
    name, script = (game_shapes(part), "game_shapes.py") if live else ("pieces.json", "game_picture.py")
    again = f"; run scripts/{script} and commit {GAME_PICTURES}/"
    path = ROOT / GAME_PICTURES / name
    if not path.is_file():
        return [f"{GAME_PICTURES}/{name} is missing{again}"]
    old = older_stls(part, json.loads(path.read_text(encoding="utf-8")))
    stale = [f"the game shows older pieces ({', '.join(old)}){again}"] if old else []
    if live:
        rules = part["_dir"] / "rules.json"
        steps = json.loads(rules.read_text(encoding="utf-8"))["steps"] if rules.is_file() else []
        return [*stale, *picture_problems(GAME_PICTURES, [name], GAME_SHAPES_BUDGET, again),
                *picture_problems(GAME_PICTURES, [game_step(part, step["picture"]) for step in steps], GAME_STEP_BUDGET, f"; run node parts/{part['id']}/rules.mjs")]
    return [*([] if (part["_dir"] / "tasks.json").is_file() else ["tasks.json is missing"]), *stale,
            *picture_problems(GAME_PICTURES, [f"{light}{what}.webp" for light in GAME_LIGHTS for what in ("", "-pieces")], GAME_PICTURE_BUDGET, again)]


def scad_lists(path: Path) -> dict[str, list]:
    """The lists and numbers of a part's layout.scad, each JSON on a line of its own."""
    return {name: json.loads(value) for name, value in re.findall(r"^(\w+) = (.*);$", path.read_text(encoding="utf-8"), re.M)}


def config_script(name: str, config: dict) -> str:
    """A page's config for one of its scripts, with no text in it that could end the element."""
    data = json.dumps(config, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/json" data-{name}-config>{data}</script>'


def document_files(part: dict) -> list[str]:
    return [name for document in part.get("documents", []) for name in document["file"].values()]


def document_problems(part: dict) -> list[str]:
    """`documents` are PDFs in published/, each with its `title` and its `file`, both in et and en."""
    problems = []
    for document in part.get("documents", []):
        if not (_bilingual(document.get("title")) and _bilingual(document.get("file"))):
            problems.append("a document needs a title and a file, both in et and en")
            continue
        for name in document["file"].values():
            file = part["_dir"] / "published" / name
            if not name.endswith(".pdf") or not file.is_file():
                problems.append(f"published/{name} is no PDF that is there")
            elif file.stat().st_size > DOCUMENT_BUDGET:
                problems.append(f"published/{name} is over {DOCUMENT_BUDGET} bytes")
    return problems


def item_file(part: dict, item: dict) -> str:
    if "export" in item:
        file = next((export["file"] for export in part["exports"] if export["id"] == item["export"]), None)
        if file is None:
            raise SystemExit(f"FAIL {part['id']}: assembly item {item.get('id')} names no export {item['export']!r}")
        return file
    return f"assembly-{item['id']}.stl"


def mesh_files(part: dict) -> list[tuple[str, dict, str]]:
    """Every mesh a page has of a part, its exports and the assembly items rendered from their own defines: the file,
    its defines and what a failure calls it."""
    return [(export["file"], export["defines"], export["id"]) for export in published_exports(part)] + [
        (item_file(part, item), item["defines"], f"assembly {item['id']}") for item in rendered_items(part)]


def render_meshes(part: dict, folder: Path) -> None:
    with ThreadPoolExecutor(max_workers=os.cpu_count()) as pool:
        jobs = [pool.submit(render_or_exit, part, folder / file, defines, what) for file, defines, what in mesh_files(part)]
    for job in jobs:
        job.result()


def render_or_exit(part: dict, out: Path, defines: dict, what: str) -> None:
    done = render(part["_dir"] / part["source"], out, defines)
    if done.problems or done.empty:
        raise SystemExit(f"FAIL {part['id']}: {what} did not render cleanly")


def _number(value: object) -> bool:
    return type(value) in (int, float)


def _bilingual(value: object) -> bool:
    return isinstance(value, dict) and bool(value.get("et")) and bool(value.get("en"))


def _colour(value: object) -> bool:
    return bool(re.fullmatch(r"#[0-9a-fA-F]{6}", str(value)))


def _path_ok(path: object) -> bool:
    """Rows of [t, dx, dy, dz], t rising from 0 to 1."""
    if not (isinstance(path, list) and len(path) >= 2
            and all(isinstance(row, list) and len(row) == 4 and all(map(_number, row)) for row in path)):
        return False
    times = [row[0] for row in path]
    return times[0] == 0 and times[-1] == 1 and all(b > a for a, b in zip(times, times[1:]))


def assembly_problems(part: dict) -> list[str]:
    """What is wrong with the shape of a part's assembly; the renders are checked apart."""
    assembly = part.get("assembly")
    if assembly is None:
        return ["stage_items name assembly items, so they need an assembly"] if "stage_items" in part else []
    if not isinstance(assembly, dict):
        return ["assembly is an object with label, start and items"]
    problems = []
    if not _bilingual(assembly.get("label")):
        problems.append("assembly.label needs et and en")
    if not (_number(assembly.get("start")) and 0 <= assembly["start"] <= 1):
        problems.append("assembly.start is a number from 0 to 1")
    items = assembly.get("items")
    if not (isinstance(items, list) and items and all(isinstance(item, dict) for item in items)):
        return problems + ["assembly.items is a list of objects"]
    exports = {export["id"] for export in part["exports"]}
    seen = set()
    for item in items:
        name = item.get("id")
        if not (isinstance(name, str) and re.fullmatch(r"[a-z0-9-]+", name)) or name in seen:
            problems.append(f"assembly item {name!r} needs an id of its own in a-z, 0-9 and -")
        seen.add(name)
        if ("export" in item) == ("defines" in item):
            problems.append(f"assembly item {name}: give either export or defines")
        elif "export" in item and item["export"] not in exports:
            problems.append(f"assembly item {name}: no export {item['export']!r}")
        if not _colour(item.get("colour")):
            problems.append(f"assembly item {name}: colour is #rrggbb")
        if "path" in item and not _path_ok(item["path"]):
            problems.append(f"assembly item {name}: path rows are [t, dx, dy, dz], t rising from 0 to 1")
    shown = part.get("stage_items")
    if shown is not None and not (isinstance(shown, list) and shown and all(name in seen for name in shown)):
        problems.append("stage_items are ids of assembly items, the colour parts the model view draws")
    return problems


STAGE_ONLY = ("before_label", "after_label")


def plates(part: dict) -> list[dict]:
    """The plates a part was printed on, in print order. A part without `plates` is one stage
    plate made from its `replay`; one with neither, a draft not sliced yet, has none."""
    if "plates" in part:
        return part["plates"]
    if "replay" not in part:
        return []
    return [{"id": None, "stage": True, **part["replay"]}]


def replay_path(part: dict, plate: dict) -> Path:
    name = f"{part['id']}-{plate['id']}" if plate["id"] else part["id"]
    return REPLAYS / f"{name}.bin.gz"


def has_local_replays(part: dict) -> bool:
    """Whether this machine has made the replay of every plate; true for a part with no plates."""
    return all(replay_path(part, plate).exists() for plate in plates(part))


def published_replay(part: dict, plate: dict) -> Path:
    name = f"replay-{plate['id']}" if plate["id"] else "replay"
    return part["_dir"] / "published" / f"{name}.bin.gz"


def plate_picture(plate: dict) -> str:
    return f"plate-{plate['id']}.jpg"


def plate_pictures(part: dict) -> list[str]:
    """The pictures of the plates a page lists, which it does for a part printed on several."""
    listed = plates(part)
    return [plate_picture(plate) for plate in listed] if len(listed) > 1 else []


def plates_or_exit(part: dict) -> list[dict]:
    """The plates, for a tool that uses them before the check has looked at them."""
    problems = plate_problems(part)
    if problems:
        raise SystemExit(f"FAIL {part['id']}: {'; '.join(problems)}")
    return plates(part)


def colour_problems(settings: dict, name: str) -> list[str]:
    """What is wrong with the colours of a plate, or of a part's one `replay`."""
    problems = []
    colours = settings.get("colours", ["#000000"])
    if "colour" in settings and not _colour(settings["colour"]):
        problems.append(f"{name}: colour is #rrggbb")
    if not (isinstance(colours, list) and colours and all(map(_colour, colours))):
        problems.append(f"{name}: colours is a list of #rrggbb, one per tool")
    if "colour" in settings and "colours" in settings:
        problems.append(f"{name}: give either colour or colours, not both")
    return problems


def plate_problems(part: dict) -> list[str]:
    """What is wrong with the shape of a part's plates."""
    listed = part.get("plates")
    if listed is None:
        return colour_problems(part.get("replay", {}), "replay")
    if not (isinstance(listed, list) and listed and all(isinstance(plate, dict) for plate in listed)):
        return ["plates is a list of objects"]
    problems = []
    if "replay" in part:
        problems.append("give either replay or plates, not both")
    seen = set()
    for plate in listed:
        name = plate.get("id")
        if not (isinstance(name, str) and re.fullmatch(r"[a-z0-9-]+", name)) or name in seen:
            problems.append(f"plate {name!r} needs an id of its own in a-z, 0-9 and -")
        seen.add(name)
        if not _bilingual(plate.get("title")):
            problems.append(f"plate {name}: title needs et and en")
        problems += colour_problems(plate, f"plate {name}")
        if not isinstance(plate.get("last_layer"), int):
            problems.append(f"plate {name}: last_layer is a layer number")
        if not _number(plate.get("rotate_deg")):
            problems.append(f"plate {name}: rotate_deg is a number")
        if not plate.get("stage") and any(key in plate for key in STAGE_ONLY):
            problems.append(f"plate {name}: before_label and after_label belong to the stage plate")
    if sum(bool(plate.get("stage")) for plate in listed) > 1:
        problems.append("at most one plate is the stage plate")
    if part.get("stage_inlay") and not any(plate.get("stage") for plate in listed):
        problems.append("stage_inlay needs a stage plate")
    return problems


def draft_problems(part: dict) -> list[str]:
    """A draft is published before it is printed: no proof yet, and without plates a colour for its model."""
    if "draft" not in part:
        return []
    if part["draft"] is not True or not part.get("published"):
        return ["draft is true, and only beside published: true"]
    problems = []
    if "proof" in part:
        problems.append("a part with its proof is no longer a draft; remove draft")
    if not plates(part) and not _colour(part.get("stage_colour")):
        problems.append("a draft without plates needs stage_colour, #rrggbb, since no plate gives its model a colour")
    return problems


def batch_problems(part: dict) -> list[str]:
    """What is wrong with the shape of a part's batch plates; their layout is checked apart."""
    batch = part.get("batch")
    if batch is None:
        return []
    if not (isinstance(batch, list) and batch and all(isinstance(plate, dict) for plate in batch)):
        return ["batch is a list of objects"]
    items = {item.get("id") for item in (part.get("assembly") or {}).get("items", [])}
    problems, seen = [], set()
    for plate in batch:
        name = plate.get("id")
        if not (isinstance(name, str) and re.fullmatch(r"[a-z0-9-]+", name)) or name in seen:
            problems.append(f"batch plate {name!r} needs an id of its own in a-z, 0-9 and -")
        seen.add(name)
        if not _bilingual(plate.get("title")):
            problems.append(f"batch plate {name}: title needs et and en")
        listed = plate.get("items")
        if not (isinstance(listed, list) and listed and all(item in items for item in listed)):
            problems.append(f"batch plate {name}: items are ids of assembly items")
        if not (_number(plate.get("pitch")) and plate["pitch"] > 0):
            problems.append(f"batch plate {name}: pitch is a length in mm")
        sliced = plate.get("sliced")
        if sliced is not None and not (isinstance(sliced, dict) and set(sliced) == {"seconds", "changes"}
                                       and all(type(sliced[key]) is int and sliced[key] >= 0 for key in sliced)):
            problems.append(f"batch plate {name}: sliced is {{seconds, changes}}, whole numbers")
    return problems


def stl_box(path: Path) -> tuple[list[float], list[float]]:
    """The lowest and highest corner of a binary STL's vertices."""
    columns = list(zip(*facets(path)))
    return ([min(min(column) for column in columns[axis::3]) for axis in range(3)],
            [max(max(column) for column in columns[axis::3]) for axis in range(3)])


def box_size(boxes: list[tuple[list[float], list[float]]]) -> list[float]:
    """The width, depth and height of several boxes together."""
    return [round(max(high[axis] for _, high in boxes) - min(low[axis] for low, _ in boxes), 3) for axis in range(3)]


def plate_layout(part: dict, plate: dict, path_of=None) -> dict:
    """The copies of a batch plate: a grid at the plate's pitch, centred on the bed, with as many
    rows and columns as fit with their brims inside it. Positions are each copy's centre in mm from
    the bed's centre. The footprint is read from the items' files, published/ unless `path_of`
    gives another place for a file name."""
    path_of = path_of or (lambda name: part["_dir"] / "published" / name)
    by_id = {item["id"]: item for item in part["assembly"]["items"]}
    boxes = [stl_box(path_of(item_file(part, by_id[name]))) for name in plate["items"]]
    footprint = box_size(boxes)[:2]
    pitch = plate["pitch"]
    counts = [max(1, math.floor((BED_MM - size - 2 * BRIM_MM) / pitch) + 1) for size in footprint]
    positions = [[round((column - (counts[0] - 1) / 2) * pitch, 3), round((row - (counts[1] - 1) / 2) * pitch, 3)]
                 for row in range(counts[1]) for column in range(counts[0])]
    return {"part": part["id"], "plate": plate["id"], "bed": BED_MM, "brim": BRIM_MM, "pitch": pitch,
            "footprint": footprint, "positions": positions}


def layout_problems(layout: dict) -> list[str]:
    """Every copy with its brim inside the bed, and no two copies' brims touching."""
    name, pitch = layout["plate"], layout["pitch"]
    problems = []
    for axis, size in enumerate(layout["footprint"]):
        reach = max(abs(position[axis]) for position in layout["positions"]) + size / 2 + BRIM_MM
        if reach > BED_MM / 2:
            problems.append(f"batch plate {name}: a copy's brim reaches {reach - BED_MM / 2:.1f} mm past the bed")
        if size + 2 * BRIM_MM >= pitch and len({position[axis] for position in layout["positions"]}) > 1:
            problems.append(f"batch plate {name}: a pitch of {pitch} mm lets the brims of copies {size:.1f} mm across touch")
    return problems


def read_published(part: dict, name: str) -> dict | None:
    """A JSON object from published/, or None when it is missing or not an object."""
    try:
        value = json.loads((part["_dir"] / "published" / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


# A slicer project's settings name the printer's preset, never the printer: its host and keys stay
# private (estate ADR-056 point 2).
IDENTITY_KEY = re.compile(r"host|serial|access_code|api_?key|device|user_id|password|token")
OCTET = r"(?:25[0-5]|2[0-4]\d|1?\d?\d)"
# Not a version such as V7.0.1.42: no letter, digit or dot on either side.
ADDRESS = re.compile(rf"(?<![\w.]){OCTET}(?:\.{OCTET}){{3}}(?![\w.])")
SETTINGS = "Metadata/project_settings.config"
# What an Orca project holds before slicing; G-code, thumbnails and slice results are never published.
PROJECT_MEMBERS = {"[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model", "3D/_rels/3dmodel.model.rels",
                   "Metadata/model_settings.config", SETTINGS, "Metadata/slice_info.config",
                   "Metadata/filament_sequence.json"}
LAYERS = "Metadata/custom_gcode_per_layer.xml"  # a colour change at a layer
PROJECT_MEMBERS.add(LAYERS)


def project_member(name: str) -> bool:
    return name in PROJECT_MEMBERS or (name.startswith("3D/Objects/") and name.endswith(".model"))


def project_entries(part: dict) -> list[tuple[dict, Path]]:
    """A part's 3MF projects (ADR-001 point 3), one per plate it prints on, each with its file:
    `<id>.3mf` for an entry that names no `plate`, else `<id>-<plate>.3mf`."""
    entries = part.get("project_3mf") or []
    folder = part["_dir"] / "published"
    return [(entry, folder / (f"{part['id']}-{entry['plate']}.3mf" if entry.get("plate") else f"{part['id']}.3mf"))
            for entry in entries if isinstance(entry, dict)]


def entry_problems(part: dict, triangles: dict[str, int]) -> list[str]:
    """What is wrong with `project_3mf` itself: each entry lists published exports, and with more than
    one, each names a different plate of the part's `plates`."""
    entries = part.get("project_3mf")
    if not isinstance(entries, list) or not all(
            isinstance(entry, dict) and isinstance(entry.get("exports"), list) and entry["exports"]
            and all(name in triangles for name in entry["exports"]) for entry in entries):
        return ["project_3mf lists 3MF projects, each the published exports it holds"]
    named = [entry.get("plate") for entry in entries]
    known = {plate.get("id") for plate in plates(part)} - {None}
    if len(entries) > 1 and (None in named or len(set(named)) != len(named)):
        return ["project_3mf names a different plate for each of its 3MF projects"]
    if any(name is not None and name not in known for name in named):
        return ["project_3mf names a plate the part does not list"]
    if any(not isinstance(entry.get("layer_tools", False), bool) for entry in entries):
        return ["project_3mf's layer_tools is true or false"]
    return []


def project_files(part: dict) -> list[Path]:
    return [path for _, path in project_entries(part)]


def settings_problems(settings) -> list[str]:
    if not isinstance(settings, dict):
        return ["settings are not a JSON object"]
    keys = sorted(key for key in settings if IDENTITY_KEY.search(key))
    addresses = sorted(key for key, value in settings.items()
                       if key != "version" and ADDRESS.search(json.dumps(value)))
    return ([f"settings name the printer: {', '.join(keys)}"] if keys else []) + \
           ([f"settings hold an address: {', '.join(addresses)}"] if addresses else [])


def project_problems(part: dict, triangles: dict[str, int]) -> list[str]:
    """What is wrong with a part's 3MF projects: each one's meshes are the exports it names, it holds
    only what an unsliced project does, its layer change when it says it has one, and its settings
    are there and hold no printer identity."""
    if not part.get("project_3mf"):
        return []
    problems = entry_problems(part, triangles)
    if problems:
        return problems
    for entry, path in project_entries(part):
        shown = f"published/{path.name}"
        if not path.exists():
            problems.append(f"{shown} is missing; run scripts/project3mf.py")
            continue
        try:
            with zipfile.ZipFile(path) as archive:
                members = archive.namelist()
                meshes = sorted(archive.read(name).count(b"<triangle ") for name in members
                                if name.startswith("3D/Objects/") and name.endswith(".model"))
                settings = json.loads(archive.read(SETTINGS)) if SETTINGS in members else None
        except (zipfile.BadZipFile, OSError, ValueError, KeyError) as error:
            problems.append(f"{shown} cannot be read: {error}")
            continue
        wanted = sorted(triangles[name] for name in entry["exports"])
        if meshes != wanted:
            problems.append(f"{shown} holds meshes of {meshes} triangles, the exports have {wanted}")
        extra = [name for name in members if not project_member(name) or (name == LAYERS and not entry.get("layer_tools"))]
        if extra:
            problems.append(f"{shown} holds what an unsliced project does not: {', '.join(sorted(extra))}")
        if entry.get("layer_tools") and LAYERS not in members:
            problems.append(f"{shown} has no layer colour change")
        if settings is None:
            # Orca refuses a 3MF of its own without them (it crashed on one, 2026-12-20).
            problems.append(f"{shown} has no settings")
        else:
            problems += [f"{shown}: {problem}" for problem in settings_problems(settings)]
    return problems


def parameter_problems(part: dict) -> list[str]:
    """Each of `parameters` is a value the main source assigns at top level, so the Customizer shows it."""
    parameters = part.get("parameters", [])
    if not isinstance(parameters, list):
        return ["parameters is a list"]
    source = (part["_dir"] / part["source"]).read_text(encoding="utf-8")
    problems = []
    for parameter in parameters:
        name = parameter.get("name") if isinstance(parameter, dict) else None
        if not (isinstance(name, str) and re.fullmatch(r"[A-Za-z_]\w*", name)
                and isinstance(parameter.get("default"), str) and _bilingual(parameter.get("label"))):
            problems.append("a parameter has a name, a default and a label in et and en")
        elif not re.search(rf"^{name}\s*=\s*{re.escape(json.dumps(parameter['default'], ensure_ascii=False))}\s*;", source, re.M):
            problems.append(f"parameter {name} is not assigned its default at top level in {part['source']}")
    return problems


def proof_problems(part: dict) -> list[str]:
    """What is wrong with the proof that a part was printed, which a draft does not have yet."""
    problems = []
    proof = part.get("proof") or {}
    printed = str(proof.get("printed"))
    try:
        valid_date = bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", printed)) and bool(datetime.date.fromisoformat(printed))
    except ValueError:
        valid_date = False
    if not valid_date:
        problems.append("proof.printed is not a YYYY-MM-DD date")
    if not _bilingual(proof.get("use")):
        problems.append("proof.use needs a sentence in et and en")
    if proof.get("photo") and not (part["_dir"] / "published" / proof["photo"]).exists():
        problems.append(f"proof photo published/{proof['photo']} is missing")
    return problems


def published_problems(part: dict) -> list[str]:
    """What is wrong with a published part's files and proof, read with the standard library only."""
    folder = part["_dir"] / "published"
    problems = plate_problems(part)
    if problems:
        return problems
    if part.get("kind") not in ("own", "remix"):
        problems.append("kind is own or remix")
    credit = part.get("credit")
    if part.get("kind") == "remix" and not (_bilingual(credit) and credit.get("links")):
        problems.append("a remix credits its source model in et and en, with links")
    card = folder / str(part.get("card"))
    if not part.get("card") or not card.is_file():
        problems.append('the card picture is missing; set "card": "card.jpg" and run scripts/card.mjs')
    elif card.stat().st_size > CARD_BUDGET:
        problems.append(f"published/{card.name} is over {CARD_BUDGET} bytes")
    for name in plate_pictures(part):
        if not (folder / name).is_file():
            problems.append(f"published/{name} is missing; run scripts/card.mjs {part['id']} --plates")
        elif (folder / name).stat().st_size > PLATE_BUDGET:
            problems.append(f"published/{name} is over {PLATE_BUDGET} bytes")
    if on_shelf(part):
        problems += shelf_problems(part)
    elif "shelf" in part or (folder / SHELF_FILE).exists():
        problems.append(f"an earlier version does not stand on the shelf, so it has no shelf and no published/{SHELF_FILE}")
    problems += parameter_problems(part) + document_problems(part) + game_problems(part)
    build = read_published(part, "build.json")
    if build is None:
        return ["published/build.json is missing or unreadable; run scripts/build.py"]
    if build.get("source_sha256") != source_sha256(part):
        problems.append("the source changed since published/ was built")
    check = read_published(part, "check.json")
    if check is None:
        problems.append("published/check.json is missing or unreadable; run scripts/build.py")
    named = {entry.get("file"): entry.get("sha256") for key in ("exports", "assembly")
             for entry in (check or {}).get(key, []) if isinstance(entry, dict)}
    for name in [export["file"] for export in published_exports(part)] + [item_file(part, item) for item in rendered_items(part)]:
        if not (folder / name).exists():
            problems.append(f"published/{name} is missing")
        elif check is not None and sha256(folder / name) != named.get(name):
            problems.append(f"published/{name} is not the file published/check.json names")
    if check is not None:
        problems += project_problems(part, {entry.get("id"): entry.get("triangles") for entry in check.get("exports", [])
                                            if isinstance(entry, dict)})
    if not part.get("draft"):
        if not plates(part):
            problems.append("a published part needs its replay or plates, or draft: true")
        problems += proof_problems(part)
    for plate in plates(part):
        replay_file = published_replay(part, plate)
        name = f"published/{replay_file.name}"
        if not replay_file.exists():
            problems.append(f"{name} is missing")
            continue
        try:
            meta = replay_format.read_meta(replay_file)
            layers, starts = len(meta["layers"]), meta.get("first_layer", 1)
        except (OSError, EOFError, ValueError, KeyError) as broken:
            problems.append(f"{name} cannot be read: {broken}")
            continue
        first, last = replay_format.layer_span(plate)
        if (first > 1 or last < meta.get("total_layers", last)) and not _bilingual(plate.get("note")):
            problems.append(f"{name} leaves layers out, so its note says which and why, in et and en")
        if "colours" in plate and plate["colours"] != meta.get("tool_colours"):
            problems.append(f"{name} was made with other colours than part.json names; run scripts/replay.py again")
        if starts != first or layers != last - first + 1:
            problems.append(f"{name} runs from layer {starts} over {layers} layers, it must run from {first} to {last}")
    return problems
