#!/usr/bin/env python3
"""The KHE calendar's board: every weekday, day and month can be laid, and the labels run round it in order.

Standard library only. Run by scripts/check.py (unittest discover), which counts the solutions of 40 dates against
parts/khe-calendar/counts.json, the counts of all 2604. All of them, in about two minutes, after a change to layout.scad:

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

LAYOUT = Path(__file__).resolve().parent.parent / "parts" / "khe-calendar" / "layout.scad"
LISTS = ws.scad_lists(LAYOUT)
CELLS = [tuple(cell) for cell in LISTS["cells"]]
MONTHS, DAYS, WEEKDAYS, BLANKS, PIECES = (LISTS[name] for name in ("months", "days", "weekdays", "blanks", "pieces"))
COUNTS = json.loads((LAYOUT.parent / "counts.json").read_text())  # by month, day and weekday, Monday first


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


def solutions(dates):
    """How many ways the nine pieces cover all but each (month, day, weekday)."""
    by_lowest = [[[] for _ in CELLS] for _ in PIECES]
    for piece, lowest in zip(PIECES, by_lowest):
        for mask in placements(piece):
            lowest[(mask & -mask).bit_length() - 1].append(mask)
    full = (1 << len(CELLS)) - 1

    def count(covered, left):
        if covered == full:
            return 1
        free = (~covered & (covered + 1)).bit_length() - 1
        return sum(count(covered | mask, left - {k}) for k in left for mask in by_lowest[k][free] if not mask & covered)

    return [count(1 << MONTHS[m] | 1 << DAYS[d] | 1 << WEEKDAYS[w], frozenset(range(len(PIECES)))) for m, d, w in dates]


class Board(unittest.TestCase):
    def test_cells_are_a_hexagon_of_side_3(self):
        rings = [max(max(abs(a), abs(b), abs(a + b)) for a, b in corners(cell)) for cell in CELLS]
        self.assertEqual((len(CELLS), len(set(CELLS)), max(rings)), (54, 54, 3))

    def test_every_cell_has_one_label(self):
        self.assertEqual((len(MONTHS), len(DAYS), len(WEEKDAYS)), (12, 31, 7))
        self.assertEqual(sorted(MONTHS + DAYS + WEEKDAYS + BLANKS), list(range(54)))

    def test_months_and_days_run_clockwise_from_the_top(self):
        for ring in (MONTHS, DAYS[:30]):
            angles = [clock(i) for i in ring]
            self.assertEqual(angles, sorted(angles))

    def test_weekdays_monday_to_saturday_run_clockwise_round_the_middle(self):
        angles = [clock(i) for i in WEEKDAYS[:6]]
        self.assertEqual(angles, sorted(angles))

    def test_pieces_lie_on_thursday_24_december(self):
        self.assertEqual(sorted(sum(PIECES, []) + [MONTHS[11], DAYS[23], WEEKDAYS[3]]), list(range(54)))

    def test_the_counts_say_that_every_date_can_be_laid(self):
        counts = [n for month in COUNTS for day in month for n in day]
        self.assertEqual((len(counts), min(counts), max(counts), COUNTS[11][23][3]), (2604, 1, 77, 1))

    def test_a_sample_of_dates_has_as_many_solutions_as_the_counts_say(self):
        dice = random.Random(24)
        dates = [(11, 23, 3), *((dice.randrange(12), dice.randrange(31), dice.randrange(7)) for _ in range(39))]
        self.assertEqual(solutions(dates), [COUNTS[m][d][w] for m, d, w in dates])


if __name__ == "__main__":
    if "--all" in sys.argv:
        every = [(m, d, w) for m in range(12) for d in range(31) for w in range(7)]
        wrong = [date for date, n in zip(every, solutions(every)) if n != COUNTS[date[0]][date[1]][date[2]]]
        print(f"{len(every)} dates counted, {len(wrong)} unlike counts.json")
        sys.exit(bool(wrong))
    unittest.main()
