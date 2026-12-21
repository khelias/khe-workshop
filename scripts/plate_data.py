#!/usr/bin/env python3
"""Write what the private room shows of one plate, from its sliced file.

  plate_data.py SLICE.gcode.3mf PROJECT_FOLDER

writes PROJECT_FOLDER/plates/SLICE.bin.gz, the plate's toolpaths in the replay format with each tool
in its colour, and SLICE.png, the slicer's own picture of the plate. Both go into khe-workshop-data's
git, so the room needs no sliced file to build. The metadata adds `slice_sha256`, which ties the data to
its slice. A slice made without `k2_slice.py --colours` names Orca's default colour, not the
filament's: its data is grey and says so with `grey`.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import replay  # noqa: E402
import workshop as ws  # noqa: E402

PICTURE = "Metadata/plate_1.png"
PLATE = re.compile(r"Metadata/plate_\d+\.gcode")
ORCA_DEFAULT = "#f2754e"


class Refused(Exception):
    """The file is not a sliced plate the room can show."""


def recolour(meta: dict, change) -> None:
    """Every colour in a plate's metadata put through `change`."""
    meta["colour"] = change(meta["colour"])
    meta["tool_colours"] = [change(colour) for colour in meta["tool_colours"]]
    for item in meta["colour_changes"]:
        item["colour"] = change(item["colour"])


def read(path: Path) -> tuple[dict, bytes, bytes]:
    """The metadata, the replay data and the picture of the one plate in a sliced file."""
    if not path.name.endswith(ws.SLICE):
        raise Refused(f"{path.name} is not a {ws.SLICE} file")
    raw = path.read_bytes()
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            names = archive.namelist()
            plates = [name for name in names if PLATE.fullmatch(name)]
            if plates != ["Metadata/plate_1.gcode"]:
                raise Refused(f"{path.name} holds {len(plates)} plates, not one plate_1")
            if PICTURE not in names:
                raise Refused(f"{path.name} has no picture of its plate")
            picture = archive.read(PICTURE)
            text = archive.read(plates[0]).decode("utf-8", "replace")
    except zipfile.BadZipFile:
        raise Refused(f"{path.name} is not a zip") from None
    try:
        meta, records = replay.parse_whole(text)
    except ValueError as error:
        raise Refused(f"{path.name} {error}") from None
    # The room reads #rrggbb; a slicer may add the opacity.
    recolour(meta, lambda colour: colour[:7])
    if not replay.setting(text, "filament_colour") or ORCA_DEFAULT in (colour.lower() for colour in meta["tool_colours"]):
        # Nobody recorded what is printed, so the plate is drawn in the room's grey.
        recolour(meta, lambda _: ws.STL_COLOUR)
        meta["grey"] = True
    meta["slice_sha256"] = hashlib.sha256(raw).hexdigest()
    return meta, replay.encode(meta, records), picture


def write(path: Path, project: Path) -> dict:
    """Write both files into the project's plates/ and return the metadata."""
    if not (project / "project.json").is_file():
        raise Refused(f"{project} is not a project folder, it has no project.json")
    meta, data, picture = read(path)
    folder, name = project / "plates", path.name.removesuffix(ws.SLICE)
    folder.mkdir(exist_ok=True)
    (folder / f"{name}.bin.gz").write_bytes(data)
    (folder / f"{name}.png").write_bytes(picture)
    return meta


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("slice", type=Path)
    parser.add_argument("project", type=Path, help="the project's folder in khe-workshop-data")
    args = parser.parse_args()
    try:
        meta = write(args.slice, args.project)
    except (Refused, OSError) as error:
        print(f"FAIL: {error}", file=sys.stderr)
        return 1
    print(f"wrote plates/{args.slice.name.removesuffix(ws.SLICE)}: {meta['total_layers']} layers, {meta['filament_g']} g")
    if meta.get("grey"):
        print("note: sliced without its colours, so the room draws it grey and a waiting plate fails the check; "
              "slice again with k2_slice.py --colours")
    return 0


if __name__ == "__main__":
    sys.exit(main())
