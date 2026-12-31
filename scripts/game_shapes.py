#!/usr/bin/env python3
"""Write web/game/<part>.json for each game played live: each printed shape once, at its own origin.

By hand after a change to the part, once scripts/build.py has written its STLs; never in the check or CI (ADR-001 point 3):

  python3 scripts/game_shapes.py [<part>]

A shape is a render of the source's mode "shape", or of the mode it names itself. Its points are 16-bit steps within its box and its normals one byte a side,
smooth where faces meet at under 40 degrees. The file names the hash of every STL of the part, so the check knows when it is old.
"""
from __future__ import annotations

import base64
import json
import math
import sys
import tempfile
from array import array
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402

SMOOTH = math.cos(math.radians(40))
TOP_ONLY = {"labels-et", "labels-en", "months-et", "months-en", "days", "lines", "mark", "road", "daisy"}  # lie flat on the board, so only their upper side is seen
SHAPES = {
    "blind-scale": {name: {"what": name} for name in ("bat", "cup", "bar", "moon", "ground", "rack", "moth", "spots", "moon-sign", "star-sign")}
    | {f"number-{n}": {"what": "number", "n": n} for n in range(3, 10)},
    "estonia-puzzle": {name: {"mode": name} for name in ("base", "sea", "cube")}
    | {f"piece-{k + 1}": {"mode": "placed", "piece": k} for k in range(9)},
    "khe-calendar": {name: {"part": name, "$fn": 16} for name in ("blue", "edges", "stand")}
    | {f"labels-{lang}": {"part": "labels", "language": lang} for lang in ("et", "en")}
    | {f"piece-{k + 1}": {"part": "piece", "piece": k, "$fn": 16} for k in range(9)},
    "khe-calendar-v1": {name: {"part": name} for name in ("floor", "rim", "mark", "lines", "days")}
    | {f"months-{lang}": {"part": "months", "language": lang} for lang in ("et", "en")}
    | {f"piece-{k + 1}": {"part": "piece", "piece": k} for k in range(8)},
    "windmill": {name: {"what": name} for name in ("board", "peg", "crank-peg", "road", "daisy", "gear", "stone", "handle", "wheel", "tower", "sails", "cloth", "roof")},
}
assert set(SHAPES) == set(ws.LIVE_GAMES)


def packed(faces: list[tuple], top: bool = False) -> dict:
    """The faces as indexed points, a point apart for each normal it has; with `top` only those that face up."""
    normals, solid = [], []
    for a, b, c in faces:
        u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
        normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        if (area := math.hypot(*normal)) > 1e-9 and (not top or normal[2] > 0.9 * area):
            solid.append((a, b, c))
            normals.append((normal, area))
    key = lambda p: tuple(round(value * 500) for value in p)  # noqa: E731
    around: dict[tuple, list[int]] = {}
    for i, face in enumerate(solid):
        for p in face:
            around.setdefault(key(p), []).append(i)
    points, index, seen = [], [], {}
    for i, face in enumerate(solid):
        normal, area = normals[i]
        for p in face:
            near = [normals[j] for j in around[key(p)]]
            near = [n for n, size in near if sum(n[k] * normal[k] for k in range(3)) > SMOOTH * size * area]
            total = [sum(n[k] for n in near) for k in range(3)]
            length = math.hypot(*total)
            corner = (key(p), tuple(round(value / length * 127) for value in total))
            if corner not in seen:
                seen[corner] = len(points)
                points.append((p, corner[1]))
            index.append(seen[corner])
    if len(points) > 65535:
        raise SystemExit("FAIL: a shape has more points than a 16-bit index reaches")
    low = [min(p[k] for p, _ in points) for k in range(3)]
    size = [max(max(p[k] for p, _ in points) - low[k], 1e-6) for k in range(3)]

    def text(kind: str, values) -> str:
        numbers = array(kind, values)
        if sys.byteorder == "big":
            numbers.byteswap()
        return base64.b64encode(numbers.tobytes()).decode()
    return {"low": [round(value, 4) for value in low], "size": [round(value, 4) for value in size],
            "points": text("H", (round((p[k] - low[k]) / size[k] * 65535) for p, _ in points for k in range(3))),
            "normals": text("b", (value for _, normal in points for value in normal)), "index": text("H", index)}


def write(part: dict) -> None:
    shapes = {}
    with tempfile.TemporaryDirectory() as folder:
        for name, defines in SHAPES[part["id"]].items():
            stl = Path(folder) / f"{name}.stl"
            ws.render_or_exit(part, stl, {"mode": "shape", "$fn": 24, **defines}, f"shape {name}")
            shapes[name] = packed([(t[:3], t[3:6], t[6:]) for t in ws.facets(stl)], name in TOP_ONLY)
    published = part["_dir"] / "published"
    names = sorted({ws.item_file(part, item) for item in part["assembly"]["items"]})
    out = ws.ROOT / ws.GAME_PICTURES / ws.game_shapes(part)
    out.write_text(json.dumps({"stl": {part["id"]: {name: ws.sha256(published / name) for name in names}}, "shapes": shapes}, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {out.relative_to(ws.ROOT)}, {out.stat().st_size} bytes")


def main() -> int:
    if not ws.require_openscad():
        return 2
    asked = sys.argv[1:] or list(SHAPES)
    if unknown := set(asked) - set(SHAPES):
        raise SystemExit(f"FAIL: no live game in {', '.join(sorted(unknown))}")
    for part in ws.load_parts():
        if part["id"] in asked:
            write(part)
    return 0


if __name__ == "__main__":
    sys.exit(main())
