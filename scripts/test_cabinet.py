"""What the check refuses of the index's cabinet: stale data, too much of it, a missing or heavy opening picture.

check.py runs this with the other tests; alone: python3 scripts/test_cabinet.py
"""
from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402

FIXTURE = ws.ROOT / "web" / "test" / "fixtures" / "draft-part"


class Cabinet(unittest.TestCase):
    def setUp(self) -> None:
        self.folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.folder)

    def part(self) -> dict:
        shutil.copytree(FIXTURE, self.folder / "part")
        return {**ws.json.loads((FIXTURE / "part.json").read_text(encoding="utf-8")), "_dir": self.folder / "part"}

    def test_data_from_another_stl(self) -> None:
        part = self.part()
        self.assertEqual(ws.shelf_problems(part), [])
        stl = part["_dir"] / "published" / ws.item_file(part, ws.shelf_items(part)[0])
        whole = stl.read_bytes()
        stl.write_bytes(stl.read_bytes() + b"\0")
        self.assertIn("was made from other files", ws.shelf_problems(part)[0])
        stl.write_bytes(whole)
        data = part["_dir"] / "published" / ws.SHELF_FILE
        data.write_bytes(data.read_bytes()[:-200])
        self.assertIn("cannot be read", ws.shelf_problems(part)[0], "a file cut short")

    def test_an_item_drawn_from_the_same_stl_twice(self) -> None:
        part = self.part()
        items = part["assembly"]["items"]
        part["assembly"]["items"] = [*items, {**items[0], "id": "again"}]
        self.assertIn("was made from other files", ws.shelf_problems(part)[0])

    def test_all_the_data_together(self) -> None:
        part = {**self.part(), "published": True}
        self.assertEqual(ws.cabinet_problems([part]), [])
        with mock.patch.object(ws, "CABINET_BUDGET", 10):
            self.assertIn("the budget is 10", ws.cabinet_problems([part])[0])

    def test_opening_pictures(self) -> None:
        parts = [{"published": True}] * 7 + [{"published": False}]
        pictures = self.folder / "web" / "shelf"
        pictures.mkdir(parents=True)
        with mock.patch.object(ws, "ROOT", self.folder):
            for shape in ("5x2", "3x3"):
                (pictures / f"box-{shape}.webp").write_bytes(b"a picture")
            self.assertEqual(ws.box_problems(parts), ["web/shelf/box-2x4.webp is missing; run scripts/card.mjs --box"])
            (pictures / "box-2x4.webp").write_bytes(bytes(ws.BOX_BUDGET + 1))
            self.assertEqual(ws.box_problems(parts), [f"web/shelf/box-2x4.webp is over {ws.BOX_BUDGET} bytes"])


if __name__ == "__main__":
    unittest.main()
