#!/usr/bin/env python3
"""The Estonia puzzle's cut: its pieces and the heart fill the land in one way only.

Standard library only. Run by scripts/check.py (unittest discover), or alone: python3 scripts/test_estonia_puzzle.py
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402

LAYOUT = Path(__file__).resolve().parent.parent / "parts" / "estonia-puzzle" / "layout.scad"
LISTS = ws.scad_lists(LAYOUT)
PIECES = [frozenset(map(tuple, piece)) for piece in (*LISTS["pieces"], LISTS["heart"])]
LAND = sorted(cell for piece in PIECES for cell in piece)


def shapes(piece):
    """The piece in every turn and flip, each with its lowest cell at the origin."""
    found = set()
    for flipped in (piece, {(-x, y) for x, y in piece}):
        for _ in range(4):
            flipped = {(-y, x) for x, y in flipped}
            low_x, low_y = min(flipped)
            found.add(frozenset((x - low_x, y - low_y) for x, y in flipped))
    return found


def packings(land, pieces):
    """Every way to fill the land, lowest free cell first: for each, which piece covers each cell."""
    place = {cell: i for i, cell in enumerate(land)}
    by_lowest = [[[] for _ in pieces] for _ in land]
    for k, piece in enumerate(pieces):
        for shape in shapes(piece):
            for i, (x, y) in enumerate(land):
                laid = [(x + dx, y + dy) for dx, dy in shape]
                if all(cell in place for cell in laid):
                    by_lowest[i][k].append(sum(1 << place[cell] for cell in laid))
    full, found = (1 << len(land)) - 1, []

    def lay(covered, masks):
        if covered == full:
            found.append([frozenset(cell for cell in land if mask >> place[cell] & 1) for _, mask in sorted(masks.items())])
            return
        free = (~covered & (covered + 1)).bit_length() - 1
        for k, laid in enumerate(by_lowest[free]):
            if k not in masks:
                for mask in laid:
                    if not mask & covered:
                        lay(covered | mask, {**masks, k: mask})

    lay(0, {})
    return found


class Cut(unittest.TestCase):
    def test_the_search_finds_every_packing(self):
        # Three dominoes fill 2 x 3 in three ways, each with the dominoes in six orders
        board = [(x, y) for x in range(3) for y in range(2)]
        self.assertEqual(len(packings(board, [frozenset({(0, 0), (1, 0)})] * 3)), 18)
        # An L fills its mirror image only when flipped
        ell = frozenset({(0, 0), (0, 1), (0, 2), (1, 0)})
        self.assertEqual(len(packings(sorted((-x, y) for x, y in ell), [ell])), 1)

    def test_no_cell_is_used_twice(self):
        self.assertEqual(len(LAND), len(set(LAND)))

    def test_each_piece_is_in_one_piece(self):
        for piece in PIECES:
            reached, todo = set(), [min(piece)]
            while todo:
                x, y = todo.pop()
                if (x, y) in piece and (x, y) not in reached:
                    reached.add((x, y))
                    todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
            self.assertEqual(reached, piece)

    def test_no_two_pieces_are_the_same(self):
        self.assertEqual(len({frozenset(shapes(piece)) for piece in PIECES}), len(PIECES))

    def test_every_piece_prints_once(self):
        self.assertEqual(sorted(piece for row in LISTS["rows"] for piece, _ in row), list(range(len(LISTS["pieces"]))))

    def test_the_cut_is_the_only_packing(self):
        self.assertEqual(packings(LAND, PIECES), [PIECES])

    def test_the_heart_alone_fits_the_mainland_in_a_hundred_places(self):
        mainland = set(LAND) - PIECES[-2] - PIECES[-3]
        places = [1 for shape in shapes(PIECES[-1]) for x, y in LAND if all((x + dx, y + dy) in mainland for dx, dy in shape)]
        self.assertEqual(len(places), 100)


if __name__ == "__main__":
    unittest.main()
