"""The public index's shelf as pictures, lit in Blender: every published part in use on a shelf of the red box.

By hand on a machine with Blender 5 and a khe-sites checkout beside this one, whose film/kit.py it uses, never in the
check or CI (ADR-001 point 3):

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 \
    --python scripts/shelf_picture.py -- [--shape wide|narrow] [--time day|night] [--look <file.png>] [--manifest]

Without options it writes all eight pictures and shelf.json into web/shelf/. The manifest names each part's place on the
picture and the hash of every STL drawn, so the check knows when a picture is old. A new part needs its place: a function
below that stands it on its shelf, and a line in SHELVES. `--look` renders one small picture elsewhere to look at.
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_parts import drawn, mesh, np, pla, read, shoot, ws  # noqa: E402
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402
from kit import LAY, Vector, ball, box, bpy, cyl, empty, glow, lamp, lin, look_from, mat, sc, surroundings, tube  # noqa: E402

OUT = ws.ROOT / ws.SHELF_PICTURES
# In units of one place: how deep the box is, how high a board's edge with the names on it and how wide the red frame.
DEEP, BOARD, EDGE = 0.78, 0.17, 0.075
MARGIN = 0.06
WHITE, INK, BLUE, RED = "f4f1e9", "26262a", "0f4fdc", "d3140f"
PIXELS = {"wide": 2144, "narrow": 1060}

ask = argparse.ArgumentParser()
ask.add_argument("--shape", choices=PIXELS)
ask.add_argument("--time", choices=("day", "night"))
ask.add_argument("--look")
ask.add_argument("--manifest", action="store_true", help="write shelf.json alone, after a change that shows on no picture")
asked = ask.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
night = False  # which light the scene is being built for


def birch():
    m = bpy.data.materials.new("birch")
    m.use_nodes = True
    nodes, join = m.node_tree.nodes, m.node_tree.links.new
    body = nodes["Principled BSDF"]
    body.inputs["Roughness"].default_value = 0.5
    body.inputs["Coat Weight"].default_value = 0.08
    where, stretch, grain, ramp, bump = (nodes.new(f"ShaderNode{kind}") for kind in ("NewGeometry", "Mapping", "TexNoise", "ValToRGB", "Bump"))
    stretch.inputs["Scale"].default_value = (0.8, 11, 26)
    for name, value in (("Scale", 1.6), ("Detail", 7), ("Distortion", 0.5)):
        grain.inputs[name].default_value = value
    for stop, at, colour in zip(ramp.color_ramp.elements, (0.32, 0.68), ("bf8d54", "e2bf88")):
        stop.position, stop.color = at, lin(colour)
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.004
    join(where.outputs["Position"], stretch.inputs[0])
    join(stretch.outputs[0], grain.inputs[0])
    join(grain.outputs[0], ramp.inputs[0])
    join(ramp.outputs[0], body.inputs["Base Color"])
    join(grain.outputs[0], bump.inputs["Height"])
    join(bump.outputs[0], body.inputs["Normal"])
    return m


def stand(part, items, parent, scale, on="z"):
    """The part's named STLs together, in the middle of `parent` and standing on their lowest z, or y for one that leans."""
    read_all = [(*read(part, name), material) for name, material in items]
    points = np.vstack([p for p, _, _ in read_all])
    low, high = points.min(0), points.max(0)
    middle = np.array([(low[0] + high[0]) / 2, low[1] if on == "y" else (low[1] + high[1]) / 2, low[2]])
    for p, faces, material in read_all:
        mesh((p - middle) * scale, faces, material, parent)


def leaning(x, y, z, turn=0.0, back=11):
    return empty(None, (x, y, z), (math.radians(90 - back), 0, turn))


# ---------- how each part stands: x is the middle of its place, z its shelf, y from the shelf's front edge inwards
def over_the_edge(x, z, _):
    part = "over-the-edge"
    game = empty(None, (x + 18 * 0.0089, 0.41, z), (0, 0, 0.10))
    game.scale = (0.0089,) * 3
    source = json.loads((ws.PARTS / part / "part.json").read_text(encoding="utf-8"))
    for item in source["assembly"]["items"]:
        name = ws.item_file(source, item).removesuffix(".stl")
        shiny = item["id"] in ("sea", "waterfall")
        colour = {"cliff": "ece7da", "lid": "f4f1e9", "waterfall": "5a9fe6", "sea": "2360c4"}.get(item["id"], item["colour"])
        if item["id"].startswith(("plank", "spare-plank")):
            colour = "2360c4"
        mesh(*read(part, name), pla(colour, 0.3 if shiny else 0.62 if item["id"] == "cliff" else 0.45), game)
    if night:
        cyl(glow("ffd27a", 5), 3.25, 4.9, (55, 0, 74.4 + 44.9), game)


def blind_scale(x, z, _):
    # Turned a little and tipped, as in the middle of a round: two stones in the far player's cup, one in ours.
    part, scale = "blind-scale", 1.62 / 212
    whole = empty(None, (x, 0.40, z), (0, 0, 0.16))
    whole.scale = (scale,) * 3
    blue, ink, white = pla("2360c4", 0.4), pla(INK, 0.4), pla(WHITE)
    for name, material in (("ground", blue), ("bar", blue), ("moon", glow("ffd58a", 0.9) if night else pla("f6e7b4", 0.45))):
        mesh(*read(part, f"assembly-{name}"), material, whole)
    swing = empty(whole, (0, 0, 50), (0, math.radians(-7.2), 0))
    for name in ("bats", "cups"):
        points, faces = read(part, f"assembly-{name}")
        mesh(points - np.array([0, 0, 50]), faces, ink, swing)
    for sign, stones in ((-1, (0, 1)), (1, (0,))):
        for lane in stones:
            stone = empty(swing, (76 * sign, 12 - 24 * lane, -9.6))
            box(white, (21, 21, 18.2), (0, 0, 9.1), stone, bevel=3)
            cyl(ink if sign > 0 else blue, 6, 0.5, (0, 0, 18.2), stone)
    points, faces = read(part, "assembly-moths")
    mesh(points, faces, white, whole)


def windmill(x, z, _):
    # Tipped towards us on a block, or the board would hide all but the first row of what stands on it.
    scale, tip = 0.88 / 245, math.radians(30)
    whole = empty(None, (x, 0.43, z + 122.5 * scale * math.sin(tip)), (tip, 0, 0.12))
    whole.scale = (scale,) * 3
    source = json.loads((ws.PARTS / "windmill/part.json").read_text(encoding="utf-8"))
    for item in source["assembly"]["items"]:
        if item["id"] != "mark":
            mesh(*read("windmill", ws.item_file(source, item).removesuffix(".stl")), pla(item["colour"].lstrip("#"), 0.42), whole)
    box(pla("8a5230", 0.6), (0.5, 0.1, 0.3), (x, 0.6, z + 0.15), None, bevel=0.01)


def estonia_relief(x, z, _):
    on_wall = empty(None, (x, DEEP - 0.012, z + 0.34), (math.pi / 2, 0, 0))
    stand("estonia-relief", [(f"estonia-relief-small-heart-{name}", material) for name, material in (
        ("base", pla(WHITE)), ("sea", pla(BLUE, 0.3)), ("land", pla("242427", 0.5)), ("label", pla(WHITE)))], on_wall, 0.92 / 243.5, "y")


def capsule_tower(x, z, _):
    part, whole = "capsule-tower", empty(None, (x, 0.40, z), (0, 0, 0.3))
    whole.scale = (1.02 / 262,) * 3
    stand(part, [("capsule-tower-base", pla(BLUE))], whole, 1)
    tower = empty(whole, (0, 0, 12))
    mesh(*read(part, "capsule-tower"), pla(BLUE), tower)
    # Capsules of 44 mm in its six rows, where the source's `capsule()` puts them; every third row is short of one.
    for row, colour in enumerate(("6f3b22", "c79a3a", "9aa7b4", "8f2f35", "3f7a56", "3a3632")):
        side = empty(tower, (0, 0, 0), (0, 0, row * math.pi / 3))
        for n in range(5 if row % 3 else 4):
            for radius, thick, out in ((22, 1, 69.6), (17, 0.5, 70.2)):
                cyl(mat(colour, 0.3, 0.78), radius, thick, (0, out, 30.3 + 44 * n), side, LAY, n=72, bevel=0.25)


def estonia_puzzle(x, z, _):
    part, scale, ink = "estonia-puzzle", 0.8 / 122, pla(INK, 0.5)
    stand(part, [("estonia-puzzle-base", pla(WHITE)), ("estonia-puzzle-sea", pla(BLUE, 0.3)), ("assembly-heart-placed", pla(WHITE)),
                 *((f"assembly-piece-{n}", ink) for n in (1, 2, 3, 5, 6, 7, 8))], leaning(x, 0.50, z), scale, "y")
    stand(part, [("assembly-piece-4", ink)], empty(None, (x + 0.2, 0.2, z), (0, 0, 0.5)), scale)


def soma_egg(x, z, _):
    part, scale, shell = "soma-egg", 0.62 / 73, pla("7560c4")
    stand(part, [("soma-egg-base", shell)], empty(None, (x - 0.20, 0.52, z), (0, 0, 0.5)), scale)
    stand(part, [("soma-egg-cap", shell)], empty(None, (x + 0.24, 0.55, z), (0, 0, -0.4)), scale)
    stand(part, [(f"assembly-piece-{name}", pla(colour)) for name, colour in zip("vltzab", (RED, WHITE) * 3)],
          empty(None, (x + 0.10, 0.20, z), (0, 0, 0.62)), scale)
    stand(part, [("assembly-piece-p", pla(RED))], empty(None, (x - 0.24, 0.13, z), (0, 0, -0.5)), scale)


def yarn_bowl(x, z, _):
    bowl = empty(None, (x, 0.40, z), (0, 0, 0.7))
    bowl.scale = (0.80 / 200,) * 3
    mesh(*read("yarn-bowl", "yarn-bowl"), pla(RED, 0.36), bowl)
    wool = mat("e9dcc0", 0.95, spec=0.1, bump=0.8, scale=1.2)
    yarn = empty(bowl, (0, 0, 72))
    ball(wool, 60, (0, 0, 0), yarn)
    dice = random.Random(4)
    for _ in range(15):
        turn = empty(yarn, (0, 0, 0), tuple(dice.uniform(0, 2 * math.pi) for _ in range(3)))
        for i in range(-4, 5):
            bpy.ops.mesh.primitive_torus_add(major_radius=math.sqrt(64 ** 2 - (i * 5.4) ** 2) - dice.uniform(0, 1.5),
                                             minor_radius=2.9, major_segments=72, minor_segments=8)
            strand = bpy.context.object
            strand.parent, strand.location = turn, (0, 0, i * 5.4)
            strand.data.materials.append(wool)
            strand.data.polygons.foreach_set("use_smooth", [True] * len(strand.data.polygons))


def khe_calendar(x, z, _):
    # Solved for 24 December on its stand, whose feet reach a little into the box's back, where the board hides them.
    white = pla(WHITE)
    stand("khe-calendar", [("assembly-up-blue", pla(BLUE, 0.3)), ("assembly-up-white", white), ("khe-calendar-stand-white", white),
                           *((f"assembly-piece-{n}", white) for n in range(1, 10))], empty(None, (x, 0.47, z)), 0.0061)


def poker_chip(x, z, _):
    scale, gold, black = 0.46 / 39, pla("cfa956", 0.3), pla("202023", 0.4)
    dice = random.Random(7)

    def chip(parent):
        for name, material in (("poker-chip-gold-half", gold), ("poker-chip-gold-text", black), ("assembly-black-up", black), ("assembly-black-text-up", gold)):
            points, faces = read("poker-chip", name)
            mesh(points * scale, faces, material, parent)
    chip(empty(leaning(x + 0.13, 0.46, z, -0.12, 14), (0, 19.5 * scale, 0)))
    for n in range(6):
        chip(empty(None, (x - 0.22 + dice.uniform(-0.008, 0.008), 0.30, z + n * 3.35 * scale), (0, 0, dice.uniform(0, 6))))


def relief_egg(x, z, _):
    scale, egg = 0.60 / 51, empty(None, (x, 0.36, z), (0, 0, 0.2))
    egg.location.z += 20.3 * scale
    for name in ("base", "cap"):
        points, faces = read("relief-egg", f"relief-egg-{name}")
        mesh(points * scale, faces, pla("f2ae00", 0.4), egg)


def blocky_ornaments(x, z, room):
    scale, top, string = 0.86 / 168, z + room, mat("c9b48a", 0.8)
    colours = {"red": "d8261f", "white": WHITE, "black": INK, "pink": "f39aa6", "green": "2f9a5b", "yellow": "f0b800"}
    # Each hangs by a string from the shelf above: its middle and half height in the plate's mm, the string and its turn.
    for name, inks, middle, half, drop, turn in (("bunny", "white black pink red", -60, 31.5, 0.20, 0.22),
                                                 ("bauble", "red white", -1.5, 28.5, 0.34, -0.18), ("tree", "green white red yellow", 58.5, 42, 0.14, 0.12)):
        hung = empty(None, (x + middle * scale, 0.34, top - drop - half * scale), (math.pi / 2, 0, turn))
        for ink in inks.split():
            points, faces = read("blocky-ornaments", f"blocky-ornaments-{name}-{ink}")
            mesh((points - np.array([middle, 0, 2.1])) * scale, faces, pla(colours[ink]), hung)
        tube([(x + middle * scale, 0.34, top), (x + middle * scale, 0.34, top - drop - 0.01)], 0.0028, string, None, smooth=False)


def u6lr_schuko_mount(x, z, _):
    # Behind it stands what it holds, a plain white disc of an access point's size with its ring of light.
    point = empty(leaning(x - 0.03, 0.60, z, 0, 9), (0, 0.39, 0.02))
    cyl(mat("f3f4f3", 0.45, coat=0.1), 0.39, 0.045, (0, 0, 0), point, n=120, bevel=0.02)
    cyl(mat("e4e6e6", 0.5), 0.27, 0.004, (0, 0, 0.0235), point, n=120)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.13, minor_radius=0.006, major_segments=90)
    ring = bpy.context.object
    ring.parent, ring.location = point, (0, 0, 0.025)
    ring.data.materials.append(glow("4d9dff", 3))
    stand("u6lr-schuko-mount", [("u6lr-schuko-mount", pla("ee5a0c"))], leaning(x + 0.2, 0.26, z, -0.35, 14), 0.78 / 220 * 1.15, "y")


# Each shape's shelves from the top down: how high a shelf is, and the parts on it with how many places each takes.
GAMES, WALL = [(over_the_edge, 2), (blind_scale, 2)], [(estonia_relief, 1), (capsule_tower, 1)]
PLAY = [(estonia_puzzle, 1), (soma_egg, 1), (yarn_bowl, 1), (khe_calendar, 1)]
REST = [(poker_chip, 1), (relief_egg, 1), (blocky_ornaments, 1), (u6lr_schuko_mount, 1)]
MILLS = [(windmill, 1)]


def wider(parts):
    """Three parts across a shelf of four places."""
    return [(arrange, 4 / 3) for arrange, _ in parts]


SHELVES = {
    "wide": [(1.36, GAMES), (1.28, WALL + PLAY[:2]), (1, wider(PLAY[2:] + REST[:1])), (1, REST[1:] + MILLS)],
    "narrow": [(1.36, GAMES[:1]), (1, GAMES[1:]), (1, [(windmill, 2)]), (1.28, WALL), (1, PLAY[:2]), (1, PLAY[2:]), (1, REST[:2]), (1, REST[2:])],
}


# ---------- the box, its light and the camera
def build(shape):
    """The scene of one shape in the light of `night`; returns the picture's size, how many places wide it is, the places on it and the things' objects."""
    shelves = SHELVES[shape]
    wide, high = sum(places for _, places in shelves[0][1]), sum(height for height, _ in shelves)
    red, inside, wood = mat("a80c1c", 0.4, spec=0.25, coat=0.08), mat("960c1a", 0.45, coat=0.2), birch()
    for side in (-1, 1):
        box(red, (EDGE, DEEP + 0.05, high + 2 * EDGE), (side * (wide + EDGE) / 2, DEEP / 2, high / 2), None, bevel=0.012)
        box(inside, (0.004, DEEP - 0.03, high), (side * (wide / 2 - 0.001), DEEP / 2 + 0.01, high / 2), None, bevel=0)
    for z in (-EDGE / 2, high + EDGE / 2):
        box(red, (wide + 0.001, DEEP + 0.05, EDGE), (0, DEEP / 2, z), None, bevel=0.012)
    box(mat("fff3dc", 0.85), (wide, 0.02, high), (0, DEEP + 0.01, high / 2), None, bevel=0)
    places, things, z = [], [], high
    for height, parts in shelves:
        z -= height
        box(wood, (wide - 0.004, DEEP - 0.02, BOARD), (0, DEEP / 2, z + BOARD / 2), None, bevel=0.008)
        x = -wide / 2
        for arrange, count in parts:
            before = set(bpy.data.objects)
            arrange(x + count / 2, z + BOARD, height - BOARD)
            stood = [thing for thing in bpy.data.objects if thing not in before]
            things += stood
            places.append((arrange.__name__.replace("_", "-"), x, z, count, height, stood))
            x += count
        # A strip of light under the board above, faint by day
        strip = lamp("AREA", None, (0, 0.03 if night else 0.05, z + height - 0.012), (9.0 if night else 3.6) * wide / 4,
                     (1, 0.74, 0.46) if night else (1, 0.88, 0.72), 0.1, at=(0, 0.36 if night else 0.5, z))
        strip.data.shape, strip.data.size, strip.data.size_y = "RECTANGLE", wide * 0.94, 0.03 if night else 0.05
        if night:
            box(glow("ffcf96", 6), (wide * 0.94, 0.012, 0.006), (0, 0.03, z + height - 0.004), None, bevel=0)
    middle = high / 2
    if night:
        surroundings("2a3444", 0.5)
        lamp("AREA", None, (-4, -6, middle + 3), 105, (0.8, 0.84, 1), 3.5, at=(0, 0, middle))
    else:
        surroundings("eef1f4", 0.55)
        lamp("AREA", None, (-3.6, -5.2, middle + 3.6), 400 if shape == "wide" else 430, (1, 0.955, 0.89), 2.4, at=(0.2, 0.3, middle - 0.2))
        lamp("AREA", None, (5, -6, middle + 0.5), 60, (0.9, 0.95, 1), 4, at=(0, 0.3, middle))
        lamp("AREA", None, (-2.5, -6, middle - 2.2), 110, (1, 0.95, 0.88), 3.5, at=(0, 0.3, middle - 1))
    across, up = wide + 2 * (EDGE + MARGIN), high + 2 * (EDGE + MARGIN)
    look_from((0, -10.5 if shape == "wide" else -18, middle + 0.35), (0, 0, middle), across)
    pixels = (PIXELS[shape], round(PIXELS[shape] * up / across))
    sc.render.resolution_x, sc.render.resolution_y = pixels

    def spot(x, z):
        at = world_to_camera_view(sc, sc.camera, Vector((x, 0, z)))
        return at.x, 1 - at.y

    def on_picture():
        for part, x, z, count, height, stood in places:
            (left, top), (right, bottom), (_, edge) = spot(x, z + height), spot(x + count, z), spot(x, z + BOARD)
            corners = [world_to_camera_view(sc, sc.camera, thing.matrix_world @ point.co)
                       for thing in stood if thing.type == "MESH" for point in list(thing.data.vertices)[::len(thing.data.vertices) // 3000 + 1]]
            rights, downs = [corner.x for corner in corners], [1 - corner.y for corner in corners]
            # In percent of the picture: the whole place, which is pressed, how much of it the name has, and the thing itself
            yield {"id": part, "box": percent(left, top, right - left, bottom - top), "name": percent((bottom - edge) / (bottom - top))[0],
                   "thing": percent(min(rights), min(downs), max(rights) - min(rights), max(downs) - min(downs))}
    return pixels, across, on_picture, things


def percent(*values):
    return [round(100 * value, 2) for value in values]


def main():
    global night
    manifest = {"shapes": {}, "stl": {}}
    for shape in [asked.shape] if asked.shape else PIXELS:
        for time in [asked.time] if asked.time else ("day", "night"):
            night = time == "night"
            exposure = 0.35 if night else -0.1
            for thing in list(bpy.data.objects):
                bpy.data.objects.remove(thing)
            pixels, across, on_picture, things = build(shape)
            bpy.context.view_layer.update()
            if asked.look:
                shoot(Path(asked.look).resolve(), 40, (pixels[0] // 2, pixels[1] // 2), exposure)
                return
            manifest["shapes"][shape] = {"size": pixels, "across": round(across, 3), "places": list(on_picture())}
            if asked.manifest:
                break
            shoot(OUT / f"{shape}-{time}.webp", 80, pixels, exposure)
            for thing in things:
                thing.hide_render = True
            shoot(OUT / f"{shape}-{time}-empty.webp", 80, pixels, exposure)
    if not (asked.shape or asked.time):
        manifest["stl"] = {part: dict(sorted(files.items())) for part, files in sorted(drawn.items())}
        (OUT / "shelf.json").write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8")


main()
