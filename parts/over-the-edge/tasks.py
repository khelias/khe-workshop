"""The game's tasks: `python3 tasks.py` checks them and writes tasks.json, which the page plays and cards.py draws.

A task is planks, the plank the lighthouse has to stand on (None: any) and how many cm it gets over the sea. Each plank
weighs as many units as it has centimetres, the lighthouse two, in the middle of the top plank's outermost centimetre.
A tower stands when the weight on every edge it rests on is at least SAFE mm inside it. Each task here needs every plank
it names, reaches as far as they can and has a tower with BEST mm to spare.
"""
from __future__ import annotations

import itertools
import json
from functools import cache
from pathlib import Path

LIGHT, CELL, SAFE, BEST = 2.0, 10, 2.0, 2.7
FIRST = [((4, 5), None, 2), ((6, 7), None, 3), ((5, 7), None, 3), ((7, 9), None, 4), ((8, 9), None, 5),
         ((4, 5, 6), None, 3), ((3, 7, 8), 3, 3), ((6, 7, 9), None, 5), ((3, 6, 7), 3, 3), ((4, 6, 8), 6, 4),
         ((6, 8, 9), 6, 5), ((6, 7, 8), None, 5), ((4, 8, 9), 9, 5), ((5, 7, 9), None, 5), ((6, 7, 8, 9), None, 6),
         ((3, 6, 7, 8), 3, 4), ((4, 5, 8, 9), 4, 5), ((5, 6, 7, 8), 7, 5), ((5, 7, 8, 9), None, 6), ((4, 7, 8, 9), None, 6)]
HARDER = [((7, 8, 9), 7, 5), ((4, 7, 9), 4, 4), ((5, 8, 9), 9, 5), ((3, 6, 8), 3, 3), ((4, 6, 9), 4, 4), ((5, 7, 8), 5, 4),
          ((5, 6, 9), 5, 4), ((5, 6, 8), 6, 4), ((3, 8, 9), 3, 4), ((3, 4, 6), 3, 2), ((4, 7, 8), 4, 4), ((3, 5, 8), 3, 3),
          ((4, 5, 9), 4, 4), ((3, 7, 9), 3, 4), ((5, 7, 8, 9), 5, 5), ((4, 7, 8, 9), 4, 5), ((4, 6, 8, 9), 4, 5),
          ((5, 6, 8, 9), 5, 5), ((3, 7, 8, 9), 3, 5), ((3, 5, 6, 9), 3, 4), ((5, 6, 7, 8, 9), 7, 6), ((4, 6, 7, 8, 9), 7, 6),
          ((3, 5, 6, 8, 9), 3, 5), ((4, 5, 6, 7, 8), 4, 5)]


@cache
def towers(planks: tuple[int, ...]) -> dict[int, list]:
    """Every tower of all these planks that stands, by its reach in cm: (mm to spare, planks from the top down, how far
    each one's outer end is over the edge)."""
    found: dict[int, list] = {}

    def lower(order: tuple[int, ...], i: int, lefts: list[int], mass: float, moment: float, spare: float) -> None:
        # Lefts are in cells from the top plank's outer end; the tower is built downward, then the edge is put under it.
        at, left, length = moment / mass, lefts[i], order[i]
        if i == len(order) - 1:
            for edge in range(left + 1, left + length):
                margin = min(spare, at - left * CELL, edge * CELL - at)
                if margin >= SAFE:
                    found.setdefault(-edge, []).append((round(margin, 1), order, [x + n - edge for x, n in zip(lefts, order)]))
            return
        below = order[i + 1]
        for x in range(left - below + 1, left + length):
            margin = min(spare, at - max(left, x) * CELL, min(left + length, x + below) * CELL - at)
            if margin >= SAFE:
                lower(order, i + 1, [*lefts, x], mass + below, moment + below * (x + below / 2) * CELL, margin)

    for order in itertools.permutations(planks):
        top = order[0]
        lower(order, 0, [-top], top + LIGHT, -top * top / 2 * CELL - LIGHT * CELL / 2, 1e9)
    return found


def right(planks: tuple[int, ...], on: int | None, reach: int) -> list:
    return [tower for tower in towers(planks).get(reach, []) if on in (None, tower[1][0])]


def furthest(planks: tuple[int, ...], on: int | None) -> int:
    return max((reach for reach in towers(planks) if right(planks, on, reach)), default=-99)


def task(number: int, planks: tuple[int, ...], on: int | None, reach: int) -> dict:
    assert furthest(planks, on) == reach, f"{number} is not the furthest reach"
    fewer = [some for k in range(1, len(planks)) for some in itertools.combinations(planks, k)]
    assert all(furthest(some, on) < reach for some in fewer), f"{number} does not need every plank"
    found = sorted(right(planks, on, reach), reverse=True)
    assert found[0][0] >= BEST, f"{number} has only {found[0][0]} mm to spare"
    # From the bottom up: each plank and how far its outer end is over the edge
    answer = [list(pair) for pair in zip(found[0][1], found[0][2])][::-1]
    return {"number": number, "planks": list(planks), "on": on, "reach": reach, "towers": len(found), "answer": answer}


def tasks() -> list[dict]:
    assert len(set(FIRST + HARDER)) == 44
    return [task(number, *entry) for number, entry in enumerate(FIRST + HARDER, 1)]


if __name__ == "__main__":
    rows = tasks()
    Path(__file__).with_name("tasks.json").write_text("[\n" + ",\n".join(json.dumps(row) for row in rows) + "\n]\n", encoding="utf-8")
    print(f"{len(rows)} tasks hold")
