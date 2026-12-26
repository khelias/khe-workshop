#!/usr/bin/env python3
"""A game on its own, as a zip for a game portal (docs/decisions/006): `portal_build.py over-the-edge <out>`.

The English game from the same source as its page on the room, with relative paths only and without
the header, the statistics question, the step files, any link or the full-window button."""
from __future__ import annotations

import argparse
import re
import sys
import zipfile
from pathlib import Path

import game
import workshop as ws

GAMES = ("over-the-edge",)
SCRIPTS = ("over-the-edge.js", "over-the-edge-rules.js", "game.js", "motion.js", "hand-history.js")
# The game fills the portal's frame: the picture takes what the words and buttons leave.
STYLE = """:root { --header: 0px; }
html, body { margin: 0; background: var(--obsidian); color: var(--obsidian-muted); font-family: var(--sans); }
body .game { display: flex; flex-direction: column; width: min(1100px, 100% - 2 * var(--gutter)); height: 100vh; height: 100svh; padding-block: 8px; overflow-y: auto; }
body .game > * { flex: none; }
body .game > .game__view { flex: 1 0 200px; height: auto; min-height: 0; aspect-ratio: auto; margin: 8px 0; border-radius: 10px; }
body .game__hint { margin-block-start: 8px; font-size: 13px; }
"""
LICENSE = """Over the Edge
The game's pictures and rules: CC BY-NC 4.0, https://creativecommons.org/licenses/by-nc/4.0/
Its code: MIT License.
"""


def without_comments(name: str, text: str) -> str:
    """The sources' comments speak of the room and its site, which a portal's copy does not have."""
    if name.endswith(".css"):
        return re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"^\s*//.*\n", "", text, flags=re.M)


def files(part: dict) -> dict[str, bytes]:
    """Every file of the zip by its path in it."""
    section = game.section(part, "en", lambda name: f"game/{name}")
    section, cut = re.subn(r"<button[^>]*data-game-big.*?</button>\n", "", section, flags=re.S)
    if cut != 1:
        raise SystemExit("FAIL: the full-window button was not found in the game's markup")
    title = part["title"]["en"]
    page = f"""<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<link rel="stylesheet" href="src/room.css">
<link rel="stylesheet" href="src/portal.css">
<script type="module" src="src/{part['id']}.js"></script>
</head>
<body>
<main>
{section}
</main>
</body>
</html>
"""
    out = {"index.html": page.encode(), "src/portal.css": STYLE.encode(), "LICENSE.txt": LICENSE.encode()}
    for name in (*SCRIPTS, "room.css"):
        out[f"src/{name}"] = without_comments(name, (ws.ROOT / "web" / "src" / name).read_text(encoding="utf-8")).encode()
    for light in ws.GAME_LIGHTS:
        for name in (f"{light}.webp", f"{light}-pieces.webp"):
            out[f"game/{name}"] = (ws.ROOT / ws.GAME_PICTURES / name).read_bytes()
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("id", choices=GAMES)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    part = next(part for part in ws.load_parts() if part["id"] == args.id)
    built = files(part)
    folder = args.out / args.id
    for name, data in built.items():
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(data)
    archive = args.out / f"{args.id}.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as target:
        for name, data in sorted(built.items()):
            entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = 0o644 << 16
            target.writestr(entry, data)
    print(f"{archive}: {len(built)} files, {archive.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
