"""What the scripts that draw our parts in Blender share: khe-sites' film/kit.py, and a part's published STLs as meshes.

Imported by shelf_picture.py and game_picture.py inside Blender, by hand only (ADR-001 point 3). The khe-sites checkout is
the one beside this repo, or KHE_SITES.
"""
import math
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import workshop as ws  # noqa: E402

sys.path.insert(0, str(Path(os.environ.get("KHE_SITES", ws.ROOT.parent / "khe-sites")) / "film"))
import numpy as np  # noqa: E402
from kit import bpy, cycles, link, mat, sc  # noqa: E402

drawn: dict[str, dict[str, str]] = {}  # each part's STLs and their hashes, for the pictures' manifest


def pla(colour, rough=0.45):
    return mat(colour, rough, spec=0.3, coat=0.05)


def read(part, name):
    """A published STL's points and faces, noted in `drawn`."""
    path = ws.PARTS / part / "published" / f"{name}.stl"
    data = path.read_bytes()
    drawn.setdefault(part, {})[path.name] = ws.sha256(path)
    count = int.from_bytes(data[80:84], "little")
    corners = np.frombuffer(data, np.dtype([("n", "<3f4"), ("v", "<9f4"), ("a", "<u2")]), count, 84)["v"].reshape(-1, 3).astype(float)
    points, index = np.unique(corners.round(3), axis=0, return_inverse=True)
    return points, [face for face in index.reshape(-1, 3).tolist() if len(set(face)) == 3]


def mesh(points, faces, material, parent):
    shape = bpy.data.meshes.new("part")
    shape.from_pydata(points.tolist(), [], faces)
    shape.update()
    shape.materials.append(material)
    shape.polygons.foreach_set("use_smooth", [True] * len(shape.polygons))
    shape.set_sharp_from_angle(angle=math.radians(32))
    return link(bpy.data.objects.new("part", shape), parent)


def shoot(target, samples, pixels, exposure):
    """Renders the scene on a clear ground into a WebP or PNG file."""
    cycles(samples, *pixels)
    # The family's scenes use AgX, which pales a strong colour; here a colour is a filament's.
    sc.view_settings.view_transform, sc.view_settings.look = "Khronos PBR Neutral", "None"
    sc.view_settings.exposure = exposure
    sc.render.film_transparent = True
    if target.suffix == ".webp":
        sc.render.image_settings.file_format, sc.render.image_settings.quality = "WEBP", 84
    else:
        sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = str(target)
    bpy.ops.render.render(write_still=True)
    print("wrote", target, target.stat().st_size)
