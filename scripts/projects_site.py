"""The private room: every project of a khe-workshop-data checkout, grouped by state.

`site_build.py <out> --projects <dir>` builds it. Its index shows each group in a cabinet as the public room's, a
project without a model as its picture in a frame, and the groups' tiles where 3D cannot run. A project page reuses the public room's stage for
the model of its public part, or the project's own model in colours, or of an STL in its `model/`,
else shows its card. Beside it are the project's plates, those that wait for the printer first, each shown on
the stage when pressed, from its `plates/` data (scripts/plate_data.py). Under it come
the printer's record of its prints and its latest decisions.
What it needs Node or OpenSCAD for comes from a kit (`make_kit`), which khe-workshop's CI publishes and the deploy at
home uses, so that build runs on Python alone; without `--kit` the build makes one first.
Nothing here goes into the public build.
"""
from __future__ import annotations

import collections
import datetime
import json
import math
import re
import shutil
import struct
import sys
import tempfile
import zoneinfo
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_build  # noqa: E402
import workshop as ws  # noqa: E402
from site_build import LANGS, PREFIX, date_text, duration, esc, grams_text, number  # noqa: E402

# The order of the index, and of the states in a group; a project with waiting slices is in the first, whatever its state.
GROUPS = (("waiting",), ("test", "draft", "idea"), ("printed", "in_use"), ("dropped",))
# How a project's picture stands in its cabinet: a frame leaning on the wall.
FRAMED = {"size": 0.6, "lean": True}
# How many parts stand on a shelf: a wide window's, a middling one's and a phone's, as room.css sets --columns.
SHELF_COLUMNS = (5, 3, 2)
PLA_GRAMS_PER_MM = math.pi * (1.75 / 2) ** 2 * 1.24 / 1000
SHOWN_PRINTS = 10
SHOWN_DECISIONS = 3
SHOWN_MONTHS = 3
PRICES = ("filament_eur_per_kg", "printer_watts", "eur_per_kwh")
# The printer and the family are in Tallinn; the deploy builds on a runner in UTC.
ZONE = zoneinfo.ZoneInfo("Europe/Tallinn")
TIME = re.compile(r"\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?\s*")
TEXT = {
    "et": {
        "lead": "Kõik meie printimisprojektid: mis ootab printimist, mis on veel kavand ja mis on valmis.",
        "room": "Projektid", "back": "Kõik projektid",
        "groups": ("Ootab printerit", "Pooleli ja ideed", "Valmis", "Loobutud"), "more": "Ava projekt",
        "states": {"idea": "Idee", "draft": "Kavand", "test": "Katsetamisel", "waiting": "Ootab printimist",
                   "printed": "Prinditud", "in_use": "Kasutusel", "dropped": "Loobutud"},
        "kinds": {"own": "Oma kavand", "remix": "Kohandus", "download": "Alla laaditud mudel", "gift": "Kingitus"},
        "plates": "Plaadid", "prints": "Printimised", "decisions": "Viimased otsused",
        "plates_one": "1 plaat", "plates_many": "{n} plaati", "queued": "{plates} ootel",
        "older_plates": "Varasemad plaadid ({n})",
        "public": "Avalikul Riiulil", "draft": "kavand", "total": "{n}, kokku {facts}",
        "weekdays": ("Esmaspäev", "Teisipäev", "Kolmapäev", "Neljapäev", "Reede", "Laupäev", "Pühapäev"),
        "source": "Allikas", "licence": "Litsents", "picture": "Pilt projektist",
        "older": "Varasemad ({n})",
        "cost": "umbes {eur} €", "eur": "{eur} €", "per_kg": "{eur} €/kg", "power": "{watts} W × {eur} €/kWh.",
        "expected": "eeldatav", "expected_sum": "eeldatavalt {eur} €",
        "overview": "Kulu", "since": "{prints} alates {date}", "earlier_months": "Varasemad kuud ({n})",
        "filament": "Filament", "electricity": "Elekter", "estimate": "Võimsus on hinnanguline.",
        "included": "Ebaõnnestunud ja katkestatud printimised on sees.", "how": "Kuidas arvutatud",
        "months": ("jaanuar", "veebruar", "märts", "aprill", "mai", "juuni", "juuli", "august", "september",
                   "oktoober", "november", "detsember"),
        "status": {"completed": "", "cancelled": "katkestatud", "in_progress": "pooleli", "error": "ebaõnnestus"},
        "kept": "G-kood alles",
        "printed_one": "1 printimine", "printed_many": "{n} printimist",
    },
    "en": {
        "lead": "Every project we print: what waits for the printer, what is still a draft and what is done.",
        "room": "Projects", "back": "All projects",
        "groups": ("Waiting for the printer", "In progress and ideas", "Done", "Dropped"), "more": "Open project",
        "states": {"idea": "Idea", "draft": "Draft", "test": "Testing", "waiting": "Waiting to print",
                   "printed": "Printed", "in_use": "In use", "dropped": "Dropped"},
        "kinds": {"own": "Our design", "remix": "Remix", "download": "Downloaded model", "gift": "Gift"},
        "plates": "Plates", "prints": "Prints", "decisions": "Latest decisions",
        "plates_one": "1 plate", "plates_many": "{n} plates", "queued": "{plates} waiting",
        "older_plates": "Earlier plates ({n})",
        "public": "On the public Shelf", "draft": "draft", "total": "{n}, {facts} in all",
        "weekdays": ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"),
        "source": "Source", "licence": "Licence", "picture": "A picture of the project",
        "older": "Earlier ({n})",
        "cost": "about €{eur}", "eur": "€{eur}", "per_kg": "€{eur}/kg", "power": "{watts} W × €{eur}/kWh.",
        "expected": "expected", "expected_sum": "expected €{eur}",
        "overview": "Cost", "since": "{prints} since {date}", "earlier_months": "Earlier months ({n})",
        "filament": "Filament", "electricity": "Electricity", "estimate": "The wattage is an estimate.",
        "included": "Failed and cancelled prints are included.", "how": "How it is worked out",
        "months": tuple(month.lower() for month in site_build.MONTHS),
        "status": {"completed": "", "cancelled": "cancelled", "in_progress": "unfinished", "error": "failed"},
        "kept": "G-code kept",
        "printed_one": "1 print", "printed_many": "{n} prints",
    },
}


def decisions(readme: str) -> list[str]:
    """The bullets under `## Decisions`, in the order written, newest last."""
    found = re.search(r"^## Decisions\s*$(.*?)(?=^## |\Z)", readme, re.M | re.S)
    # A bullet runs on over the indented lines under it.
    bullets = re.findall(r"^- (.*(?:\n[ \t]+\S.*)*)", found.group(1), re.M) if found else []
    return [" ".join(bullet.split()) for bullet in bullets]


def inline(text: str) -> str:
    """Escaped text with `code`, and links as links when they lead to the web, else as their words."""
    out = esc(text)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    out = re.sub(r"\[([^\]]+)\]\((https://[^)\s]+)\)", r'<a href="\2">\1</a>', out)
    out = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", out)
    return re.sub(r"&lt;(https://\S+?)&gt;", r'<a href="\1">\1</a>', out)


def grams(millimetres: float) -> float:
    """The PLA a length weighs; the printer records some cancelled jobs below zero, which count as none."""
    return max(millimetres, 0) * PLA_GRAMS_PER_MM


def positive(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 < value < math.inf


def cents(grams_used: float, seconds: float, costs: dict, per_kg: float | None = None) -> tuple[int, int]:
    """What filament and the printer's electricity cost, each rounded to whole cents once, so every sum
    of them adds up. Filament at `per_kg`, else the default price."""
    price = per_kg if per_kg is not None else costs["filament_eur_per_kg"]
    filament = round(grams_used / 1000 * price * 100)
    electricity = round(seconds / 3600 * costs["printer_watts"] / 1000 * costs["eur_per_kwh"] * 100)
    return filament, electricity


def eur(value: int, lang: str) -> str:
    """Whole cents as euros: 724 is 7,24 or 7.24."""
    return number(value / 100, lang, 2)


def price_text(value: float, lang: str) -> str:
    """A price as written: 12, 0,4, 13.5."""
    text = f"{value:g}"
    return text.replace(".", ",") if lang == "et" else text


def eur_text(value: int, lang: str) -> str:
    return TEXT[lang]["eur"].format(eur=eur(value, lang))


def cost_text(value: int, lang: str) -> str:
    return TEXT[lang]["cost"].format(eur=eur(value, lang))


def money(value: int, lang: str, alone: bool = False) -> str:
    """Euros in ink, in the mono face of the facts around them, or of their own when `alone`."""
    return f'<span class="{"fact money" if alone else "money"}">{esc(eur_text(value, lang))}</span>'


def prints_text(count: int, lang: str) -> str:
    return TEXT[lang]["printed_one"] if count == 1 else TEXT[lang]["printed_many"].format(n=count)


def filament_label(project: dict, lang: str) -> str:
    """A project's own filament price, with its name when it has one: siid 13 €/kg."""
    price = TEXT[lang]["per_kg"].format(eur=price_text(project["filament_eur_per_kg"], lang))
    name = (project.get("filament_name") or {}).get(lang)
    return f"{name} {price}" if name else price


def moment(timestamp: int) -> datetime.datetime:
    return datetime.datetime.fromtimestamp(timestamp, ZONE)


def slice_seconds(item: dict) -> int | None:
    """A waiting slice's print time from its `1 h 16 min` text, or None without one."""
    match = TIME.fullmatch(item.get("time") or "")
    if not match or not any(match.groups()):
        return None
    return int(match[1] or 0) * 3600 + int(match[2] or 0) * 60


def slice_facts(slices: list[dict], lang: str, weight: bool = True) -> list[str]:
    """The time and, unless `weight` is off, the grams of slices together; one without a weight is left out of that sum."""
    grams = [item["grams"] for item in slices if item["grams"] and weight]
    return [duration(sum(item["seconds"] for item in slices))] + ([grams_text(math.fsum(grams), lang)] if grams else [])


def short_date(date: datetime.date, lang: str, year: int) -> str:
    """A day without its year when it is `year`: 20.12. or 20 December."""
    text = f"{date.day}.{date.month}." if lang == "et" else f"{date.day} {site_build.MONTHS[date.month - 1]}"
    return text if date.year == year else (f"{text}{date.year}" if lang == "et" else f"{text} {date.year}")


def plates_text(count: int, lang: str) -> str:
    return TEXT[lang]["plates_one"] if count == 1 else TEXT[lang]["plates_many"].format(n=count)


def card_path(project: dict) -> str | None:
    """Where the build puts a project's card, its `card.jpg` (scripts/card.mjs --projects), or None without one."""
    return f"cards/{project['id']}.jpg" if project["_card"] else None


def only_drawn(part: dict) -> dict:
    """The part with only the exports that the stage draws, since the private room offers no downloads."""
    drawn = site_build.Site.stage_meshes(part)
    return part | {"exports": [export for export in part["exports"] if export["file"] in drawn]}


def make_kit(out: Path, ids: set[str] | None = None) -> None:
    """The private room's shell (shell.mjs --kit) and, under `parts/`, the meshes that the stage draws of the parts not
    published, those in `ids` or all."""
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise SystemExit(f"FAIL: a kit needs an empty folder, and {out} is not")
    site_build.Site.run_shell(out, "--kit")
    for part in ws.load_parts():
        if part.get("published") or (ids is not None and part["id"] not in ids):
            continue
        folder = out / "parts" / part["id"]
        folder.mkdir(parents=True)
        ws.render_meshes(only_drawn(part), folder)


class ProjectsSite(site_build.Site):
    asset_folders = ("src", "vendor", "private")
    # Its cabinets load a file for each project (copy_files), not one for each part.
    copies_shelves = False
    counts = False
    # The family header switches language (scripts/shell.mjs).
    language_link = False

    def __init__(self, out: Path, data: Path, base: str | None = None, kit: Path | None = None) -> None:
        self.out, self.base, self.data, self.kit = out, base, data, kit
        paths = sorted((data / "projects").glob("*/project.json"))
        if not paths:
            raise SystemExit(f"FAIL: no projects under {data}/projects")
        public = {part["id"]: part for part in ws.load_parts()}
        record = data / "record" / "prints.jsonl"
        lines = [json.loads(line) for line in record.read_text(encoding="utf-8").splitlines() if line.strip()] \
            if record.exists() else []
        # A date in the year of the newest print in the record goes without its year.
        self.year = max((moment(line["start"]).year for line in lines if "start" in line), default=None)
        # Without prices the room shows no euro figure (khe-workshop-data `costs.json`).
        prices = data / "costs.json"
        self.costs = json.loads(prices.read_text(encoding="utf-8")) if prices.exists() else None
        if self.costs is not None and not (isinstance(self.costs, dict) and all(
                positive(self.costs.get(key)) for key in PRICES)):
            raise SystemExit("FAIL costs.json: filament_eur_per_kg, printer_watts and eur_per_kwh are positive numbers")
        # Only the wattage has a sentence that calls it an estimate.
        if (self.costs or {}).get("estimated", []) not in ([], ["printer_watts"]):
            raise SystemExit('FAIL costs.json: estimated is [] or ["printer_watts"]')
        # Every job counts for the index's total, those of no project too, but not an ignored one.
        self.jobs = [line for line in lines if not line.get("ignored")]
        self.projects = []
        for path in paths:
            project = json.loads(path.read_text(encoding="utf-8"))
            project["id"], project["_dir"] = path.parent.name, path.parent
            if "filament_eur_per_kg" in project and not positive(project["filament_eur_per_kg"]):
                raise SystemExit(f"FAIL {project['id']}: filament_eur_per_kg is a positive number")
            name = project.get("filament_name")
            if name is not None and not ("filament_eur_per_kg" in project and isinstance(name, dict) and all(
                    isinstance(name.get(lang), str) and name[lang].strip() for lang in LANGS)):
                raise SystemExit(f"FAIL {project['id']}: filament_name names its filament_eur_per_kg in et and en")
            for key, known in (("state", TEXT["et"]["states"]), ("kind", TEXT["et"]["kinds"])):
                if project.get(key) not in known:
                    raise SystemExit(f"FAIL {project['id']}: {key} {project.get(key)!r} is not one the room knows")
            project["_prints"] = sorted((line for line in lines if line.get("project") == project["id"]),
                                        key=lambda line: line["start"], reverse=True)
            project["_part"] = self.stage_part(project, public)
            project["_card"] = (path.parent / "card.jpg").is_file()
            project["_plates"] = self.plates(project)
            project["_waiting"] = [item for item in project["_plates"] if item["waiting"]]
            project["_shelf"] = self.shelf_data(project)
            self.projects.append(project)
        self.by_id = {project["id"]: project for project in self.projects}

    @staticmethod
    def plates(project: dict) -> list[dict]:
        """The project's plates, those that wait for the printer first, then those kept from before, each with the
        name of its files in `plates/`, its title, and its time and grams as written, else as sliced."""
        folder = project["_dir"] / "plates"
        waiting = {item["file"].rsplit("/", 1)[-1].removesuffix(ws.SLICE): item for item in project.get("waiting", [])}
        kept = sorted({path.name.removesuffix(".bin.gz") for path in folder.glob("*.bin.gz")} - waiting.keys())
        plates = []
        for name, item in (waiting | dict.fromkeys(kept, {})).items():
            data, picture = folder / f"{name}.bin.gz", folder / f"{name}.png"
            if not (data.is_file() and picture.is_file()):
                raise SystemExit(f"FAIL {project['id']}: plates/{name} has no .bin.gz or .png, run scripts/plate_data.py")
            meta = site_build.replay_meta(data)
            seconds = slice_seconds(item)
            plates.append({"name": name, "waiting": name in waiting, "title": item.get("note") or dict.fromkeys(LANGS, name), "grey": meta.get("grey", False),
                           "seconds": meta["print_seconds"] if seconds is None else seconds,
                           "grams": item.get("grams") or meta.get("filament_g")})
        return plates

    def job_cents(self, line: dict) -> tuple[int, int]:
        """A job's filament and electricity cents, at its project's price; none without prices."""
        if self.costs is None:
            return 0, 0
        project = self.by_id.get(line.get("project")) or {}
        return cents(grams(line["filament_mm"]), line["seconds"], self.costs, project.get("filament_eur_per_kg"))

    def slice_cents(self, item: dict, project: dict) -> int | None:
        """What a waiting plate is expected to cost, from its time and grams; None without a weight."""
        if self.costs is None or not item["grams"]:
            return None
        return sum(cents(item["grams"], item["seconds"], self.costs, project.get("filament_eur_per_kg")))

    def spent(self, project: dict) -> int | None:
        """The cents a project's prints cost, or None without prices or prints."""
        if self.costs is None or not project["_prints"]:
            return None
        return sum(sum(self.job_cents(line)) for line in project["_prints"])

    def expected(self, project: dict) -> int | None:
        """What a project's waiting plates are expected to cost together, only when every one of them has a cost:
        a sum of some would read as the cost of all."""
        values = [self.slice_cents(item, project) for item in project["_waiting"]]
        return None if None in values else sum(values)

    def waiting_total(self, project: dict, lang: str) -> str:
        """A project's waiting plates together: their number, time, grams and expected cost."""
        value = self.expected(project)
        price = [TEXT[lang]["expected_sum"].format(eur=eur(value, lang))] if value is not None else []
        return ", ".join([plates_text(len(project["_waiting"]), lang), *slice_facts(project["_waiting"], lang), *price])

    def stage_part(self, project: dict, public: dict) -> dict | None:
        """What the stage draws: the project's own `model` in its colours, else its public part, else its
        biggest STL in its `model/` in one colour, else nothing."""
        name = project.get("public_part")
        if name and name not in public:
            raise SystemExit(f"FAIL {project['id']}: {name} is not a part of this repo")
        project["_public"] = public.get(name)
        # A project's own model is what it prints, the public part only what it is made from.
        if "model" in project:
            return self.model_part(project)
        if name:
            part = dict(public[name])
            # A part that is not published has a print view only where its replay was made on this machine.
            # A draft's plates are the slices that wait here, which the rows show.
            if (not part.get("published") and not ws.has_local_replays(part)) or (part.get("draft") and project.get("waiting")):
                part.pop("plates", None)
                part.pop("replay", None)
            # Without a print to take it from, the stage still needs a colour for the model.
            if not ws.plates(part) and not part.get("stage_colour"):
                items = (part.get("assembly") or {}).get("items") or [{}]
                part["stage_colour"] = items[0].get("colour", ws.STL_COLOUR)
            return only_drawn(part)
        meshes = sorted((project["_dir"] / "model").glob("*.stl"), key=lambda path: (-path.stat().st_size, path.name))
        if not meshes:
            return None
        return {"id": f"own-{project['id']}", "_dir": project["_dir"], "_sources": {"model.stl": meshes[0]}, "title": project["title"],
                "stage_export": "model", "stage_colour": ws.STL_COLOUR, "exports": [{"id": "model", "file": "model.stl"}]}

    @staticmethod
    def model_part(project: dict) -> dict:
        """A part made of the project's `model`: each item an export in its colour, the Parts view moving
        them along their paths; together they are the stage's mesh."""
        model, folder = project["model"], project["_dir"].resolve()
        items = model.get("items") if isinstance(model, dict) else None
        if not (isinstance(items, list) and items and all(isinstance(item, dict) for item in items)):
            raise SystemExit(f"FAIL {project['id']}: model.items is a list of objects")
        sources = []
        for item in items:
            path = (folder / str(item.get("file", ""))).resolve()
            if not path.is_relative_to(folder) or not path.is_file():
                raise SystemExit(f"FAIL {project['id']}: model file {item.get('file')!r} is not a file in the project")
            try:
                ws.facets(path)
            except (OSError, ValueError, struct.error):
                raise SystemExit(f"FAIL {project['id']}: model file {item['file']} is not a binary STL") from None
            sources.append(path)
        ids = [str(index) for index in range(len(items))]
        part = {
            "id": f"own-{project['id']}", "_dir": project["_dir"], "title": project["title"],
            "_sources": {f"{name}.stl": source for name, source in zip(ids, sources)},
            "stage_colour": items[0].get("colour"),
            "exports": [{"id": name, "file": f"{name}.stl"} for name in ids],
            "assembly": {"label": model.get("label"), "start": model.get("start"), "items": [
                {"id": name, "export": name, "colour": item.get("colour"),
                 **({"path": item["path"]} if "path" in item else {})} for name, item in zip(ids, items)]},
            "stage_items": ids,
        }
        problems = ws.assembly_problems(part)
        if problems:
            raise SystemExit(f"FAIL {project['id']}: model: {'; '.join(problems)}")
        return part

    def copy_data(self, part: dict) -> None:
        if "_sources" not in part:
            super().copy_data(part)
            return
        folder = self.out / "data" / part["id"]
        folder.mkdir(parents=True, exist_ok=True)
        for name, source in part["_sources"].items():
            shutil.copyfile(source, folder / name)

    def plate_url(self, project: dict, item: dict, depth: int, suffix: str) -> str:
        return self.link(depth, f"data/plates/{project['id']}/{item['name']}{suffix}")

    @staticmethod
    def image(url: str, grey: bool) -> str:
        return f'<img{" class=\"is-grey\"" if grey else ""} src="{esc(url)}" alt="" loading="lazy">'

    def plate_picture(self, project: dict, item: dict, depth: int) -> str:
        """The slicer's picture of a plate, without its colours when they are not the filament's."""
        return self.image(self.plate_url(project, item, depth, ".png"), item["grey"])

    def picture_source(self, project: dict, depth: int) -> tuple[str, bool] | None:
        """What a project looks like, and whether it is shown grey: its card, else its first plate, else nothing."""
        card = card_path(project)
        if card:
            return self.link(depth, card), False
        if project["_plates"]:
            return self.plate_url(project, project["_plates"][0], depth, ".png"), project["_plates"][0]["grey"]
        return None

    def picture(self, project: dict, depth: int) -> str:
        source = self.picture_source(project, depth)
        return self.image(*source) if source else ""

    def cabinet(self, name: str, label: str, entries: list[dict], lang: str, more: str) -> str:
        """One cabinet of the index, its `name` its own on the page: `entries` are what stands in it (shelf.js),
        `more` the words of the link to a thing's page."""
        t = site_build.TEXT[lang]
        style = "; ".join(f"--rows-{columns}: {math.ceil(len(entries) / columns)}" for columns in SHELF_COLUMNS)
        return f"""<section class="shelf" data-shelf aria-label="{label}">
{self.shelf_config(entries, lang)}
<div class="shelf__view" data-shelf-view style="{style}">
<canvas class="shelf__canvas" data-shelf-canvas aria-hidden="true"></canvas>
<ul class="shelf__names" data-shelf-names></ul>
<p class="shelf__status" role="status">{t['shelf']['loading']}</p>
</div>
{self.shelf_hand(name, lang, more)}
</section>"""

    def shelf_data(self, project: dict) -> tuple[Path, dict] | None:
        """A project's cabinet data and its place there: its own, else its published part's when that is what the project
        prints. None without either, and when the data was made from something else than the project draws now."""
        own, public = project["_dir"] / "model" / ws.SHELF_FILE, project["_public"]
        if own.is_file():
            try:
                fresh = ws.made_from(own) == ws.project_origins(project["_dir"], project, public)
            except ValueError:
                fresh = False
            if fresh and ws.is_shelf_place(project.get("shelf")):
                return own, project["shelf"]
            print(f"note: {project['id']} has cabinet data made from something else, run scripts/shelf.py --projects")
        if "model" not in project and public and public.get("published"):
            if not (problems := ws.shelf_problems(public)):
                return public["_dir"] / "published" / ws.SHELF_FILE, public["shelf"]
            print(f"note: {project['id']} stands as a picture: {'; '.join(problems)}")
        return None

    def shelf_entry(self, project: dict, lang: str, depth: int, heading: str) -> dict:
        """What the cabinet shows of a project: its model, else its picture in a frame, and what waits of it in hand."""
        waiting = project["_waiting"]
        if waiting:
            about = [TEXT[lang]["states"][project["state"]], self.waiting_total(project, lang)]
        else:
            spent = self.spent(project)
            about = [*self.facts(project, lang, heading), *([cost_text(spent, lang)] if spent else [])]
        entry = {"id": project["id"], "name": project["title"][lang], "about": ", ".join(about)}
        if project["_shelf"]:
            entry |= {"data": self.link(depth, f"data/shelf/{project['id']}.bin.gz"), **project["_shelf"][1],
                      "items": self.shelf_items(project["_part"])}
        else:
            url, grey = self.picture_source(project, depth)
            entry |= {"picture": url, "grey": grey, **FRAMED}
        if waiting:
            entry["badge"] = plates_text(len(waiting), lang)
            entry["rows"] = [[item["title"][lang], self.row_facts(project, item, lang)] for item in waiting]
        if "builds" in project:
            entry["links"] = [{"text": "3D Builds", "href": project["builds"]}]
        return entry

    def row_facts(self, project: dict, item: dict, lang: str) -> str:
        """A waiting plate's time, and its expected cost when it has one."""
        facts = slice_facts([item], lang, weight=False)
        value = self.slice_cents(item, project)
        if value:
            facts.append(eur_text(value, lang))
        return ", ".join(facts)

    def head_extra(self, depth: int) -> str:
        return ('<meta name="robots" content="noindex">\n'
                f'<link rel="stylesheet" href="{self.link(depth, "assets/private/projects.css")}">\n')

    def facts(self, project: dict, lang: str, heading: str) -> list[str]:
        t = TEXT[lang]
        done = [line for line in project["_prints"] if line["status"] == "completed"]
        state = t["states"][project["state"]]
        # The group's heading already says it, unless the group holds several states.
        facts = [state] if state != heading else []
        if done:
            count = len(done)
            last = moment(done[0]["start"]).date()
            facts += [prints_text(count, lang), short_date(last, lang, self.year)]
        return facts

    def href(self, project: dict, lang: str, depth: int) -> str:
        return self.link(depth, f"{PREFIX[lang]}{project['id']}/")

    def tile(self, project: dict, lang: str, depth: int, heading: str) -> str:
        """A project's picture and what matters about it: its waiting plates and what they take, else its state and prints."""
        waiting = project["_waiting"]
        badge, value, after = "", self.spent(project), ""
        facts = self.facts(project, lang, heading)
        if waiting:
            badge = f'<span class="tile__waiting">{plates_text(len(waiting), lang)}</span>'
            facts, value, after = slice_facts(waiting, lang), self.expected(project), f' <span class="fact">{TEXT[lang]["expected"]}</span>'
        return f"""<li class="tile">
<a class="tile__link" data-part="{project['id']}" href="{self.href(project, lang, depth)}">
<span class="tile__picture">{self.picture(project, depth)}{badge}</span>
<span class="tile__title">{esc(project['title'][lang])}</span>
<span class="fact">{esc(", ".join(facts))}</span>
{f"<span>{money(value, lang, alone=True)}{after}</span>" if value else ""}
</a>
</li>"""

    def listing(self, members: list[dict], lang: str, depth: int, heading: str, cabinet: str | None) -> str:
        """A group's projects with a picture as tiles, and before them in a cabinet when the group has an id for it,
        then those without one, such as the catch-alls of downloads and tests, as plain rows."""
        pictured = [project for project in members if self.picture_source(project, depth)]
        plain = [project for project in members if project not in pictured]
        parts = []
        if pictured and cabinet:
            entries = [self.shelf_entry(project, lang, depth, heading) for project in pictured]
            parts.append(self.cabinet(cabinet, heading, entries, lang, TEXT[lang]["more"]))
        if pictured:
            parts.append('<ul class="tiles">\n' + "\n".join(self.tile(project, lang, depth, heading) for project in pictured) + "\n</ul>")
        if plain:
            parts.append(f'<ul class="rows">{"".join(self.row(project, lang, depth, heading) for project in plain)}</ul>')
        return "\n".join(parts)

    def row(self, project: dict, lang: str, depth: int, heading: str) -> str:
        return (f'<li><a class="row__link" href="{self.href(project, lang, depth)}">'
                f'<span class="row__title">{esc(project["title"][lang])}</span>'
                f'<span class="fact">{esc(", ".join(self.facts(project, lang, heading)))}'
                f'{", " + money(spent, lang) if (spent := self.spent(project)) else ""}</span></a></li>')

    def ordered(self) -> list[tuple[int, list[dict]]]:
        """The index's groups in order, by their place in GROUPS, each with its projects in order."""
        groups: list[tuple[int, list[dict]]] = [(index, []) for index in range(len(GROUPS))]
        order = [state for states in GROUPS for state in states]
        for project in sorted(self.projects, key=lambda p: (order.index(p["state"]), -(p["_prints"][0]["start"] if p["_prints"] else 0), p["id"])):
            groups[0 if project["_waiting"] else next(index for index, states in enumerate(GROUPS) if project["state"] in states)][1].append(project)
        return groups

    def queued(self, lang: str) -> str:
        """How many plates wait for the printer, their time and their expected cost, or nothing without any."""
        waiting = [project for project in self.projects if project["_waiting"]]
        if not waiting:
            return ""
        slices = [item for project in waiting for item in project["_waiting"]]
        values = [self.expected(project) for project in waiting]
        price = [eur_text(sum(values), lang)] if None not in values else []
        count = TEXT[lang]["queued"].format(plates=plates_text(len(slices), lang))
        return f'<p class="fact">{esc(", ".join([count, *slice_facts(slices, lang, weight=False), *price]))}</p>'

    def overview(self, lang: str) -> str:
        """The end of the index: what every print in the record cost, month by month, and the filament and
        electricity it is made of, with the prices behind them. Every sum is one of whole cents."""
        if self.costs is None or not self.jobs:
            return ""
        t = TEXT[lang]
        parts = [self.job_cents(line) for line in self.jobs]
        filament, electricity = map(sum, zip(*parts))
        months: dict[tuple[int, int], int] = collections.Counter()
        for line, part in zip(self.jobs, parts):
            when = moment(line["start"])
            months[when.year, when.month] += sum(part)
        # A month without prints is listed at 0, so the list has no silent gaps.
        year, month = min(months)
        while (year, month) < max(months):
            months[year, month] += 0
            year, month = (year + 1, 1) if month == 12 else (year, month + 1)
        largest = max(months.values()) or 1
        rows = []
        for (year, month), value in sorted(months.items(), reverse=True):
            label = t["months"][month - 1].capitalize() + (f" {year}" if year != self.year else "")
            rows.append(f'<li class="month"><span class="month__name">{label}</span>'
                        f'<span class="print__bar" style="--share: {value / largest:.3f}"></span>{money(value, lang, alone=True)}</li>')
        shown, folded = rows[:SHOWN_MONTHS], rows[SHOWN_MONTHS:]
        more = (f'<details class="months__more"><summary>{t["earlier_months"].format(n=len(folded))}</summary>'
                f'<ul class="months">{"".join(folded)}</ul></details>' if folded else "")
        # The default price first, then each other price a project with prints pays, named where it says.
        prices = [t["per_kg"].format(eur=price_text(self.costs["filament_eur_per_kg"], lang))]
        for project in self.projects:
            if project["_prints"] and "filament_eur_per_kg" in project and (named := filament_label(project, lang)) not in prices:
                prices.append(named)
        power = t["power"].format(watts=price_text(self.costs["printer_watts"], lang),
                                  eur=price_text(self.costs["eur_per_kwh"], lang))
        if "printer_watts" in self.costs.get("estimated", []):
            power += " " + t["estimate"]
        first = min(moment(line["start"]) for line in self.jobs).date()
        count = len(self.jobs)
        facts = [t["since"].format(prints=prints_text(count, lang), date=short_date(first, lang, self.year)),
                 duration(sum(line["seconds"] for line in self.jobs)),
                 f"{number(math.fsum(grams(line['filament_mm']) for line in self.jobs) / 1000, lang)} kg"]
        return f"""<section class="overview" id="kulu">
<h2>{t['overview']}</h2>
<p class="overview__total">{esc(cost_text(filament + electricity, lang))}</p>
<p class="fact">{esc(", ".join(facts))}</p>
<div class="overview__grid">
<div><ul class="months">{"".join(shown)}</ul>{more}</div>
<div>
<div class="spend"><span class="spend__name">{t['filament']}</span>{money(filament, lang, alone=True)}<span class="spend__basis">{esc(", ".join(prices))}</span></div>
<div class="spend"><span class="spend__name">{t['electricity']}</span>{money(electricity, lang, alone=True)}<span class="spend__basis">{esc(power)}</span></div>
<p class="overview__note">{t['included']}</p>
</div>
</div>
</section>"""

    def index(self, lang: str) -> str:
        t = TEXT[lang]
        depth = PREFIX[lang].count("/")
        groups = []
        for index, members in self.ordered():
            if not members:
                continue
            heading = t["groups"][index]
            title = f'<h2>{heading} <span class="fact">{len(members)}</span></h2>'
            if index == 0:
                title = f'<div class="block__head group__head">{title}{self.queued(lang)}</div>'
            dropped = GROUPS[index] == ("dropped",)
            listing = self.listing(members, lang, depth, heading, None if dropped else f"group-{index + 1}")
            if dropped:
                groups.append(f'<details class="group group--dropped">\n<summary>{title}</summary>\n{listing}\n</details>')
            else:
                groups.append(f'<section class="group">\n{title}\n{listing}\n</section>')
        body = f"""<h1 class="visually-hidden">{t['room']}</h1>
{chr(10).join(groups)}
{self.overview(lang)}"""
        return self.page(lang, depth, t["room"], t["lead"], PREFIX, body,
                         f'<script src="{self.link(depth, "assets/src/first.js")}"></script>\n')

    def slice_rows(self, project: dict, lang: str, depth: int) -> str:
        """The whole and each plate of a project, waiting ones first and the kept ones folded."""
        t = TEXT[lang]
        waiting = project["_waiting"]
        if not project["_plates"]:
            return ""
        shown, folded = [self.pick_row("", self.picture(project, depth), site_build.TEXT[lang]["whole"])], []
        for index, item in enumerate(project["_plates"]):
            value = self.slice_cents(item, project) if item["waiting"] else None
            (shown if item["waiting"] else folded).append(self.pick_row(index, self.plate_picture(project, item, depth), item["title"][lang],
                                      ", ".join(slice_facts([item], lang)), money(value, lang, alone=True) if value else ""))
        total = ""
        if waiting:
            total = self.waiting_total(project, lang)
        older = (f'\n<details><summary>{t["older_plates"].format(n=len(folded))}</summary><ul class="plates">{"".join(folded)}</ul></details>'
                 if folded else "")
        return f"""{self.block_head(t["plates"], total)}
<ul class="plates">{"".join(shown)}</ul>{older}"""

    def prints_days(self, lines: list[dict], lang: str, longest: int, year: int) -> str:
        """Prints grouped by their day in Tallinn, each with a bar as long as its share of the longest."""
        t = TEXT[lang]
        days: dict[datetime.date, list[dict]] = {}
        for line in lines:
            days.setdefault(moment(line["start"]).date(), []).append(line)
        out = []
        for date, members in days.items():
            weekday = t["weekdays"][date.weekday()]
            shown = short_date(date, lang, year)
            rows = []
            for line in members:
                status = t["status"].get(line["status"], line["status"])
                notes = [note for note in (status, t["kept"] if line.get("proof") else "") if note]
                name = line["file"].rsplit("/", 1)[-1].removesuffix(".gcode")
                extra = f'<span class="print__status">, {esc(", ".join(notes))}</span>' if notes else ""
                share = line["seconds"] / longest if longest else 0
                bar_class = "print__bar" if line["status"] == "completed" else "print__bar print__bar--stopped"
                value = sum(self.job_cents(line))
                price = f"<br>{money(value, lang)}" if value else ""
                rows.append(f'<li class="print"><span class="fact print__time">{moment(line["start"]):%H:%M}</span>'
                            f'<span class="print__name"><span>{esc(name)}{extra}</span>'
                            f'<span class="{bar_class}" style="--share: {share:.3f}"></span></span>'
                            f'<span class="fact print__facts">{duration(line["seconds"])}<br>'
                            f'{grams_text(grams(line["filament_mm"]), lang)}{price}</span></li>')
            out.append(f'<h3>{weekday}, {shown}</h3>\n<ul class="prints">{"".join(rows)}</ul>')
        return "\n".join(out)

    def prints_block(self, project: dict, lang: str, depth: int) -> str:
        lines = project["_prints"]
        if not lines:
            return ""
        t = TEXT[lang]
        longest = max(line["seconds"] for line in lines)
        # The fold falls between days, so no day is split.
        cut = SHOWN_PRINTS
        while 0 < cut < len(lines) and moment(lines[cut]["start"]).date() == moment(lines[cut - 1]["start"]).date():
            cut += 1
        older = lines[cut:]
        more = (f'<details><summary>{t["older"].format(n=len(older))}</summary>{self.prints_days(older, lang, longest, self.year)}</details>'
                if older else "")
        facts = [duration(sum(line["seconds"] for line in lines)),
                 grams_text(math.fsum(grams(line["filament_mm"]) for line in lines), lang)]
        note = ""
        if self.costs is not None:
            facts.append(cost_text(self.spent(project), lang))
            own = ""
            if "filament_eur_per_kg" in project:
                label = filament_label(project, lang)
                own = (label[0].upper() + label[1:] if project.get("filament_name") else f'{t["filament"]} {label}') + ". "
            note = f'<p class="block__note">{esc(own)}<a href="{self.link(depth, PREFIX[lang])}#kulu">{t["how"]}</a></p>'
        return f"""<section class="block">
{self.block_head(t["prints"], t["total"].format(n=len(lines), facts=", ".join(facts)))}
{note}
{self.prints_days(lines[:cut], lang, longest, self.year)}
{more}
</section>"""

    def decisions_block(self, project: dict, lang: str) -> str:
        readme = project["_dir"] / "README.md"
        items = decisions(readme.read_text(encoding="utf-8")) if readme.exists() else []
        if not items:
            return ""
        latest = []
        for item in reversed(items[-SHOWN_DECISIONS:]):
            dated = re.match(r"(\d{4}-\d{2}-\d{2}):\s*(.*)", item, re.S)
            when = f'<span class="fact decision__date">{date_text(dated[1], lang)}</span>' if dated else ""
            latest.append(f"<li>{when}{inline(dated[2] if dated else item)}</li>")
        return f"""<section class="block">
<h2>{TEXT[lang]['decisions']}</h2>
<ul class="decisions" lang="en">{''.join(latest)}</ul>
</section>"""

    def source_block(self, project: dict, lang: str) -> str:
        t = TEXT[lang]
        source = project.get("source")
        if not source:
            return ""
        shown = f'<a href="{esc(source)}">{esc(source)}</a>' if source.startswith("https://") else esc(source)
        licence = f"<p>{t['licence']}: {esc(project['licence'])}</p>" if project.get("licence") else ""
        return f"""<section class="block">
<h2>{t['source']}</h2>
<p>{shown}</p>
{licence}
</section>"""

    def public_row(self, project: dict, lang: str) -> str:
        """A link to the project's part in the public room, or its name while the part is not there."""
        part = project["_public"]
        if not part:
            return ""
        t = TEXT[lang]
        draft = f' <span class="room__draft">{t["draft"]}</span>' if part.get("draft") or not part.get("published") else ""
        title = esc(part["title"][lang])
        if part.get("published"):
            url = f"https://khe.ee/workshop/{PREFIX[lang]}{part['id']}/"
            title = f'<a href="{url}">{title}</a>'
        return f'<p class="project__public">{t["public"]}: {title}{draft}</p>'

    def project_page(self, project: dict, lang: str) -> str:
        t = TEXT[lang]
        prefix = PREFIX[lang]
        depth = 1 + prefix.count("/")
        part = project["_part"]
        slices = [self.plate_url(project, item, depth, ".bin.gz") for item in project["_plates"]]
        card = card_path(project)
        if part or slices:
            # Without a model the stage opens on the project's picture, and draws only its plates.
            cover = "" if part else self.picture(project, depth)
            shown = self.stage(part or {"id": project["id"], "title": project["title"]}, lang, depth, self.plate_metas(part) if part else [],
                               slices=slices, rows=self.slice_rows(project, lang, depth), cover=cover)
        elif card:
            shown = f'<figure class="room__picture"><img src="{esc(self.link(depth, card))}" alt="{t["picture"]}"></figure>'
        else:
            shown = ""
        title = project["title"][lang]
        origin = [t["kinds"][project["kind"]]]
        source = project.get("source") or ""
        if source.startswith("https://"):
            origin.append(source.split("/")[2].removeprefix("www."))
        if project.get("licence"):
            origin.append(project["licence"])
        blocks = "\n".join(filter(None, (self.public_row(project, lang),
                                         self.prints_block(project, lang, depth), self.decisions_block(project, lang),
                                         self.source_block(project, lang))))
        body = f"""<section class="band">
<header class="room__head">
<p class="label"><a href="{self.link(depth, prefix)}">{t['back']}</a></p>
<h1>{esc(title)}</h1>
<p class="project__state"><span class="room__draft">{t['states'][project['state']]}</span> {esc(", ".join(origin))}</p>
</header>
{shown}
</section>
<div class="project">
{blocks}
</div>"""
        paths = {code: f"{PREFIX[code]}{project['id']}/" for code in LANGS}
        return self.page(lang, depth, f"{title} | {t['room']}", t["lead"], paths, body)

    def copy_files(self) -> None:
        # Projects may share a public part, one with its plates and one without: the one with them comes last and
        # copies them.
        parts = [project["_part"] for project in self.projects if project["_part"]]
        for part in {part["id"]: part for part in sorted(parts, key=lambda part: len(ws.plates(part)))}.values():
            self.copy_data(part)
            self.pack_meshes(part)
        for project in self.projects:
            if project["_shelf"]:
                target = self.out / "data" / "shelf" / f"{project['id']}.bin.gz"
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(project["_shelf"][0], target)
            card = card_path(project)
            if card:
                target = self.out / card
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(project["_dir"] / "card.jpg", target)
            for item in project["_plates"]:
                folder = self.out / "data" / "plates" / project["id"]
                folder.mkdir(parents=True, exist_ok=True)
                for suffix in (".bin.gz", ".png"):
                    shutil.copyfile(project["_dir"] / "plates" / f"{item['name']}{suffix}", folder / f"{item['name']}{suffix}")

    def unpublished_mesh(self, part: dict, target: Path, defines: dict, what: str) -> None:
        source = self.kit / "parts" / part["id"] / target.name
        if not source.is_file():
            raise SystemExit(f"FAIL {part['id']}: the kit has no {target.name}")
        shutil.copyfile(source, target)

    def build(self) -> None:
        if self.kit:
            self.build_from_kit()
            return
        with tempfile.TemporaryDirectory() as folder:
            self.kit = Path(folder)
            make_kit(self.kit, {project["_part"]["id"] for project in self.projects if project["_part"]})
            self.build_from_kit()

    def build_from_kit(self) -> None:
        self.shells = json.loads((self.kit / "shell.json").read_text(encoding="utf-8"))
        super().build()
        shutil.copytree(self.kit / "assets", self.out / "assets", dirs_exist_ok=True)

    def page(self, lang: str, depth: int, *args) -> str:
        page = super().page(lang, depth, *args)
        for marker, content in self.shells[lang].items():
            comment = f"<!-- {marker} -->"
            if page.count(comment) != 1:
                raise SystemExit(f"FAIL: a page has no single {comment}")
            page = page.replace(comment, content.replace("{root}", "../" * depth or "./"))
        return page

    def pages(self, lang: str):
        for project in self.projects:
            yield project["id"], self.project_page(project, lang)
