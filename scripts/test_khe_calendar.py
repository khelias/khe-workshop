#!/usr/bin/env python3
"""The KHE calendar's board: every month and day can be laid, and the labels run round it in order.

Standard library only. Run by scripts/check.py (unittest discover), or alone: python3 scripts/test_khe_calendar.py
"""
from __future__ import annotations

import json
import math
import re
import unittest
from pathlib import Path

LAYOUT = Path(__file__).resolve().parent.parent / "parts" / "khe-calendar" / "layout.scad"
LISTS = {name: json.loads(value) for name, value in re.findall(r"^(\w+) = (.*);$", LAYOUT.read_text(), re.M)}
CELLS = [tuple(cell) for cell in LISTS["cells"]]
MONTHS, DAYS, BLANKS, PIECES = (LISTS[name] for name in ("months", "days", "blanks", "pieces"))


def corners(cell):
    a, b, t = cell
    return [(a + 1, b), (a + 1, b + 1), (a, b + 1)] if t else [(a, b), (a + 1, b), (a, b + 1)]


def cell_of(points):
    low = min(a for a, _ in points), min(b for _, b in points)
    return (*low, 0 if low in points else 1)


def clock(index):
    """Where a cell lies seen from the board's middle, in degrees clockwise from the top."""
    a, b = (sum(axis) / 3 for axis in zip(*corners(CELLS[index])))
    return math.degrees(math.atan2(b * math.sqrt(3) / 2, -a - b / 2)) % 360


def placements(piece):
    """Bit masks of every way the piece, turned or flipped, lies on the board."""
    place = {cell: i for i, cell in enumerate(CELLS)}
    shape, masks = [corners(CELLS[i]) for i in piece], set()
    for _ in range(2):
        for _ in range(6):
            shape = [[(-b, a + b) for a, b in points] for points in shape]
            for da in range(-6, 7):
                for db in range(-6, 7):
                    laid = [cell_of([(a + da, b + db) for a, b in points]) for points in shape]
                    if all(cell in place for cell in laid):
                        masks.add(sum(1 << place[cell] for cell in laid))
        shape = [[(b, a) for a, b in points] for points in shape]
    return masks


class Board(unittest.TestCase):
    def test_cells_are_a_hexagon_of_side_3_without_its_middle(self):
        rings = [max(max(abs(a), abs(b), abs(a + b)) for a, b in corners(cell)) for cell in CELLS]
        self.assertEqual((len(CELLS), len(set(CELLS))), (48, 48))
        self.assertEqual(set(rings), {2, 3})

    def test_every_cell_has_one_label(self):
        self.assertEqual((len(MONTHS), len(DAYS)), (12, 31))
        self.assertEqual(sorted(MONTHS + DAYS + BLANKS), list(range(48)))

    def test_months_and_days_run_clockwise_from_the_top(self):
        for ring in (MONTHS, DAYS[:30]):
            angles = [clock(i) for i in ring]
            self.assertEqual(angles, sorted(angles))

    def test_pieces_lie_on_24_december(self):
        self.assertEqual(sorted(sum(PIECES, []) + [MONTHS[11], DAYS[23]]), list(range(48)))

    def test_every_month_and_day_can_be_laid(self):
        by_lowest = [[[] for _ in CELLS] for _ in PIECES]
        for piece, lowest in zip(PIECES, by_lowest):
            for mask in placements(piece):
                lowest[(mask & -mask).bit_length() - 1].append(mask)
        full = (1 << 48) - 1

        def count(covered, left):
            if covered == full:
                return 1
            free = (~covered & (covered + 1)).bit_length() - 1
            return sum(count(covered | mask, left - {k}) for k in left for mask in by_lowest[k][free] if not mask & covered)

        counts = [count(1 << month | 1 << day, frozenset(range(8))) for month in MONTHS for day in DAYS]
        self.assertEqual((min(counts), max(counts)), (1, 27))


if __name__ == "__main__":
    unittest.main()
