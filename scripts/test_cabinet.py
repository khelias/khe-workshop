"""What the check refuses beside the STLs: stale data for the index, pictures of the shelf or a game that are old, missing or heavy,
and a document that is no PDF, lacks a language or is heavy.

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

    def test_the_shelf_s_picture(self) -> None:
        part = {**self.part(), "published": True}
        name = ws.item_file(part, ws.shelf_items(part)[0])
        folder = self.folder / ws.SHELF_PICTURES
        folder.mkdir(parents=True)

        def draw(ids: list[str], digest: str) -> None:
            (folder / "shelf.json").write_text(ws.json.dumps({"shapes": {"wide": {}}, "stl": {key: {name: digest} for key in ids}}), encoding="utf-8")
        with mock.patch.object(ws, "ROOT", self.folder):
            self.assertIn("no picture of its shelf", ws.shelf_picture_problems([part])[0])
            for file in ws.shelf_picture_names(["wide"]):
                (folder / file).write_bytes(b"a picture")
            fresh = ws.sha256(part["_dir"] / "published" / name)
            draw([part["id"]], fresh)
            self.assertEqual(ws.shelf_picture_problems([part]), [])
            draw([part["id"], "gone"], "another")
            problems = ws.shelf_picture_problems([part])
            self.assertIn("still shows gone", problems[0])
            self.assertIn(f"an older {part['id']}", problems[1])
            draw([], fresh)
            self.assertIn(f"lacks {part['id']}", ws.shelf_picture_problems([part])[0])
            draw([part["id"]], fresh)
            (folder / "wide-day.webp").unlink()
            (folder / "wide-night.webp").write_bytes(bytes(ws.SHELF_PICTURE_BUDGET + 1))
            self.assertEqual([problem.split(";")[0] for problem in ws.shelf_picture_problems([part])],
                             ["web/shelf/wide-day.webp is missing", f"web/shelf/wide-night.webp is over {ws.SHELF_PICTURE_BUDGET} bytes"])

    def test_an_earlier_version_stays_off_the_shelf(self) -> None:
        part = {**self.part(), "published": True, "version_of": "newest"}
        said = lambda: [problem for problem in ws.published_problems(part) if "shelf" in problem]  # noqa: E731
        with mock.patch.object(ws, "source_sha256", lambda part: ""):
            self.assertIn("does not stand on the shelf", said()[0])
            del part["shelf"]
            self.assertIn("does not stand on the shelf", said()[0], "it still has the data")
            (part["_dir"] / "published" / ws.SHELF_FILE).unlink()
            self.assertEqual(said(), [])
        newest = {"id": "newest", "published": True}
        self.assertEqual(ws.versions(newest, [part, newest]), [newest, part])
        self.assertEqual(ws.version_problems([part, newest]), [])
        self.assertEqual(len(ws.version_problems([part, {**newest, "published": False}])), 1)
        self.assertEqual(len(ws.version_problems([part, newest, {"id": "older", "published": True, "version_of": part["id"]}])), 1, "a version of a version")

    def test_a_game_s_pictures(self) -> None:
        part = {**self.part(), "game": True}
        name = ws.item_file(part, ws.shelf_items(part)[0])
        folder = self.folder / ws.GAME_PICTURES
        folder.mkdir(parents=True)

        def draw(digest: str) -> None:
            (folder / "pieces.json").write_text(ws.json.dumps({"stl": {part["id"]: {name: digest}}}), encoding="utf-8")
        with mock.patch.object(ws, "ROOT", self.folder):
            self.assertEqual(ws.game_problems({**part, "game": False}), [])
            self.assertIn("pieces.json is missing", ws.game_problems(part)[0])
            for light in ws.GAME_LIGHTS:
                for what in ("", "-pieces"):
                    (folder / f"{light}{what}.webp").write_bytes(b"a picture")
            draw(ws.sha256(part["_dir"] / "published" / name))
            self.assertEqual(ws.game_problems(part), ["tasks.json is missing"])
            (part["_dir"] / "tasks.json").write_text("[]", encoding="utf-8")
            self.assertEqual(ws.game_problems(part), [])
            draw("another")
            (folder / "day.webp").unlink()
            (folder / "night.webp").write_bytes(bytes(ws.GAME_PICTURE_BUDGET + 1))
            problems = ws.game_problems(part)
            self.assertIn(f"shows older pieces ({name})", problems[0])
            self.assertIn("day.webp is missing", problems[1])
            self.assertIn("night.webp is over", problems[2])

    def test_a_live_game_s_shapes(self) -> None:
        part = {**self.part(), "id": "blind-scale", "game": True}
        name = ws.item_file(part, ws.shelf_items(part)[0])
        folder = self.folder / ws.GAME_PICTURES
        folder.mkdir(parents=True)

        def write(digest: str, more: str = "") -> None:
            (folder / ws.game_shapes(part)).write_text(ws.json.dumps({"stl": {part["id"]: {name: digest}}, "shapes": more}), encoding="utf-8")
        with mock.patch.object(ws, "ROOT", self.folder):
            self.assertIn("run scripts/game_shapes.py", ws.game_problems(part)[0])
            write(ws.sha256(part["_dir"] / "published" / name))
            (part["_dir"] / "rules.json").write_text('{"steps": [{"picture": "first"}]}', encoding="utf-8")
            self.assertIn("blind-scale-first.jpg is missing; run node", ws.game_problems(part)[0])
            (folder / ws.game_step(part, "first")).write_bytes(b"a picture")
            self.assertEqual(ws.game_problems(part), [])
            write("another", "0" * ws.GAME_SHAPES_BUDGET)
            problems = ws.game_problems(part)
            self.assertIn(f"shows older pieces ({name})", problems[0])
            self.assertIn(f"{ws.game_shapes(part)} is over", problems[1])

    def test_documents(self) -> None:
        part = self.part()
        both = {"et": "a.pdf", "en": "b.pdf"}
        for name in both.values():
            (part["_dir"] / "published" / name).write_bytes(b"%PDF")

        def problems(**change: dict) -> list[str]:
            return ws.document_problems({**part, "documents": [{"title": {"et": "Kaardid", "en": "Cards"}, "file": both, **change}]})
        self.assertEqual(problems(), [])
        self.assertIn("both in et and en", problems(file={"et": "a.pdf"})[0])
        self.assertIn("no PDF that is there", problems(file={**both, "en": "gone.pdf"})[0])
        (part["_dir"] / "published" / "a.pdf").write_bytes(bytes(ws.DOCUMENT_BUDGET + 1))
        self.assertIn("a.pdf is over", problems()[0])


if __name__ == "__main__":
    unittest.main()
