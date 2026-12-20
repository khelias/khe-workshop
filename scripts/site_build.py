#!/usr/bin/env python3
"""Write the room's static pages: an index and one page per part, in Estonian and English.

Without --preview only published parts are built, each verified first, and the build fails when
there are none. With --base the pages and modules use root-relative URLs under that path, and
data URLs carry a content version, for a site that caches by URL. With --projects it writes the
private room instead, from a khe-workshop-data checkout (projects_site.py).
"""
from __future__ import annotations

import argparse
import datetime
import functools
import html
import json
import math
import posixpath
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import replay as replay_format  # noqa: E402
import workshop as ws  # noqa: E402

LANGS = ("et", "en")
PREFIX = {"et": "", "en": "en/"}
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
          "October", "November", "December")
SOURCE_URL = "https://github.com/khelias/khe-workshop/blob/main/parts"
REPO_ZIP = "https://github.com/khelias/khe-workshop/archive/refs/heads/main.zip"
# Rewritten so khe-sites' stamper, which versions only root-relative URLs, reaches every module.
SPECIFIER = re.compile(r"""(\b(?:from|import)\s*\(?\s*)(['"])(\.\.?/[^'"\s]+)\2""")
LICENCES = {
    "CC-BY-4.0": ("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"),
    "CC-BY-NC-4.0": ("CC BY-NC 4.0", "https://creativecommons.org/licenses/by-nc/4.0/"),
    "CC-BY-SA-4.0": ("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"),
}
TEXT = {
    "et": {
        "room": "Töökoda",
        "lead": "Kodus prinditud asjad: oma kavandid ja kohandused teiste vabadest mudelitest. Iga eset saab keerata, lahti võtta ja alla laadida.",
        "other": "English", "back": "Kõik asjad", "views": "Vaade",
        "model": "Mudel", "cut": "Lõige", "print": "Printimine",
        "why": "Asjast", "proof": "Kontroll", "facts": "Prinditöö",
        "own": "Oma kavand", "remix": "Kohandus", "licence": "litsents", "source": "Lähtekood", "original": "Allika mudel",
        "project": "3MF meie K2 seadetega",
        "project_note": "Creality K2, meie seadetega. Teise printeri programm avab ainult kuju, värvid on STL-ides.",
        "project_other": "Teise printeri programm avab ainult kuju.",
        "parameters": "Tee oma versioon",
        "parameters_how": "Laadi alla {zip}, ava selles {file} OpenSCADis ja muuda väärtusi Customizeri paneelis.",
        "zip": "kogu hoidla zip-failina",
        "size": "Mõõdud", "layers": "Kihte", "time": "Printimise aeg", "filament": "Filamenti",
        "material": "Materjal", "layer_height": "Kihi kõrgus", "infill": "Täide", "walls": "Seinu", "supports": "Toed",
        "yes": "On", "no": "Pole",
        "result": "Tulemus",
        "passed_one": "1 kontroll läbitud", "passed": "{n} kontrolli läbitud", "failed": "Kontroll ebaõnnestus",
        "closed": "{name}: terviklik mudel, mahub printeri {bed} mm prindialusele.",
        "closed_many": "{n} terviklikku mudelit, kõik mahuvad printeri {bed} mm prindialusele.",
        "open": "{name}: mahub printeri {bed} mm prindialusele. {reason}",
        "nowebgl": "3D-vaade vajab JavaScripti ja WebGL-i, mida see brauser ei toeta.",
        "photo": "Foto prinditud detailist", "download": "Laadi alla", "printed": "Prinditud {date}.",
        "terms": {"CC-BY-4.0": "Võid seda kasutada, muuta ja jagada, kui nimetad autori.",
                  "CC-BY-NC-4.0": "Võid seda kasutada, muuta ja jagada, kui nimetad autorid, aga mitte ärilisel eesmärgil.",
                  "CC-BY-SA-4.0": "Võid seda kasutada, muuta ja jagada, kui nimetad autorid ja jagad oma versiooni sama litsentsiga."},
        "plate": "Plaat", "total": "Kokku", "plates_row": "{n} plaati, {time}", "tests": "Sobivusproovid",
        "draft": "Kavand, veel printimata", "draft_short": "Kavand",
        "stage": {"play": "Esita", "pause": "Paus", "loading": "Laadin prinditööd", "loading_parts": "Laadin osi", "error": "Vaadet ei õnnestunud laadida.",
                  "turned": "Pööratud {deg}°", "cut": "Lõige {mm} mm keskjoonest",
                  "print": "{time}, kiht {layer}/{layers}",
                  "print_plates": "{time} / {total}, plaat {plate}/{plates}, kiht {layer}/{layers}",
                  "plate_mark": "Järgmine plaat", "colour_change": "Värvivahetus",
                  "apart": "Lahti võetud {pct}%", "zoom_hint": "Suurendamiseks hoia {key} all ja keri", "home": "Algvaade",
                  "batch": "{n} poolt", "batch_sliced": "{n} poolt, {time}, {changes} värvivahetust",
                  "slider": {"model": "Pööra detaili", "cut": "Liiguta lõiget", "print": "Keri prinditööd", "parts": "Võta osadeks",
                             "plate": "Mune plaadil"}},
    },
    "en": {
        "room": "Workshop",
        "lead": "Things printed at home: our own designs and remixes of models others share openly. Turn each one, take it apart and download it.",
        "other": "Eesti", "back": "All parts", "views": "View",
        "model": "Model", "cut": "Cut", "print": "Print",
        "why": "About it", "proof": "Checks", "facts": "The print",
        "own": "Our design", "remix": "Remix", "licence": "licence", "source": "Source", "original": "Source model",
        "project": "3MF with our K2 settings",
        "project_note": "Creality K2, with our settings. Another printer's software opens only the shapes; the colours are in the STL files.",
        "project_other": "Another printer's software opens only the shapes.",
        "parameters": "Make your own version",
        "parameters_how": "Download {zip}, open {file} in it with OpenSCAD and change the values in the Customizer panel.",
        "zip": "the whole repository as a zip",
        "size": "Size", "layers": "Layers", "time": "Print time", "filament": "Filament",
        "material": "Material", "layer_height": "Layer height", "infill": "Infill", "walls": "Walls", "supports": "Supports",
        "yes": "Yes", "no": "No",
        "result": "Result",
        "passed_one": "1 check passed", "passed": "{n} checks passed", "failed": "A check failed",
        "closed": "{name}: a closed solid that fits the printer's {bed} mm bed.",
        "closed_many": "{n} files are closed solids that fit the printer's {bed} mm bed.",
        "open": "{name}: fits the printer's {bed} mm bed. {reason}",
        "nowebgl": "The 3D view needs JavaScript and WebGL, which this browser does not offer.",
        "photo": "A photo of the printed part", "download": "Download", "printed": "Printed {date}.",
        "terms": {"CC-BY-4.0": "You may use, change and share it if you credit the author.",
                  "CC-BY-NC-4.0": "You may use, change and share it if you credit the authors, but not commercially.",
                  "CC-BY-SA-4.0": "You may use, change and share it if you credit the authors and share your version under the same licence."},
        "plate": "Plate", "total": "Total", "plates_row": "{n} plates, {time}", "tests": "Fit tests",
        "draft": "Draft, not printed yet", "draft_short": "Draft",
        "stage": {"play": "Play", "pause": "Pause", "loading": "Loading the print", "loading_parts": "Loading the parts", "error": "The view could not be loaded.",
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


def stage_text(lang: str, plates: int) -> dict:
    """The stage's strings, with the readout for one plate or for several as `print`."""
    text = dict(TEXT[lang]["stage"])
    plates_text = text.pop("print_plates")
    if plates > 1:
        text["print"] = plates_text
    return text


def totals(metas: list[tuple[dict, dict]]) -> tuple[float, float | None]:
    """The plates' print time and filament together, summed before rounding."""
    grams = [meta.get("filament_g") for _, meta in metas]
    return math.fsum(meta["print_seconds"] for _, meta in metas), math.fsum(grams) if all(grams) else None


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def number(value: float, lang: str, digits: int = 1) -> str:
    text = f"{value:.{digits}f}"
    return text.replace(".", ",") if lang == "et" else text


def duration(seconds: float) -> str:
    minutes = int(seconds // 60)
    return f"{minutes // 60} h {minutes % 60} min" if minutes >= 60 else f"{minutes} min"


@functools.cache
def replay_meta(path: Path) -> dict:
    return replay_format.read_meta(path)


def date_text(value: str, lang: str) -> str:
    day = datetime.date.fromisoformat(value)
    return f"{day.day}.{day.month}.{day.year}" if lang == "et" else f"{day.day} {MONTHS[day.month - 1]} {day.year}"


def use_record(part: dict, lang: str) -> str:
    """The published part's print date and use, the proof under its story."""
    proof = part.get("proof") if part.get("published") else None
    if not proof:
        return ""
    printed = TEXT[lang]["printed"].format(date=date_text(proof["printed"], lang))
    return f'<p>{esc(printed)} {esc(proof["use"][lang])}</p>'


@functools.cache
def version(path: Path) -> str:
    return ws.sha256(path)[:10]


def photo_name(part: dict) -> str | None:
    """A photo appears only for a published part."""
    return (part.get("proof") or {}).get("photo") if part.get("published") else None


def card_name(part: dict) -> str | None:
    """The index's picture of a part, published/card.jpg, only for a published part."""
    return part.get("card") if part.get("published") else None


class Site:
    # A page that is only its stage zooms with a plain wheel and comes close; the room's wheel scrolls past it
    # and shows how to zoom.
    close_up = False
    # The folders of web/ copied into the build's assets.
    asset_folders = ("src", "vendor")
    # A room whose header does not switch language links the page in the other one.
    language_link = True

    def __init__(self, out: Path, preview: bool, base: str | None = None) -> None:
        self.out = out
        self.base = base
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

    def results(self, part: dict) -> dict:
        path = part["_dir"] / "published" / "check.json" if part.get("published") else ws.CHECK_RESULTS / f"{part['id']}.json"
        if not path.exists():
            raise SystemExit(f"FAIL {part['id']}: no check results, run scripts/check.py first")
        return json.loads(path.read_text(encoding="utf-8"))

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
        # A preview build is what scripts/card.mjs photographs, before the card exists.
        card = card_name(part)
        if card and (part["_dir"] / "published" / card).is_file():
            shutil.copyfile(part["_dir"] / "published" / card, folder / card)
        for export in ws.published_exports(part):
            target = folder / export["file"]
            if part.get("published"):
                shutil.copyfile(part["_dir"] / "published" / export["file"], target)
            else:
                ws.render_or_exit(part, target, export["defines"], export["id"])
        for item in ws.rendered_items(part):
            name = ws.item_file(part, item)
            if part.get("published"):
                shutil.copyfile(part["_dir"] / "published" / name, folder / name)
            else:
                ws.render_or_exit(part, folder / name, item["defines"], f"assembly {item['id']}")

    def head_extra(self, depth: int) -> str:
        """Lines a subclass adds at the end of <head>."""
        return ""

    def page(self, lang: str, depth: int, title: str, description: str, paths: dict[str, str], body: str) -> str:
        """`paths` holds the page's path below the room's root in each language."""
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
<!-- khe:head -->
<link rel="stylesheet" href="{self.link(depth, 'assets/src/room.css')}">
<script type="module" src="{self.link(depth, 'assets/src/main.js')}"></script>
{self.head_extra(depth)}</head>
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

    def card(self, part: dict, lang: str, depth: int, eager: bool) -> str:
        """A part's card on the index: its picture, kind, title, summary and one line of facts."""
        t = TEXT[lang]
        metas = self.plate_metas(part)
        if not metas:
            fact = t["draft_short"]
        elif len(metas) > 1:
            fact = t["plates_row"].format(n=len(metas), time=duration(totals(metas)[0]))
        else:
            fact = duration(metas[0][1]["print_seconds"])
        colours = [plate.get("colour") or meta["colour"] for plate, meta in metas] \
            or [item["colour"] for item in (part.get("assembly") or {}).get("items", [])] or [part.get("stage_colour")]
        swatches = "".join(f'<span class="swatch" style="--swatch: {esc(colour)}" aria-hidden="true"></span>'
                           for colour in dict.fromkeys(filter(None, colours)))
        name = LICENCES[part["licence"]][0].removesuffix(" 4.0")
        kicker = f"{t['remix']}, {name}" if part.get("kind") == "remix" else t["own"]
        picture = card_name(part) if (self.out / "data" / part["id"] / str(card_name(part))).is_file() else None
        loading = "" if eager else ' loading="lazy"'
        image = (f'<img src="{esc(self.data_link(part, depth, picture))}" alt="" width="1120" height="700"{loading}>'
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
        # Newest print first, then drafts; a day's prints by id.
        parts = sorted(self.parts, key=lambda part: part["id"])
        parts.sort(key=lambda part: (part.get("proof") or {}).get("printed", ""), reverse=True)
        cards = "\n".join(self.card(part, lang, depth, eager=number < 2) for number, part in enumerate(parts))
        body = f"""<h1 class="visually-hidden">{t['room']}</h1>
<p class="lead room__lead">{t['lead']}</p>
<ul class="cards">
{cards}
</ul>"""
        return self.page(lang, depth, t["room"], t["lead"], PREFIX, body)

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
            inlay = next(item["file"] for item in part["exports"] if item["id"] == part["stage_inlay"])
            extra["inlay"] = {"stl": self.data_link(part, depth, inlay), "colour": printed_below["colour"]}
        return extra

    def stage(self, part: dict, lang: str, depth: int, metas: list[tuple[dict, dict]], initial: str = "model") -> str:
        t = TEXT[lang]
        files = {item["id"]: item["file"] for item in part["exports"]}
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
            "lang": lang, "stl": self.data_link(part, depth, files[part["stage_export"]]),
            "plates": plates, "bed": ws.BED_MM, "text": stage_text(lang, len(plates)),
        }
        if part.get("stage_colour"):
            config["colour"] = part["stage_colour"]
        if self.close_up:
            config["closeUp"] = True
        if initial != "model":
            config["initial"] = initial
        views = [(view, t[view]) for view in (("model", "cut", "print") if plates else ("model", "cut"))]
        assembly = part.get("assembly")
        if assembly:
            config["assembly"] = {"start": assembly["start"], "items": [
                {"stl": self.data_link(part, depth, ws.item_file(part, item)), "colour": item["colour"], "path": item.get("path")}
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
        data = json.dumps(config, ensure_ascii=False).replace("<", "\\u003c")
        return f"""<section class="stage" data-stage aria-label="{esc(part['title'][lang])}">
<script type="application/json" data-stage-config>{data}</script>
<div class="stage__view">
<canvas class="stage__canvas"></canvas>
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
</div>
</div>
</section>"""

    def proof(self, part: dict, lang: str) -> str:
        t = TEXT[lang]
        results = self.results(part)
        lines = []
        titles = {item["id"]: item["title"][lang] for item in part["exports"]}
        reason = part.get("allowed_nonmanifold_reason") or {}
        bed = f"{ws.BED_MM:.0f}"
        closed = [export for export in results["exports"] if not export["nonmanifold_edges"]]
        if len(closed) > 1:
            lines.append(f"<li>{esc(t['closed_many'].format(n=len(closed), bed=bed))}</li>")
        elif closed:
            lines.append(f"<li>{esc(t['closed'].format(name=titles[closed[0]['id']], bed=bed))}</li>")
        reasons = {item["id"]: item.get("allowed_nonmanifold_reason") or reason for item in part["exports"]}
        for export in results["exports"]:
            if export["nonmanifold_edges"]:
                lines.append(f"<li>{esc(t['open'].format(name=titles[export['id']], reason=reasons[export['id']].get(lang, ''), bed=bed))}</li>")
        def passed_text(count: int, passed: bool) -> str:
            return (t["passed_one"] if count == 1 else t["passed"].format(n=count)) if passed else t["failed"]
        table = ""
        count, passed = len(results["exports"]), True
        if results["probes"]:
            probes = part["probes"]
            rows = []
            for variant in results["probes"]:
                checks = variant["checks"]
                value = next((item["value"] for item in checks if item.get("value") is not None), None)
                ok = all(item["passed"] for item in checks)
                count, passed = count + len(checks), passed and ok
                outcome = passed_text(len(checks), ok)
                clearance = f"{number(value, lang, 2)} mm" if value is not None else ""
                rows.append(f'<tr><th scope="row">{esc(variant["label"][lang])}</th><td class="fact">{clearance}</td><td>{esc(outcome)}</td></tr>')
            labels = "".join(f"<li>{esc(item['label'][lang])}</li>" for item in results["probes"][0]["checks"])
            table = f"""<div class="table">
<table>
<thead><tr><th scope="col">{esc(probes['variant_heading'][lang])}</th><th scope="col">{esc(probes['value_heading'][lang])}</th><th scope="col">{t['result']}</th></tr></thead>
<tbody>{''.join(rows)}</tbody>
</table>
</div>
<p class="label">{esc(probes['each'][lang])}</p>
<ul class="checks">{labels}</ul>"""
        summary = passed_text(count, passed)
        return f"""<section class="block">
<h2>{t['proof']}</h2>
<details class="proof" open>
<summary>{esc(summary)}</summary>
{table}
<ul class="checks">{''.join(lines)}</ul>
</details>
</section>"""

    def plate_table(self, part: dict, metas: list[tuple[dict, dict]], lang: str) -> str:
        """A row per plate and the total, summed before rounding."""
        t = TEXT[lang]
        rows = []
        for plate, meta in metas:
            colour = plate.get("colour") or meta["colour"]
            grams = meta.get("filament_g")
            rows.append(f'<tr><th scope="row"><span class="swatch" style="--swatch: {esc(colour)}" aria-hidden="true"></span>{esc(plate["title"][lang])}</th>'
                        f'<td class="fact">{meta["total_layers"]}</td><td class="fact">{duration(meta["print_seconds"])}</td>'
                        f'<td class="fact">{f"{number(grams, lang, 0)} g" if grams else ""}</td></tr>')
        seconds, grams = totals(metas)
        total_grams = f"{number(grams, lang, 0)} g" if grams else ""
        rows.append(f'<tr><th scope="row">{t["total"]}</th><td></td><td class="fact">{duration(seconds)}</td><td class="fact">{total_grams}</td></tr>')
        return f"""<div class="table">
<table>
<thead><tr><th scope="col">{t['plate']}</th><th scope="col">{t['layers']}</th><th scope="col">{t['time']}</th><th scope="col">{t['filament']}</th></tr></thead>
<tbody>{''.join(rows)}</tbody>
</table>
</div>
"""

    def origin(self, part: dict, lang: str) -> str:
        """The line under a part's title: a remix's credit and source, else ours, and the licence."""
        t = TEXT[lang]
        name, url = LICENCES[part["licence"]]
        licence = f'{t["licence"]} <a href="{url}">{name}</a>'
        credit = part.get("credit")
        sources = ", ".join(f'<a href="{esc(link["url"])}">{esc(link["label"])}</a>' for link in (credit or {}).get("links", []))
        if part.get("kind") == "remix":
            return f'<p class="part__origin">{esc(credit[lang])} {sources}, {licence}.</p>'
        own = f'{t["own"]}, {licence}.'
        return f'<p class="part__origin">{own} {esc(credit[lang])} {sources}</p>' if credit else f'<p class="part__origin">{own}</p>'

    def downloads(self, part: dict, lang: str, depth: int) -> str:
        """The downloads first: the 3MF project when there is one, else each STL; then the sources,
        the source model's files, the fit tests and the licence's terms."""
        t = TEXT[lang]
        mark = ('<svg class="download__mark" viewBox="0 0 16 16" aria-hidden="true" focusable="false">'
                '<path d="M8 2v9M4 7l4 4 4-4M3 14h10"/></svg>')

        def href(name: str) -> str:
            return esc(self.data_link(part, depth, name))

        def inline(exports) -> str:
            return ", ".join(f'<a href="{href(item["file"])}" download>{esc(item["title"][lang])}</a>' for item in exports)
        exports = ws.published_exports(part)
        tests = [item for item in exports if item.get("test")]
        models = [item for item in exports if not item.get("test")]
        order = [plate.get("id") for plate in ws.plates(part)]
        projects = sorted(ws.project_entries(part) if part.get("published") else [],
                          key=lambda item: order.index(item[0]["plate"]) if item[0].get("plate") in order else 0)
        rows = []
        if projects:
            # One 3MF per plate the part prints on: a part with several names each by its plate and
            # says what a 3MF is once, among the rows.
            several = len(projects) > 1
            titles = {plate["id"]: plate["title"][lang] for plate in ws.plates(part)}
            cards = []
            for entry, path in projects:
                strong, note = (esc(titles.get(entry.get("plate"), "")), t["project"]) if several else (t["project"], t["project_note"])
                cards.append(f'<a class="download__project" href="{href(path.name)}" download><span><strong>{strong}</strong>'
                             f'<span>{note}</span></span>{mark}</a>')
            lead = "".join(cards)
            if several:
                rows.append(f'<li>{t["project_other"]}</li>')
            rows.append(f'<li>STL: {inline(models)}</li>')
        else:
            lead = '<ul class="download__files">' + "".join(
                f'<li><a href="{href(item["file"])}" download><span>{esc(item["title"][lang])}</span>'
                f'<span class="fact">STL</span>{mark}</a></li>' for item in models) + "</ul>"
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
        if tests:
            rows.append(f'<li class="download__tests">{t["tests"]}: {inline(tests)}</li>')
        return f"""<section class="block download" id="files">
<h2>{t['download']}</h2>
{lead}
<ul class="download__rows">{''.join(rows)}</ul>
<p class="download__terms">{t['terms'][part['licence']]}</p>
</section>"""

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

    def part_page(self, part: dict, lang: str) -> str:
        t = TEXT[lang]
        prefix = PREFIX[lang]
        depth = 1 + prefix.count("/")
        metas = self.plate_metas(part)
        results = self.results(part)
        stage_result = next(item for item in results["exports"] if item["id"] == part["stage_export"])
        # No-break space before each x and the unit, so the size wraps only after an x.
        size = "\u00a0x ".join(number(value, lang) for value in stage_result["size_mm"])
        facts = [(t["size"], f"{size}\u00a0mm")]
        plate_table = ""
        if len(metas) > 1:
            plate_table = self.plate_table(part, metas, lang)
        elif metas:
            meta = metas[0][1]
            facts += [(t["layers"], str(meta["total_layers"])), (t["time"], duration(meta["print_seconds"]))]
            if meta.get("filament_g"):
                facts.append((t["filament"], f"{number(meta['filament_g'], lang, 0)} g"))

        def shared(key: str, show=lambda value: value) -> str:
            """A setting once when every plate shares it, else each distinct value."""
            return ", ".join(dict.fromkeys(filter(None, (show(meta["settings"][key]) for _, meta in metas))))
        facts += [(t["material"], shared("material")),
                  (t["layer_height"], shared("layer_height", lambda height: f"{number(float(height), lang)} mm" if height else None)),
                  (t["infill"], shared("infill")), (t["walls"], shared("walls")),
                  (t["supports"], shared("supports", lambda supports: t["yes"] if supports else t["no"]))]
        fact_rows = "".join(f'<div><dt>{esc(name)}</dt><dd class="fact">{esc(value)}</dd></div>' for name, value in facts if value)
        photo = self.photo(part, lang, depth)
        photo_html = f'<figure class="photo">{photo}</figure>' if photo else ""
        note_html = "".join(f'<p class="note">{esc(plate["note"][lang])}</p>' for plate, _ in metas if plate.get("note"))

        body = f"""<section class="band">
<header class="room__head part__head">
<p class="label"><a href="{self.link(depth, PREFIX[lang])}">{t['back']}</a></p>
<h1>{esc(part['title'][lang])}{f' <span class="room__draft">{t["draft"]}</span>' if part.get("draft") else ""}</h1>
{self.origin(part, lang)}
</header>
{self.stage(part, lang, depth, metas)}
</section>
{note_html}
<div class="part">
<div class="part__column">
{self.downloads(part, lang, depth)}
{self.parameters(part, lang)}
</div>
<div class="part__column">
<section class="block">
<h2>{t['why']}</h2>
<p>{esc(part['story'][lang])}</p>
{use_record(part, lang)}
{photo_html}
</section>
<section class="block">
<h2>{t['facts']}</h2>
{plate_table}<dl class="facts">{fact_rows}</dl>
</section>
{self.proof(part, lang)}
</div>
</div>"""
        paths = {code: f"{PREFIX[code]}{part['id']}/" for code in LANGS}
        return self.page(lang, depth, f"{part['title'][lang]} | {t['room']}", part["summary"][lang], paths, body)

    def build(self) -> None:
        assets = self.out / "assets"
        shutil.rmtree(assets, ignore_errors=True)
        for name in self.asset_folders:
            shutil.copytree(ws.ROOT / "web" / name, assets / name)
        if self.base:
            for module in sorted(assets.rglob("*.js")):
                self.root_imports(module)
        self.copy_files()
        for lang in LANGS:
            base = self.out if lang == "et" else self.out / "en"
            base.mkdir(parents=True, exist_ok=True)
            (base / "index.html").write_text(self.index(lang), encoding="utf-8")
            for name, page in self.pages(lang):
                folder = base / name
                folder.mkdir(exist_ok=True)
                (folder / "index.html").write_text(page, encoding="utf-8")

    def copy_files(self) -> None:
        """What the pages link besides the assets."""
        for part in self.parts:
            self.copy_data(part)

    def pages(self, lang: str):
        """Each page below the index, as its folder's name and its HTML."""
        for part in self.parts:
            yield part["id"], self.part_page(part, lang)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out", type=Path)
    parser.add_argument("--preview", action="store_true", help="include parts that are not published")
    parser.add_argument("--base", help="the root-relative path the room is served at, such as /workshop/")
    parser.add_argument("--projects", type=Path, help="write the private room from this khe-workshop-data checkout")
    args = parser.parse_args()
    if args.base is not None and not re.fullmatch(r"/(?:[\w-]+/)*", args.base):
        parser.error("--base is a root-relative path that starts and ends with /")
    if (args.preview or args.projects) and not ws.require_openscad():
        return 2
    if args.projects:
        import projects_site
        private = projects_site.ProjectsSite(args.out, args.projects, args.base)
        private.build()
        print(f"built {len(private.projects)} project(s) into {args.out}")
        return 0
    site = Site(args.out, args.preview, args.base)
    if not site.parts:
        print("FAIL: no part is published, so there is nothing to build", file=sys.stderr)
        return 1
    site.build()
    print(f"built {len(site.parts)} part(s) into {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
