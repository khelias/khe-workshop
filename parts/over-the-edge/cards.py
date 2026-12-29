"""The task cards to print, a PDF per language in published/: `python3 cards.py` with node_modules/@khelias/ui installed
and Chrome at CHROME. Four sheets of cards to cut out, the rules among them, and two of answers. By hand, after tasks.py."""
import json, os, pathlib, subprocess, sys, tempfile
HERE = pathlib.Path(__file__).resolve().parent
FONT = HERE.parents[1] / 'node_modules/@khelias/ui/dist/fonts/familjen-grotesk-latin-wght-normal.woff2'
deck = json.loads((HERE / 'tasks.json').read_text())
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
WORDS = {
    'et': dict(title='Üle panga', size=9.4, cards='ülesandekaardid', rules='Mängureeglid', steps=[
        ['Võta kaart ja sellel näidatud lauad.'], ['Lao lauad panga servale üksteise peale, igale korrusele üks,', 'nii et torn ulatuks mere kohale. Kasuta ära kõik lauad.'],
        ['Pane majakas kõige ülemise laua merepoolsele otsale.'], ['Kui torn jääb püsti ja ülemise laua ots on õige numbri kohal,', 'on ülesanne lahendatud. Vastused on eraldi lehel.']],
        example=[('Pane laud 5 pangale', 'nii, et see ulatuks', '1 cm üle serva.'), ('Pane laud 4 selle', 'peale nii, et see ulatuks', '2 cm üle serva.'), ('Pane majakas laua 4', 'otsale. Esimene kaart', 'on lahendatud.')],
        reading='Kuidas kaarti lugeda', read=[['Number merel näitab, mitu sentimeetrit peab torn', 'üle panga serva ulatuma.'], ['Kui majakas on kaardil juba laua peal, peab see laud', 'olema tornis kõige ülemine.'],
        ['Päevastel kaartidel on kaks lauda, õhtustel kolm ja', 'öistel neli. Virmalistega kaartidel on viis lauda.']],
        answers='Vastused', one='Iga kaardi kohta on näidatud üks õige torn. Mõnel kaardil on õigeid torne rohkem.'),
    'en': dict(title='Over the Edge', size=8.2, cards='task cards', rules='How to play', steps=[
        ['Take a card and the planks it shows.'], ['Stack the planks at the edge of the cliff, one on each level,', 'so that the tower reaches out over the sea. Use every plank.'],
        ['Stand the lighthouse on the sea end of the top plank.'], ['If the tower stands and the top plank ends above the right', 'number, the task is solved. The answers are on a separate sheet.']],
        example=[('Lay plank 5 on the cliff', 'so that it reaches', '1 cm over the edge.'), ('Lay plank 4 on top of it', 'so that it reaches', '2 cm over the edge.'), ('Stand the lighthouse on', 'the end of plank 4. The', 'first card is solved.')],
        reading='How to read a card', read=[['The number on the sea says how many centimetres', 'the tower has to reach over the edge.'], ['If the lighthouse already stands on a plank, that plank', 'has to be the top one.'],
        ['Day cards have two planks, evening cards three and', 'night cards four. Cards with northern lights have five.']],
        answers='Answers', one='One solution is shown for each card. Some cards have more.'),
}
W, H, S, TOP, LAYER, SEA = 96, 41, 4.3, 27.4, 3.44, 34   # mm; S is a centimetre of plank
BLUE, INK, LAMP = '#2f6fb5', '#1b1d22', '#ffd45c'
# Two planks are played by day, three in the evening, four at night, five under northern lights. Sky from the top down, far land, rock, its seams, sea, near sea, line.
TIMES = {2: dict(sky=('#bfe0f0', '#d3eaf4', '#e8f4f8'), far='#a9cbd8', rock='#f4f3ee', seam='#c9cac3', sea='#4f93c4', near='#3b7db1', line=INK, beam=0),
         3: dict(sky=('#7f8fbe', '#c79fae', '#f3b58c'), far='#9a7f9c', rock='#ecdcd0', seam='#b79f98', sea='#4a6aa0', near='#3a578c', line=INK, beam=.5),
         4: dict(sky=('#111b38', '#1a2849', '#26385f'), far='#1d2b4e', rock='#aeb7c6', seam='#7a869c', sea='#17305c', near='#102448', line='#fff', beam=.85)}
TIMES[5] = {**TIMES[4], 'sky': ('#0d1f33', '#12303f', '#1c4650'), 'far': '#143641', 'sea': '#123a4c', 'near': '#0c2a3a'}
def rect(x, y, w, h, fill, more=''): return f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" fill="{fill}" {more}/>'
def text(x, y, size, s, fill=INK, weight=600, anchor='middle'): return f'<text x="{x:.2f}" y="{y:.2f}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}">{s}</text>'
def plank(x, y, n, h, size):
    ticks = ''.join(f'M{x+k*S:.2f} {y+h*.3:.2f}v{h*.46:.2f}' for k in range(1, n) if abs(k - n/2) > .8)
    return (rect(x, y, n*S, h, BLUE, 'rx=".45" stroke="#fff" stroke-width=".28"') + rect(x+.3, y+.25, n*S-.6, h*.16, '#6fa3da', 'rx=".2"')
            + f'<path d="{ticks}" stroke="#fff" stroke-opacity=".55" stroke-width=".25"/>' + text(x+n*S/2, y+h*.55+size*.34, size, n, '#fff', 700))
def lighthouse(x, y):   # x: the middle of the outermost centimetre, y: what it stands on
    return (f'<path d="M{x-2} {y}v-1.3h4v1.3z M{x-1.6} {y-1.3}L{x-1.15} {y-8}h2.3L{x+1.6} {y-1.3}z" fill="#fff" stroke="{INK}" stroke-width=".35" stroke-linejoin="round"/>'
            f'<path d="M{x-1.47} {y-3.2}L{x-1.33} {y-5.3}h2.66L{x+1.47} {y-3.2}z M{x-1.7} {y-8}h3.4v-.5h-3.4z M{x-1.15} {y-10.2}h2.3l-1.15 -1.2z" fill="{INK}"/>' + rect(x-.9, y-10.2, 1.8, 1.7, LAMP, f'stroke="{INK}" stroke-width=".3"'))
def on_tower(k, x, y):   # five planks leave less room for it
    return f'<g transform="translate({x} {y}) scale(.85) translate({-x} {-y})">{lighthouse(x, y)}</g>' if k == 5 else lighthouse(x, y)
def lamp(k, x, y): return (x, y-9.3*(.85 if k == 5 else 1))
def pine(x, y, h):
    w = h*.3; return f'<path d="M{x-.35} {y}v{-h*.16}h{-w+.35}l{w*.62} {-h*.3}h{-w*.36}l{w*.74} {-h*.54}l{w*.74} {h*.54}h{-w*.36}l{w*.62} {h*.3}h{-w+.35}v{h*.16}z" fill="{INK}"/>'
def scene(k, edge, reach=None, lamp=None):
    t = TIMES[k]; a = rect(0, 0, W, H, t['sky'][0])
    a += f'<path d="M0 13C20 9 38 15 58 12S86 9 96 12V41H0z" fill="{t["sky"][1]}"/><path d="M0 24C16 20 40 25 60 22S84 21 96 23V41H0z" fill="{t["sky"][2]}"/>'
    if k == 2: a += f'<circle cx="11" cy="8.6" r="3.6" fill="{LAMP}"/>'
    if k == 3: a += f'<circle cx="12" cy="17" r="4.4" fill="#ffd9a0"/>'
    if k == 5: a += ''.join(f'<path d="{d}" fill="{c}" fill-opacity="{o}"/>' for d, c, o in (('M0 14C14 2 26 15 44 7S76 1 96 9V13C78 8 62 17 46 16S16 14 0 24z', '#4fd39a', .42), ('M0 9C18 14 28 1 48 5S80 12 96 3V6C80 17 64 9 48 10S18 21 0 14z', '#9ff2c9', .28), ('M0 25C20 17 34 24 52 18S84 14 96 19V22C82 19 68 25 52 24S18 27 0 29z', '#8d86e8', .3)))
    if k >= 4:
        if k == 4: a += '<path d="M12.6 4.6a4 4 0 1 0 3.6 5.9a3.3 3.3 0 0 1 -3.6 -5.9z" fill="#f3efd9"/>'
        a += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff"/>' for x, y, r in ((5, 15, .22), (22, 4, .3), (29, 10, .2), (35, 3.4, .22), (24, 16.5, .2), (62, 2.8, .22), (52, 6, .2), (78, 3, .3), (91, 6, .22)))
    a += f'<path d="M58 {SEA}c4 -2 9 -2.6 14 -1.7s13 -1.6 24 .1V{SEA}z" fill="{t["far"]}"/>'
    if lamp and t['beam']: a += f'<path d="M{lamp[0]} {lamp[1]}L{W} {lamp[1]-11}V{lamp[1]+12}z" fill="url(#beam{k})"/><circle cx="{lamp[0]}" cy="{lamp[1]}" r="2.6" fill="{LAMP}" fill-opacity="{t["beam"]*.6}"/>'
    a += rect(0, SEA, W, H-SEA, t['sea']) + f'<path d="M0 37.4q3 -.9 6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0V41H0z" fill="{t["near"]}"/>'
    beds = [(0, 0), (1.6, .6), (3, -.4), (4.5, .8), (6.4, .2), (8.2, 1.1)]; d = f'M0 {TOP}'; seams = ''
    for (y, o), (b, _) in zip(beds, beds[1:]+[(10, 0)]): d += f'L{edge+o:.2f} {TOP+y:.2f}V{TOP+b:.2f}'; seams += f'M0 {TOP+b:.2f}H{edge+o:.2f}'
    a += f'<path d="{d}H0z" fill="{t["rock"]}"/><path d="{seams}" stroke="{t["seam"]}" stroke-width=".25"/>'
    a += ''.join(f'<path d="M{x} {TOP+y}v{h}" stroke="{t["seam"]}" stroke-width=".22"/>' for x, y, h in ((edge*.3, 1.6, 1.4), (edge*.72, 0, 1.6), (edge*.5, 3, 1.5), (edge*.85, 4.5, 1.9), (edge*.18, 4.5, 1.9), (edge*.62, 6.4, 1.8)))
    a += f'<path d="M0 {TOP}H{edge}" stroke="{INK}" stroke-width=".4"/>'
    if reach:
        a += f'<path d="{"".join(f"M{edge+i*S:.2f} {SEA}v1.4" for i in range(1, 9))}" stroke="#fff" stroke-width=".28"/>'
    return a
def aim(k, edge, reach, y):
    x = edge + reach*S
    return f'<path d="M{x:.2f} {y:.2f}V{SEA+1}" stroke="{TIMES[k]["line"]}" stroke-width=".35" stroke-dasharray="1 .8"/>' + rect(x-5, SEA+1.1, 10, 4.9, '#fff', 'rx=".7"') + text(x, SEA+4.9, 3.9, f'{reach} cm', INK, 700)
def cube(x, y, size, ink=INK, paper='#fff'):   # the family's mark in one ink, as it is printed on the things themselves
    k = size/142
    return (f'<g transform="translate({x} {y}) scale({k}) translate(-9 -9)"><path d="M80 9L142 45V115L80 151L18 115V45z" fill="{paper}"/><path d="M78 145.5L22.6 113.5V50L78 82z M82 82L137.4 50V113.5L82 145.5z M80 78.2L25 46.4L80 14.6L135 46.4z" fill="{ink}" stroke="{ink}" stroke-width="2" stroke-linejoin="round"/>'
            f'<g fill="none" stroke="{paper}" stroke-width=".18" stroke-linecap="round" stroke-linejoin="round"><path d="M.3 .24V.76M.7 .24L.33 .5L.7 .76" transform="matrix(57.16 -33 57.16 33 22.84 47)"/><path d="M.3 .24V.76M.7 .24V.76M.3 .5H.7" transform="matrix(57.16 33 0 66 22.84 47)"/><path d="M.32 .24V.76M.32 .24H.7M.32 .5H.62M.32 .76H.7" transform="matrix(57.16 -33 0 66 80 80)"/></g></g>')
def logo(y, ink=INK, paper='#fff'):   # the cube and the name beside it, ending 5 mm from the card's right edge
    return cube(W-26.2, y, 7.4, ink, paper) + text(W-5, y+5.1, 4.2, 'KHE.ee', ink, 700, 'end')
def front(c):
    i, k, edge, reach = c['number'], len(c['planks']), 22, c['reach']; y = TOP - k*LAYER; x = edge + (reach-.5)*S
    left = [n for n in c['planks'] if n != c['on']]
    a = scene(k, edge, reach, lamp(k, x, y)) + pine(4, TOP, 7.6) + pine(7.7, TOP, 5.4) + aim(k, edge, reach, y)
    if c['on']: a += plank(edge+(reach-c['on'])*S, y, c['on'], LAYER, 2.8)
    a += on_tower(k, x, y); h, gap = 4.8, .8; y0 = 31.4 - len(left)*(h+gap)
    for j, n in enumerate(left): a += plank(54.6, y0+j*(h+gap), n, h, 4)
    return a + text(93.2, 39.4, 2.9, i, '#fff', 600, 'end')
def solved(k, reach, answer, edge=44, light=True):
    y = TOP - len(answer)*LAYER; x = edge + (reach-.5)*S if light else None
    a = scene(k, edge, reach, lamp(k, x, y) if light else None) + pine(4, TOP, 7.6) + pine(7.7, TOP, 5.4)
    if light: a += aim(k, edge, reach, y)
    for j, (n, e) in enumerate(answer): a += plank(edge+(e-n)*S, TOP-(j+1)*LAYER, n, LAYER, 2.8)
    return a + (on_tower(k, x, y) if light else '')
def back(c): return solved(len(c['planks']), c['reach'], c['answer'], 41.5) + text(92.6, 38.9, 5, c['number'], '#fff', 700, 'end')
def cover():   # not a tower of any card
    y = TOP - 4*LAYER; edge = 30; ans = [(9, 1), (8, 2), (7, 3), (6, 4)]
    a = scene(4, edge, None, (edge+3.5*S, y-9.3)).replace('<circle cx="91" cy="6" r="0.22" fill="#fff"/>', '')   # a star the name would touch
    for j, (n, e) in enumerate(ans): a += rect(edge+(e-n)*S, TOP-(j+1)*LAYER, n*S, LAYER, BLUE, 'rx=".45" stroke="#fff" stroke-width=".28"') + rect(edge+(e-n)*S+.3, TOP-(j+1)*LAYER+.25, n*S-.6, LAYER*.16, '#6fa3da', 'rx=".2"')
    return a + lighthouse(edge+3.5*S, y) + text(92, 32, T['size'], T['title'], '#fff', 700, 'end') + logo(3.6, '#fff', '#111b38')
def lines(rows, x, y, size=3.05, lead=3.8, gap=.9):
    a = ''
    for num, ls in rows:
        if num: a += text(x, y, size, num, BLUE, 700, 'start')
        for l in ls: a += text(x+(4.4 if num else 0), y, size, l, INK, 500, 'start'); y += lead
        y += gap
    return a
def rules():
    return rect(0, 0, W, H, '#fff') + text(5, 8, 4.8, T['rules'], INK, 700, 'start') + lines([(str(n), step) for n, step in enumerate(T['steps'], 1)], 5, 13.6) + logo(3)
def example():
    def step(n): return ('<svg x="{x}" y="4.4" width="28.4" height="22.2" viewBox="20 6 45 35">' + solved(2, 2, deck[0]['answer'][:min(n, 2)], 44, n == 3).replace(f'{pine(4, TOP, 7.6)}{pine(7.7, TOP, 5.4)}', '') + '</svg>').format(x=3.2+30.6*(n-1))
    a = rect(0, 0, W, H, '#fff') + ''.join(step(n) for n in (1, 2, 3))
    for j, ls in enumerate(T['example']):
        a += ''.join(text(3.2+30.6*j, 30.7+3.6*n, 2.8, l, INK, 500, 'start') for n, l in enumerate(ls))
    return a
def reading():
    return rect(0, 0, W, H, '#fff') + text(5, 8, 4.8, T['reading'], INK, 700, 'start') + lines([('', part) for part in T['read']], 5, 14.6, 3.3, 4, 1.4)
def svg(face): return f'<svg viewBox="0 0 {W} {H}">{face}</svg>'
def page(lang):
    faces = [cover(), rules(), example(), reading()] + [front(c) for c in deck]
    sheets = ''.join(f'<section class="cards">{"".join(map(svg, faces[a:a+12]))}</section>' for a in range(0, len(faces), 12))
    answers = ''.join(f'<section class="answers">{head}<div>{"".join(svg(back(c)) for c in some)}</div></section>'
                      for head, some in ((f'<h1>{T["title"]}: {T["answers"].lower()}</h1><p>{T["one"]}</p>', deck[:21]), ('', deck[21:])))
    return HTML.replace('LANG', lang).replace('TITLE', f'{T["title"]}, {T["cards"]}').replace('BODY', beams + sheets + answers)
beams = '<svg width="0" height="0" style="position:absolute">' + ''.join(f'<linearGradient id="beam{k}"><stop offset="0" stop-color="{c}" stop-opacity="{o}"/><stop offset="1" stop-color="{c}" stop-opacity="{e}"/></linearGradient>' for k, c, o, e in ((3, '#fff3c4', .95, .12), (4, '#ffdf7e', .95, .1), (5, '#ffdf7e', .95, .1))) + '</svg>'
HTML = (f'''<!doctype html><html lang="LANG"><meta charset="utf-8"><title>TITLE</title><style>
@font-face {{ font-family: Familjen; src: url({FONT.as_uri()}); font-weight: 400 700 }}
@page {{ size: A4; margin: 0 }} * {{ box-sizing: border-box; margin: 0 }} body {{ -webkit-print-color-adjust: exact }}
svg {{ display: block; font-family: Familjen, sans-serif; overflow: hidden }}
section {{ width: 210mm; height: 296mm; break-after: page; overflow: hidden }} section:last-child {{ break-after: auto }}
.cards {{ padding: 15mm 7mm; display: grid; grid-template-columns: 96mm 96mm; grid-auto-rows: 41mm; gap: 4mm; align-content: start }} .cards > svg {{ outline: .15mm solid #b9bec2 }}
.answers {{ padding: 18mm 12mm; font-family: Familjen, sans-serif; color: {INK} }} h1 {{ font-size: 22pt }} p {{ font-size: 12pt; margin: 1mm 0 7mm }} .answers div {{ display: grid; grid-template-columns: repeat(3, 59mm); gap: 4.5mm }}
</style><body>BODY</body></html>''')
# Chrome would print a missing typeface as sans-serif over the published PDFs and still exit 0.
if not FONT.is_file(): sys.exit(f'FAIL: {FONT} is missing, run npm ci first; the published PDFs stay as they were')
for lang, T in WORDS.items():
    with tempfile.TemporaryDirectory() as folder:
        html = pathlib.Path(folder) / 'cards.html'; html.write_text(page(lang), encoding='utf-8')
        out = HERE / 'published' / f'over-the-edge-cards-{lang}.pdf'
        subprocess.run([CHROME, '--headless=new', '--no-pdf-header-footer', f'--user-data-dir={folder}/profile', f'--print-to-pdf={out}', html.as_uri()], check=True, capture_output=True)
        print(out.name, out.stat().st_size)
