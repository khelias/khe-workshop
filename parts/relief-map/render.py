"""Blender: render relief map builds, their own parts each in its palette's colour (map.py sheet
runs it).

  blender -b -P parts/relief-map/render.py -- <job.json>

job.json is {"size": [width, height], "builds": [{"parts": [[stl, slot], ...], "renders":
[[{slot: "#rrggbb"}, png], ...]}, ...]}: each build's parts in each palette, one picture each.
"""
import json
import math
import sys

import bpy
from mathutils import Vector

assert bpy.app.version >= (4, 2, 0), "the sheet needs Blender 4.2 or newer (its STL import and AgX)"
job = json.load(open(sys.argv[sys.argv.index("--") + 1]))
width, height = job["size"]
TABLE = (0.82, 0.80, 0.77)


def linear(hex_colour):
    """A #rrggbb colour as Blender's linear RGBA."""
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c] + [1]


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
camera = bpy.data.cameras.new("camera")
camera.lens = 50
cam = bpy.data.objects.new("camera", camera)
cam.rotation_euler = (math.radians(33), 0, 0)
scene.collection.objects.link(cam)
scene.camera = cam
light = bpy.data.lights.new("sun", "SUN")
light.energy = 4.0
light.angle = math.radians(1.5)
sun = bpy.data.objects.new("sun", light)
sun.rotation_euler = (math.radians(66), 0, math.radians(-135))  # from the north-west, 24 degrees up
scene.collection.objects.link(sun)
world = bpy.data.worlds.new("world")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (*TABLE, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
scene.world = world

bpy.ops.mesh.primitive_plane_add(size=10000, location=(0, 0, -0.01))  # the table, for the shadows
table = bpy.data.materials.new("table")
table.use_nodes = True
table.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = linear("#bdbab4")
bpy.context.object.data.materials.append(table)

scene.render.engine = "CYCLES"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.use_persistent_data = True  # the palettes change only colours
try:
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
except Exception as error:  # no GPU: Cycles renders on the CPU
    print("gpu", error)
scene.render.resolution_x, scene.render.resolution_y = width, height
scene.view_settings.view_transform = "AgX"

for build in job["builds"]:
    for o in [o for o in scene.objects if "slot" in o]:
        bpy.data.objects.remove(o)
    parts = []
    for path, slot in build["parts"]:
        bpy.ops.wm.stl_import(filepath=path)
        o = bpy.context.selected_objects[0]
        o["slot"] = str(slot)
        material = bpy.data.materials.new(o.name)
        material.use_nodes = True
        material.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
        o.data.materials.append(material)
        parts.append(o)
    corners = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
    lo = [min(c[i] for c in corners) for i in (0, 1)]
    hi = [max(c[i] for c in corners) for i in (0, 1)]
    for o in parts:  # the model's middle at the origin
        o.location.x -= (lo[0] + hi[0]) / 2
        o.location.y -= (lo[1] + hi[1]) / 2
    d = 1.15 * max((hi[0] - lo[0]) * height / width, hi[1] - lo[1])  # its near edge is the widest
    cam.location = (0, -d * 0.95, d * 1.45)
    for colours, png in build["renders"]:
        for o in parts:
            bsdf = o.data.materials[0].node_tree.nodes["Principled BSDF"]
            bsdf.inputs["Base Color"].default_value = linear(colours[o["slot"]])
        scene.render.filepath = png
        bpy.ops.render.render(write_still=True)
