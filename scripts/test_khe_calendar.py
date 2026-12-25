#!/usr/bin/env python3
"""The KHE calendar's boards: every day can be laid on each version, and the labels run round it in order.

Standard library only. Run by scripts/check.py (unittest discover), which counts the solutions of version 2's 40 sample dates and
of all version 1's 372 against each part's counts.json. All 2604 of version 2, in about two minutes, after a change to its layout.scad:

  python3 scripts/test_khe_calendar.py --all
"""
from __future__ import annotations

import json
import math
import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402


def corners(cell):
    a, b, t = cell
    return [(a + 1, b), (a + 1, b + 1), (a, b + 1)] if t else [(a, b), (a + 1, b), (a, b + 1)]


def cell_of(points):
    low = min(a for a, _ in points), min(b for _, b in points)
    return (*low, 0 if low in points else 1)


class Board:
    def __init__(self, part):
        lists = ws.scad_lists(ws.PARTS / part / "layout.scad")
        self.cells = [tuple(cell) for cell in lists["cells"]]
        self.months, self.days, self.blanks, self.pieces = (lists[name] for name in ("months", "days", "blanks", "pieces"))
        self.weekdays = lists.get("weekdays", [])
        self.counts = json.loads((ws.PARTS / part / "counts.json").read_text())  # by month, day and, in version 2, weekday, Monday first

    def clock(self, index):
        """Where a cell lies seen from the board's middle, in degrees clockwise from the top."""
        a, b = (sum(axis) / 3 for axis in zip(*corners(self.cells[index])))
        return math.degrees(math.atan2(b * math.sqrt(3) / 2, -a - b / 2)) % 360

    def placements(self, piece):
        """Bit masks of every way the piece, turned or flipped, lies on the board."""
        place = {cell: i for i, cell in enumerate(self.cells)}
        shape, masks = [corners(self.cells[i]) for i in piece], set()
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

    def solutions(self, days):
        """How many ways the pieces cover all but each day's open cells."""
        by_lowest = [[[] for _ in self.cells] for _ in self.pieces]
        for piece, lowest in zip(self.pieces, by_lowest):
            for mask in self.placements(piece):
                lowest[(mask & -mask).bit_length() - 1].append(mask)
        full = (1 << len(self.cells)) - 1

        def count(covered, left):
            if covered == full:
                return 1
            free = (~covered & (covered + 1)).bit_length() - 1
            return sum(count(covered | mask, left - {k}) for k in left for mask in by_lowest[k][free] if not mask & covered)

        return [count(sum(1 << cell for cell in cells), frozenset(range(len(self.pieces)))) for cells in days]


V2, V1 = Board("khe-calendar"), Board("khe-calendar-v1")


def open_on(dates):
    return [(V2.months[m], V2.days[d], V2.weekdays[w]) for m, d, w in dates]


class Boards(unittest.TestCase):
    def test_cells_are_a_hexagon_of_side_3_and_the_first_has_the_cube_in_its_middle(self):
        for board, size, inner in ((V2, 54, 1), (V1, 48, 2)):
            rings = [max(max(abs(a), abs(b), abs(a + b)) for a, b in corners(cell)) for cell in board.cells]
            self.assertEqual((len(board.cells), len(set(board.cells)), min(rings), max(rings)), (size, size, inner, 3))

    def test_every_cell_has_one_label(self):
        self.assertEqual([(len(board.months), len(board.days), len(board.weekdays), len(board.pieces)) for board in (V2, V1)], [(12, 31, 7, 9), (12, 31, 0, 8)])
        for board in (V2, V1):
            self.assertEqual(sorted(board.months + board.days + board.weekdays + board.blanks), list(range(len(board.cells))))

    def test_months_and_days_run_clockwise_from_the_top(self):
        for board in (V2, V1):
            for ring in (board.months, board.days[:30]):
                angles = [board.clock(i) for i in ring]
                self.assertEqual(angles, sorted(angles))

    def test_weekdays_monday_to_saturday_run_clockwise_round_the_middle(self):
        angles = [V2.clock(i) for i in V2.weekdays[:6]]
        self.assertEqual(angles, sorted(angles))

    def test_pieces_lie_on_thursday_24_december(self):
        for board in (V2, V1):
            self.assertEqual(sorted(sum(board.pieces, []) + [board.months[11], board.days[23], *board.weekdays[3:4]]), list(range(len(board.cells))))

    def test_the_counts_say_that_every_date_can_be_laid(self):
        counts = [n for month in V2.counts for day in month for n in day]
        self.assertEqual((len(counts), min(counts), max(counts), V2.counts[11][23][3]), (2604, 1, 77, 1))
        counts = [n for month in V1.counts for n in month]
        self.assertEqual((len(counts), min(counts), max(counts)), (372, 1, 27))

    def test_a_sample_of_dates_has_as_many_solutions_as_the_counts_say(self):
        dice = random.Random(24)
        dates = [(11, 23, 3), *((dice.randrange(12), dice.randrange(31), dice.randrange(7)) for _ in range(39))]
        self.assertEqual(V2.solutions(open_on(dates)), [V2.counts[m][d][w] for m, d, w in dates])

    def test_version_1_has_as_many_solutions_on_every_date_as_its_counts_say(self):
        found = V1.solutions([(month, day) for month in V1.months for day in V1.days])
        self.assertEqual(found, [n for month in V1.counts for n in month])


if __name__ == "__main__":
    if "--all" in sys.argv:
        every = [(m, d, w) for m in range(12) for d in range(31) for w in range(7)]
        wrong = [date for date, n in zip(every, V2.solutions(open_on(every))) if n != V2.counts[date[0]][date[1]][date[2]]]
        print(f"{len(every)} dates counted, {len(wrong)} unlike counts.json")
        sys.exit(bool(wrong))
    unittest.main()
