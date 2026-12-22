#!/usr/bin/env python3
"""Write published/shelf.bin.gz, a part as the index's cabinet draws it: the parts view's items from
the published STLs, with fewer triangles, and the hash of each STL they came from.

Run by hand from the repo root after scripts/build.py, never in the check or CI (ADR-001 point 3):

  uv run --no-project --python 3.12 --with numpy==2.5.5 --with fast-simplification==0.2.0 \
    python -I scripts/shelf.py --all | <part id> ...

A mesh is simplified only as far as it keeps its volume, its box and most of its surface; what
cannot be simplified so keeps more triangles. The file is within workshop.py's SHELF_BUDGET.
"""
from __future__ import annotations

import argparse
import gzip
import json
import struct
import sys
from pathlib import Path

import fast_simplification
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402  the standard library only, so it loads under uv too

TRIANGLES = 14000  # what a whole part aims for, shared among its items by their own counts
FEWEST = 300  # an item this small is left alone
# How much one simplified mesh may differ: its volume, its box against its longest side, its surface.
VOLUME, BOX, SURFACE = 0.02, 0.01, 0.08
UNIT = 0.2  # the library's error limits are absolute; at this scale they suit parts of 40 to 250 mm
RANGE = 32000  # positions are signed 16-bit steps


def load(path: Path) -> tuple[np.ndarray, np.ndarray]:
    data = path.read_bytes()
    count = struct.unpack_from("<I", data, 80)[0]
    if len(data) != 84 + 50 * count:
        raise SystemExit(f"FAIL: {path} is not a binary STL")
    record = np.dtype([("normal", "<3f4"), ("corners", "<9f4"), ("spare", "<u2")])
    corners = np.frombuffer(data, record, count, 84)["corners"].reshape(-1, 3).astype(np.float64)
    points, index = np.unique(corners.round(4), axis=0, return_inverse=True)
    faces = index.reshape(-1, 3)
    whole = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    return points, faces[whole]


def measure(points: np.ndarray, faces: np.ndarray) -> tuple[float, float]:
    """The mesh's volume and surface."""
    a, b, c = (points[faces[:, corner]] for corner in range(3))
    cross = np.cross(b - a, c - a)
    return float((a * cross).sum() / 6), float(np.linalg.norm(cross, axis=1).sum() / 2)


def keeps_shape(points: np.ndarray, faces: np.ndarray, small: np.ndarray, small_faces: np.ndarray) -> bool:
    volume, surface = measure(points, faces)
    new_volume, new_surface = measure(small, small_faces)
    moved = np.abs(np.concatenate([small.min(0) - points.min(0), small.max(0) - points.max(0)])).max()
    return (abs(new_volume / volume - 1) < VOLUME and moved < BOX * np.ptp(points, axis=0).max()
            and -SURFACE < new_surface / surface - 1 < SURFACE / 8)


def simplify(points: np.ndarray, faces: np.ndarray, target: int) -> tuple[np.ndarray, np.ndarray]:
    """The mesh with about `target` triangles, or as few as keep its shape."""
    best = points, faces
    for eagerness in (1, 3, 5):
        wanted = target
        while wanted < len(best[1]):
            small, small_faces = fast_simplification.simplify(
                (points * UNIT).astype(np.float32), faces.astype(np.int32), target_count=wanted, agg=eagerness)
            small = small.astype(np.float64) / UNIT
            if keeps_shape(points, faces, small, small_faces):
                best = small, small_faces
                break
            wanted = int(wanted * 1.4)
        if len(best[1]) < target * 1.3:
            break
    return best


def pack(part: dict) -> bytes:
    files = [ws.item_file(part, item) for item in ws.shelf_items(part)]
    folder = part["_dir"] / "published"
    meshes = [load(folder / name) for name in files]
    total = sum(len(faces) for _, faces in meshes)
    small = [simplify(points, faces, max(FEWEST, TRIANGLES * len(faces) // total)) for points, faces in meshes]
    step = max(np.abs(points).max() for points, _ in small) / RANGE
    items, body = [], b""
    for name, (points, faces) in zip(files, small):
        steps = np.round(points / step).astype(np.int32)
        # Each axis apart, as differences: they repeat more, so gzip makes less of them.
        body += np.diff(steps, axis=0, prepend=0).astype("<i2").T.tobytes()
        body += np.diff(faces.reshape(-1), prepend=0).astype("<i4").tobytes()
        items.append({"file": name, "sha256": ws.sha256(folder / name), "vertices": len(points), "triangles": len(faces)})
    head = json.dumps({"step": step, "items": items}, separators=(",", ":")).encode()
    return gzip.compress(ws.SHELF_MAGIC + struct.pack("<I", len(head)) + head + body, 9, mtime=0)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("ids", nargs="*", metavar="part id")
    parser.add_argument("--all", action="store_true", help="every published part")
    args = parser.parse_args()
    parts = {part["id"]: part for part in ws.load_parts() if part.get("published")}
    unknown = [name for name in args.ids if name not in parts]
    if unknown or not (args.all or args.ids):
        parser.error(f"not a published part: {', '.join(unknown)}" if unknown else "name a part, or --all")
    failed = False
    for part in parts.values() if args.all else [parts[name] for name in args.ids]:
        data = pack(part)
        if len(data) > ws.SHELF_BUDGET:
            print(f"FAIL {part['id']}: {len(data)} bytes, the budget is {ws.SHELF_BUDGET}", file=sys.stderr)
            failed = True
            continue
        (part["_dir"] / "published" / ws.SHELF_FILE).write_bytes(data)
        print(f"wrote {part['id']}, {len(data)} bytes", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
