"""Over the Edge's page plays with pictures of the printed pieces: this draws them in Blender from the published STLs.

By hand on a machine with Blender 5 and a khe-sites checkout beside this one, never in the check or CI (ADR-001 point 3):

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 \
    --python scripts/game_picture.py -- [--light day|evening|night] [--look]

It writes into web/game/, for each light, <light>.webp, the cliff on its sea, and <light>-pieces.webp, the seven planks and
the lighthouse on one sheet, and pieces.json: where each is in cm, and the hashes of the STLs drawn, so that the check knows
when a picture is old. One cm is as long everywhere, since the camera has no perspective, so the page can move a plank by the
cm. `--look` draws them small and fast.
"""
import argparse
import json
import math
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_parts import drawn, mesh, np, pla, read, shoot, ws  # noqa: E402
from kit import Vector, bpy, empty, lamp, link, mat, sc, surroundings  # noqa: E402

PART, OUT = "over-the-edge", ws.ROOT / ws.GAME_PICTURES
WHITE, INK, BLUE, ROCK, FALL = "f4f1e9", "26262a", "2360c4", "ece7da", "5a9fe6"
TILT = math.radians(17)  # how far the camera looks down
# In cm on the picture: left, bottom, width and height. A piece's zero is the middle of its foot's left end, a lighthouse's its middle.
SCENE = (-16.6, -2.2, 27.4, 9.4)  # to the left as far as the page shows, for the evening's long shadow
LOW, HIGH, BESIDE = -0.45, 1.75, -0.2
PLANK, GROUND = 0.8, 4.24  # how high a plank is and the cliff's top, `plank_h` and `top_z` in the source
LIGHTHOUSE = (-0.8, LOW, 1.6, 4 * HIGH - 0.2)
PIXELS = 80  # to a cm
# The sun's direction, colour and strength, the sky's colour and strength, and the picture's exposure.
LIGHTS = {
    "day": ((-3.5, -5, 6.5), (1, 0.955, 0.89), 3.0, "eaf2f8", 0.6, -0.15),
    "evening": ((7, -4.5, 3.2), (1, 0.7, 0.48), 4.2, "cdb4cc", 0.8, 0),
    "night": ((-4, -5, 6), (0.7, 0.8, 1), 1.7, "5a70a8", 0.6, 0.25),
}

ask = argparse.ArgumentParser()
ask.add_argument("--light", choices=LIGHTS)
ask.add_argument("--look", action="store_true")
asked = ask.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def frame(left, bottom, width, height):
    """Points the camera at this much of the picture's plane; returns width by height."""
    right, up, ahead = Vector((1, 0, 0)), Vector((0, math.sin(TILT), math.cos(TILT))), Vector((0, math.cos(TILT), -math.sin(TILT)))
    eye = bpy.data.cameras.new("eye")
    eye.type, eye.sensor_fit, eye.ortho_scale, eye.clip_end = "ORTHO", "HORIZONTAL", width, 200
    sc.camera = link(bpy.data.objects.new("eye", eye), None, right * (left + width / 2) + up * (bottom + height / 2) - ahead * 60, (math.pi / 2 - TILT, 0, 0))
    return width, height


def parted(name):
    """An STL of several pieces, each as its points and faces."""
    points, faces = read(PART, name)
    group = np.arange(len(points))
    faces = np.array(faces)
    while True:
        least = group[faces].min(1)
        before = group.copy()
        np.minimum.at(group, faces.ravel(), np.repeat(least, 3))
        group = group[group]
        if (group == before).all():
            break
    for one in np.unique(group):
        kept = np.flatnonzero(group == one)
        place = np.full(len(points), -1)
        place[kept] = np.arange(len(kept))
        yield points[kept], place[faces[group[faces[:, 0]] == one]].tolist()


def planks():
    """Each plank's blue body and white numbers with its zero at the middle of its left end's foot, by its length in cm."""
    # 6 and 3 lie end to end in the box, 9 cm of them, and their ends meet in the same points.
    spares = []
    for points, faces in parted("assembly-spare-planks"):
        low, high = points[:, 0].min(), points[:, 0].max()
        cut = low + 60 if high - low > 80 else None
        for side in (True, False) if cut else (None,):
            # A face in the cut itself belongs to the side it closes: its outside looks the other way.
            corners = points[np.array(faces)]
            looks = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])[:, 0] > 0
            middle = corners[:, :, 0].mean(1)
            mine = np.full(len(faces), True) if side is None else np.where(np.abs(middle - cut) < 0.001, looks == side, (middle < cut) == side)
            kept, index = np.unique(np.array(faces)[mine], return_inverse=True)
            spares.append((points[kept], index.reshape(-1, 3).tolist()))
    bodies = [*spares, *(read(PART, f"assembly-plank-{k}") for k in (4, 7, 8, 9))]
    digits = [*parted("assembly-spare-numbers"), *(piece for k in (4, 7, 8, 9) for piece in parted(f"assembly-number-{k}"))]
    found = {}
    for points, faces in bodies:
        low, high = points.min(0), points.max(0)
        foot = np.array([low[0], (low[1] + high[1]) / 2, low[2]])
        inside = [piece for piece in digits if ((piece[0].mean(0) > low - 0.5) & (piece[0].mean(0) < high + 0.5)).all()]
        found[round((high[0] - low[0]) / 10)] = [((p - foot) / 10, f, colour) for p, f, colour in ((points, faces, BLUE), *((*piece, WHITE) for piece in inside))]
    assert sorted(found) == list(range(3, 10)), sorted(found)
    return found


def lighthouse():
    parts = [(*read(PART, "assembly-lighthouse"), WHITE), (*read(PART, "assembly-lighthouse-black"), INK)]
    foot = np.array([55, 0, parts[0][0][:, 2].min()])
    return [((points - foot) / 10, faces, colour) for points, faces, colour in parts]


def light(name):
    where, colour, strength, sky, much, exposure = LIGHTS[name]
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    lamp("SUN", None, where, strength, colour, at=(0, 0, 0)).data.angle = math.radians(6)
    surroundings(sky, much)
    return exposure


def main():
    scale = PIXELS * (0.4 if asked.look else 1)
    samples = 24 if asked.look else 96
    pieces = {**{str(k): made for k, made in planks().items()}, "lighthouse": lighthouse()}
    # Where each piece is on its sheet, in cm: two planks to a row of 12.8, the lighthouse beside them.
    sheet = {"lighthouse": [12.8, 0, *LIGHTHOUSE[2:]]}
    for row, (long, short) in enumerate(((9, 3), (8, 4), (7, 5), (6, None))):
        sheet[str(long)] = [0, round(row * HIGH, 3), long + 0.4, HIGH]
        if short:
            sheet[str(short)] = [long + 0.4, round(row * HIGH, 3), short + 0.4, HIGH]
    across, down = 12.8 + LIGHTHOUSE[2], 4 * HIGH
    for name in [asked.light] if asked.light else LIGHTS:
        exposure = light(name)
        everything = empty()
        everything.scale = (0.1,) * 3
        for stl, colour, rough in (("over-the-edge-sea-blue", BLUE, 0.3), ("over-the-edge-sea-white", WHITE, 0.45), ("assembly-cliff", ROCK, 0.62),
                                   ("assembly-waterfall", FALL, 0.3), ("assembly-lid", WHITE, 0.5), ("assembly-lid-cube", INK, 0.5), ("assembly-pines", INK, 0.5)):
            mesh(*read(PART, stl), pla(colour, rough), everything)
        bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, -0.01))
        ground = bpy.context.object
        ground.data.materials.append(mat("ffffff", 0.9))
        ground.is_shadow_catcher = True
        shoot(OUT / f"{name}.webp", samples, [round(side * scale) for side in frame(*SCENE)], exposure)

        exposure = light(name)
        whole = np.zeros((round(down * scale), round(across * scale), 4), np.float32)
        for piece, meshes in pieces.items():
            root = empty()
            for points, faces, colour in meshes:
                mesh(points, faces, pla(colour), root)
            left, top, width, height = sheet[piece]
            pixels = [round(width * scale), round(height * scale)]
            frame(*(LIGHTHOUSE if piece == "lighthouse" else (BESIDE, LOW, width, height)))
            with tempfile.TemporaryDirectory() as folder:
                shoot(Path(folder) / "piece.png", samples, pixels, exposure)
                picture = bpy.data.images.load(str(Path(folder) / "piece.png"))
                values = np.array(picture.pixels[:], np.float32).reshape(pixels[1], pixels[0], 4)[::-1]
                bpy.data.images.remove(picture)
            x, y = round(left * scale), round(top * scale)
            whole[y:y + pixels[1], x:x + pixels[0]] = values
            for thing in [*root.children, root]:
                bpy.data.objects.remove(thing)
        picture = bpy.data.images.new("sheet", whole.shape[1], whole.shape[0], alpha=True)
        picture.pixels = whole[::-1].ravel().tolist()
        picture.filepath_raw, picture.file_format = str(OUT / f"{name}-pieces.webp"), "WEBP"
        picture.save(quality=84)
    if not asked.light:
        (OUT / "pieces.json").write_text(json.dumps({
            "rise": round(math.cos(TILT), 4), "plank": PLANK, "ground": GROUND, "scene": SCENE, "sheet": [round(across, 2), round(down, 2)], "at": sheet,
            "piece": [BESIDE, LOW], "lighthouse": LIGHTHOUSE[:2], "stl": {PART: dict(sorted(drawn[PART].items()))},
        }, indent=1) + "\n", encoding="utf-8")


main()
