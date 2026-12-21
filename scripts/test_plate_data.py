#!/usr/bin/env python3
"""What plate_data.py writes of a sliced file, on a small made-up one.

Standard library only. Run by scripts/check.py (unittest discover), or alone: python3 scripts/test_plate_data.py
"""
from __future__ import annotations

import hashlib
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_data  # noqa: E402
import replay  # noqa: E402

PICTURE = b"\x89PNG made up"
GCODE = """; total layer number: 2
;LAYER_CHANGE
;Z:0.2
G1 X10 Y10
;TYPE:Outer wall
G1 X20 Y10 E1
T1
;LAYER_CHANGE
;Z:0.4
;TYPE:Outer wall
G1 X20 Y20 E1
; filament used [g] = 1.50, 0.25
; filament_colour = {colours}
; estimated printing time (normal mode) = 2m 5s
"""


class PlateData(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.project = self.root / "box"
        self.project.mkdir()
        (self.project / "project.json").write_text("{}")

    def slice(self, name="box-lid.gcode.3mf", colours="#ffffff;#1f5fe0", gcode=GCODE, plates=(1,), picture=True):
        path = self.root / name
        with zipfile.ZipFile(path, "w") as archive:
            for number in plates:
                archive.writestr(f"Metadata/plate_{number}.gcode", gcode.format(colours=colours))
            if picture:
                archive.writestr("Metadata/plate_1.png", PICTURE)
        return path

    def test_both_files_are_written_and_tied_to_their_slice(self):
        path = self.slice()
        plate_data.write(path, self.project)
        self.assertEqual((self.project / "plates" / "box-lid.png").read_bytes(), PICTURE)
        meta = replay.read_meta(self.project / "plates" / "box-lid.bin.gz")
        self.assertEqual(meta["slice_sha256"], hashlib.sha256(path.read_bytes()).hexdigest())
        self.assertEqual((meta["total_layers"], meta["filament_g"], meta["print_seconds"]), (2, 1.75, 125))
        self.assertEqual(meta["tool_colours"], ["#ffffff", "#1f5fe0"])
        self.assertNotIn("grey", meta)

    def test_a_second_run_writes_the_same_bytes(self):
        path = self.slice()
        data = self.project / "plates" / "box-lid.bin.gz"
        plate_data.write(path, self.project)
        first = data.read_bytes()
        plate_data.write(path, self.project)
        self.assertEqual(data.read_bytes(), first)

    def test_orcas_default_colour_makes_the_plate_grey(self):
        for colours in ("#F2754E;#FFFFFF", "#F2754EFF;#FFFFFFFF"):
            meta = plate_data.write(self.slice(colours=colours), self.project)
            self.assertTrue(meta["grey"])
            drawn = {meta["colour"], *meta["tool_colours"], *(change["colour"] for change in meta["colour_changes"])}
            self.assertEqual(drawn, {plate_data.ws.STL_COLOUR})
            self.assertEqual(replay.read_meta(self.project / "plates" / "box-lid.bin.gz")["tool_colours"], meta["tool_colours"])

    def test_colours_of_our_own_replace_the_slicers_and_name_every_tool(self):
        text = GCODE.format(colours="#111111;#222222")
        meta, _ = replay.parse(text, 2, tool_colours=True, colours=["#aaaaaa", "#bbbbbb"])
        self.assertEqual(meta["tool_colours"], ["#aaaaaa", "#bbbbbb"])
        with self.assertRaisesRegex(SystemExit, "colours names only 1"):
            replay.parse(text, 2, tool_colours=True, colours=["#aaaaaa"])

    def test_a_slice_that_names_no_colours_is_grey_too(self):
        path = self.slice(gcode=GCODE.replace("; filament_colour = {colours}\n", ""))
        self.assertTrue(plate_data.write(path, self.project)["grey"])

    def test_a_colour_with_its_opacity_loses_it(self):
        meta = plate_data.write(self.slice(colours="#FFFFFFFF;#1F5FE0FF"), self.project)
        self.assertEqual(meta["tool_colours"], ["#FFFFFF", "#1F5FE0"])
        self.assertNotIn("grey", meta)

    def test_a_file_the_room_cannot_show_is_refused_by_name_and_writes_nothing(self):
        broken = self.root / "broken.gcode.3mf"
        broken.write_bytes(b"no zip")
        for path, reason in ((self.slice("two.gcode.3mf", plates=(1, 2)), "2 plates"),
                             (self.slice("none.gcode.3mf", plates=()), "0 plates"),
                             (self.slice("blind.gcode.3mf", picture=False), "no picture"),
                             (self.slice("flat.gcode.3mf", gcode="G1 X1 Y1 ;{colours}"), "how many layers"),
                             (self.slice("short.gcode.3mf", gcode=GCODE.replace("number: 2", "number: 3")), "2 layers"),
                             (self.slice("model.3mf"), "not a .gcode.3mf"), (broken, "not a zip")):
            with self.assertRaises(plate_data.Refused) as caught:
                plate_data.write(path, self.project)
            self.assertIn(path.name, str(caught.exception))
            self.assertIn(reason, str(caught.exception))
        self.assertFalse((self.project / "plates").exists())

    def test_a_folder_that_is_no_project_is_refused(self):
        with self.assertRaises(plate_data.Refused):
            plate_data.write(self.slice(), self.root)


if __name__ == "__main__":
    unittest.main()
