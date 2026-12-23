"""A part's page that is also played: the words and the markup of each game, before its script in web/src/ (its part's id) takes it up."""
from __future__ import annotations

import html
import json
from collections.abc import Callable

import workshop as ws

TALL = 16.4  # how much of the game's world its picture shows from its foot up, in cm
EDGE = {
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


SCALE = {
    "et": {
        "aria": "Mäng", "noscript": "Mängimiseks on vaja JavaScripti.", "rules": "Reeglid", "yield": "Anna voor ära", "hint": "Vihje",
        "title": "Kumma kauss on raskem?", "start": "Alusta",
        "intro": ["Sina ja Öökull panete kaalule kive. Kelle kauss jääb alla, võidab vooru.", "Kes saab enne kolm võitu, võidab mängu."],
        "play": {
            "failed": "Mängulauda ei saanud avada. Proovi teist brauserit.", "score": "Sina {mine} : {owls} Öökull", "stone": "Kivi {n}",
            "first": "Pane kaussi üks kivi. Number on selle kaal, Öökull seda ei näe.", "you_start": "Sina alustad. Pane kaussi üks kivi.", "owl_starts": "Öökull alustab.",
            "owl_heavier": "Öökulli kauss on raskem. Lisa kivi või anna voor ära.", "level": "Kaal on tasakaalus. Lisa kivi või anna voor ära.",
            "owl_must": "Sinu kauss on raskem. Öökull peab lisama kivi või vooru ära andma.", "owl_thinks": "Sinu kauss on raskem. Öökull mõtleb.", "level_owl": "Kaal on tasakaalus. Öökull mõtleb.",
            "owl_full": "Öökulli kauss on täis. Võit sulle!", "owl_empty": "Öökullil said kivid otsa. Võit sulle!",
            "you_full": "Sinu kauss on täis. Võit läheb Öökullile.", "you_empty": "Sul said kivid otsa. Võit läheb Öökullile.", "you_yield": "Andsid vooru ära. Võit läheb Öökullile.",
            "owl_yields": "Öökull andis vooru ära. Võit sulle!", "owl_yields_prize": "Öökull andis vooru ära. Võit sulle, auhinnaks ööliblikas!",
            "gone": "Kaalul olnud kivid on nüüd mängust väljas. Hoia häid kive ka järgmisteks voorudeks.",
            "won": "Võitsid {mine} : {owls}", "lost": "Öökull võitis, {mine} : {owls}", "again": "Mängi uuesti",
            "out_of_stones": "Kivid said otsa. Mängu võitis see, kellel on rohkem võidetud voore.",
            "tie_won": "Kivid said otsa ja voorud jäid viiki. Otsustas viimane voor, mille võitsid sina.",
            "tie_lost": "Kivid said otsa ja voorud jäid viiki. Otsustas viimane voor, mille võitis Öökull.",
            "you_out": "Sul said kivid otsa, Öökullil oli veel {n} alles.", "you_out_one": "Sul said kivid otsa, Öökullil oli veel üks alles.",
            "owl_out": "Öökullil said kivid otsa, sul oli veel {n} alles.", "owl_out_one": "Öökullil said kivid otsa, sul oli veel üks alles.", "none": "kivid otsas",
            "columns": ["Sinu kivid", "Öökulli kivid", "Võitis"], "winners": ["sina", "Öökull"],
        },
    },
    "en": {
        "aria": "The game", "noscript": "Playing needs JavaScript.", "rules": "Rules", "yield": "Give the round away", "hint": "Hint",
        "title": "Whose cup is heavier?", "start": "Start",
        "intro": ["You and the owl lay stones on a scale. Whoever's cup stays down wins the round.", "The first to three wins takes the game."],
        "play": {
            "failed": "The board could not be opened. Try another browser.", "score": "You {mine} : {owls} Owl", "stone": "Stone {n}",
            "first": "Put one stone in your cup. The number is its weight, and the owl cannot see it.", "you_start": "You start. Put one stone in your cup.", "owl_starts": "The owl starts.",
            "owl_heavier": "The owl's cup is heavier. Add a stone or give the round away.", "level": "The scale is level. Add a stone or give the round away.",
            "owl_must": "Your cup is heavier. The owl has to add a stone or give the round away.", "owl_thinks": "Your cup is heavier. The owl is thinking.", "level_owl": "The scale is level. The owl is thinking.",
            "owl_full": "The owl's cup is full. You win the round!", "owl_empty": "The owl is out of stones. You win the round!",
            "you_full": "Your cup is full. The owl wins the round.", "you_empty": "You are out of stones. The owl wins the round.", "you_yield": "You gave the round away. The owl wins it.",
            "owl_yields": "The owl gave the round away. You win it!", "owl_yields_prize": "The owl gave the round away. You win it, and a moth as the prize!",
            "gone": "The stones from the scale are now out of the game. Keep good ones for the next rounds too.",
            "won": "You won {mine} : {owls}", "lost": "The owl won, {mine} : {owls}", "again": "Play again",
            "out_of_stones": "Both are out of stones. The one with more rounds won takes the game.",
            "tie_won": "Both are out of stones with as many rounds won. The last round decided, and you won it.",
            "tie_lost": "Both are out of stones with as many rounds won. The last round decided, and the owl won it.",
            "you_out": "You ran out of stones, and the owl had {n} left.", "you_out_one": "You ran out of stones, and the owl had one left.",
            "owl_out": "The owl ran out of stones, and you had {n} left.", "owl_out_one": "The owl ran out of stones, and you had one left.", "none": "out of stones",
            "columns": ["Your stones", "The owl's stones", "Won by"], "winners": ["you", "the owl"],
        },
    },
}
CALENDAR = {
    "et": {
        "aria": "Mäng", "noscript": "Mängimiseks on vaja JavaScripti.", "back": "Eelmine päev", "next": "Järgmine päev", "today": "Täna",
        "flip": "Pööra ümber", "hint": "Vihje", "clear": "Tühjenda",
        "keys": "Klaviatuuril liigutavad valitud tükki nooleklahvid, R keerab ja F pöörab selle ümber, Enter paneb lauale või võtab ära.",
        "play": {
            "how": "Lohista tükid lauale nii, et lahti jäävad ainult kollase äärega kolmnurgad. Puudutus keerab tükki.",
            "failed": "Mängu ei saanud avada. Proovi teist brauserit.", "date": "{weekday}, {day}. {month}",
            "weekdays": ["Esmaspäev", "Teisipäev", "Kolmapäev", "Neljapäev", "Reede", "Laupäev", "Pühapäev"],
            "months": ["jaanuar", "veebruar", "märts", "aprill", "mai", "juuni", "juuli", "august", "september", "oktoober", "november", "detsember"],
            "piece": "Tükk {n}, laua kõrval", "piece_laid": "Tükk {n}, laual", "no_room": "Niipidi see tükk praegu lauale ei mahu.",
            "lift": "Nii ülejäänud tükid enam ära ei mahu. Võta kollased tükid ära.", "lift_one": "Nii ülejäänud tükid enam ära ei mahu. Võta kollane tükk ära.",
            "solved": "Valmis! Sel päeval on {n} lahendust.", "solved_one": "Valmis! See on selle päeva ainus lahendus.",
        },
    },
    "en": {
        "aria": "The game", "noscript": "Playing needs JavaScript.", "back": "The day before", "next": "The day after", "today": "Today",
        "flip": "Flip", "hint": "Hint", "clear": "Clear",
        "keys": "On a keyboard the arrow keys move the chosen piece, R turns it, F flips it, and Enter lays it or takes it off.",
        "play": {
            "how": "Drag the pieces onto the board so that only the triangles framed in yellow stay open. A tap turns a piece.",
            "failed": "The game could not be opened. Try another browser.", "date": "{weekday} {day} {month}",
            "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            "months": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
            "piece": "Piece {n}, beside the board", "piece_laid": "Piece {n}, on the board", "no_room": "Turned this way the piece does not fit on the board now.",
            "lift": "The other pieces no longer fit this way. Take the yellow ones off.", "lift_one": "The other pieces no longer fit this way. Take the yellow one off.",
            "solved": "Done! This day has {n} solutions.", "solved_one": "Done! That is this day's only solution.",
        },
    },
}
BACK, NEXT = (f'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="{path}"/></svg>' for path in ("M10 3L5 8l5 5", "M6 3l5 5-5 5"))


def section(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    """The game's part of a page; `picture` gives the URL of a file in web/game/."""
    return {"over-the-edge": over_the_edge, "blind-scale": blind_scale, "khe-calendar": khe_calendar}[part["id"]](part, lang, picture)


def blind_scale(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = SCALE[lang]
    rules = json.loads((part["_dir"] / "rules.json").read_text(encoding="utf-8"))
    steps = "\n".join(f'<li><img src="{picture(ws.game_step(part, step["picture"]))}" alt="" width="960" height="576" loading="lazy"><p>{html.escape(step[lang], quote=False)}</p></li>' for step in rules["steps"])
    notes = "\n".join(f"<p>{html.escape(note, quote=False)}</p>" for note in rules["notes"][lang])
    intro = "\n".join(f"<p>{html.escape(line, quote=False)}</p>" for line in t["intro"])
    return f"""<section class="game game--scale" data-game aria-label="{t['aria']}">
{ws.config_script("game", {"shapes": picture(ws.game_shapes(part)), "text": t["play"]})}
<div class="game__board">
<canvas data-game-board aria-hidden="true"></canvas>
<div class="game__over" data-game-over></div>
<p class="game__score" data-game-score></p>
<div class="game__panel" data-game-panel>
<div data-game-words aria-live="polite"><h3 class="game__title">{t['title']}</h3>
{intro}</div>
<button type="button" class="game__action game__action--main" data-game-start>{t['start']}</button>
<noscript><p>{t['noscript']}</p></noscript>
</div>
</div>
<div class="game__foot">
<p class="game__status" data-game-status role="status"></p>
<div class="game__actions">
<button type="button" class="game__action" data-game-hint disabled>{t['hint']}</button>
<button type="button" class="game__action game__action--main" data-game-yield disabled>{t['yield']}</button>
</div>
</div>
<details class="game__rules" data-game-rules>
<summary>{t['rules']}</summary>
<ol class="game__steps">
{steps}
</ol>
<div class="game__notes">
{notes}
</div>
</details>
</section>"""


def khe_calendar(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = CALENDAR[lang]
    # The board and the pieces are the model's own, so the two cannot differ.
    config = {"shapes": picture(ws.game_shapes(part)), "lang": lang, "text": t["play"], "layout": ws.scad_lists(part["_dir"] / "layout.scad")}
    return f"""<section class="game game--calendar" data-game aria-label="{t['aria']}">
{ws.config_script("game", config)}
<div class="game__head">
<p class="game__goal" data-game-date aria-live="polite"></p>
<div class="game__pick">
<button type="button" class="game__step" data-game-back aria-label="{t['back']}">{BACK}</button>
<button type="button" class="game__action" data-game-today>{t['today']}</button>
<button type="button" class="game__step" data-game-next aria-label="{t['next']}">{NEXT}</button>
</div>
</div>
<div class="game__board">
<canvas data-game-board aria-hidden="true"></canvas>
<div class="game__over" data-game-over></div>
<noscript><p class="game__noscript">{t['noscript']}</p></noscript>
</div>
<div class="game__foot">
<p class="game__status" data-game-status role="status"></p>
<div class="game__actions">
<button type="button" class="game__action" data-game-clear disabled>{t['clear']}</button>
<button type="button" class="game__action" data-game-flip disabled>{t['flip']}</button>
<button type="button" class="game__action" data-game-hint>{t['hint']}</button>
</div>
</div>
<p class="visually-hidden">{t['keys']}</p>
</section>"""


def over_the_edge(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = EDGE[lang]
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
<button type="button" class="game__step" data-game-back aria-label="{t['back']}">{BACK}</button>
<span class="game__number" data-game-number>{t['play']['number'].format(n=1, all=len(tasks))}</span>
<button type="button" class="game__step" data-game-next aria-label="{t['next']}">{NEXT}</button>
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
