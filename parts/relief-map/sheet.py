"""The variant sheet (ADR-004 point 7): each build rendered in each palette, tiled into one
picture so a map's colours are chosen from pictures. map.py sheet calls make().

Blender (render.py) renders each build's colour parts as printed, stl/<id>-<part>.stl, each part in its
slot's colour; pillow tiles the renders with the palettes' names and colours.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import spec as specs

RENDER = Path(__file__).resolve().parent / "render.py"
TILE = (700, 600)  # each render, made at twice this and scaled down so the names' letters read
GAP, HEAD, TITLE = 20, 64, 40


def blender() -> str | None:
    mac = Path("/Applications/Blender.app/Contents/MacOS/Blender")
    return shutil.which("blender") or (str(mac) if mac.exists() else None)


def make(works: list[Path], palettes: list[dict], out: Path, font: Path) -> int:
    program = blender()
    if not program:
        print("FAIL Blender is not installed (blender.org, or blender on PATH)")
        return 2
    if not (isinstance(palettes, list) and palettes
            and all(isinstance(p, dict) and isinstance(p.get("name"), str) for p in palettes)):
        raise specs.SpecError('the palettes are a list of {"name": "...", "colours": {slot: "#rrggbb"}}')
    for palette in palettes:
        specs._check(palette.get("colours"), specs.SCHEMA["properties"]["colours"], f"palette {palette['name']!r} colours")
    builds, titles = [], []
    with tempfile.TemporaryDirectory() as tmp:
        for r, work in enumerate(works):
            if not (work / "spec.json").exists():
                print(f"FAIL {work} holds no passing build: run map.py build first")
                return 1
            spec = json.loads((work / "spec.json").read_text(encoding="utf-8"))
            for palette in palettes:
                lacking = sorted({str(p["slot"]) for p in spec["parts"]} - set(palette["colours"]))
                if lacking:
                    print(f"FAIL palette {palette['name']!r} has no colour for slot {', '.join(lacking)}")
                    return 1
            titles.append(spec.get("title", spec["id"]))
            parts = [(work / "stl" / f"{spec['id']}-{p['name']}.stl", p["slot"]) for p in spec["parts"]]
            missing = [path.name for path, _ in parts if not path.exists()]
            if missing:
                print(f"FAIL {work} lacks {', '.join(missing)}: run map.py build again")
                return 1
            builds.append({"parts": [[str(path), slot] for path, slot in parts],
                           "renders": [[p["colours"], f"{tmp}/{r}-{c}.png"] for c, p in enumerate(palettes)]})
        job = Path(tmp) / "job.json"
        job.write_text(json.dumps({"size": [TILE[0] * 2, TILE[1] * 2], "builds": builds}))
        run = subprocess.run([program, "-b", "--python-exit-code", "1", "-P", str(RENDER), "--", str(job)], capture_output=True, text=True)
        pngs = [[Path(png) for _, png in b["renders"]] for b in builds]
        if run.returncode or not all(p.exists() for row in pngs for p in row):
            print("FAIL Blender:\n" + "\n".join((run.stdout + run.stderr).splitlines()[-15:]))
            return 1
        rows = [[Image.open(p).convert("RGB").resize(TILE, Image.LANCZOS) for p in row] for row in pngs]

    pitch = (TILE[0] + GAP, TITLE + TILE[1] + GAP)
    sheet = Image.new("RGB", (GAP + len(palettes) * pitch[0], HEAD + len(rows) * pitch[1]), (246, 244, 240))
    draw = ImageDraw.Draw(sheet)
    big, small = ImageFont.truetype(str(font), 26), ImageFont.truetype(str(font), 20)
    for c, palette in enumerate(palettes):  # each column: its palette's name and colours by slot
        x = GAP + c * pitch[0]
        draw.text((x, 14), palette["name"], font=big, fill=(40, 40, 40))
        right = x + TILE[0]
        for slot in sorted(palette["colours"], reverse=True):
            draw.rectangle([right - 30, 16, right, 46], fill=palette["colours"][slot], outline=(120, 120, 120))
            draw.text((right - 44, 20), slot, font=small, fill=(90, 90, 90))
            right -= 62
    for r, (title, images) in enumerate(zip(titles, rows)):
        y = HEAD + r * pitch[1]
        draw.text((GAP, y + 6), title, font=small, fill=(70, 70, 70))
        for c, image in enumerate(images):
            sheet.paste(image, (GAP + c * pitch[0], y + TITLE))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=88)
    print(out)
    return 0
