"""Generate the connected SANAD crushing line as a production GLB asset.

Run from the repository root:
    blender --background --python scripts/generate_connected_plant.py
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend/public/models/sanad-connected-plant.glb"


def reset_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for datablock in list(datablocks):
            if datablock.users == 0:
                datablocks.remove(datablock)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1


def material(
    name: str,
    color: tuple[float, float, float, float],
    *,
    metallic: float,
    roughness: float,
) -> bpy.types.Material:
    current = bpy.data.materials.get(name)
    if current:
        return current
    current = bpy.data.materials.new(name)
    current.diffuse_color = color
    current.use_nodes = True
    principled = current.node_tree.nodes.get("Principled BSDF")
    principled.inputs["Base Color"].default_value = color
    principled.inputs["Metallic"].default_value = metallic
    principled.inputs["Roughness"].default_value = roughness
    return current


PAINT_BLUE = material(
    "SANAD industrial blue", (0.035, 0.18, 0.34, 1), metallic=0.62, roughness=0.28
)
PAINT_LIGHT = material(
    "Maintenance blue", (0.12, 0.34, 0.55, 1), metallic=0.5, roughness=0.3
)
STEEL = material(
    "Galvanized steel", (0.44, 0.53, 0.58, 1), metallic=0.82, roughness=0.25
)
STEEL_DARK = material(
    "Structural steel", (0.08, 0.13, 0.17, 1), metallic=0.78, roughness=0.3
)
STAINLESS = material(
    "Polished steel", (0.72, 0.78, 0.8, 1), metallic=0.92, roughness=0.18
)
RUBBER = material(
    "Conveyor rubber", (0.012, 0.015, 0.018, 1), metallic=0.04, roughness=0.76
)
SAFETY = material(
    "Safety amber", (0.95, 0.48, 0.025, 1), metallic=0.24, roughness=0.34
)
CONCRETE = material(
    "Industrial concrete", (0.23, 0.28, 0.3, 1), metallic=0.02, roughness=0.92
)
GRATING = material(
    "Walkway grating", (0.25, 0.31, 0.34, 1), metallic=0.86, roughness=0.31
)
GUARD = material(
    "Drive guards", (0.84, 0.87, 0.86, 1), metallic=0.55, roughness=0.36
)
ORE_DARK = material(
    "Ore dark", (0.18, 0.17, 0.15, 1), metallic=0.04, roughness=0.95
)
ORE_LIGHT = material(
    "Ore light", (0.34, 0.3, 0.24, 1), metallic=0.03, roughness=0.96
)
SENSOR = material(
    "Sensor housing", (0.8, 0.84, 0.85, 1), metallic=0.65, roughness=0.25
)


def asset_root(code: str) -> bpy.types.Object:
    root = bpy.data.objects.new(f"ASSET__{code}", None)
    bpy.context.collection.objects.link(root)
    return root


def assign(
    obj: bpy.types.Object,
    parent: bpy.types.Object,
    part: str,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    obj.name = f"{parent.name}__{part}"
    obj.parent = parent
    obj.data.materials.append(mat)
    return obj


def bevel(obj: bpy.types.Object, width: float, segments: int = 3) -> None:
    if width <= 0:
        return
    modifier = obj.modifiers.new("Machined edge", "BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"


def box(
    parent: bpy.types.Object,
    part: str,
    location: tuple[float, float, float],
    dimensions: tuple[float, float, float],
    mat: bpy.types.Material,
    *,
    rotation: tuple[float, float, float] = (0, 0, 0),
    edge: float = 0.035,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(location=location, rotation=rotation)
    obj = bpy.context.object
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, parent, part, mat)
    bevel(obj, min(edge, min(dimensions) * 0.22))
    return obj


def cylinder(
    parent: bpy.types.Object,
    part: str,
    location: tuple[float, float, float],
    radius: float,
    depth: float,
    mat: bpy.types.Material,
    *,
    rotation: tuple[float, float, float] = (0, 0, 0),
    vertices: int = 48,
    edge: float = 0.02,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = assign(bpy.context.object, parent, part, mat)
    bevel(obj, edge, 2)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def sphere(
    parent: bpy.types.Object,
    part: str,
    location: tuple[float, float, float],
    radius: float,
    mat: bpy.types.Material,
    *,
    scale: tuple[float, float, float] = (1, 1, 1),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=2, radius=radius, location=location
    )
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, parent, part, mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def torus(
    parent: bpy.types.Object,
    part: str,
    location: tuple[float, float, float],
    major: float,
    minor: float,
    mat: bpy.types.Material,
    *,
    rotation: tuple[float, float, float] = (0, 0, 0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major,
        minor_radius=minor,
        major_segments=48,
        minor_segments=12,
        location=location,
        rotation=rotation,
    )
    obj = assign(bpy.context.object, parent, part, mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def pipe_between(
    parent: bpy.types.Object,
    part: str,
    start: Vector,
    end: Vector,
    radius: float,
    mat: bpy.types.Material,
    *,
    vertices: int = 20,
) -> bpy.types.Object:
    direction = end - start
    midpoint = (start + end) * 0.5
    obj = cylinder(
        parent,
        part,
        tuple(midpoint),
        radius,
        direction.length,
        mat,
        vertices=vertices,
        edge=min(radius * 0.3, 0.015),
    )
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    return obj


def beam_between(
    parent: bpy.types.Object,
    part: str,
    start: Vector,
    end: Vector,
    width: float,
    height: float,
    mat: bpy.types.Material,
    *,
    edge: float = 0.025,
) -> bpy.types.Object:
    direction = end - start
    midpoint = (start + end) * 0.5
    obj = box(
        parent,
        part,
        tuple(midpoint),
        (direction.length, width, height),
        mat,
        edge=edge,
    )
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("X", "Z")
    return obj


def frustum(
    parent: bpy.types.Object,
    part: str,
    bottom_center: tuple[float, float, float],
    bottom_size: tuple[float, float],
    top_center: tuple[float, float, float],
    top_size: tuple[float, float],
    mat: bpy.types.Material,
    *,
    thickness: float = 0.08,
) -> bpy.types.Object:
    bx, by, bz = bottom_center
    tx, ty, tz = top_center
    bw, bd = bottom_size
    tw, td = top_size
    vertices = [
        (bx - bw / 2, by - bd / 2, bz),
        (bx + bw / 2, by - bd / 2, bz),
        (bx + bw / 2, by + bd / 2, bz),
        (bx - bw / 2, by + bd / 2, bz),
        (tx - tw / 2, ty - td / 2, tz),
        (tx + tw / 2, ty - td / 2, tz),
        (tx + tw / 2, ty + td / 2, tz),
        (tx - tw / 2, ty + td / 2, tz),
    ]
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new(f"{parent.name}__{part}_mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(f"{parent.name}__{part}", mesh)
    bpy.context.collection.objects.link(obj)
    assign(obj, parent, part, mat)
    solidify = obj.modifiers.new("Plate thickness", "SOLIDIFY")
    solidify.thickness = thickness
    bevel(obj, 0.025, 2)
    return obj


def base_slab(
    parent: bpy.types.Object,
    center: tuple[float, float],
    size: tuple[float, float],
) -> None:
    x, y = center
    box(parent, "FOUNDATION", (x, y, 0.14), (size[0], size[1], 0.28), CONCRETE, edge=0.08)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cylinder(
                parent,
                "ANCHOR",
                (x + sx * (size[0] / 2 - 0.22), y + sy * (size[1] / 2 - 0.22), 0.32),
                0.055,
                0.09,
                SAFETY,
                vertices=16,
            )


def railing_segment(
    parent: bpy.types.Object,
    start: Vector,
    end: Vector,
    *,
    base_z: float,
    index: int,
) -> None:
    length = (end - start).length
    posts = max(2, math.ceil(length / 1.25) + 1)
    for post in range(posts):
        point = start.lerp(end, post / (posts - 1))
        pipe_between(
            parent,
            f"RAIL_POST_{index}_{post}",
            Vector((point.x, point.y, base_z)),
            Vector((point.x, point.y, base_z + 1.05)),
            0.035,
            SAFETY,
            vertices=12,
        )
    for offset, label in ((0.58, "MID"), (1.05, "TOP")):
        pipe_between(
            parent,
            f"RAIL_{label}_{index}",
            Vector((start.x, start.y, base_z + offset)),
            Vector((end.x, end.y, base_z + offset)),
            0.035,
            SAFETY,
            vertices=12,
        )


def platform(
    parent: bpy.types.Object,
    center: tuple[float, float, float],
    size: tuple[float, float],
    *,
    rails: tuple[str, ...] = ("front", "back", "left", "right"),
    prefix: str = "PLATFORM",
) -> None:
    x, y, z = center
    box(parent, prefix, (x, y, z), (size[0], size[1], 0.13), GRATING, edge=0.02)
    inset = 0.08
    segments = {
        "front": (
            Vector((x - size[0] / 2 + inset, y - size[1] / 2, 0)),
            Vector((x + size[0] / 2 - inset, y - size[1] / 2, 0)),
        ),
        "back": (
            Vector((x - size[0] / 2 + inset, y + size[1] / 2, 0)),
            Vector((x + size[0] / 2 - inset, y + size[1] / 2, 0)),
        ),
        "left": (
            Vector((x - size[0] / 2, y - size[1] / 2 + inset, 0)),
            Vector((x - size[0] / 2, y + size[1] / 2 - inset, 0)),
        ),
        "right": (
            Vector((x + size[0] / 2, y - size[1] / 2 + inset, 0)),
            Vector((x + size[0] / 2, y + size[1] / 2 - inset, 0)),
        ),
    }
    for index, side in enumerate(rails):
        railing_segment(parent, *segments[side], base_z=z + 0.08, index=index)


def ladder(
    parent: bpy.types.Object,
    location: tuple[float, float, float],
    height: float,
    *,
    facing: str,
) -> None:
    x, y, z = location
    lateral = Vector((0.42, 0, 0)) if facing == "y" else Vector((0, 0.42, 0))
    center = Vector((x, y, z))
    for side in (-1, 1):
        offset = lateral * side
        pipe_between(
            parent,
            f"LADDER_SIDE_{side}",
            center + offset,
            center + offset + Vector((0, 0, height)),
            0.035,
            SAFETY,
            vertices=12,
        )
    for rung in range(math.floor(height / 0.32) + 1):
        point = center + Vector((0, 0, rung * 0.32))
        pipe_between(
            parent,
            f"LADDER_RUNG_{rung}",
            point - lateral,
            point + lateral,
            0.027,
            SAFETY,
            vertices=10,
        )


def support_trestle(
    parent: bpy.types.Object,
    point: Vector,
    width: float,
    index: int,
) -> None:
    top_z = point.z - 0.5
    if top_z < 0.8:
        return
    for side in (-1, 1):
        x = point.x
        y = point.y + side * width * 0.42
        pipe_between(
            parent,
            f"TRESTLE_COLUMN_{index}_{side}",
            Vector((x, y, 0.28)),
            Vector((x, y, top_z)),
            0.085,
            STEEL,
            vertices=16,
        )
    pipe_between(
        parent,
        f"TRESTLE_CROSS_{index}",
        Vector((point.x, point.y - width * 0.47, top_z)),
        Vector((point.x, point.y + width * 0.47, top_z)),
        0.075,
        STEEL,
        vertices=16,
    )
    pipe_between(
        parent,
        f"TRESTLE_BRACE_A_{index}",
        Vector((point.x, point.y - width * 0.42, 0.35)),
        Vector((point.x, point.y + width * 0.42, top_z)),
        0.045,
        STEEL,
        vertices=12,
    )
    pipe_between(
        parent,
        f"TRESTLE_BRACE_B_{index}",
        Vector((point.x, point.y + width * 0.42, 0.35)),
        Vector((point.x, point.y - width * 0.42, top_z)),
        0.045,
        STEEL,
        vertices=12,
    )


def motor(
    parent: bpy.types.Object,
    center: Vector,
    *,
    axis: str,
    scale: float,
    prefix: str,
) -> None:
    rotation = (math.pi / 2, 0, 0) if axis == "y" else (0, math.pi / 2, 0)
    cylinder(
        parent,
        f"{prefix}_MOTOR",
        tuple(center),
        0.34 * scale,
        0.95 * scale,
        PAINT_LIGHT,
        rotation=rotation,
        vertices=48,
        edge=0.03,
    )
    for index, offset in enumerate((-0.31, -0.15, 0, 0.15, 0.31)):
        torus(
            parent,
            f"{prefix}_MOTOR_FIN_{index}",
            tuple(center + Vector((0, offset if axis == "y" else 0, offset if axis != "y" else 0))),
            0.35 * scale,
            0.028 * scale,
            STEEL,
            rotation=rotation,
        )
    box(
        parent,
        f"{prefix}_TERMINAL",
        tuple(center + Vector((0, 0, 0.38 * scale))),
        (0.36 * scale, 0.32 * scale, 0.25 * scale),
        GUARD,
        edge=0.045,
    )


def sensor_pod(
    parent: bpy.types.Object,
    center: tuple[float, float, float],
    prefix: str,
) -> None:
    box(parent, f"{prefix}_SENSOR", center, (0.28, 0.2, 0.42), SENSOR, edge=0.045)
    cylinder(
        parent,
        f"{prefix}_SENSOR_LENS",
        (center[0], center[1] - 0.115, center[2] + 0.06),
        0.055,
        0.035,
        PAINT_LIGHT,
        rotation=(math.pi / 2, 0, 0),
        vertices=20,
    )


def conveyor(
    parent: bpy.types.Object,
    start: tuple[float, float, float],
    end: tuple[float, float, float],
    width: float,
    *,
    prefix: str,
    supports: int,
    walkway_side: int = 1,
) -> None:
    a = Vector(start)
    b = Vector(end)
    direction = b - a
    length = direction.length
    lateral = Vector((0, 1, 0))
    deck_a = a + Vector((0, 0, -0.12))
    deck_b = b + Vector((0, 0, -0.12))

    beam_between(parent, f"{prefix}_BELT_TOP", a, b, width, 0.13, RUBBER, edge=0.055)
    beam_between(
        parent,
        f"{prefix}_BELT_RETURN",
        a + Vector((0, 0, -0.58)),
        b + Vector((0, 0, -0.58)),
        width * 0.82,
        0.09,
        RUBBER,
        edge=0.04,
    )
    for side in (-1, 1):
        offset = lateral * side * (width / 2 + 0.12)
        beam_between(
            parent,
            f"{prefix}_STRINGER_TOP_{side}",
            deck_a + offset,
            deck_b + offset,
            0.14,
            0.22,
            PAINT_BLUE,
        )
        beam_between(
            parent,
            f"{prefix}_STRINGER_BOTTOM_{side}",
            deck_a + offset + Vector((0, 0, -0.55)),
            deck_b + offset + Vector((0, 0, -0.55)),
            0.12,
            0.16,
            STEEL_DARK,
        )

    roller_count = max(6, math.ceil(length / 0.72))
    for index in range(roller_count + 1):
        point = a.lerp(b, index / roller_count) + Vector((0, 0, 0.03))
        pipe_between(
            parent,
            f"{prefix}_ROLLER_{index}",
            point - lateral * width * 0.55,
            point + lateral * width * 0.55,
            0.065,
            STEEL,
            vertices=16,
        )

    pulley_rotation = (math.pi / 2, 0, 0)
    for label, point in (("TAIL", a), ("HEAD", b)):
        cylinder(
            parent,
            f"{prefix}_{label}_PULLEY",
            tuple(point),
            0.25,
            width * 1.16,
            STEEL_DARK,
            rotation=pulley_rotation,
            vertices=40,
            edge=0.025,
        )
        cylinder(
            parent,
            f"{prefix}_{label}_SHAFT",
            tuple(point),
            0.06,
            width * 1.45,
            STAINLESS,
            rotation=pulley_rotation,
            vertices=24,
        )

    segment_count = max(4, math.ceil(length / 1.35))
    for side in (-1, 1):
        offset = lateral * side * (width / 2 + 0.12)
        for index in range(segment_count):
            p0 = deck_a.lerp(deck_b, index / segment_count) + offset
            p1 = deck_a.lerp(deck_b, (index + 1) / segment_count) + offset
            low0 = p0 + Vector((0, 0, -0.55))
            low1 = p1 + Vector((0, 0, -0.55))
            pipe_between(
                parent,
                f"{prefix}_TRUSS_A_{side}_{index}",
                p0 if index % 2 == 0 else low0,
                low1 if index % 2 == 0 else p1,
                0.045,
                STEEL,
                vertices=12,
            )

    for index in range(1, supports + 1):
        support_trestle(parent, a.lerp(b, index / (supports + 1)), width + 0.5, index)

    walk_offset = lateral * walkway_side * (width / 2 + 0.48)
    walk_a = a + walk_offset + Vector((0, 0, -0.08))
    walk_b = b + walk_offset + Vector((0, 0, -0.08))
    beam_between(parent, f"{prefix}_WALKWAY", walk_a, walk_b, 0.58, 0.1, GRATING, edge=0.015)
    outer = lateral * walkway_side * 0.32
    railing_segment(
        parent,
        walk_a + outer,
        walk_b + outer,
        base_z=(walk_a.z + walk_b.z) / 2,
        index=80 + supports,
    )
    motor(
        parent,
        b + lateral * (width / 2 + 0.65),
        axis="y",
        scale=0.9,
        prefix=prefix,
    )
    sensor_pod(
        parent,
        tuple(a.lerp(b, 0.56) - lateral * (width / 2 + 0.18) + Vector((0, 0, 0.52))),
        prefix,
    )


def enclosed_chute(
    parent: bpy.types.Object,
    start: tuple[float, float, float],
    end: tuple[float, float, float],
    width: float,
    *,
    prefix: str,
) -> None:
    a = Vector(start)
    b = Vector(end)
    beam_between(parent, f"{prefix}_DUCT", a, b, width, width * 0.72, STEEL_DARK, edge=0.08)
    direction = (b - a).normalized()
    for index, point in enumerate((a, b)):
        flange_start = point - direction * 0.07
        flange_end = point + direction * 0.07
        beam_between(
            parent,
            f"{prefix}_FLANGE_{index}",
            flange_start,
            flange_end,
            width * 1.13,
            width * 0.88,
            SAFETY,
            edge=0.025,
        )
    sensor_pod(parent, tuple(a.lerp(b, 0.55) + Vector((0, -width * 0.42, 0.1))), prefix)


def build_hopper() -> bpy.types.Object:
    root = asset_root("TREMIE")
    base_slab(root, (-16, 0), (5.8, 5.1))
    for x in (-17.65, -14.35):
        for y in (-1.45, 1.45):
            box(root, "SUPPORT_COLUMN", (x, y, 2.25), (0.24, 0.24, 4.25), STEEL, edge=0.025)
    for y in (-1.45, 1.45):
        pipe_between(
            root,
            "SUPPORT_BRACE",
            Vector((-17.65, y, 0.4)),
            Vector((-14.35, y, 4.25)),
            0.07,
            STEEL,
            vertices=16,
        )
        pipe_between(
            root,
            "SUPPORT_BRACE",
            Vector((-14.35, y, 0.4)),
            Vector((-17.65, y, 4.25)),
            0.07,
            STEEL,
            vertices=16,
        )
    platform(root, (-16, 0, 4.35), (5.1, 4.4), rails=("front", "back", "left"))
    frustum(root, "HOPPER_SLOPES", (-16, 0, 3.75), (1.1, 0.9), (-16, 0, 6.65), (4.5, 3.6), PAINT_BLUE, thickness=0.11)
    for side in (-1, 1):
        box(root, "TOP_WALL", (-16, side * 1.78, 7.12), (4.55, 0.16, 0.95), STEEL, edge=0.04)
        box(root, "TOP_WALL", (-18.2 if side < 0 else -13.8, 0, 7.12), (0.16, 3.55, 0.95), STEEL, edge=0.04)
    for index in range(11):
        pipe_between(
            root,
            f"GRIZZLY_BAR_{index}",
            Vector((-18.0 + index * 0.4, -1.6, 6.82)),
            Vector((-18.0 + index * 0.4, 1.6, 6.82)),
            0.065,
            STEEL_DARK,
            vertices=16,
        )
    box(root, "DISCHARGE_GATE", (-15.5, 0, 3.55), (1.6, 1.25, 0.3), SAFETY, edge=0.06)
    cylinder(root, "GATE_ACTUATOR", (-16.35, -0.9, 3.55), 0.14, 1.0, GUARD, rotation=(math.pi / 2, 0, 0))
    ladder(root, (-18.35, -2.25, 0.32), 4.1, facing="y")
    sensor_pod(root, (-13.9, -1.92, 5.2), "LEVEL")
    for index in range(26):
        angle = index * 2.399
        radius = 0.25 + (index % 6) * 0.19
        sphere(
            root,
            f"ORE_{index}",
            (-16 + math.cos(angle) * radius, math.sin(angle) * radius * 0.7, 6.9 + (index % 3) * 0.08),
            0.13 + (index % 4) * 0.035,
            ORE_LIGHT if index % 3 == 0 else ORE_DARK,
            scale=(1.2, 0.9, 0.75),
        )
    return root


def build_transfer_and_feed() -> bpy.types.Object:
    root = asset_root("FEED_CONV")
    conveyor(root, (-15.45, 0, 3.45), (-8.65, 0, 6.0), 1.45, prefix="FEED", supports=3)
    base_slab(root, (-8.1, 0), (3.8, 4.2))
    for x in (-9.1, -7.1):
        for y in (-1.25, 1.25):
            box(root, "TOWER_COLUMN", (x, y, 3.0), (0.22, 0.22, 5.7), STEEL, edge=0.025)
    platform(root, (-8.1, 0, 5.72), (3.2, 3.4), rails=("front", "back", "right"), prefix="TRANSFER_PLATFORM")
    frustum(root, "TRANSFER_HOPPER", (-7.65, 0, 4.75), (1.2, 1.2), (-8.1, 0, 6.35), (2.5, 2.2), PAINT_BLUE)
    enclosed_chute(root, (-7.55, -0.35, 4.85), (-4.0, -3.2, 4.15), 0.78, prefix="SPLIT_HP400")
    enclosed_chute(root, (-7.55, 0.35, 4.85), (-4.0, 3.2, 4.15), 0.78, prefix="SPLIT_HP300")
    ladder(root, (-9.45, 1.72, 0.32), 5.35, facing="x")
    box(root, "CONTROL_CABINET", (-9.2, -1.65, 1.2), (0.72, 0.42, 1.72), GUARD, edge=0.08)
    for indicator, color_mat in enumerate((PAINT_LIGHT, SAFETY, PAINT_LIGHT)):
        cylinder(
            root,
            f"CABINET_LAMP_{indicator}",
            (-9.2 + indicator * 0.16 - 0.16, -1.88, 1.5),
            0.045,
            0.035,
            color_mat,
            rotation=(math.pi / 2, 0, 0),
            vertices=16,
        )
    return root


def build_crusher(code: str, center: tuple[float, float], radius: float) -> bpy.types.Object:
    root = asset_root(code)
    x, y = center
    base_slab(root, center, (4.8, 4.6))
    for sx in (-1.45, 1.45):
        for sy in (-1.35, 1.35):
            box(root, "FRAME_LEG", (x + sx, y + sy, 0.92), (0.24, 0.24, 1.35), STEEL, edge=0.025)
    box(root, "MAIN_FRAME", (x, y, 1.42), (3.45, 3.2, 0.45), STEEL_DARK, edge=0.12)
    cylinder(root, "LOWER_SHELL", (x, y, 1.92), radius * 1.14, 0.72, PAINT_BLUE, vertices=64, edge=0.09)
    cylinder(root, "MAIN_SHELL", (x, y, 2.55), radius, 0.74, PAINT_BLUE, vertices=64, edge=0.08)
    cylinder(root, "ADJUSTMENT_RING", (x, y, 3.05), radius * 1.08, 0.28, STAINLESS, vertices=72, edge=0.045)
    cylinder(root, "UPPER_BOWL", (x, y, 3.48), radius * 0.87, 0.65, PAINT_LIGHT, vertices=64, edge=0.07)
    frustum(
        root,
        "FEED_CONE",
        (x, y, 3.68),
        (radius * 0.75, radius * 0.75),
        (x, y, 4.25),
        (radius * 1.35, radius * 1.35),
        STEEL_DARK,
        thickness=0.08,
    )
    torus(root, "GEAR_RING", (x, y, 3.18), radius * 1.12, 0.1, SAFETY)
    for index in range(8):
        angle = index * math.tau / 8
        cx = x + math.cos(angle) * radius * 1.12
        cy = y + math.sin(angle) * radius * 1.12
        cylinder(root, f"HYDRAULIC_{index}", (cx, cy, 2.72), 0.075, 0.7, STAINLESS, vertices=24)
        cylinder(root, f"HYDRAULIC_BODY_{index}", (cx, cy, 2.43), 0.13, 0.36, PAINT_LIGHT, vertices=24)
    platform(root, (x, y, 2.72), (4.15, 4.05), rails=("front", "back", "left"), prefix="SERVICE_PLATFORM")
    motor(root, Vector((x + 2.25, y, 1.65)), axis="y", scale=1.15 if code == "HP400" else 0.98, prefix="MAIN_DRIVE")
    cylinder(root, "DRIVE_GUARD", (x + 1.75, y, 1.72), 0.62, 0.32, GUARD, rotation=(math.pi / 2, 0, 0), vertices=48)
    for index in range(5):
        pipe_between(
            root,
            f"HYDRAULIC_LINE_{index}",
            Vector((x - 0.55 + index * 0.27, y - radius * 1.05, 2.25)),
            Vector((x + 0.65, y - radius * 1.38, 1.35 + index * 0.08)),
            0.028,
            STEEL_DARK,
            vertices=10,
        )
    box(root, "LUBE_SKID", (x - 2.15, y + 1.55, 0.72), (1.3, 0.72, 0.85), GUARD, edge=0.09)
    cylinder(root, "LUBE_FILTER", (x - 2.45, y + 1.55, 1.35), 0.16, 0.55, PAINT_LIGHT, vertices=32)
    ladder(root, (x - 2.0, y - 2.0, 0.32), 2.32, facing="x")
    sensor_pod(root, (x - radius * 1.2, y - 0.35, 3.0), "VIBRATION")
    frustum(root, "DISCHARGE", (x + 0.95, y, 0.72), (0.75, 0.68), (x + 0.35, y, 1.35), (1.2, 1.0), STEEL_DARK, thickness=0.07)
    return root


def build_screen() -> bpy.types.Object:
    root = asset_root("CRIBLE")
    base_slab(root, (5.25, 0), (7.0, 5.2))
    deck_start = Vector((3.9, 0, 4.35))
    deck_end = Vector((7.15, 0, 3.55))
    for point in (
        Vector((4.15, -1.5, 0.35)),
        Vector((4.15, 1.5, 0.35)),
        Vector((6.85, -1.5, 0.35)),
        Vector((6.85, 1.5, 0.35)),
    ):
        pipe_between(root, "SCREEN_COLUMN", point, point + Vector((0, 0, 2.5)), 0.11, STEEL, vertices=20)
    beam_between(root, "SCREEN_DECK_BODY", deck_start, deck_end, 2.8, 0.82, PAINT_BLUE, edge=0.12)
    beam_between(
        root,
        "SCREEN_DECK_LOWER",
        deck_start + Vector((0, 0, -0.48)),
        deck_end + Vector((0, 0, -0.48)),
        2.68,
        0.22,
        STEEL_DARK,
        edge=0.05,
    )
    for side in (-1, 1):
        offset = Vector((0, side * 1.45, 0.5))
        beam_between(root, f"SCREEN_SIDE_{side}", deck_start + offset, deck_end + offset, 0.14, 0.65, SAFETY, edge=0.035)
    for index in range(16):
        point = deck_start.lerp(deck_end, index / 15)
        pipe_between(
            root,
            f"SCREEN_BAR_{index}",
            point + Vector((0, -1.25, 0.43)),
            point + Vector((0, 1.25, 0.43)),
            0.035,
            STEEL,
            vertices=10,
        )
    for x in (4.35, 6.7):
        for y in (-1.15, 1.15):
            for index in range(5):
                torus(root, f"SPRING_{x}_{y}_{index}", (x, y, 2.62 + index * 0.12), 0.17, 0.035, STEEL)
    motor(root, Vector((5.55, -1.78, 3.68)), axis="y", scale=0.78, prefix="EXCITER_A")
    motor(root, Vector((5.55, 1.78, 3.68)), axis="y", scale=0.78, prefix="EXCITER_B")
    platform(root, (5.55, -2.05, 3.35), (4.6, 0.75), rails=("front",), prefix="SCREEN_WALKWAY")
    ladder(root, (3.45, -2.4, 0.32), 3.0, facing="x")
    frustum(root, "FEED_BOX", (3.9, 0, 3.98), (1.4, 1.55), (3.45, 0, 4.75), (2.1, 2.2), STEEL_DARK)
    frustum(root, "DISCHARGE_A", (7.65, -1.95, 1.7), (0.75, 0.7), (7.1, -0.55, 3.35), (1.45, 1.1), STEEL_DARK)
    frustum(root, "DISCHARGE_B", (7.65, 1.95, 1.7), (0.75, 0.7), (7.1, 0.55, 3.05), (1.45, 1.1), STEEL_DARK)
    sensor_pod(root, (5.0, -1.55, 4.2), "SCREEN_VIBRATION")
    return root


def build_process_connections(
    hp400: bpy.types.Object,
    hp300: bpy.types.Object,
) -> None:
    conveyor(hp400, (-2.2, -3.2, 0.85), (3.55, -0.78, 4.35), 1.15, prefix="HP400_TO_SCREEN", supports=2, walkway_side=-1)
    enclosed_chute(hp400, (-2.95, -3.2, 1.1), (-2.15, -3.2, 0.92), 0.78, prefix="HP400_OUTLET")
    conveyor(hp300, (-2.2, 3.2, 0.85), (3.55, 0.78, 4.35), 1.15, prefix="HP300_TO_SCREEN", supports=2, walkway_side=1)
    enclosed_chute(hp300, (-2.95, 3.2, 1.1), (-2.15, 3.2, 0.92), 0.78, prefix="HP300_OUTLET")


def build_output(code: str, y: float, start_z: float, end_z: float) -> bpy.types.Object:
    root = asset_root(code)
    conveyor(root, (7.65, y, start_z), (16.2, y, end_z), 1.3, prefix=code, supports=4, walkway_side=-1 if y < 0 else 1)
    base_slab(root, (15.6, y), (2.6, 3.3))
    box(root, "DISCHARGE_HOOD", (16.25, y, end_z + 0.2), (1.25, 1.65, 1.0), STEEL_DARK, edge=0.12)
    return root


def build_site_details() -> None:
    root = asset_root("SITE")
    box(root, "PROCESS_PAD", (0, 0, -0.12), (39, 15.5, 0.24), CONCRETE, edge=0.08)
    for y in (-6.6, 6.6):
        box(root, "SAFETY_LANE", (0, y, 0.03), (38, 1.25, 0.04), STEEL_DARK, edge=0.015)
        for index in range(24):
            box(
                root,
                f"LANE_MARK_{y}_{index}",
                (-18 + index * 1.55, y, 0.07),
                (0.09, 1.05, 0.035),
                SAFETY if index % 2 == 0 else STEEL,
                rotation=(0, 0, math.radians(27)),
                edge=0,
            )
    for x in (-18.5, 18.5):
        for y in (-6.8, 6.8):
            cylinder(root, "BOLLARD", (x, y, 0.6), 0.11, 1.2, SAFETY, vertices=24, edge=0.03)
            cylinder(root, "BOLLARD_CAP", (x, y, 1.22), 0.13, 0.08, GUARD, vertices=24)
    for index in range(38):
        angle = index * 2.399
        radius = 0.3 + (index % 8) * 0.22
        sphere(
            root,
            f"STOCKPILE_{index}",
            (-18 + math.cos(angle) * radius, 4.8 + math.sin(angle) * radius * 0.7, 0.22 + max(0, 1.3 - radius) * 0.45),
            0.18 + (index % 5) * 0.045,
            ORE_LIGHT if index % 4 == 0 else ORE_DARK,
            scale=(1.2, 0.95, 0.82),
        )


def consolidate_asset_assemblies() -> None:
    """Collapse each asset into one multi-material mesh for efficient web rendering."""
    roots = sorted(
        (
            obj
            for obj in bpy.context.scene.objects
            if obj.type == "EMPTY" and obj.name.startswith("ASSET__")
        ),
        key=lambda obj: obj.name,
    )

    for root in roots:
        meshes = sorted(
            (child for child in root.children if child.type == "MESH"),
            key=lambda obj: obj.name,
        )
        if not meshes:
            continue

        for obj in meshes:
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            for modifier in list(obj.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=modifier.name)
                except RuntimeError:
                    # The exporter can still evaluate any modifier Blender cannot
                    # apply in background mode.
                    pass
            obj.select_set(False)

        bpy.ops.object.select_all(action="DESELECT")
        for obj in meshes:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()

        assembly = bpy.context.view_layer.objects.active
        assembly.name = f"{root.name}__ASSEMBLY"
        assembly.parent = root
        bpy.ops.object.material_slot_remove_unused()
        bpy.ops.object.select_all(action="DESELECT")


def main() -> None:
    reset_scene()
    build_site_details()
    build_hopper()
    build_transfer_and_feed()
    hp400 = build_crusher("HP400", (-3.2, -3.2), 1.42)
    hp300 = build_crusher("HP300", (-3.2, 3.2), 1.24)
    build_process_connections(hp400, hp300)
    build_screen()
    build_output("CONV_A", -1.95, 1.65, 3.25)
    build_output("CONV_B", 1.95, 1.65, 2.85)
    consolidate_asset_assemblies()

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT),
        export_format="GLB",
        export_apply=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    print(f"SANAD connected plant exported to {OUTPUT}")
    print(
        f"Objects: {len(bpy.context.scene.objects)} | "
        f"Meshes: {len(bpy.data.meshes)} | "
        f"Materials: {len(bpy.data.materials)}"
    )


if __name__ == "__main__":
    main()
