#!/usr/bin/env python3
"""Write web/game/blind-scale.json: each printed shape of Blind Scale once, at its own origin, for the live game on its page.

By hand after a change to the part, once scripts/build.py has written its STLs; never in the check or CI (ADR-001 point 3):

  python3 scripts/game_shapes.py

A shape is a render of the source's mode "shape". Its points are 16-bit steps within its box and its normals one byte a side,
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

PART = "blind-scale"
SMOOTH = math.cos(math.radians(40))
SHAPES = {name: {"what": name} for name in ("bat", "cup", "bar", "moon", "ground", "rack", "moth", "spots", "moon-sign", "star-sign")}
SHAPES |= {f"number-{n}": {"what": "number", "n": n} for n in range(3, 10)}


def packed(faces: list[tuple]) -> dict:
    """The faces as indexed points, a point apart for each normal it has."""
    normals, solid = [], []
    for a, b, c in faces:
        u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
        normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        if (area := math.hypot(*normal)) > 1e-9:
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


def main() -> int:
    if not ws.require_openscad():
        return 2
    part = next(part for part in ws.load_parts() if part["id"] == PART)
    shapes = {}
    with tempfile.TemporaryDirectory() as folder:
        for name, defines in SHAPES.items():
            stl = Path(folder) / f"{name}.stl"
            ws.render_or_exit(part, stl, {"mode": "shape", "$fn": 24, **defines}, f"shape {name}")
            shapes[name] = packed([(t[:3], t[3:6], t[6:]) for t in ws.facets(stl)])
    published = part["_dir"] / "published"
    names = sorted({ws.item_file(part, item) for item in part["assembly"]["items"]})
    out = ws.ROOT / ws.GAME_PICTURES / ws.GAME_SHAPES
    out.write_text(json.dumps({"stl": {PART: {name: ws.sha256(published / name) for name in names}}, "shapes": shapes}, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {out.relative_to(ws.ROOT)}, {out.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
