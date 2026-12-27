#!/usr/bin/env python3
"""Short silent films and CrazyGames' covers from the real Over the Edge game, into a folder outside git:

    uv run --with playwright==1.55.0 --with imageio-ffmpeg==0.6.0 python scripts/clip.py <out> [name ...]

Plays the portal build in the installed Google Chrome, a frame at a time on a clock of its own, so a
slow screenshot does not slow the game. `clip-1` to `clip-4` are 1080 x 1920 for the video channels,
`preview-landscape` and `preview-portrait` and the `cover-*` pictures what CrazyGames asks for, which
allows no words on them but the game's name."""
from __future__ import annotations

import argparse
import datetime as dt
import functools
import http.server
import json
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import Page, sync_playwright

import portal_build
import workshop as ws

FPS = 30
TICK = round(1000 / FPS)
END = "Play it: link in profile"
# The end card and a cover's name, over the game; the plank's own line is for a screen reader, and upright
# pictures show more sea, where the towers go.
STYLE = """
.game__status[data-kind="quiet"] { visibility: hidden; }
@media (orientation: portrait) { body .game > .game__view { --mid: 1.5; } }
#cap { position: fixed; z-index: 9; inset: 0 0 auto; text-align: center; font: 700 8.5vmin/1.12 var(--sans); color: #f3f3ee; transition: none; }
#cap:empty { display: none; }
#end { position: fixed; z-index: 10; inset: 0; display: grid; place-content: center; padding: 8vw; text-align: center; font: 700 9vmin/1.2 var(--sans); color: #f3f3ee; background: var(--obsidian); }
"""
# A clip is the picture alone, the whole screen of it, closer than on the page, and its words over the sky.
CLIP = """
.game__head, .game__foot, .game__hint, .game__all { display: none !important; }
body .game { width: 100vw; height: 100svh; padding: 0; overflow: hidden; }
body .game > .game__view { margin: 0; border-radius: 0; --mid: 1.2; --cm: calc(100cqw / 14); --spare: 9cqh; }
#cap { padding: 11vh 6vw 0; }
#cap span { display: inline-block; padding: 0.25em 0.5em; border-radius: 0.3em; background: rgb(18 20 22 / 0.88); white-space: pre-line; }
"""
# Holds every CSS animation and transition to the film's own clock.
STEP = """(tick) => {
  for (const animation of document.getAnimations()) {
    animation.pause();
    const end = animation.effect.getComputedTiming().endTime;
    if (animation.currentTime + tick >= end) animation.finish(); else animation.currentTime += tick;
  }
}"""


class Film:
    """A page of the game whose every frame is kept."""

    def __init__(self, page: Page, folder: Path, words: bool) -> None:
        self.page, self.folder, self.words = page, folder, words
        self.count = 0
        self.kept = True

    def frame(self) -> None:
        self.page.clock.run_for(TICK)
        self.page.evaluate(STEP, TICK)
        if self.kept:
            self.page.screenshot(path=self.folder / f"{self.count:05}.png")
            self.count += 1

    def hold(self, seconds: float) -> None:
        for _ in range(round(seconds * FPS)):
            self.frame()

    def say(self, words: str) -> None:
        if self.words:
            self.page.evaluate("(words) => { document.querySelector('#cap').replaceChildren(Object.assign(document.createElement('span'), { textContent: words })); }", words)

    def task(self, number: int) -> None:
        self.page.evaluate("(n) => { document.querySelectorAll('.game__list button')[n - 1].click(); }", number)

    def press(self, long: int, key: str, times: int, every: float = 0.2) -> None:
        plank = self.page.locator(f".game__plank[aria-label^='Plank {long},']")
        plank.focus()
        for _ in range(times):
            self.page.keyboard.press(key)
            self.page.evaluate("() => document.activeElement.blur()")
            self.hold(every)
            plank.focus()
        self.page.evaluate("() => document.activeElement.blur()")

    def build(self, answer: list[list[int]], every: float = 0.2) -> None:
        """Puts the planks where `answer` has them, lowest first, by the arrow keys."""
        order = sorted((long for long, _ in answer), reverse=True)
        for level, (long, _) in enumerate(answer):
            at = order.index(long)
            if at != level:
                self.press(long, "ArrowDown", at - level, every)
                order.insert(level, order.pop(at))
        for long, end in answer:
            self.press(long, "ArrowRight" if end > 0 else "ArrowLeft", abs(end), every)

    def press_go(self) -> None:
        # Not a click of the mouse: a clip hides the button.
        self.page.evaluate("() => document.querySelector('[data-game-go]').click()")

    def status(self) -> str:
        return self.page.locator("[data-game-status]").text_content()

    def test(self, seconds: float = 3.0) -> str:
        self.press_go()
        self.hold(seconds)
        return self.status()

    def fall(self, then: str) -> None:
        """Presses the button and films the fall; what has fallen stays gone, and `then` is said over the bare cliff."""
        self.press_go()
        # Every piece that fell, not the first of them: the fall sets an opacity on each.
        gone = "() => document.querySelector('[data-game-light]').style.opacity === '0' && [...document.querySelectorAll('.game__plank')].every((plank) => ['', '0'].includes(plank.style.opacity))"
        for _ in range(4 * FPS):
            self.frame()
            if self.page.evaluate(gone):
                break
        else:
            raise SystemExit(f"FAIL: the tower that should fall does not: {self.status()}")
        # The game then puts the pieces back where they failed, which would undo the fall.
        self.page.evaluate("() => { for (const piece of document.querySelectorAll('.game__plank, .game__light')) if (piece.style.opacity === '0') piece.style.visibility = 'hidden'; }")
        self.say(then)
        self.hold(1.4)
        fell(self.status())

    def again(self, number: int) -> None:
        """The task from the start: its planks stacked, the lighthouse on them."""
        self.page.evaluate("() => { document.querySelector('[data-game-light]').style.visibility = ''; }")
        self.task(number % 44 + 1)
        self.task(number)

    def end(self, seconds: float = 2.5) -> None:
        self.page.evaluate("(words) => { document.body.append(Object.assign(document.createElement('div'), { id: 'end', textContent: words })); }", END)
        self.hold(seconds)


def tasks(part: dict) -> dict[int, dict]:
    return {task["number"]: task for task in json.loads((part["_dir"] / "tasks.json").read_text(encoding="utf-8"))}


def pushed(answer: list[list[int]], by: int) -> list[list[int]]:
    """The answer with its top plank `by` cm further out, which is too far."""
    return answer[:-1] + [[answer[-1][0], answer[-1][1] + by]]


def lit(status: str) -> None:
    if "lighthouse is lit" not in status:
        raise SystemExit(f"FAIL: the tower that should stand says: {status}")


def fell(status: str) -> None:
    if "tipped" not in status and "fell" not in status:
        raise SystemExit(f"FAIL: the tower that should fall says: {status}")


def falls_first(film: Film, all_tasks: dict, number: int, by: int, opening: str, fallen: str, hold: str, won: str) -> None:
    """A tower already too far out falls within two seconds; then the same planks are built to stand."""
    film.kept = False
    film.task(number)
    film.build(pushed(all_tasks[number]["answer"], by), 0.05)
    film.say(opening)
    film.kept = True
    film.hold(0.2)
    film.fall(fallen)
    film.again(number)
    film.say("Try again.")
    film.hold(0.8)
    film.build(all_tasks[number]["answer"], 0.12)
    film.say(hold)
    film.hold(0.8)
    lit(film.test(1.8))
    film.say(won)
    film.hold(1.8)
    film.end(2)


def clip_1(film: Film, all_tasks: dict) -> None:
    falls_first(film, all_tasks, 8, 2, "Will it hold?", "No.", "Will it hold now?", "It holds.")


def clip_2(film: Film, all_tasks: dict) -> None:
    falls_first(film, all_tasks, 20, 2, "One plank too far", "Too far.", "Will it hold?", "Just.")


def clip_3(film: Film, all_tasks: dict) -> None:
    falls_first(film, all_tasks, 1, 2, "Watch this fall", "Gone.", "Will it hold this time?", "Lit.")


def clip_4(film: Film, all_tasks: dict) -> None:
    falls_first(film, all_tasks, 44, 2, "Five planks,\none mistake", "One was enough.", "Will it hold?", "That is how far.")


def preview(film: Film, all_tasks: dict) -> None:
    """Play alone, for CrazyGames: no words but the game's own, from the picture of the cover on."""
    film.task(8)
    film.hold(2)
    film.build(pushed(all_tasks[8]["answer"], 3), 0.22)
    fell(film.test(4))
    film.task(1)
    film.task(8)
    film.hold(1)
    film.build(all_tasks[8]["answer"], 0.22)
    lit(film.test(3))
    film.hold(1.5)


# name: (viewport, scale, what plays, whether it has words)
FILMS = {
    **{f"clip-{n}": ((360, 640), 3, play, True) for n, play in enumerate((clip_1, clip_2, clip_3, clip_4), 1)},
    "preview-landscape": ((640, 360), 3, preview, False),
    "preview-portrait": ((360, 540), 3, preview, False),
}
COVERS = {"cover-landscape": ((640, 360), 3), "cover-portrait": ((400, 600), 2), "cover-square": ((400, 400), 2)}
# A cover is the lit tower and the game's name, nothing to press.
COVER = """.game__head, .game__foot, .game__hint, .game__all { display: none !important; }
body .game { padding: 0; width: 100vw; } body .game > .game__view { margin: 0; border-radius: 0; }
#cap { inset: 6vh 0 auto; padding: 6vh 6vw 2vh; color: #14181b; font-size: 11vmin; }"""


def open_game(browser, url: str, size: tuple[int, int], scale: int, style: str) -> Page:
    page = browser.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=scale)
    page.clock.install()
    page.goto(url)
    page.locator(".game[data-ready]").wait_for()
    # From here the page's time moves only a frame at a time.
    page.clock.pause_at(dt.datetime.fromtimestamp(page.evaluate("Date.now()") / 1000 + 1))
    page.add_style_tag(content=STYLE + style)
    page.evaluate("() => document.body.append(Object.assign(document.createElement('div'), { id: 'cap' }))")
    page.evaluate("() => Promise.all([...document.images].map((image) => image.decode()))")
    return page


def serve(folder: Path) -> str:
    quiet = type("Quiet", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *args: None})
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(quiet, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


def encode(frames: Path, target: Path) -> None:
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-framerate", str(FPS), "-i", str(frames / "%05d.png"),
                    "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(target)], check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out", type=Path)
    parser.add_argument("names", nargs="*", help="what to make, all of it when none")
    args = parser.parse_args()
    if unknown := set(args.names) - {*FILMS, *COVERS}:
        parser.error(f"unknown: {', '.join(sorted(unknown))}")
    names = args.names or [*FILMS, *COVERS]
    args.out.mkdir(parents=True, exist_ok=True)
    part = next(part for part in ws.load_parts() if part["id"] == "over-the-edge")
    all_tasks = tasks(part)
    with tempfile.TemporaryDirectory() as temporary:
        site = Path(temporary) / "game"
        for name, data in portal_build.files(part).items():
            (site / name).parent.mkdir(parents=True, exist_ok=True)
            (site / name).write_bytes(data)
        url = serve(site)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel="chrome")
            for name in names:
                if name in COVERS:
                    size, scale = COVERS[name]
                    page = open_game(browser, url, size, scale, "")
                    film = Film(page, Path(temporary), True)
                    film.kept = False
                    film.task(8)
                    film.build(all_tasks[8]["answer"], 0.05)
                    lit(film.test(3))
                    # The wide one's name stands left of the lighthouse.
                    page.add_style_tag(content=COVER + ("#cap { padding-inline: 2vw 38vw; }" if name == "cover-landscape" else "#cap { padding-top: 1.5vh; inset: 0 0 auto; }" if name == "cover-square" else ""))
                    film.say(part["title"]["en"])
                    page.screenshot(path=args.out / f"{name}.png", animations="disabled")
                else:
                    size, scale, play, words = FILMS[name]
                    page = open_game(browser, url, size, scale, CLIP if words else ".game__pick, .game__hint, .game__all, [data-game-answer] { display: none !important; } #cap { display: none; }")
                    frames = Path(temporary) / name
                    frames.mkdir()
                    film = Film(page, frames, words)
                    play(film, all_tasks)
                    encode(frames, args.out / f"{name}.mp4")
                    print(f"{name}: {film.count / FPS:.1f} s")
                page.close()
            browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
