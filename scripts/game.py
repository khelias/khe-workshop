"""A part's page that is also played: the words and the markup of each game, before its script in web/src/ (its part's id) takes it up."""
from __future__ import annotations

import html
import json
from collections.abc import Callable

import workshop as ws

TALL = 16.4  # how much of the game's world its picture shows from its foot up, in cm
MARK = 14  # and how high the mark is that the tower has to reach
EDGE = {
    "et": {
        "aria": "Mäng", "hint": "Lohista laudu vasakule-paremale ja üles-alla. Laud kaalub nii palju, kui ta on pikk, ja majakas sama palju kui 2 cm lauda.",
        "keys": "Nooleklahvid liigutavad lauda.", "noscript": "Mängimiseks on vaja JavaScripti.",
        "all": "Kõik ülesanded", "back": "Eelmine ülesanne", "next": "Järgmine ülesanne", "answer": "Näita vastust",
        "play": {
            "number": "Ülesanne {n}/{all}", "start": "Lohista lauad mere kohale ja vaata, kas torn püsib.", "goal": "Vii majakas {cm} cm üle serva.", "goal_on": "Vii majakas {cm} cm üle serva nii, et see seisab laual {on}.",
            "go": "Lase lahti", "again": "Järgmine ülesanne", "lit": "Torn püsib ja majakas põleb!",
            "short": "Torn püsib, aga ulatub ainult {cm} cm üle serva.", "dry": "Torn püsib, aga ei ulatu veel mere kohale.",
            "top": "Torn püsib, aga majakas peab seisma laual {on}.",
            "fell": "Torn kukkus üle laua {long} otsa.", "fell_back": "Torn kukkus tahapoole, üle laua {long} otsa.", "fell_edge": "Torn kukkus üle panga serva.",
            "answer_shown": "See on üks õige torn.", "solved": "{n}/{all} lahendatud", "task": "Ülesanne {n}", "task_solved": "Ülesanne {n}, lahendatud",
            "plank": "Laud {long}, {level}. korrus, {reach}", "over": "{cm} cm üle serva", "edge": "ots täpselt serval", "behind": "{cm} cm servast tagapool",
        },
    },
    "en": {
        "aria": "The game", "hint": "Drag the planks sideways and up or down. Longer planks are heavier: plank 5 weighs 5. The lighthouse weighs 2.",
        "keys": "The arrow keys move a plank.", "noscript": "Playing needs JavaScript.",
        "all": "All tasks", "back": "Previous task", "next": "Next task", "answer": "Show the answer",
        "play": {
            "number": "Task {n}/{all}", "goal": "Get the lighthouse {cm} cm over the edge.", "goal_on": "Get the lighthouse {cm} cm over the edge, standing on plank {on}.",
            "go": "Test the tower", "again": "Next task", "lit": "The tower stands and the lighthouse is lit!",
            "short": "The tower stands, but reaches only {cm} cm over the edge.", "dry": "The tower stands, but does not reach the sea yet.",
            "top": "The tower stands, but the lighthouse has to be on plank {on}.",
            "fell": "The tower tipped over at the end of plank {long}.", "fell_back": "The tower tipped over backwards at the end of plank {long}.", "fell_edge": "The tower fell over the edge of the cliff.",
            "answer_shown": "Here is one tower that works.", "start": "Drag the planks out over the sea, then test the tower.", "solved": "{n}/{all} solved", "task": "Task {n}", "task_solved": "Task {n}, solved",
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
        "aria": "The game", "noscript": "Playing needs JavaScript.", "rules": "Rules", "yield": "Give up this round", "hint": "Hint",
        "title": "Whose cup is heavier?", "start": "Start",
        "intro": ["You and the owl lay stones on a scale. Whoever's cup stays down wins the round.", "The first to three wins takes the game."],
        "play": {
            "failed": "The board could not be opened. Try another browser.", "score": "You {mine} : {owls} Owl", "stone": "Stone {n}",
            "first": "Put one stone in your cup. The number is its weight, and the owl cannot see it.", "you_start": "You start. Put one stone in your cup.", "owl_starts": "The owl starts.",
            "owl_heavier": "The owl's cup is heavier. Add a stone or give up this round.", "level": "The scale is level. Add a stone or give up this round.",
            "owl_must": "Your cup is heavier. The owl has to add a stone or give up the round.", "owl_thinks": "Your cup is heavier. The owl is thinking.", "level_owl": "The scale is level. The owl is thinking.",
            "owl_full": "The owl's cup is full. You win the round!", "owl_empty": "The owl is out of stones. You win the round!",
            "you_full": "Your cup is full. The owl wins the round.", "you_empty": "You are out of stones. The owl wins the round.", "you_yield": "You gave up the round. The owl wins it.",
            "owl_yields": "The owl gave up. You win the round!", "owl_yields_prize": "The owl gave up. You win the round, and a moth as the prize!",
            "gone": "The stones from the scale are now out of the game. Save some good stones for later rounds.",
            "won": "You won {mine} : {owls}", "lost": "The owl won, {mine} : {owls}", "again": "Play again",
            "out_of_stones": "You are both out of stones. Whoever has won more rounds wins.",
            "tie_won": "You are both out of stones and level on rounds. The last round decided, and you won it.",
            "tie_lost": "You are both out of stones and level on rounds. The last round decided, and the owl won it.",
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
            "how": "Lohista tükid lauale nii, et katmata jääksid ainult kollase äärega kolmnurgad. Puudutus keerab tükki.",
            "failed": "Mängu ei saanud avada. Proovi teist brauserit.", "date": "{weekday}, {day}. {month}",
            "weekdays": ["Esmaspäev", "Teisipäev", "Kolmapäev", "Neljapäev", "Reede", "Laupäev", "Pühapäev"],
            "months": ["jaanuar", "veebruar", "märts", "aprill", "mai", "juuni", "juuli", "august", "september", "oktoober", "november", "detsember"],
            "piece": "Tükk {n}, laua kõrval", "piece_laid": "Tükk {n}, laual", "no_room": "Niipidi see tükk praegu lauale ei mahu.",
            "lift": "Nii ülejäänud tükid enam ära ei mahu. Võta kollased tükid ära.", "lift_one": "Nii ülejäänud tükid enam ära ei mahu. Võta kollane tükk ära.",
            "solved": "Valmis! Sel päeval on {n} lahendust.", "solved_one": "Valmis! See on selle päeva ainus lahendus.",
        },
    },
    "en": {
        "aria": "The game", "noscript": "Playing needs JavaScript.", "back": "Previous day", "next": "Next day", "today": "Today",
        "flip": "Flip", "hint": "Hint", "clear": "Clear",
        "keys": "On a keyboard the arrow keys move the chosen piece, R turns it, F flips it, and Enter lays it or takes it off.",
        "play": {
            "how": "Drag the pieces onto the board so that only the triangles framed in yellow stay open. A tap turns a piece.",
            "failed": "The game could not be opened. Try another browser.", "date": "{weekday} {day} {month}",
            "weekdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            "months": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
            "piece": "Piece {n}, beside the board", "piece_laid": "Piece {n}, on the board", "no_room": "The piece doesn't fit this way round.",
            "lift": "The other pieces no longer fit this way. Take the yellow ones off.", "lift_one": "The other pieces no longer fit this way. Take the yellow one off.",
            "solved": "Done! This day has {n} solutions.", "solved_one": "Done! That is this day's only solution.",
        },
    },
}
# What a version says otherwise: the first has no weekdays, and its open triangles are yellow all over, since its floor is white.
CALENDAR_VERSIONS = {"khe-calendar-v1": {
    "et": {"date": "{day}. {month}", "how": "Lohista tükid lauale nii, et katmata jääksid ainult kollased kolmnurgad. Puudutus keerab tükki."},
    "en": {"date": "{day} {month}", "how": "Drag the pieces onto the board so that only the yellow triangles stay open. A tap turns a piece."},
}}
PUZZLE = {
    "et": {
        "aria": "Mäng", "noscript": "Mängimiseks on vaja JavaScripti.", "back": "Eelmine voor", "next": "Järgmine voor",
        "again": "Algusest", "flip": "Pööra ümber", "hint": "Vihje",
        "keys": "Klaviatuuril liigutavad valitud tükki nooleklahvid, R keerab ja F pöörab selle ümber, Enter paneb alusele või võtab ära.",
        "play": {
            "number": "Voor {n}/{all}", "watch": "Vaata, kust tükid välja hüppavad!", "how": "Lohista tükid tagasi alusele.",
            "how_turn": "Lohista tükid tagasi alusele. Puudutus keerab tükki.", "how_flip": "Mõni tükk on tagurpidi. Puuduta seda ja vajuta „Pööra ümber“.",
            "left": "Veel {n} tükki.", "left_one": "Veel üks tükk.", "stuck": "Ükski tükk enam ei mahu. Võta mõni ära või küsi vihjet.",
            "failed": "Mängu ei saanud avada. Proovi teist brauserit.",
            "piece": "Tükk {n}, aluse kõrval", "piece_laid": "Tükk {n}, alusel", "no_room": "Niipidi see tükk praegu alusele ei mahu.",
            "lift": "Kollased tükid on vales kohas. Võta need ära.", "lift_one": "Kollane tükk on vales kohas. Võta see ära.",
            "solved": "Eesti on terve ja süda lööb!", "solved_all": "Sa panid kogu Eesti kokku!", "go": "Järgmine voor", "go_first": "Mängi uuesti",
        },
    },
    "en": {
        "aria": "The game", "noscript": "Playing needs JavaScript.", "back": "Previous round", "next": "Next round",
        "again": "Start over", "flip": "Flip", "hint": "Hint",
        "keys": "On a keyboard the arrow keys move the chosen piece, R turns it, F flips it, and Enter lays it or takes it off.",
        "play": {
            "number": "Round {n}/{all}", "watch": "Watch where the pieces jump out!", "how": "Drag the pieces back into Estonia.",
            "how_turn": "Drag the pieces back into Estonia. A tap turns a piece.", "how_flip": "Some pieces are upside down. Tap one and press Flip.",
            "left": "{n} pieces to go.", "left_one": "One piece to go.", "stuck": "No piece fits any more. Take one off or ask for a hint.",
            "failed": "The game could not be opened. Try another browser.",
            "piece": "Piece {n}, beside the tray", "piece_laid": "Piece {n}, on the tray", "no_room": "The piece doesn't fit this way round.",
            "lift": "The yellow pieces are in the wrong place. Take them off.", "lift_one": "The yellow piece is in the wrong place. Take it off.",
            "solved": "Estonia is whole and its heart beats!", "solved_all": "You put all of Estonia together!", "go": "Next round", "go_first": "Play again",
        },
    },
}
MILLS = {
    "et": {
        "aria": "Mäng", "noscript": "Mängimiseks on vaja JavaScripti.", "rules": "Reeglid", "undo": "Võta tagasi",
        "board": "Mängulaud. Vali tihvt nooleklahvidega ja pane ratas sisestusklahviga.",
        "title": "Pane tuulikud oma suunas käima", "level": "Möldri tugevus", "levels": ["Kerge", "Keskmine", "Raske"], "mills": "Tuulikuid laual", "mill": "{n} tuulikut",
        "starts": ["Mängi möldriga", "Mängi kahekesi"],
        "intro": ["Pange kordamööda rattaid tihvtidele. Kõrvuti rattad pöörlevad eri suunas.",
                  "Vändaga ühendatud tuulik hakkab käima. Päripäeva käiv on sinise oma, vastupäeva käiv punase oma.",
                  "Kes saab enamiku tuulikuid, võidab. Möldri vastu oled sina sinine."],
        "play": {
            "failed": "Mängulauda ei saanud avada. Proovi teist brauserit.", "new": "Uus mäng", 
            "alone": {"names": ["Sina", "Mölder"], "whose": ["See on sinu oma.", "See on möldri oma."], "won": ["Sina võitsid!", "Mölder võitis."]},
            "pair": {"names": ["Sinine", "Punane"], "whose": ["See on sinise oma.", "See on punase oma."], "won": ["Sinine võitis!", "Punane võitis!"]},
            "ways": ["päripäeva", "vastupäeva"], "side": "{name}, {way}, tuulikuid {n}",
            "first": "Sina alustad. Pane ratas ükskõik millisele vabale tihvtile.", "first_pair": "{name} alustab. Pane ratas ükskõik millisele vabale tihvtile.",
            "yours": "Sinu kord.", "thinks": "Mölder mõtleb.", "turn": "{name} on käigul.", "jams": "Siin jookseks masin kinni. Vali teine tihvt.",
            "joined": "Tuulik hakkas käima {way}. {whose}", "several": "Mitu tuulikut hakkas korraga käima!", "result": "{won} {a} : {b}",
            "stuck": "Ühtegi ratast enam panna ei saanud.", "no_gears": "Rattad said otsa.", "more": "Võitis see, kellel oli rohkem tuulikuid.", "tie": "Tuulikuid oli võrdselt, võitis viimase ratta panija.",
        },
    },
    "en": {
        "aria": "The game", "noscript": "Playing needs JavaScript.", "rules": "Rules", "undo": "Undo",
        "board": "The board. Choose a peg with the arrow keys and lay a gear with Enter.",
        "title": "Make the mills turn your way", "level": "Difficulty", "levels": ["Easy", "Medium", "Hard"], "mills": "Mills on the board", "mill": "{n} mills",
        "starts": ["Play the miller", "Two players"],
        "intro": ["Take turns to put gears on the pegs. Gears side by side turn opposite ways.",
                  "A mill joined to the crank starts to turn. Mills turning clockwise score for blue, anticlockwise for red.",
                  "Whoever gets most of the mills wins. Against the miller you are blue."],
        "play": {
            "failed": "The board could not be opened. Try another browser.", "new": "New game", 
            "alone": {"names": ["You", "Miller"], "whose": ["It is yours.", "It is the miller's."], "won": ["You won!", "The miller won."]},
            "pair": {"names": ["Blue", "Red"], "whose": ["It is blue's.", "It is red's."], "won": ["Blue won!", "Red won!"]},
            "ways": ["clockwise", "anticlockwise"], "side": "{name}, {way}, mills: {n}",
            "first": "You start. Put a gear on any free peg.", "first_pair": "{name} starts. Put a gear on any free peg.",
            "yours": "Your turn.", "thinks": "The miller is thinking.", "turn": "{name}'s turn.", "jams": "The machine would jam here. Choose another peg.",
            "joined": "A mill started to turn {way}. {whose}", "several": "Several mills started to turn at once!", "result": "{won} {a} : {b}",
            "stuck": "No more gears fit.", "no_gears": "The gears ran out.", "more": "The one with more mills won.", "tie": "It was a tie, so whoever placed the last gear wins.",
        },
    },
}
# Which way a side's mills turn, drawn beside its name.
CLOCKWISE, ANTICLOCKWISE = (f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{path}"/></svg>' for path in ("M20 12a8 8 0 1 1-2.6-5.9M18 2v4.6h-4.6", "M4 12a8 8 0 1 0 2.6-5.9M6 2v4.6h4.6"))
BACK, NEXT = (f'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="{path}"/></svg>' for path in ("M10 3L5 8l5 5", "M6 3l5 5-5 5"))
FULL = {"et": "Täisekraan", "en": "Full screen"}


def foot(lang: str, actions: str) -> str:
    """What stands under every board: the status line, the button that gives the game the whole window (`fullWindow` in game.js) and the game's own."""
    return f"""<div class="game__foot">
<p class="game__status" data-game-status role="status"></p>
<button type="button" class="game__step game__big" data-game-big aria-pressed="false" aria-label="{FULL[lang]}"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="game__big-in" d="M6 2H2v4M10 2h4v4M14 10v4h-4M2 10v4h4"/><path class="game__big-out" d="M2 6h4V2M14 6h-4V2M10 14v-4h4M6 14v-4H2"/></svg></button>
<div class="game__actions">
{actions}
</div>
</div>"""


def section(part: dict, lang: str, picture: Callable[[str], str], steps: str = "") -> str:
    """The game's part of a page; `picture` gives the URL of a file in web/game/, and `steps` the folder of the
    files that count who plays (Over the Edge only, none where nothing is counted)."""
    if ws.newest_id(part) == "over-the-edge":
        return over_the_edge(part, lang, picture, steps)
    return {"blind-scale": blind_scale, "estonia-puzzle": estonia_puzzle, "khe-calendar": khe_calendar, "windmill": windmill}[ws.newest_id(part)](part, lang, picture)


def paragraphs(lines: list[str]) -> str:
    return "\n".join(f"<p>{html.escape(line, quote=False)}</p>" for line in lines)


def rules_block(part: dict, lang: str, picture: Callable[[str], str], title: str, high: int, steps: list[dict], notes: list[str]) -> str:
    """The rules under a game: the steps, each with its picture (`high` for 960 wide), and the notes after them."""
    shown = "\n".join(f'<li><img src="{picture(ws.game_step(part, step["picture"]))}" alt="" width="960" height="{high}" loading="lazy"><p>{html.escape(step[lang], quote=False)}</p></li>' for step in steps)
    return f"""<details class="game__rules" data-game-rules>
<summary>{title}</summary>
<ol class="game__steps">
{shown}
</ol>
<div class="game__notes">
{paragraphs(notes)}
</div>
</details>"""


def blind_scale(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = SCALE[lang]
    rules = json.loads((part["_dir"] / "rules.json").read_text(encoding="utf-8"))
    actions = f"""<button type="button" class="game__action" data-game-hint disabled>{t['hint']}</button>
<button type="button" class="game__action game__action--main" data-game-yield disabled>{t['yield']}</button>"""
    return f"""<section class="game game--scale" id="game" data-game aria-label="{t['aria']}">
{ws.config_script("game", {"shapes": picture(ws.game_shapes(part)), "text": t["play"]})}
<div class="game__board">
<canvas data-game-board aria-hidden="true"></canvas>
<div class="game__over" data-game-over></div>
<p class="game__score" data-game-score></p>
<div class="game__panel" data-game-panel>
<div data-game-words aria-live="polite"><h3 class="game__title">{t['title']}</h3>
{paragraphs(t['intro'])}</div>
<button type="button" class="game__action game__action--main" data-game-start>{t['start']}</button>
<noscript><p>{t['noscript']}</p></noscript>
</div>
</div>
{foot(lang, actions)}
{rules_block(part, lang, picture, t['rules'], 576, rules["steps"], rules["notes"][lang])}
</section>"""


def windmill(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = MILLS[lang]
    rules = json.loads((part["_dir"] / "rules.json").read_text(encoding="utf-8"))
    # The page draws what is printed, so where things lie and their colours are the model's own.
    model = {**ws.scad_lists(part["_dir"] / "layout.scad"), "daisies": ws.scad_lists(part["_dir"] / "meadow.scad")["daisies"],
             "colours": {item["id"]: item["colour"] for item in part["assembly"]["items"]}}
    config = {"shapes": picture(ws.game_shapes(part)), "model": model,
              "places": json.loads((part["_dir"] / "layouts.json").read_text(encoding="utf-8")), "text": t["play"]}

    def choice(name: str, title: str, options: dict[int, str]) -> str:
        picks = "".join(f'<label><input type="radio" name="{name}" value="{value}" data-game-{name}{" checked" if i == 0 else ""}><span>{words}</span></label>' for i, (value, words) in enumerate(options.items()))
        return f'<fieldset class="game__choice"><legend class="visually-hidden">{title}</legend>{picks}</fieldset>'
    sides = "\n".join(f'<p class="game__side" data-game-side role="group">{way}<span></span><span class="game__score-dots" aria-hidden="true"></span></p>' for way in (CLOCKWISE, ANTICLOCKWISE))
    starts = "\n".join(f'<button type="button" class="game__action{" game__action--main" if i == 0 else ""}" data-game-start>{words}</button>' for i, words in enumerate(t["starts"]))
    actions = f"""<button type="button" class="game__action" data-game-undo disabled>{t['undo']}</button>
<button type="button" class="game__action" data-game-new>{t['play']['new']}</button>"""
    return f"""<section class="game game--mills" id="game" data-game aria-label="{t['aria']}">
{ws.config_script("game", config)}
<div class="game__board">
<canvas data-game-board tabindex="0" role="application" aria-label="{t['board']}"></canvas>
<div class="game__sides">
{sides}
</div>
<div class="game__panel" data-game-panel>
<div data-game-words aria-live="polite"><h3 class="game__title">{t['title']}</h3>
{paragraphs(t['intro'])}</div>
{choice("level", t['level'], dict(enumerate(t['levels'])))}
{choice("mills", t['mills'], {n: t['mill'].format(n=n) for n in (3, 5)})}
<div class="game__starts">
{starts}
</div>
<noscript><p>{t['noscript']}</p></noscript>
</div>
</div>
{foot(lang, actions)}
<p class="game__warning">{rules['warning'][lang]}</p>
{rules_block(part, lang, picture, t['rules'], 686, rules["steps"], [*rules["start"][lang], *rules["turn"][lang], rules["win"][lang], rules["harder"][lang]])}
</section>"""


def laying(lang: str, t: dict, config: dict, goal: str, actions: str, between: str = "") -> str:
    """A game of laying pieces (web/src/laying.js): its first line, whose words `goal` takes, its board and `actions`; `between` stands between the arrows."""
    return f"""<section class="game game--laying" id="game" data-game aria-label="{t['aria']}">
{ws.config_script("game", config)}
<div class="game__head">
<p class="game__goal" data-game-{goal} aria-live="polite"></p>
<div class="game__pick">
<button type="button" class="game__step" data-game-back aria-label="{t['back']}">{BACK}</button>{between}
<button type="button" class="game__step" data-game-next aria-label="{t['next']}">{NEXT}</button>
</div>
</div>
<div class="game__board">
<canvas data-game-board aria-hidden="true"></canvas>
<div class="game__over" data-game-over></div>
<noscript><p class="game__noscript">{t['noscript']}</p></noscript>
</div>
{foot(lang, actions)}
<p class="visually-hidden">{t['keys']}</p>
</section>"""


def khe_calendar(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = CALENDAR[lang]
    # The board and the pieces are the model's own, so the two cannot differ.
    text = t["play"] | CALENDAR_VERSIONS.get(part["id"], {}).get(lang, {})
    config = {"id": part["id"], "shapes": picture(ws.game_shapes(part)), "lang": lang, "text": text, "layout": ws.scad_lists(part["_dir"] / "layout.scad")}
    actions = f"""<button type="button" class="game__action" data-game-clear disabled>{t['clear']}</button>
<button type="button" class="game__action" data-game-flip disabled>{t['flip']}</button>
<button type="button" class="game__action" data-game-hint>{t['hint']}</button>"""
    return laying(lang, t, config, "date", actions, f"""
<button type="button" class="game__action" data-game-today>{t['today']}</button>""")


def estonia_puzzle(part: dict, lang: str, picture: Callable[[str], str]) -> str:
    t = PUZZLE[lang]
    # The pieces are the model's own, so the two cannot differ.
    lists = ws.scad_lists(part["_dir"] / "layout.scad")
    config = {"shapes": picture(ws.game_shapes(part)), "text": t["play"], "layout": {name: lists[name] for name in ("pieces", "heart")}}
    actions = f"""<button type="button" class="game__action" data-game-again>{t['again']}</button>
<button type="button" class="game__action" data-game-flip hidden>{t['flip']}</button>
<button type="button" class="game__action" data-game-hint>{t['hint']}</button>
<button type="button" class="game__action game__action--main" data-game-go hidden></button>"""
    return laying(lang, t, config, "number", actions)


def over_the_edge(part: dict, lang: str, picture: Callable[[str], str], steps: str = "") -> str:
    t = EDGE[lang]
    pieces = json.loads((ws.ROOT / ws.GAME_PICTURES / "pieces.json").read_text(encoding="utf-8"))
    tasks = json.loads((part["_dir"] / "tasks.json").read_text(encoding="utf-8"))
    lights = {light: {"scene": picture(f"{light}.webp"), "pieces": picture(f"{light}-pieces.webp")} for light in ws.GAME_LIGHTS}
    config = {"tasks": [{key: task[key] for key in ("number", "planks", "on", "reach", "answer")} for task in tasks], "text": t["play"],
              "pictures": lights, "pieces": {"mark": MARK, **{key: pieces[key] for key in ("rise", "plank", "ground", "at")}}} | ({"steps": steps} if steps else {})
    first = tasks[0]
    left, bottom, width, height = pieces["scene"]
    measures = {"tall": TALL, "mark": MARK, "rise": pieces["rise"], "plank": pieces["plank"], "ground": pieces["ground"], "sheet-w": pieces["sheet"][0], "sheet-h": pieces["sheet"][1],
                "piece-x": pieces["piece"][0], "piece-y": pieces["piece"][1], "light-x": pieces["lighthouse"][0]}
    actions = f"""<button type="button" class="game__action" data-game-answer>{t['answer']}</button>
<button type="button" class="game__action game__action--main" data-game-go>{t['play']['go']}</button>"""
    return f"""<section class="game" id="game" data-game aria-label="{t['aria']}">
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
{foot(lang, actions)}
<p class="game__hint">{t['hint']}<span class="visually-hidden"> {t['keys']}</span></p>
<details class="game__all">
<summary>{t['all']} <span class="fact" data-game-solved>{t['play']['solved'].format(n=0, all=len(tasks))}</span></summary>
<div class="game__list" data-game-list></div>
</details>
</section>"""
