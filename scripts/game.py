"""A part's page that is also played: the words and the markup of Over the Edge, before web/src/over-the-edge.js takes it up."""
from __future__ import annotations

import html
import json
from collections.abc import Callable

import workshop as ws

TALL = 16.4  # how much of the game's world its picture shows from its foot up, in cm
TEXT = {
    "et": {
        "aria": "Mäng", "hint": "Lohista laudu külgedele ja üles-alla. Laud kaalub nii palju, kui ta on pikk, ja majakas sama palju kui 2 cm lauda.",
        "keys": "Nooleklahvid liigutavad lauda.", "noscript": "Mängimiseks on vaja JavaScripti.",
        "all": "Kõik ülesanded", "back": "Eelmine ülesanne", "next": "Järgmine ülesanne", "answer": "Näita vastust",
        "play": {
            "number": "Ülesanne {n}/{all}", "goal": "Vii majakas {cm} cm üle serva.", "goal_on": "Vii majakas {cm} cm üle serva nii, et see seisab laual {on}.",
            "go": "Lase lahti", "again": "Järgmine ülesanne", "lit": "Torn püsib ja majakas põleb!",
            "short": "Torn püsib, aga ulatub ainult {cm} cm üle serva.", "dry": "Torn püsib, aga ei ulatu veel mere kohale.",
            "top": "Torn püsib, aga majakas peab seisma laual {on}.",
            "fell": "Torn kukkus üle laua {long} otsa.", "fell_back": "Torn kukkus tahapoole, üle laua {long} otsa.", "fell_edge": "Torn kukkus üle panga serva.",
            "answer_shown": "See on üks õige torn.", "solved": "{n}/{all} lahendatud", "task": "Ülesanne {n}", "task_solved": "Ülesanne {n}, lahendatud",
            "plank": "Laud {long}, {level}. korrus, {reach}", "over": "{cm} cm üle serva", "edge": "ots täpselt serval", "behind": "{cm} cm servast tagapool",
        },
    },
    "en": {
        "aria": "The game", "hint": "Drag the planks sideways and up or down. A plank weighs as much as it is long, and the lighthouse as much as 2 cm of plank.",
        "keys": "The arrow keys move a plank.", "noscript": "Playing needs JavaScript.",
        "all": "All tasks", "back": "Previous task", "next": "Next task", "answer": "Show the answer",
        "play": {
            "number": "Task {n}/{all}", "goal": "Get the lighthouse {cm} cm over the edge.", "goal_on": "Get the lighthouse {cm} cm over the edge, standing on plank {on}.",
            "go": "Let go", "again": "Next task", "lit": "The tower stands and the lighthouse is lit!",
            "short": "The tower stands, but reaches only {cm} cm over the edge.", "dry": "The tower stands, but does not reach the sea yet.",
            "top": "The tower stands, but the lighthouse has to be on plank {on}.",
            "fell": "The tower fell over the end of plank {long}.", "fell_back": "The tower fell backwards, over the end of plank {long}.", "fell_edge": "The tower fell over the edge of the cliff.",
            "answer_shown": "This is one tower that is right.", "solved": "{n}/{all} solved", "task": "Task {n}", "task_solved": "Task {n}, solved",
            "plank": "Plank {long}, level {level}, {reach}", "over": "{cm} cm over the edge", "edge": "its end at the edge", "behind": "{cm} cm behind the edge",
        },
    },
}
# The sky the task cards have, in the same bands: by day, in the evening, at night and under northern lights.
SKY = """<svg class="game__sky" viewBox="0 0 96 54" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<path class="game__sky-1" d="M0 0H96V54H0z"/><path class="game__sky-2" d="M0 16C20 11 38 18 58 15S86 11 96 14V54H0z"/><path class="game__sky-3" d="M0 31C16 26 40 32 60 29S84 28 96 30V54H0z"/>
<circle class="game__sun" cx="74" cy="11" r="4"/>
<g class="game__stars"><circle cx="30" cy="5" r=".25"/><circle cx="38" cy="12" r=".18"/><circle cx="46" cy="4" r=".2"/><circle cx="57" cy="9" r=".18"/><circle cx="63" cy="3" r=".28"/><circle cx="69" cy="15" r=".2"/><circle cx="82" cy="6" r=".25"/><circle cx="90" cy="13" r=".2"/><circle cx="14" cy="8" r=".22"/><circle cx="6" cy="17" r=".18"/></g>
<path class="game__moon" d="M72.6 6.6a4 4 0 1 0 3.6 5.9a3.3 3.3 0 0 1 -3.6 -5.9z"/>
<g class="game__northern"><path d="M0 18C14 3 26 19 44 9S76 1 96 12V17C78 10 62 22 46 20S16 18 0 31z"/><path d="M0 12C18 18 28 1 48 6S80 15 96 4V8C80 22 64 12 48 13S18 27 0 18z"/><path d="M0 32C20 22 34 31 52 23S84 18 96 25V28C82 24 68 32 52 31S18 34 0 37z"/></g>
</svg>"""


def section(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    """The game's part of a page; `picture` gives the URL of a file in web/game/."""
    t = TEXT[lang]
    pieces = json.loads((ws.ROOT / ws.GAME_PICTURES / "pieces.json").read_text(encoding="utf-8"))
    tasks = json.loads((part["_dir"] / "tasks.json").read_text(encoding="utf-8"))
    lights = {light: {"scene": picture(f"{light}.webp"), "pieces": picture(f"{light}-pieces.webp")} for light in ws.GAME_LIGHTS}
    config = {"tasks": [{key: task[key] for key in ("number", "planks", "on", "reach", "answer")} for task in tasks], "text": t["play"],
              "pictures": lights, "pieces": {"tall": TALL, **{key: pieces[key] for key in ("rise", "plank", "ground", "at")}}}
    first = tasks[0]
    left, bottom, width, height = pieces["scene"]
    measures = {"tall": TALL, "rise": pieces["rise"], "plank": pieces["plank"], "ground": pieces["ground"], "sheet-w": pieces["sheet"][0], "sheet-h": pieces["sheet"][1],
                "piece-x": pieces["piece"][0], "piece-y": pieces["piece"][1], "light-x": pieces["lighthouse"][0]}
    return f"""<section class="game" data-game aria-label="{t['aria']}">
{ws.config_script("game", config)}
<div class="game__head">
<p class="game__goal" data-game-goal aria-live="polite">{html.escape(t['play']['goal'].format(cm=first['reach']))}</p>
<div class="game__pick">
<button type="button" class="game__step" data-game-back aria-label="{t['back']}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg></button>
<span class="game__number" data-game-number>{t['play']['number'].format(n=1, all=len(tasks))}</span>
<button type="button" class="game__step" data-game-next aria-label="{t['next']}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5"/></svg></button>
</div>
</div>
<div class="game__view" data-game-view data-time="day" style="{'; '.join(f'--{name}: {value}' for name, value in measures.items())}">
{SKY}
<img class="game__scene" data-game-scene src="{lights['day']['scene']}" alt="" style="--left: {left}; --bottom: {bottom}; --width: {width}; --height: {height}">
<div class="game__aim" aria-hidden="true"><span data-game-aim>{first['reach']} cm</span></div>
<div class="game__tower" data-game-tower><div class="game__light" data-game-light aria-hidden="true"></div></div>
<noscript><p class="game__noscript">{t['noscript']}</p></noscript>
</div>
<div class="game__foot">
<p class="game__status" data-game-status role="status"></p>
<div class="game__actions">
<button type="button" class="game__action" data-game-answer>{t['answer']}</button>
<button type="button" class="game__action game__action--main" data-game-go>{t['play']['go']}</button>
</div>
</div>
<p class="game__hint">{t['hint']}<span class="visually-hidden"> {t['keys']}</span></p>
<details class="game__all">
<summary>{t['all']} <span class="fact" data-game-solved>{t['play']['solved'].format(n=0, all=len(tasks))}</span></summary>
<div class="game__list" data-game-list></div>
</details>
</section>"""
