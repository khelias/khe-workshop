"""The private room: every project of a khe-workshop-data checkout, grouped by state.

`site_build.py <out> --projects <dir>` builds it. A project page reuses the public room's stage for
the model of its public part, or the project's own model in colours, or of an STL the project holds,
else shows its picture; under it come
the slices that wait for a print, the printer's record of its prints and its latest decisions.
Nothing here goes into the public build.
"""
from __future__ import annotations

import datetime
import json
import math
import re
import shutil
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_build  # noqa: E402
import workshop as ws  # noqa: E402
from site_build import LANGS, PREFIX, date_text, duration, esc, number  # noqa: E402

# The order of the index: what asks for a printer first, what was given up last.
GROUPS = (("waiting", "test"), ("draft", "idea"), ("printed", "in_use"), ("dropped",))
PLA_GRAMS_PER_MM = math.pi * (1.75 / 2) ** 2 * 1.24 / 1000
SHOWN_PRINTS = 10
SHOWN_DECISIONS = 3
STL_COLOUR = "#9aa3a8"
TEXT = {
    "et": {
        "lead": "Kõik meie printimisprojektid: mis ootab printimist, mis on veel kavand ja mis on valmis.",
        "back": "Kõik projektid",
        "groups": ("Ootab printimist", "Kavandid ja ideed", "Valmis", "Loobutud"),
        "states": {"idea": "Idee", "draft": "Kavand", "test": "Katsetamisel", "waiting": "Ootab printimist",
                   "printed": "Prinditud", "in_use": "Kasutusel", "dropped": "Loobutud"},
        "kinds": {"own": "Oma kavand", "remix": "Kohandatud mudel", "download": "Allalaetud mudel", "gift": "Kingitus"},
        "waiting": "Ootel prindifailid", "prints": "Printimised", "decisions": "Viimased otsused",
        "source": "Allikas", "licence": "Litsents", "picture": "Pilt projektist",
        "date": "Kuupäev", "time": "Aeg", "filament": "Filament", "file": "Fail", "older": "Varasemad ({n})",
        "status": {"completed": "", "cancelled": "katkestatud", "in_progress": "pooleli", "error": "ebaõnnestus"},
        "kept": "G-kood alles",
        "printed_one": "1 printimine", "printed_many": "{n} printimist", "last": "viimati {date}",
        "waiting_one": "1 fail ootel", "waiting_many": "{n} faili ootel",
    },
    "en": {
        "lead": "Every project we print: what waits for the printer, what is still a draft and what is done.",
        "back": "All projects",
        "groups": ("Waiting to print", "Drafts and ideas", "Done", "Dropped"),
        "states": {"idea": "Idea", "draft": "Draft", "test": "Testing", "waiting": "Waiting to print",
                   "printed": "Printed", "in_use": "In use", "dropped": "Dropped"},
        "kinds": {"own": "Our design", "remix": "Remix", "download": "Downloaded model", "gift": "Gift"},
        "waiting": "Slices waiting", "prints": "Prints", "decisions": "Latest decisions",
        "source": "Source", "licence": "Licence", "picture": "A picture of the project",
        "date": "Date", "time": "Time", "filament": "Filament", "file": "File", "older": "Earlier ({n})",
        "status": {"completed": "", "cancelled": "cancelled", "in_progress": "unfinished", "error": "failed"},
        "kept": "G-code kept",
        "printed_one": "1 print", "printed_many": "{n} prints", "last": "last on {date}",
        "waiting_one": "1 slice waiting", "waiting_many": "{n} slices waiting",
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
    return millimetres * PLA_GRAMS_PER_MM


def day(timestamp: int) -> str:
    return datetime.date.fromtimestamp(timestamp).isoformat()


def picture_path(project: dict) -> str:
    """Where the build puts a project's picture, below the room's root."""
    return f"pictures/{project['id']}{Path(project['picture']).suffix}"


class ProjectsSite(site_build.Site):
    asset_folders = ("src", "vendor", "private")

    def __init__(self, out: Path, data: Path, base: str | None = None) -> None:
        self.out, self.base, self.data = out, base, data
        paths = sorted((data / "projects").glob("*/project.json"))
        if not paths:
            raise SystemExit(f"FAIL: no projects under {data}/projects")
        public = {part["id"]: part for part in ws.load_parts()}
        record = data / "record" / "prints.jsonl"
        lines = [json.loads(line) for line in record.read_text(encoding="utf-8").splitlines() if line.strip()] \
            if record.exists() else []
        self.projects = []
        for path in paths:
            project = json.loads(path.read_text(encoding="utf-8"))
            project["id"], project["_dir"] = path.parent.name, path.parent
            for key, known in (("state", TEXT["et"]["states"]), ("kind", TEXT["et"]["kinds"])):
                if project.get(key) not in known:
                    raise SystemExit(f"FAIL {project['id']}: {key} {project.get(key)!r} is not one the room knows")
            project["_prints"] = sorted((line for line in lines if line.get("project") == project["id"]),
                                        key=lambda line: line["start"], reverse=True)
            project["_part"] = self.stage_part(project, public)
            self.projects.append(project)

    def stage_part(self, project: dict, public: dict) -> dict | None:
        """What the stage draws: the public part, else the project's own `model` in its colours, else its
        biggest STL in one colour, else nothing."""
        name = project.get("public_part")
        if name and "model" in project:
            raise SystemExit(f"FAIL {project['id']}: model and public_part together; the stage draws the public part")
        if name:
            if name not in public:
                raise SystemExit(f"FAIL {project['id']}: {name} is not a part of this repo")
            part = dict(public[name])
            # A part that is not published has a print view only where its replay was made on this machine.
            if not part.get("published") and not ws.has_local_replays(part):
                part.pop("plates", None)
                part.pop("replay", None)
            # Without a print to take it from, the stage still needs a colour for the model.
            if not ws.plates(part) and not part.get("stage_colour"):
                items = (part.get("assembly") or {}).get("items") or [{}]
                part["stage_colour"] = items[0].get("colour", STL_COLOUR)
            # The page offers no downloads, so only what the stage draws is copied or rendered.
            drawn = {part["stage_export"], part.get("stage_inlay")}
            drawn |= {item.get("export") for item in (part.get("assembly") or {}).get("items", [])}
            part["exports"] = [export for export in part["exports"] if export["id"] in drawn]
            return part
        if "model" in project:
            return self.model_part(project)
        meshes = sorted(project["_dir"].glob("*.stl"), key=lambda path: (-path.stat().st_size, path.name))
        if not meshes:
            return None
        return {"id": f"own-{project['id']}", "_dir": project["_dir"], "_stl": meshes[0], "title": project["title"],
                "stage_export": "model", "stage_colour": STL_COLOUR, "exports": [{"id": "model", "file": "model.stl"}]}

    @staticmethod
    def model_part(project: dict) -> dict:
        """A part made of the project's `model`: each item an export in its colour, the Parts view moving
        them along their paths, and `model.stl`, all of them in one mesh, framing the stage."""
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
            "id": f"own-{project['id']}", "_dir": project["_dir"], "_items": sources, "title": project["title"],
            "stage_export": "model", "stage_colour": items[0].get("colour"),
            "exports": [{"id": "model", "file": "model.stl"}]
                       + [{"id": name, "file": f"{name}.stl"} for name in ids],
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
        if "_items" not in part and "_stl" not in part:
            super().copy_data(part)
            return
        folder = self.out / "data" / part["id"]
        folder.mkdir(parents=True, exist_ok=True)
        if "_stl" in part:
            shutil.copyfile(part["_stl"], folder / "model.stl")
            return
        # model.stl is every item's facets under one header, the mesh that frames the stage.
        count = sum((source.stat().st_size - 84) // 50 for source in part["_items"])
        with (folder / "model.stl").open("wb") as model:
            model.write(b"\0" * 80 + struct.pack("<I", count))
            for index, source in enumerate(part["_items"]):
                data = source.read_bytes()
                (folder / f"{index}.stl").write_bytes(data)
                model.write(data[84:])

    def picture(self, project: dict, depth: int) -> str | None:
        return self.link(depth, picture_path(project)) if project.get("picture") else None

    def head_extra(self, depth: int) -> str:
        return ('<meta name="robots" content="noindex">\n'
                f'<link rel="stylesheet" href="{self.link(depth, "assets/private/projects.css")}">\n')

    def row(self, project: dict, lang: str, depth: int, heading: str) -> str:
        t = TEXT[lang]
        done = [line for line in project["_prints"] if line["status"] == "completed"]
        state = t["states"][project["state"]]
        # The group's heading already says it, unless the group holds several states.
        facts = [state] if state != heading else []
        if project.get("waiting"):
            count = len(project["waiting"])
            facts.append(t["waiting_one"] if count == 1 else t["waiting_many"].format(n=count))
        if done:
            count = len(done)
            facts.append(t["printed_one"] if count == 1 else t["printed_many"].format(n=count))
        summary = t["kinds"][project["kind"]]
        if done:
            summary += f", {t['last'].format(date=date_text(day(done[0]['start']), lang))}"
        picture = self.picture(project, depth)
        part = project["_part"]
        drawing = ""
        if picture:
            drawing = f'<img class="row__outline row__picture" src="{esc(picture)}" alt="" loading="lazy">'
        elif part and ws.plates(part):
            plate = ws.stage_plate(part) or ws.plates(part)[0]
            drawing = site_build.outline(self.replay_file(part, plate))
        href = self.link(depth, f"{PREFIX[lang]}{project['id']}/")
        return site_build.row_html(href, drawing, project["title"][lang], summary, " · ".join(facts))

    def index(self, lang: str) -> str:
        t = TEXT[lang]
        depth = PREFIX[lang].count("/")
        groups = []
        for states, heading in zip(GROUPS, t["groups"]):
            members = sorted((p for p in self.projects if p["state"] in states),
                             key=lambda p: (states.index(p["state"]),
                                            -(p["_prints"][0]["start"] if p["_prints"] else 0), p["id"]))
            if members:
                rows = "\n".join(self.row(project, lang, depth, heading) for project in members)
                groups.append(f'<section class="group">\n<h2>{heading}</h2>\n<ul class="rows">\n{rows}\n</ul>\n</section>')
        room = site_build.TEXT[lang]["room"]
        body = f"""<section class="band">
<header class="room__head room__head--index">
<h1>{room}</h1>
<p class="lead">{t['lead']}</p>
</header>
</section>
{chr(10).join(groups)}"""
        return self.page(lang, depth, room, t["lead"], PREFIX, body)

    def waiting_block(self, project: dict, lang: str) -> str:
        slices = project.get("waiting")
        if not slices:
            return ""
        items = []
        for item in slices:
            facts = [item["time"]] if item.get("time") else []
            if item.get("grams"):
                facts.append(f"{number(item['grams'], lang, 0)} g")
            where = f' <span class="fact">{esc(item["at"])}</span>' if item.get("at") else ""
            items.append(f'<li><span class="slice__note">{esc(item["note"][lang])}</span>'
                         f' <span class="fact">{esc(" · ".join(facts))}</span><br><code>{esc(item["file"])}</code>{where}</li>')
        return f"""<section class="block">
<h2>{TEXT[lang]['waiting']}</h2>
<ul class="slices">{''.join(items)}</ul>
</section>"""

    def prints_table(self, lines: list[dict], lang: str) -> str:
        t = TEXT[lang]
        rows = []
        for line in lines:
            status = t["status"].get(line["status"], line["status"])
            notes = [note for note in (status, t["kept"] if line.get("proof") else "") if note]
            extra = f' <span class="fact">{esc(", ".join(notes))}</span>' if notes else ""
            name = line["file"].rsplit("/", 1)[-1].removesuffix(".gcode")
            rows.append(f'<tr><th scope="row">{date_text(day(line["start"]), lang)}</th>'
                        f'<td class="fact">{duration(line["seconds"])}</td>'
                        f'<td class="fact">{number(grams(line["filament_mm"]), lang, 0)} g</td>'
                        f'<td class="prints__file">{esc(name)}{extra}</td></tr>')
        return f"""<div class="table">
<table>
<thead><tr><th scope="col">{t['date']}</th><th scope="col">{t['time']}</th><th scope="col">{t['filament']}</th><th scope="col">{t['file']}</th></tr></thead>
<tbody>{''.join(rows)}</tbody>
</table>
</div>"""

    def prints_block(self, project: dict, lang: str) -> str:
        lines = project["_prints"]
        if not lines:
            return ""
        t = TEXT[lang]
        older = lines[SHOWN_PRINTS:]
        more = f'<details><summary>{t["older"].format(n=len(older))}</summary>{self.prints_table(older, lang)}</details>' if older else ""
        return f"""<section class="block block--wide">
<h2>{t['prints']}</h2>
{self.prints_table(lines[:SHOWN_PRINTS], lang)}
{more}
</section>"""

    def decisions_block(self, project: dict, lang: str) -> str:
        readme = project["_dir"] / "README.md"
        items = decisions(readme.read_text(encoding="utf-8")) if readme.exists() else []
        if not items:
            return ""
        latest = "".join(f"<li>{inline(item)}</li>" for item in reversed(items[-SHOWN_DECISIONS:]))
        return f"""<section class="block">
<h2>{TEXT[lang]['decisions']}</h2>
<ul class="decisions" lang="en">{latest}</ul>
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

    def project_page(self, project: dict, lang: str) -> str:
        t = TEXT[lang]
        prefix = PREFIX[lang]
        depth = 1 + prefix.count("/")
        part = project["_part"]
        picture = self.picture(project, depth)
        if part:
            shown = self.stage(part, lang, depth, self.plate_metas(part))
        elif picture:
            shown = f'<figure class="room__picture"><img src="{esc(picture)}" alt="{t["picture"]}"></figure>'
        else:
            shown = ""
        title = project["title"][lang]
        blocks = "\n".join(filter(None, (self.waiting_block(project, lang), self.prints_block(project, lang),
                                         self.decisions_block(project, lang), self.source_block(project, lang))))
        body = f"""<section class="band">
<header class="room__head">
<p class="label"><a href="{self.link(depth, prefix)}">{t['back']}</a></p>
<h1>{esc(title)} <span class="room__draft">{t['states'][project['state']]}</span></h1>
<p class="lead">{t['kinds'][project['kind']]}</p>
</header>
{shown}
</section>
<div class="blocks">
{blocks}
</div>"""
        paths = {code: f"{PREFIX[code]}{project['id']}/" for code in LANGS}
        return self.page(lang, depth, f"{title} | {site_build.TEXT[lang]['room']}", t["lead"], paths, body)

    def copy_files(self) -> None:
        parts = {project["_part"]["id"]: project["_part"] for project in self.projects if project["_part"]}
        for part in parts.values():
            self.copy_data(part)
        for project in self.projects:
            if project.get("picture"):
                target = self.out / picture_path(project)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(project["_dir"] / project["picture"], target)

    def pages(self, lang: str):
        for project in self.projects:
            yield project["id"], self.project_page(project, lang)
