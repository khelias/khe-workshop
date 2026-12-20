#!/usr/bin/env python3
"""The relief map spec's validator on good and bad specs, and every committed spec (ADR-004).

Standard library only: it imports parts/relief-map/spec.py, never prep.py. Run by scripts/check.py (unittest discover),
or alone: python3 scripts/test_relief_spec.py
"""
from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "parts" / "relief-map"))
import spec as specs  # noqa: E402

COUNTRY = {
    "spec_version": 1, "id": "made-up", "area": {"kind": "country", "adm0_a3": "LVA"},
    "marks": [{"place": [57.15, 24.85], "label": "SIGULDA"}],
    "parts": [{"name": "base", "layers": ["base"], "slot": 2}, {"name": "land", "layers": ["land"], "slot": 1},
              {"name": "inlay", "layers": ["borders", "marks"], "slot": 2}],
    "colours": {"1": "#ffffff", "2": "#2e7d4f"},
}
CITY = {
    "spec_version": 1, "id": "made-up-city", "area": {"kind": "city", "centre": [59.437, 24.745], "size_km": [3, 3]},
    "parts": [{"name": "base", "layers": ["base", "water"], "slot": 1}, {"name": "land", "layers": ["land"], "slot": 2},
              {"name": "streets", "layers": ["streets", "rivers", "marks"], "slot": 3},
              {"name": "buildings", "layers": ["buildings"], "slot": 4}],
    "colours": {"1": "#2b4a6f", "2": "#eeece6", "3": "#b5373a", "4": "#ffffff"},
}


def committed_specs() -> list[Path]:
    return sorted([*ROOT.glob("parts/*/map.json"), *ROOT.glob("parts/relief-map/examples/*.json")])


class SpecTest(unittest.TestCase):
    def bad(self, spec: dict, words: str) -> None:
        with self.assertRaises(specs.SpecError) as raised:
            specs.resolve(spec)
        self.assertIn(words, str(raised.exception))

    def test_good_specs_fill_their_tier(self) -> None:
        country = specs.resolve(COUNTRY)
        self.assertEqual(country["frame"]["kind"], "outline")
        self.assertEqual(country["grid"]["cell_mm"], 0.5)
        self.assertEqual(country["marks"][0]["shape"], "heart")
        city = specs.resolve(CITY)
        self.assertEqual(city["frame"]["kind"], "rect")
        self.assertTrue(city["layers"]["buildings"])

    def test_a_spec_overrides_one_field_and_keeps_the_rest(self) -> None:
        spec = copy.deepcopy(COUNTRY)
        spec["frame"] = {"width_mm": 3}
        frame = specs.resolve(spec)["frame"]
        self.assertEqual((frame["width_mm"], frame["kind"], frame["grow_mm"]), (3, "outline", 0.4))

    def test_bad_specs_name_the_field(self) -> None:
        cases = [
            ({"area": {"kind": "planet"}}, "spec.area.kind"),
            ({"area": {"kind": "country", "adm0_a3": "lv"}}, "spec.area.adm0_a3"),
            ({"size_mm": 400}, "spec.size_mm"),
            ({"scale": 1000000, "size_mm": 200}, "both scale and size_mm"),
            ({"colours": {"1": "white", "2": "#2e7d4f"}}, "spec.colours.1"),
            ({"colours": {"1": "#ffffff"}}, "no colour for slot 2"),
            ({"marks": [{"place": [57.15, 24.85], "label": "X" * 30}]}, "longer than 24"),
            ({"frame": {"kind": "circle"}}, "spec.frame.kind is 'circle'"),
            ({"layers": {"rivers": True}}, "leaves out the layers rivers"),
            ({"layers": {"streets": True}}, "streets is for a city"),
            ({"unknown": 1}, "spec.unknown is not a spec field"),
        ]
        for change, words in cases:
            with self.subTest(words=words):
                self.bad({**copy.deepcopy(COUNTRY), **change}, words)
        twice = copy.deepcopy(COUNTRY)
        twice["parts"][1]["layers"] = ["land", "borders"]
        self.bad(twice, "puts the layer borders in two parts")
        city = copy.deepcopy(CITY)
        del city["area"]["size_km"]
        self.bad(city, "needs one of size_km and radius_km")
        city = copy.deepcopy(CITY)
        city["frame"] = {"kind": "outline"}
        self.bad(city, "outline is not for a city")

    def test_every_committed_spec_is_valid(self) -> None:
        found = committed_specs()
        self.assertTrue(found)
        for path in found:
            with self.subTest(spec=str(path.relative_to(ROOT))):
                specs.resolve(json.loads(path.read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()
