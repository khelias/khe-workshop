#!/usr/bin/env python3
"""The zip for a game portal holds the game alone, with nothing of the site.

Standard library only. Run by scripts/check.py (unittest discover), or alone: python3 scripts/test_portal_build.py
"""
from __future__ import annotations

import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import portal_build  # noqa: E402
import workshop as ws  # noqa: E402


class PortalBuild(unittest.TestCase):
    def test_the_game_stands_alone(self):
        built = portal_build.files(next(part for part in ws.load_parts() if part["id"] == "over-the-edge"))
        text = {name: data.decode() for name, data in built.items() if name.endswith((".html", ".js", ".css", ".txt"))}
        for name, content in text.items():
            self.assertNotIn("khe.ee", content, name)
            self.assertIsNone(re.search(r"""(?:href|src)=["']/|url\(["']?/|from ["']/|<a\s""", content), name)
        self.assertNotIn("data-game-big", text["index.html"])
        self.assertNotIn('"steps"', text["index.html"])
        # CrazyGames' limits.
        self.assertLess(len(built), 1000)
        self.assertLess(sum(map(len, built.values())), 20 * 1000 * 1000)
        for target in re.findall(r"""(?:href|src)="([^"#]+)""", text["index.html"]):
            self.assertIn(target, built)


if __name__ == "__main__":
    unittest.main()
