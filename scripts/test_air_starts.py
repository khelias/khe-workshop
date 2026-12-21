#!/usr/bin/env python3
"""The check's search for prints that start in the air, on small made-up meshes.

Standard library only. Run by scripts/check.py (unittest discover), or alone: python3 scripts/test_air_starts.py
"""
from __future__ import annotations

import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check  # noqa: E402


def box(low, high):
    """The twelve triangles of a box, seen from outside."""
    corner = [tuple((low, high)[i >> axis & 1][axis] for axis in range(3)) for i in range(8)]
    sides = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return [tuple(corner[i] for i in triangle) for a, b, c, d in sides for triangle in ((a, b, c), (a, c, d))]


def starts(triangles):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "mesh.stl"
        path.write_bytes(bytes(80) + struct.pack("<I", len(triangles)) + b"".join(
            struct.pack("<12fH", 0, 0, 0, *(value for point in triangle for value in point), 0) for triangle in triangles))
        return check.air_starts(path)


BED = box((0, 0, 0), (20, 20, 1))


class AirStarts(unittest.TestCase):
    def test_a_part_on_the_bed_has_none(self):
        self.assertEqual(starts(BED), [])

    def test_a_part_that_hangs_is_found(self):
        self.assertEqual([point[2] for point in starts(BED + box((5, 5, 3), (9, 9, 4)))], [3])

    def test_a_thin_part_that_hangs_is_found(self):
        self.assertEqual([point[2] for point in starts(BED + box((5, 5, 3), (9, 5.01, 4)))], [3])

    def test_a_sliver_turned_over_by_rounding_is_none(self):
        # On a groove's floor at 0.8 mm: it faces up by a tenth of a micrometre, and down once rounded
        floor = [((2, 2, .8), (8, 2.0008, .8), (8, 8, .8))]
        sliver = [((2, 2, .8), (8, 2.0008, .8), (5, 2.0005 - .00002, .8))]
        self.assertEqual(starts(BED + floor + sliver), [])

    def test_a_sliver_turned_over_in_the_stl_is_none(self):
        # One float32 step below 2, on the same floor
        floor = [((2, 2, .8), (8, 2, .8), (8, 8, .8))]
        sliver = [((2, 2, .8), (8, 2, .8), (5, 2 - 2 ** -23, .8))]
        self.assertEqual(starts(BED + floor + sliver), [])


if __name__ == "__main__":
    unittest.main()
