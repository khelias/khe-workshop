#!/usr/bin/env python3
"""Write the room's static pages: an index and one page per part, in Estonian and English.

Without --preview only published parts are built, each verified first, and the build fails when
there are none. With --base the pages and modules use root-relative URLs under that path, and
data URLs carry a content version, for a site that caches by URL; --shell then adds khe.ee's header,
footer, share cards and sitemap (shell.mjs), the room as khe.ee serves it. With --projects it writes
the private room instead, from a khe-workshop-data checkout (projects_site.py).
"""
from __future__ import annotations

import argparse
import datetime
import functools
import gzip
import html
import json
import math
import posixpath
import re
import shutil
import struct
import subprocess
import sys
import zipfile
from collections.abc import Sequence
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import game  # noqa: E402
import replay as replay_format  # noqa: E402
import workshop as ws  # noqa: E402

LANGS = ("et", "en")
OG_LOCALES = {"et": "et_EE", "en": "en_US"}
PREFIX = {"et": "", "en": "en/"}
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
          "October", "November", "December")
SITE = "https://khe.ee"
SOURCE_URL = "https://github.com/khelias/khe-workshop/blob/main/parts"
REPO_ZIP = "https://github.com/khelias/khe-workshop/archive/refs/heads/main.zip"
# Rewritten so shell.mjs, which versions only root-relative URLs, reaches every module.
SPECIFIER = re.compile(r"""(\b(?:from|import)\s*\(?\s*)(['"])(\.\.?/[^'"\s]+)\2""")
# Below this the public index's shelf is the narrow picture, two things to a shelf; room.css has the same width.
NARROW_SHELF = "(max-width: 639px)"
LICENCES = {
    "CC-BY-4.0": ("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"),
    "CC-BY-NC-4.0": ("CC BY-NC 4.0", "https://creativecommons.org/licenses/by-nc/4.0/"),
    "CC-BY-SA-4.0": ("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"),
}
TEXT = {
    "et": {
        "room": "Riiul",
        "lead": "Kodus prinditud asjad: oma kavandid ja kohandused teiste vabadest mudelitest. Iga eset saab keerata, lahti võtta ja alla laadida.",
        "shelf_lead": "Kodus prinditud asjad. Võta mõni riiulist.",
        "shelf": {"loading": "Laadin riiulit", "apart": "Võta lahti", "together": "Pane kokku", "more": "Vaata lähemalt", "play": "Mängi", "back": "Pane tagasi"},
        "other": "English", "versions": "Versioonid", "version": "Versioon {n}", "back": "Kõik asjad", "views": "Vaade",
        "model": "Mudel", "cut": "Lõige", "print": "Printimine",
        "why": "Lähemalt", "rights": "Litsents", "rights_sources": "Litsents ja allikad",
        "own": "Oma kavand", "remix": "Kohandus", "licence": "litsents", "source": "Lähtekood", "original": "Algmudel",
        "project": "3MF meie K2 seadetega",
        "project_note": "Creality K2, meie seadetega. Teise printeri programm avab ainult kuju, värvid on STL-ides.",
        "project_other": "Teise printeri programm avab ainult kuju.",
        "parameters": "Tee oma versioon",
        "parameters_how": "Laadi alla {zip}, ava selles {file} OpenSCADis ja muuda väärtusi Customizeri paneelis.",
        "zip": "kogu hoidla zip-failina",
        "nowebgl": "3D-vaade vajab JavaScripti ja WebGL-i, mida see brauser ei toeta.",
        "photo": "Foto prinditud detailist", "download": "Laadi alla", "printed": "prinditud {date}",
        "terms": {"CC-BY-4.0": "Võid seda kasutada, muuta ja jagada, kui nimetad autori.",
                  "CC-BY-NC-4.0": "Võid seda kasutada, muuta ja jagada, kui nimetad autorid, aga mitte ärilisel eesmärgil.",
                  "CC-BY-SA-4.0": "Võid seda kasutada, muuta ja jagada, kui nimetad autorid ja jagad oma versiooni sama litsentsiga."},
        "whole": "Tervik", "printed_game": "Prinditud mäng", "game_to_print": "Prinditav mäng", "plates": "Plaadid", "plate": "Plaat", "plates_row": "{n} plaati, {time}", "stls": "Kõik STL-id", "stls_tests": "Kõik STL-id ja sobivusproovid",
        "draft": "Kavand, veel printimata", "draft_game": "Kavand, veel printimata", "draft_short": "Kavand",
        "stage": {"play": "Esita", "pause": "Paus", "loading": "Laadin prinditööd", "loading_model": "Laadin mudelit", "loading_parts": "Laadin osi", "error": "Vaadet ei õnnestunud laadida.",
                  "turned": "Pööratud {deg}°", "cut": "Lõige {mm} mm keskjoonest",
                  "print": "{time}, kiht {layer}/{layers}",
                  "print_plates": "{time} / {total}, plaat {plate}/{plates}, kiht {layer}/{layers}",
                  "plate_mark": "Järgmine plaat", "colour_change": "Värvivahetus",
                  "apart": "Lahti võetud {pct}%", "zoom_hint": "Suurendamiseks hoia {key} all ja keri", "home": "Algvaade",
                  "batch": "{n} poolikut", "batch_sliced": "{n} poolikut, {time}, {changes} värvivahetust",
                  "slider": {"model": "Pööra detaili", "cut": "Liiguta lõiget", "print": "Keri prinditööd", "parts": "Võta osadeks",
                             "plate": "Mune plaadil"}},
    },
    "en": {
        "room": "Shelf",
        "lead": "Things printed at home: our own designs and remixes of models others share openly. Turn each one, take it apart and download it.",
        "shelf_lead": "Things printed at home. Take one off the shelf.",
        "shelf": {"loading": "Loading the shelf", "apart": "Take apart", "together": "Put together", "more": "Look closer", "play": "Play", "back": "Put back"},
        "other": "Eesti", "versions": "Versions", "version": "Version {n}", "back": "All parts", "views": "View",
        "model": "Model", "cut": "Cross-section", "print": "Print",
        "why": "About", "rights": "Licence", "rights_sources": "Licence and sources",
        "own": "Our design", "remix": "Remix", "licence": "licence", "source": "Source", "original": "Source model",
        "project": "3MF for the Creality K2",
        "project_note": "Creality K2, with our settings. Other slicers will open the shapes but not the settings; the colours are in the STL files.",
        "project_other": "Other slicers will open the shapes but not the settings.",
        "parameters": "Make your own version",
        "parameters_how": "Download {zip}, open {file} in it with OpenSCAD and change the values in the Customizer panel.",
        "zip": "the whole repository as a zip",
        "nowebgl": "The 3D view needs JavaScript and WebGL, which this browser does not offer.",
        "photo": "A photo of the printed part", "download": "Download", "printed": "printed {date}",
        "terms": {"CC-BY-4.0": "You may use, change and share it if you credit the author.",
                  "CC-BY-NC-4.0": "You may use, change and share it if you credit the authors, but not commercially.",
                  "CC-BY-SA-4.0": "You may use, change and share it if you credit the authors and share your version under the same licence."},
        "whole": "Assembled", "printed_game": "The printed game", "game_to_print": "Print the game", "plates": "Plates", "plate": "Plate", "plates_row": "{n} plates, {time}", "stls": "All STLs", "stls_tests": "All STLs and fit tests",
        "draft": "Draft, not printed yet", "draft_game": "Playable here, not printed yet", "draft_short": "Draft",
        "stage": {"play": "Play", "pause": "Pause", "loading": "Loading the print", "loading_model": "Loading the model", "loading_parts": "Loading the parts", "error": "The view could not be loaded.",
                  "turned": "Turned {deg}°", "cut": "Cut {mm} mm from the centre",
                  "print": "{time}, layer {layer} of {layers}",
                  "print_plates": "{time} of {total}, plate {plate}/{plates}, layer {layer}/{layers}",
                  "plate_mark": "Next plate", "colour_change": "Colour change",
                  "apart": "{pct}% apart", "zoom_hint": "Hold {key} and scroll to zoom", "home": "Reset view",
                  "batch": "{n} halves", "batch_sliced": "{n} halves, {time}, {changes} colour changes",
                  "slider": {"model": "Turn the part", "cut": "Move the cut", "print": "Scrub through the print", "parts": "Take the part apart",
                             "plate": "Eggs on the plate"}},
    },
}


PLAY = '<svg viewBox="0 0 10 12" aria-hidden="true"><path d="M1 1v10l8-5z"/></svg>'


def totals(metas: list[tuple[dict, dict]]) -> tuple[float, float | None]:
    """The plates' print time and filament together, summed before rounding."""
    grams = [meta.get("filament_g") for _, meta in metas]
    return math.fsum(meta["print_seconds"] for _, meta in metas), math.fsum(grams) if all(grams) else None


def print_time(metas: list[tuple[dict, dict]], lang: str) -> str:
    """How long the print takes, and on how many plates when there are several."""
    time = duration(totals(metas)[0])
    return TEXT[lang]["plates_row"].format(n=len(metas), time=time) if len(metas) > 1 else time


def plate_colours(plate: dict, meta: dict) -> list[str]:
    """The colours a plate is printed in: each tool's when its replay records them, else the plate's own."""
    if meta.get("tool_colours"):
        return [meta["colour"], *(change["colour"] for change in meta["colour_changes"])]
    return [plate.get("colour") or meta["colour"]]


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def number(value: float, lang: str, digits: int = 1) -> str:
    text = f"{value:.{digits}f}"
    return text.replace(".", ",") if lang == "et" else text


def grams_text(value: float, lang: str) -> str:
    return f"{number(value, lang, 0)} g"


def duration(seconds: float) -> str:
    minutes = int(seconds // 60)
    return f"{minutes // 60} h {minutes % 60} min" if minutes >= 60 else f"{minutes} min"


@functools.cache
def replay_meta(path: Path) -> dict:
    return replay_format.read_meta(path)


def date_text(value: str, lang: str) -> str:
    day = datetime.date.fromisoformat(value)
    return f"{day.day}.{day.month}.{day.year}" if lang == "et" else f"{day.day} {MONTHS[day.month - 1]} {day.year}"


def length(value: float, lang: str) -> str:
    """Whole millimetres from 10 up, one decimal below, where it is part of the size."""
    return number(value, lang, 0 if value >= 9.95 else 1).removesuffix(",0" if lang == "et" else ".0")


# Several pages and both languages ask for the same file's box.
stl_box = functools.cache(ws.stl_box)


@functools.cache
def version(path: Path) -> str:
    return ws.sha256(path)[:10]


def stl_zip(part: dict) -> str:
    return f"{part['id']}-stl.zip"


def photo_name(part: dict) -> str | None:
    """A photo appears only for a published part."""
    return (part.get("proof") or {}).get("photo") if part.get("published") else None


def card_name(part: dict) -> str | None:
    """The part's own picture, published/card.jpg, only for a published part."""
    return part.get("card") if part.get("published") else None


class Site:
    # A page that is only its stage zooms with a plain wheel and comes close; the room's wheel scrolls past it
    # and shows how to zoom.
    close_up = False
    # The folders of web/ copied into the build's assets.
    asset_folders = ("src", "vendor", "shelf", "game")
    copies_shelves = True
    # A room whose header does not switch language links the page in the other one.
    language_link = True
    # The files a game fetches so that the server's log can count who plays (khe-homelab scripts/players.py).
    counts = True
    # The room as khe.ee serves it, with its header, share cards and sitemap.
    shell = False

    def __init__(self, out: Path, preview: bool, base: str | None = None, shell: bool = False) -> None:
        self.shell = shell
        self.out = out
        self.base = base
        self.preview = preview
        self.parts = []
        for part in ws.load_parts():
            if not (preview or part.get("published")):
                continue
            has_replay = "replay" in part or "plates" in part
            if not part.get("published") and not (has_replay and ws.has_local_replays(part)):
                print(f"note: {part['id']} is left out, it has no replay data yet")
                continue
            self.parts.append(part)
        if not preview:
            if problems := ws.version_problems(self.parts):
                raise SystemExit(f"FAIL {'; '.join(problems)}")
            for part in self.parts:
                problems = ws.published_problems(part)
                if problems:
                    raise SystemExit(f"FAIL {part['id']}: {'; '.join(problems)}")

    def link(self, depth: int, path: str = "") -> str:
        """The URL of a path below the room's root, from a page `depth` folders down."""
        url = (self.base or "../" * depth) + path
        return url or "./"

    def data_link(self, part: dict, depth: int, name: str) -> str:
        url = self.link(depth, f"data/{part['id']}/{name}")
        return f"{url}?v={version(self.out / 'data' / part['id'] / name)}" if self.base else url

    def root_imports(self, file: Path) -> None:
        """Rewrite a copied module's relative specifiers to root-relative ones under the base."""
        here = self.base + file.parent.relative_to(self.out).as_posix() + "/"

        def rooted(match: re.Match) -> str:
            target = posixpath.normpath(posixpath.join(here, match[3]))
            inside = target.startswith(self.base) and (self.out / target[len(self.base):]).is_file()
            if not inside:
                raise SystemExit(f"FAIL: {file.relative_to(self.out)} imports {match[3]}, which the build did not write")
            return f"{match[1]}{match[2]}{target}{match[2]}"

        file.write_text(SPECIFIER.sub(rooted, file.read_text(encoding="utf-8")), encoding="utf-8")

    def replay_file(self, part: dict, plate: dict) -> Path:
        path = ws.published_replay(part, plate) if part.get("published") else ws.replay_path(part, plate)
        if not path.exists():
            raise SystemExit(f"FAIL {part['id']}: no replay data for {path.name}, run scripts/replay.py first")
        return path

    def plate_metas(self, part: dict) -> list[tuple[dict, dict]]:
        """Each plate with its replay's metadata, in print order."""
        return [(plate, replay_meta(self.replay_file(part, plate))) for plate in ws.plates(part)]

    def copy_data(self, part: dict) -> None:
        folder = self.out / "data" / part["id"]
        folder.mkdir(parents=True, exist_ok=True)
        for plate in ws.plates(part):
            shutil.copyfile(self.replay_file(part, plate), folder / ws.published_replay(part, plate).name)
        for project in ws.project_files(part) if part.get("published") else []:
            shutil.copyfile(project, folder / project.name)
        photo = photo_name(part)
        if photo:
            shutil.copyfile(part["_dir"] / "published" / photo, folder / photo)
        # A preview build is what scripts/card.mjs photographs, before the pictures exist.
        for picture in [card_name(part), *ws.plate_pictures(part)]:
            if picture and (part["_dir"] / "published" / picture).is_file():
                shutil.copyfile(part["_dir"] / "published" / picture, folder / picture)
        shelf = part["_dir"] / "published" / ws.SHELF_FILE
        if self.copies_shelves and "shelf" in part and shelf.is_file():
            shutil.copyfile(shelf, folder / ws.SHELF_FILE)
        for name in ws.document_files(part) if part.get("published") else []:
            shutil.copyfile(part["_dir"] / "published" / name, folder / name)
        for name, defines, what in ws.mesh_files(part):
            if part.get("published"):
                shutil.copyfile(part["_dir"] / "published" / name, folder / name)
            else:
                self.unpublished_mesh(part, folder / name, defines, what)

    def unpublished_mesh(self, part: dict, target: Path, defines: dict, what: str) -> None:
        ws.render_or_exit(part, target, defines, what)

    @classmethod
    def stage_files(cls, part: dict) -> list[str]:
        """The files that make the stage's one mesh: its `stage_export`, else its `stage_items` together."""
        return [ws.item_file(part, {"export": part["stage_export"]})] if "stage_export" in part else cls.item_files(part)

    @staticmethod
    def item_files(part: dict) -> list[str]:
        """The files of the `stage_items`, the colour parts the stage draws together."""
        items = {item["id"]: item for item in (part.get("assembly") or {}).get("items", [])}
        return [ws.item_file(part, items[name]) for name in part.get("stage_items") or []]

    @classmethod
    def stage_meshes(cls, part: dict) -> set[str]:
        """Every STL the stage draws in any view."""
        return {*cls.stage_files(part), *(ws.item_file(part, item) for item in ws.view_items(part))}

    def pack_meshes(self, part: dict) -> None:
        """Gzip what the stage fetches, about a quarter of its size; no server compresses an STL on its way."""
        folder = self.out / "data" / part["id"]
        for name in self.stage_meshes(part):
            (folder / f"{name}.gz").write_bytes(gzip.compress((folder / name).read_bytes(), 6, mtime=0))

    def asset_link(self, depth: int, folder: Path, name: str) -> str:
        """The URL of a picture in one of web/'s folders, versioned here, since shell.mjs reads no srcset and no config."""
        return self.link(depth, f"assets/{folder.name}/{name}") + (f"?v={version(ws.ROOT / folder / name)}" if self.base else "")

    def mesh_link(self, part: dict, depth: int, name: str) -> str:
        return self.data_link(part, depth, f"{name}.gz")

    def stage_size(self, part: dict) -> list[float]:
        """The part's width, depth and height: of the colour parts the stage draws together, else of its one mesh."""
        names = self.item_files(part) or self.stage_files(part)
        try:
            return ws.box_size([stl_box(self.out / "data" / part["id"] / name) for name in names])
        except (ValueError, struct.error) as error:
            raise SystemExit(f"FAIL {part['id']}: cannot measure what the stage shows: {error}") from error

    def write_stls(self, part: dict) -> None:
        """Every STL a part offers in one zip, its fit tests in a folder of their own. Dates are fixed, so
        the file and its version change only with what it holds."""
        folder = self.out / "data" / part["id"]
        with zipfile.ZipFile(folder / stl_zip(part), "w") as archive:
            for export in ws.published_exports(part):
                name = f"test/{export['file']}" if export.get("test") else export["file"]
                entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                entry.external_attr = 0o644 << 16
                archive.writestr(entry, (folder / export["file"]).read_bytes(), zipfile.ZIP_DEFLATED)

    def head_extra(self, depth: int) -> str:
        """Lines a subclass adds at the end of <head>."""
        return ""

    def page(self, lang: str, depth: int, title: str, description: str, paths: dict[str, str], body: str,
             extra: str = "", card: str | None = None) -> str:
        """`paths` holds the page's path below the room's root in each language, `extra` its own lines in <head>,
        `card` the URL of the picture that a part is shared with."""
        t = TEXT[lang]
        other = "en" if lang == "et" else "et"
        alternates = "\n".join(f'<link rel="alternate" hreflang="{code}" href="{esc(self.link(depth, paths[code]))}">' for code in LANGS)
        switch = "" if self.base or not self.language_link else (f'<p class="room__lang"><a href="{esc(self.link(depth, paths[other]))}" '
                                       f'lang="{other}">{t["other"]}</a></p>\n')
        return f"""<!doctype html>
<html lang="{lang}" data-room="workshop">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)} | KHE</title>
<meta name="description" content="{esc(description)}">
{alternates}
{self.share_tags(lang, f"{title} | KHE", description, paths, card) if self.shell else ""}<!-- khe:head -->
<link rel="stylesheet" href="{self.link(depth, 'assets/src/room.css')}">
<script type="module" src="{self.link(depth, 'assets/src/main.js')}"></script>
{extra}{self.head_extra(depth)}</head>
<body>
<!-- khe:header -->
<main class="room">
{switch}{body}
</main>
<!-- khe:footer -->
<!-- khe:consent -->
</body>
</html>
"""

    def share_tags(self, lang: str, title: str, description: str, paths: dict[str, str], card: str | None) -> str:
        """A part is shared with its own card, the index with the room's picture, one of khe.ee's."""
        image, width, height = (SITE + card, 1120, 700) if card else (f"{SITE}/share/workshop.jpg", 1200, 630)
        other = next(code for code in LANGS if code != lang)
        url = SITE + self.link(0, paths[lang])
        tags = [("property", "og:type", "website"), ("property", "og:site_name", "KHE"),
                ("property", "og:url", url),
                ("property", "og:locale", OG_LOCALES[lang]), ("property", "og:locale:alternate", OG_LOCALES[other]),
                ("property", "og:title", title), ("property", "og:description", description),
                ("property", "og:image", image), ("property", "og:image:width", width), ("property", "og:image:height", height),
                ("name", "twitter:card", "summary_large_image"), ("name", "twitter:title", title),
                ("name", "twitter:description", description), ("name", "twitter:image", image)]
        return f'<link rel="canonical" href="{esc(url)}">\n' + "".join(f'<meta {kind}="{name}" content="{esc(str(value))}">\n' for kind, name, value in tags)

    def drop_unlinked_stls(self) -> None:
        """The stage reads gzipped copies and a zip holds the downloads, so most plain STLs would only be copied to the server."""
        for part in self.parts:
            page = (self.out / part["id"] / "index.html").read_text(encoding="utf-8")
            for stl in (self.out / "data" / part["id"]).glob("*.stl"):
                if f"data/{part['id']}/{stl.name}?" not in page:
                    stl.unlink()

    def write_sitemap(self) -> None:
        """Every page in both languages, each naming the other."""
        def url(lang: str, path: str) -> str:
            return SITE + self.link(0, PREFIX[lang] + path)
        entries = []
        for path in ["", *(f"{part['id']}/" for part in self.parts)]:
            links = "".join(f'    <xhtml:link rel="alternate" hreflang="{code}" href="{url(code, path)}"/>\n' for code in LANGS)
            entries += [f"  <url>\n    <loc>{url(lang, path)}</loc>\n{links}  </url>\n" for lang in LANGS]
        (self.out / "sitemap.xml").write_text(
            '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
            f'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n{"".join(entries)}</urlset>\n', encoding="utf-8")

    def published_picture(self, part: dict, depth: int, name: str | None) -> str | None:
        """The URL of a picture of a part, or None before scripts/card.mjs has made it."""
        return self.data_link(part, depth, name) if name and (self.out / "data" / part["id"] / name).is_file() else None

    def card_link(self, part: dict, depth: int) -> str | None:
        return self.published_picture(part, depth, card_name(part))

    def card(self, part: dict, lang: str, depth: int, eager: bool) -> str:
        """A part's card on the index: its picture, kind, title, summary and one line of facts."""
        t = TEXT[lang]
        metas = self.plate_metas(part)
        fact = ", ".join([*([t["draft_short"]] if part.get("draft") else []), *([print_time(metas, lang)] if metas else [])])
        items = (part.get("assembly") or {}).get("items", [])
        colours = [colour for plate, meta in metas for colour in plate_colours(plate, meta)] \
            or [item["colour"] for item in items] or [part.get("stage_colour")]
        swatches = "".join(f'<span class="swatch" style="--swatch: {esc(colour)}" aria-hidden="true"></span>'
                           for colour in dict.fromkeys(filter(None, colours)))
        name = LICENCES[part["licence"]][0].removesuffix(" 4.0")
        kicker = f"{t['remix']}, {name}" if part.get("kind") == "remix" else t["own"]
        picture = self.card_link(part, depth)
        loading = "" if eager else ' loading="lazy"'
        image = (f'<img src="{esc(picture)}" alt="" width="1120" height="700"{loading}>'
                 if picture else "")
        return f"""<li class="card">
<a class="card__link" href="{self.link(depth, f"{PREFIX[lang]}{part['id']}/")}">
<span class="card__picture">{image}</span>
<span class="label card__kicker">{esc(kicker)}</span>
<span class="card__title">{esc(part['title'][lang])}</span>
<span class="card__summary">{esc(part['summary'][lang])}</span>
<span class="fact card__fact">{swatches}{esc(fact)}</span>
</a>
</li>"""

    def index(self, lang: str) -> str:
        t = TEXT[lang]
        depth = PREFIX[lang].count("/")
        # Newest print first, then drafts; a day's prints by id. An earlier version is reached from the newest one's page.
        parts = sorted((part for part in self.parts if ws.on_shelf(part)), key=lambda part: part["id"])
        parts.sort(key=lambda part: (part.get("proof") or {}).get("printed", ""), reverse=True)
        body = f'<h1 class="visually-hidden">{t["room"]}</h1>\n'
        if problems := ws.shelf_picture_problems(parts):
            # A preview's parts, or a picture not drawn again yet, which the check refuses.
            print(f"note: the index shows cards, {'; '.join(problems)}")
            cards = "\n".join(self.card(part, lang, depth, eager=number < 2) for number, part in enumerate(parts))
            body += f'<p class="lead room__lead">{t["lead"]}</p>\n<ul class="cards">\n{cards}\n</ul>'
        else:
            body += self.shelf(parts, lang, depth)
        return self.page(lang, depth, t["room"], t["lead"], PREFIX, body)

    def shelf(self, parts: list[dict], lang: str, depth: int) -> str:
        """The public index: a picture of the shelf with a link over each thing. picture.js brings a pressed one to hand."""
        t = TEXT[lang]
        shapes = ws.shelf_picture()["shapes"]
        picture = functools.partial(self.asset_link, depth, ws.SHELF_PICTURES)
        by_id = {part["id"]: part for part in parts}
        spots = {shape: {place["id"]: place for place in drawn["places"]} for shape, drawn in shapes.items()}
        links, entries = [], []
        for id_ in spots["wide"]:
            part, places = by_id[id_], {shape: spots[shape][id_] for shape in shapes}
            sides = "; ".join(f"--{shape[0]}{side}: {value}%" for shape, place in places.items() for side, value in zip("xywhn", (*place["box"], place["name"])))
            draft = f'<span class="visually-hidden">, {t["draft_short"]}</span>' if part.get("draft") else ""
            # A game is played from the shelf; a place that shares its shelf may have room for the sign alone.
            href = self.link(depth, f"{PREFIX[lang]}{id_}/")
            narrow, wide = (places[shape]["box"][2] for shape in ("narrow", "wide"))
            play = (f'<a class="shelf__play" href="{href}#game"{" data-short" if narrow < 60 else ""}{" data-short-wide" if wide < 40 else ""}{" data-tight" if wide < 30 else ""}'
                    f' aria-label="{t["shelf"]["play"]}: {esc(part["title"][lang])}"><span>{PLAY}<b>{t["shelf"]["play"]}</b></span></a>') if part.get("game") else ""
            links.append(f'<li style="{sides}"><a data-part="{id_}" href="{href}"><span>{esc(part["title"][lang])}{draft}</span></a>{play}</li>')
            entries.append({"id": id_, "name": part["title"][lang], "about": part["summary"][lang], "data": self.data_link(part, depth, ws.SHELF_FILE),
                            "draft": bool(part.get("draft")), "game": bool(part.get("game")), **part["shelf"], "items": self.shelf_items(part), "places": places})
        width, height = shapes["wide"]["size"]
        # Only the shown one of the two is laid out, so only that is fetched.
        images = "\n".join(f'<picture class="shelf__{time}"><source media="{NARROW_SHELF}" srcset="{picture(f"narrow-{time}.webp")}">'
                           f'<img src="{picture(f"wide-{time}.webp")}" alt="" width="{width}" height="{height}" loading="lazy" fetchpriority="high"></picture>'
                           for time in ("day", "night"))
        empty = {shape: {time: picture(f"{shape}-{time}-empty.webp") for time in ("day", "night")} for shape in shapes}
        ratio = "; ".join(f"--{shape}: {drawn['size'][0]} / {drawn['size'][1]}" for shape, drawn in shapes.items())
        return f"""<section class="shelf shelf--picture" data-shelf-picture aria-label="{t['room']}">
{self.shelf_config(entries, lang, {"empty": empty, "across": {shape: drawn["across"] for shape, drawn in shapes.items()}, "narrow": NARROW_SHELF})}
<p class="lead room__lead">{t['shelf_lead']}</p>
<div class="shelf__view" data-shelf-view style="{ratio}">
{images}
<div class="shelf__emptied" data-shelf-emptied aria-hidden="true"><img class="shelf__day" alt="" loading="lazy"><img class="shelf__night" alt="" loading="lazy"></div>
<ul class="shelf__names" data-shelf-names>
{chr(10).join(links)}
</ul>
<canvas class="shelf__canvas" data-shelf-canvas aria-hidden="true" hidden></canvas>
</div>
{self.shelf_hand("room", lang, t["shelf"]["more"])}
</section>"""

    @staticmethod
    def shelf_config(entries: list[dict], lang: str, more: dict | None = None) -> str:
        return ws.config_script("shelf", {"text": {key: TEXT[lang]["shelf"][key] for key in ("apart", "together")}, "parts": entries, **(more or {})})

    @staticmethod
    def shelf_hand(name: str, lang: str, more: str) -> str:
        """The window with a thing in hand."""
        t = TEXT[lang]
        return f"""<dialog class="shelf__hand" data-shelf-hand aria-labelledby="shelf-title-{name}">
<div class="shelf__words" data-shelf-words>
<div class="shelf__about">
<h2><span id="shelf-title-{name}" data-shelf-title></span> <span class="room__draft" data-shelf-draft>{t['draft']}</span></h2>
<p data-shelf-about></p>
</div>
<div class="shelf__actions">
<a class="shelf__action shelf__action--main" data-shelf-play href="" hidden>{t['shelf']['play']}</a>
<button type="button" class="shelf__action shelf__action--main" data-shelf-apart>{t['shelf']['apart']}</button>
<a class="shelf__action" data-shelf-more href="">{more}</a>
<button type="button" class="shelf__action" data-shelf-back>{t['shelf']['back']}</button>
</div>
</div>
</dialog>"""

    def shelf_items(self, part: dict) -> list[dict]:
        """How the cabinet draws each of a part's items: its colour, and its path when the part comes apart."""
        return [{"colour": self.shelf_colour(part, item), "path": item.get("path")} for item in ws.shelf_items(part)]

    def shelf_colour(self, part: dict, item: dict) -> str:
        """An item's display colour; a part of one mesh has its print's, and an inlay that of the layers under the replay."""
        if "colour" in item:
            return item["colour"]
        metas = self.plate_metas(part)
        below = next((meta["below"]["colour"] for _, meta in metas if meta.get("below")), None)
        if item["id"] == part.get("stage_inlay") and below:
            return below
        # The stage plate's, else the first one's, as the stage has it.
        return next((plate.get("colour") or meta["colour"] for plate, meta in sorted(metas, key=lambda pair: not pair[0].get("stage"))), None) \
            or part.get("stage_colour") or ws.STL_COLOUR

    def photo(self, part: dict, lang: str, depth: int) -> str:
        photo = photo_name(part)
        if not photo:
            return ""
        return f'<img src="{esc(self.data_link(part, depth, photo))}" alt="{TEXT[lang]["photo"]}" loading="lazy">'

    def stage_plate_config(self, part: dict, plate: dict, meta: dict, lang: str, depth: int) -> dict:
        """What the stage draws with the stage plate only: the top printed after its replay, the
        layers printed below it and the inlay."""
        first = meta.get("first_layer", 1)
        last = first + len(meta["layers"]) - 1
        extra = {}
        after = [change for change in meta["colour_changes"] if change["layer"] > last]
        if after:
            # What was printed after the replay's last layer, in its own colour.
            extra["top"] = {"above": meta["layers"][-1][0] + 0.05, "colour": after[0]["colour"],
                            "label": plate["after_label"][lang]}
        printed_below = meta.get("below")
        if printed_below:
            # What was printed under the replay's first layer, shown by the model instead.
            if "before_label" not in plate:
                raise SystemExit(f"FAIL {part['id']}: a replay that starts above layer 1 needs before_label")
            extra["below"] = {"z": printed_below["z"], "label": plate["before_label"][lang]}
        if part.get("stage_inlay"):
            if not printed_below:
                raise SystemExit(f"FAIL {part['id']}: stage_inlay takes its colour from a replay that starts above layer 1")
            inlay = ws.item_file(part, {"export": part["stage_inlay"]})
            extra["inlay"] = {"stl": self.mesh_link(part, depth, inlay), "colour": printed_below["colour"]}
        return extra

    @staticmethod
    def pick_row(pick: int | str, picture: str, title: str, facts: str = "", price: str = "") -> str:
        """A row that shows one plate on the stage, or with an empty `pick` the whole; the script makes it pressable."""
        return (f'<li><button type="button" class="plate" data-pick="{pick}" aria-pressed="{str(pick == "").lower()}" disabled>'
                f'<span class="plate__picture">{picture}</span><span class="plate__text"><span class="plate__title">{esc(title)}</span>'
                f'{f"""<span class="fact">{esc(facts)}</span>""" if facts else ""}</span>{price}</button></li>')

    @staticmethod
    def block_head(title: str, facts: str) -> str:
        """A block's heading with the sum of what it lists."""
        return f'<div class="block__head"><h2>{title}</h2>{f"""<p class="fact">{esc(facts)}</p>""" if facts else ""}</div>'

    def plate_rows(self, part: dict, lang: str, depth: int, metas: list[tuple[dict, dict]]) -> str:
        """The rows of a part printed on several plates: the whole, then each plate with its picture, time and filament."""
        if len(metas) < 2:
            return ""
        t = TEXT[lang]

        def picture(url: str | None) -> str:
            return f'<img src="{esc(url)}" alt="" loading="lazy">' if url else ""

        def facts(shown: list[tuple[dict, dict]]) -> str:
            grams = totals(shown)[1]
            return ", ".join([print_time(shown, lang), *([grams_text(grams, lang)] if grams else [])])
        rows = [self.pick_row("", picture(self.card_link(part, depth)), t["whole"])]
        for index, (plate, meta) in enumerate(metas):
            rows.append(self.pick_row(index, picture(self.published_picture(part, depth, ws.plate_picture(plate))),
                                      plate["title"][lang], facts([(plate, meta)])))
        return f'{self.block_head(t["plates"], facts(metas))}\n<ul class="plates">{"".join(rows)}</ul>'

    def stage(self, part: dict, lang: str, depth: int, metas: list[tuple[dict, dict]], initial: str = "model",
              rows: str = "", slices: Sequence[str] = (), cover: str = "") -> str:
        """The part's stage and the `rows` that pick its plates. The rows pick the part's own, or in the private room
        the project's `slices`, URLs of their replays. A part without a model shows its `cover` picture."""
        t = TEXT[lang]
        model = self.stage_files(part)
        plates = []
        for plate, meta in metas:
            entry = {"replay": self.data_link(part, depth, ws.published_replay(part, plate).name),
                     "colour": plate.get("colour") or meta["colour"], "rotate": plate["rotate_deg"],
                     "first": meta.get("first_layer", 1),
                     "title": (plate.get("title") or part["title"])[lang], "stage": bool(plate.get("stage"))}
            if entry["stage"]:
                entry.update(self.stage_plate_config(part, plate, meta, lang, depth))
            plates.append(entry)
        config = {
            "lang": lang, "plates": plates, "bed": ws.BED_MM,
            "text": t["stage"],
        }
        if model:
            config |= {"stl": [self.mesh_link(part, depth, name) for name in model], "size": self.stage_size(part)}
        if slices:
            config["slices"] = [{"replay": url, "rotate": 0, "first": 1} for url in slices]
        if part.get("stage_colour"):
            config["colour"] = part["stage_colour"]
        if self.close_up:
            config["closeUp"] = True
        if initial != "model":
            config["initial"] = initial
        views = [(view, t[view]) for view in ("model", "cut", *(["print"] if plates else []))] if model else []
        assembly = part.get("assembly")
        if assembly:
            config["assembly"] = {"start": assembly["start"], "items": [
                {"stl": self.mesh_link(part, depth, ws.item_file(part, item)), "colour": item["colour"], "path": item.get("path")}
                for item in assembly["items"]]}
            views.append(("parts", assembly["label"][lang]))
        ids = [item["id"] for item in (assembly or {}).get("items", [])]
        if part.get("stage_items"):
            config["stageItems"] = [ids.index(name) for name in part["stage_items"]]
        if part.get("batch"):
            config["batch"] = [{"title": plate["title"][lang], "items": [ids.index(name) for name in plate["items"]],
                                "positions": ws.plate_layout(part, plate, lambda name: self.out / "data" / part["id"] / name)["positions"],
                                **({"sliced": plate["sliced"]} if "sliced" in plate else {})}
                               for plate in part["batch"]]
            views.append(("plate", t["plate"]))
        tabs = "".join(f'<button type="button" class="stage__tab" data-view="{view}" aria-pressed="{str(view == initial).lower()}">{esc(label)}</button>'
                       for view, label in views)
        notes = "".join(f"<p data-plate=\"{index}\">{esc(plate['note'][lang])}</p>" for index, (plate, _) in enumerate(metas) if plate.get("note"))
        notes_html = f'\n<div class="stage__notes" data-stage-notes hidden>{notes}</div>' if notes else ""
        # The same limit as `isFlat` in frame.js: written here, so the page does not move when the script starts.
        x, y, z = config.get("size", (1, 1, 1))
        flat = " data-flat" if z < 0.25 * min(x, y) else ""
        cover_html = f'\n<div class="stage__cover">{cover}</div>' if cover else ""
        return f"""<section class="stage{" stage--beside" if rows else ""}" data-stage{flat} aria-label="{esc(part['title'][lang])}">
{ws.config_script("stage", config)}
<div class="stage__view">
<canvas class="stage__canvas"></canvas>{cover_html}
<div class="stage__fallback">{self.photo(part, lang, depth)}<p>{t['nowebgl']}</p></div>
<noscript><p class="stage__noscript">{t['nowebgl']}</p></noscript>
<p class="stage__status" data-stage-status role="status" hidden></p>
<p class="stage__hint" data-stage-hint aria-hidden="true"></p>
<button type="button" class="stage__home" data-stage-home hidden>{t['stage']['home']}</button>
</div>
<div class="stage__controls">
<div class="stage__tabs" role="group" aria-label="{t['views']}">{tabs}</div>
<div class="stage__timeline">
<input class="stage__slider" data-stage-slider type="range" min="0" max="1000" step="1" value="0">
</div>
<div class="stage__foot">
<output class="stage__readout" data-stage-readout></output>
<button type="button" class="stage__play" data-stage-play hidden>{t['stage']['play']}</button>
</div>{notes_html}
</div>
{rows and f'<div class="stage__plates">{rows}</div>'}
</section>"""

    def rights(self, part: dict, lang: str) -> str:
        """The licence and what it allows, then whose model or data the part builds on."""
        t = TEXT[lang]
        name, url = LICENCES[part["licence"]]
        credit = part.get("credit")
        kind = t["remix"] if part.get("kind") == "remix" else t["own"]
        links = ", ".join(f'<a href="{esc(link["url"])}">{esc(link["label"])}</a>' for link in (credit or {}).get("links", []))
        credit_html = f"\n<p>{esc(credit[lang])}</p>" + (f"\n<p>{links}</p>" if links else "") if credit else ""
        return f"""<section class="block part__rights">
<h2>{t['rights_sources' if credit else 'rights']}</h2>
<p>{kind}, {t['licence']} <a href="{url}">{name}</a>. {t['terms'][part['licence']]}</p>{credit_html}
</section>"""

    def downloads(self, part: dict, lang: str, depth: int) -> str:
        """The part's documents, the 3MF project of each plate, then the model when it is one STL, every STL in one zip, an STL
        that says `link` for itself, and the sources."""
        t = TEXT[lang]
        mark = ('<svg class="download__mark" viewBox="0 0 16 16" aria-hidden="true" focusable="false">'
                '<path d="M8 2v9M4 7l4 4 4-4M3 14h10"/></svg>')

        def href(name: str) -> str:
            return esc(self.data_link(part, depth, name))

        def row(name: str, title: str, kind: str) -> str:
            return f'<li><a href="{href(name)}" download><span>{esc(title)}</span><span class="fact">{kind}</span>{mark}</a></li>'
        exports = ws.published_exports(part)
        models = [item for item in exports if not item.get("test")]
        order = [plate.get("id") for plate in ws.plates(part)]
        projects = sorted(ws.project_entries(part) if part.get("published") else [],
                          key=lambda item: order.index(item[0].get("plate")) if item[0].get("plate") in order else 0)
        # One 3MF per plate the part prints on: a part with several names each by its plate and
        # says what a 3MF is once, among the rows.
        several = len(projects) > 1
        titles = {plate["id"]: plate["title"][lang] for plate in ws.plates(part)} if several else {}
        cards = []
        for entry, path in projects:
            strong, note = (esc(titles.get(entry.get("plate"), "")), t["project"]) if several else (t["project"], t["project_note"])
            cards.append(f'<a class="download__project" href="{href(path.name)}" download><span><strong>{strong}</strong>'
                         f'<span>{note}</span></span>{mark}</a>')
        files = [row(models[0]["file"], models[0]["title"][lang], "STL")] if len(models) == 1 else []
        if len(exports) > 1:
            files.append(row(stl_zip(part), t["stls_tests"] if len(models) < len(exports) else t["stls"], "ZIP"))
        files += [row(item["file"], item["title"][lang], "STL") for item in models if item.get("link")]
        documents = "".join(row(item["file"][lang], item["title"][lang], "PDF") for item in part.get("documents", []))
        rows = [f'<li>{t["project_other"]}</li>'] if several else []
        loaded = ws.source_files(part)

        def links(paths) -> str:
            return ", ".join(f'<a href="{SOURCE_URL}/{esc(path)}">{esc(posixpath.basename(path))}</a>' for path in paths)
        sources = [path.relative_to(ws.PARTS.resolve()).as_posix() for path in loaded if path.suffix == ".scad"]
        rows.append(f'<li>{t["source"]}: {links(sources)} <span class="fact">OpenSCAD</span></li>')
        # A remix's downloaded meshes, with the note on where they came from (ADR-001 point 4).
        meshes = [path for path in loaded if path.suffix != ".scad"]
        notes = sorted({path.parent / "SOURCE.md" for path in meshes if (path.parent / "SOURCE.md").exists()})
        if meshes:
            rows.append(f'<li>{t["original"]}: {links(path.relative_to(ws.PARTS.resolve()).as_posix() for path in meshes + notes)}</li>')
        note = part.get("files_note", {}).get(lang)
        return f"""<section class="block download">
<h2>{t['download']}</h2>
{f'<p>{esc(note)}</p>' if note else ''}
{documents and f'<ul class="download__files download__files--first">{documents}</ul>'}{"".join(cards)}
<ul class="download__files">{''.join(files)}</ul>
<ul class="download__rows">{''.join(rows)}</ul>
</section>"""

    def print_facts(self, part: dict, metas: list[tuple[dict, dict]], lang: str) -> str:
        """The print on one line: its time, filament, size and date. The heading over a part's plates has their time
        and weight already, and a draft without plates has only its size."""
        t = TEXT[lang]
        facts = []
        if metas:
            grams = totals(metas)[1] if len(metas) == 1 else None
            material = ", ".join(dict.fromkeys(filter(None, (meta["settings"]["material"] for _, meta in metas))))
            if len(metas) == 1:
                facts.append(print_time(metas, lang))
            facts.append(" ".join(filter(None, (grams_text(grams, lang) if grams else "", material))))
        # No-break spaces, so the size stays in one piece.
        facts.append("\u00a0x\u00a0".join(length(value, lang) for value in self.stage_size(part)) + "\u00a0mm")
        proof = part.get("proof") if part.get("published") else None
        if proof:
            facts.append(t["printed"].format(date=date_text(proof["printed"], lang)))
        return f'<p class="fact part__facts">{esc(", ".join(filter(None, facts)))}</p>'

    def parameters(self, part: dict, lang: str) -> str:
        """The values a reader may change in OpenSCAD's Customizer, with their defaults."""
        parameters = part.get("parameters")
        if not parameters:
            return ""
        t = TEXT[lang]
        lines = "\n".join(f'{item["name"]} = "{item["default"]}";  // {item["label"][lang]}' for item in parameters)
        zip_link = f'<a href="{REPO_ZIP}">{t["zip"]}</a>'
        how = t["parameters_how"].format(zip=zip_link, file=f'<code>parts/{esc(part["id"])}/{esc(part["source"])}</code>')
        return f"""<section class="block">
<h2>{t['parameters']}</h2>
<pre class="parameters"><code>{esc(lines)}</code></pre>
<p>{how}</p>
</section>"""

    def version_links(self, versions: list[dict], lang: str, depth: int, part: dict) -> str:
        """The way between the versions of one thing, the newest first."""
        if len(versions) < 2:
            return ""
        t = TEXT[lang]
        links = ""
        for number, other in zip(range(len(versions), 0, -1), versions):
            here = ' aria-current="page"' if other is part else ""
            links += f'<a href="{self.link(depth, PREFIX[lang] + other["id"])}/"{here}>{t["version"].format(n=number)}</a>'
        return f'\n<nav class="part__versions" aria-label="{t["versions"]}">{links}</nav>'

    def part_page(self, part: dict, lang: str) -> str:
        t = TEXT[lang]
        versions = ws.versions(part, self.parts)
        prefix = PREFIX[lang]
        depth = 1 + prefix.count("/")
        metas = self.plate_metas(part)
        photo = self.photo(part, lang, depth)
        photo_html = f'<figure class="photo">{photo}</figure>\n' if photo else ""
        played = part.get("game")
        script = f'<script type="module" src="{self.link(depth, f"assets/src/{ws.newest_id(part)}.js")}"></script>\n' if played else ""
        above = f'\n{game.section(part, lang, functools.partial(self.asset_link, depth, ws.GAME_PICTURES), self.link(depth, "step/") if self.counts else "")}\n<h2 class="band__next">{t["game_to_print" if part.get("draft") else "printed_game"]}</h2>' if played else ""
        body = f"""<section class="band">
<header class="room__head part__head">
<p class="label"><a href="{self.link(depth, PREFIX[lang])}">{t['back']}</a></p>
<h1>{esc(versions[0]['title'][lang])}{f' <span class="room__draft">{t["draft_game" if played else "draft"]}</span>' if part.get("draft") else ""}</h1>{self.version_links(versions, lang, depth, part)}
<p class="part__summary">{esc(part['summary'][lang])}</p>
</header>{above}
{self.stage(part, lang, depth, metas, rows=self.plate_rows(part, lang, depth, metas))}
</section>
<div class="part">
<div class="part__column">
{self.downloads(part, lang, depth)}
{self.parameters(part, lang)}
</div>
<div class="part__column">
<section class="block">
<h2>{t['why']}</h2>
<p>{esc(part['story'][lang])}</p>
{photo_html}{self.print_facts(part, metas, lang)}
</section>
</div>
{self.rights(part, lang)}
</div>"""
        paths = {code: f"{PREFIX[code]}{part['id']}/" for code in LANGS}
        return self.page(lang, depth, f"{part['title'][lang]} | {t['room']}", part["summary"][lang], paths, body, script,
                         self.card_link(part, depth))

    def build(self) -> None:
        assets = self.out / "assets"
        shutil.rmtree(assets, ignore_errors=True)
        for name in self.asset_folders:
            shutil.copytree(ws.ROOT / "web" / name, assets / name)
        if self.base:
            for module in sorted(assets.rglob("*.js")):
                self.root_imports(module)
        self.copy_files()
        if self.counts:
            (self.out / "step").mkdir(exist_ok=True)
            for name in ("start", "first"):
                (self.out / "step" / f"{name}.txt").write_text("1\n", encoding="utf-8")
        for lang in LANGS:
            base = self.out if lang == "et" else self.out / "en"
            base.mkdir(parents=True, exist_ok=True)
            (base / "index.html").write_text(self.index(lang), encoding="utf-8")
            for name, page in self.pages(lang):
                folder = base / name
                folder.mkdir(exist_ok=True)
                (folder / "index.html").write_text(page, encoding="utf-8")
        if self.shell:
            self.drop_unlinked_stls()
            self.write_sitemap()
            self.run_shell(self.out, "--base", self.base)

    @staticmethod
    def run_shell(out: Path, *options: str) -> None:
        """Put the family header and footer into the built pages, or write the private room's (shell.mjs)."""
        node = shutil.which("node")
        if not node:
            raise SystemExit("FAIL: the room's header needs Node, which is not on PATH")
        if not (ws.ROOT / "node_modules" / "@khelias" / "ui").is_dir():
            raise SystemExit(f"FAIL: the room's header needs @khelias/ui; run npm ci in {ws.ROOT}")
        done = subprocess.run([node, str(ws.ROOT / "scripts" / "shell.mjs"), str(out), *options],
                              capture_output=True, text=True)
        if done.returncode:
            raise SystemExit(f"FAIL: the room's header: {done.stderr.strip()}")

    def copy_files(self) -> None:
        """What the pages link besides the assets."""
        for part in self.parts:
            self.copy_data(part)
            self.pack_meshes(part)
            if len(ws.published_exports(part)) > 1:
                self.write_stls(part)

    def pages(self, lang: str):
        """Each page below the index, as its folder's name and its HTML."""
        for part in self.parts:
            yield part["id"], self.part_page(part, lang)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out", type=Path)
    parser.add_argument("--preview", action="store_true", help="include parts that are not published")
    parser.add_argument("--base", help="the root-relative path the room is served at, such as /workshop/")
    parser.add_argument("--shell", action="store_true", help="add khe.ee's header, footer, share cards and sitemap; needs --base")
    parser.add_argument("--projects", type=Path, help="write the private room from this khe-workshop-data checkout")
    parser.add_argument("--make-kit", action="store_true", help="write what the private room needs Node and OpenSCAD for")
    parser.add_argument("--kit", type=Path, help="with --projects: use this kit, so neither Node nor OpenSCAD is needed")
    args = parser.parse_args()
    if args.base is not None and not re.fullmatch(r"/(?:[\w-]+/)*", args.base):
        parser.error("--base is a root-relative path that starts and ends with /")
    if args.shell and (not args.base or args.preview or args.projects):
        parser.error("--shell is for the published room, with --base")
    if args.kit and not args.projects:
        parser.error("--kit is for the private room, with --projects")
    if args.make_kit and (args.base or args.preview or args.projects):
        parser.error("--make-kit goes alone")
    if args.shell and args.out.exists() and any(args.out.iterdir()):
        # An earlier build's page of a part that has left would go out with this one.
        parser.error(f"--shell needs an empty folder, and {args.out} is not")
    if (args.preview or args.make_kit or (args.projects and not args.kit)) and not ws.require_openscad():
        return 2
    if args.make_kit:
        import projects_site
        projects_site.make_kit(args.out)
        print(f"wrote the private room's kit into {args.out}")
        return 0
    if args.projects:
        import projects_site
        private = projects_site.ProjectsSite(args.out, args.projects, args.base, args.kit)
        private.build()
        print(f"built {len(private.projects)} project(s) into {args.out}")
        return 0
    site = Site(args.out, args.preview, args.base, args.shell)
    if not site.parts:
        print("FAIL: no part is published, so there is nothing to build", file=sys.stderr)
        return 1
    site.build()
    print(f"built {len(site.parts)} part(s) into {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
