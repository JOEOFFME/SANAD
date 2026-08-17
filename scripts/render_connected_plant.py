"""Render a neutral QA preview of the exported SANAD plant GLB."""

from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "frontend/public/models/sanad-connected-plant.glb"
OUTPUT = ROOT / ".artifacts/connected-plant-preview.png"


def point_camera(camera: bpy.types.Object, target: tuple[float, float, float]) -> None:
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat(
        "-Z", "Y"
    ).to_euler()


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(MODEL))

bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 0, -0.28))
ground = bpy.context.object
ground.name = "QA ground"
ground_material = bpy.data.materials.new("QA ground material")
ground_material.diffuse_color = (0.025, 0.042, 0.055, 1)
ground.data.materials.append(ground_material)

bpy.ops.object.camera_add(location=(27, -31, 21))
camera = bpy.context.object
camera.data.lens = 55
point_camera(camera, (-0.5, 0, 3.1))
bpy.context.scene.camera = camera

for location, energy, size, color in (
    ((8, -10, 24), 2300, 8, (0.92, 0.97, 1.0)),
    ((-22, -4, 13), 1500, 7, (0.45, 0.68, 1.0)),
    ((8, 20, 15), 1800, 6, (1.0, 0.72, 0.38)),
):
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.object
    light.data.energy = energy
    light.data.shape = "DISK"
    light.data.size = size
    light.data.color = color
    light.rotation_euler = (
        Vector((-1, 0, 3)) - light.location
    ).to_track_quat("-Z", "Y").to_euler()

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = str(OUTPUT)
scene.render.film_transparent = False
scene.world.color = (0.008, 0.015, 0.022)
scene.view_settings.look = "AgX - Medium High Contrast"

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.render.render(write_still=True)
print(f"Rendered {OUTPUT}")
