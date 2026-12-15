"""Render lit, rotating planet globes in Blender (AW-359). Runs inside Blender; tools/art/planets.py drives it:

    blender -b --factory-startup --python tools/art/planets_blender.py -- <job.json>

job.json: {"out": dir, "size": px, "frames": n, "samples": n, "only": [kinds] or null,
           "kinds": {kind: {"plain","rough","mountain","ice","liquid","lava","base": "#rrggbb"}}}
Writes <out>/<kind>/frame_00.png ... with a transparent background. Every material is procedural
(Blender noise), colored from the game's own palette (src/ui/palette.ts), so nothing is downloaded.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector

job = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text(encoding="utf-8"))


def rgb(hexstr: str, k: float = 1.0) -> tuple:
    h = hexstr.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    # sRGB hex -> linear, as Blender's color inputs expect
    lin = [((int(h[i:i + 2], 16) / 255) ** 2.2) * k for i in (0, 2, 4)]
    return (*[min(1.0, c) for c in lin], 1.0)


def mix(a: tuple, b: tuple, t: float) -> tuple:
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) + (1.0,)


# Per kind: sea level (-1 none), polar cap start (|z|, 2 = none), clouds (coverage, color, opacity),
# atmosphere (rim color or None, strength), relief, giant bands, rings, lava cracks, craters, lumpy shape.
LOOK = {
    "asteroid":    dict(sea=-1, cap=2, clouds=None, atmo=None, relief=0.6, craters=True, lumpy=True),
    "barren":      dict(sea=-1, cap=2, clouds=None, atmo=None, relief=0.4, craters=True),
    "desert":      dict(sea=-1, cap=0.9, clouds=(0.25, "#f4e6cf", 0.55), atmo=("#e8b47a", 0.5), relief=0.3),
    "terrestrial": dict(sea=0.5, cap=0.78, clouds=(0.36, "#ffffff", 0.9), atmo=("#6fa8ff", 1.0), relief=0.25),
    "ocean":       dict(sea=0.62, cap=0.82, clouds=(0.4, "#ffffff", 0.9), atmo=("#5f9cff", 1.1), relief=0.2),
    "ice":         dict(sea=-1, cap=0.0, clouds=(0.3, "#eef6ff", 0.5), atmo=("#cfe8ff", 0.6), relief=0.3),
    "hothouse":    dict(sea=-1, cap=2, clouds=(0.75, "#e8cf7a", 1.0), atmo=("#f0c860", 1.3), relief=0.2),
    "volcanic":    dict(sea=-1, cap=2, clouds=(0.3, "#5a5450", 0.7), atmo=("#ff7a3a", 0.5), relief=0.5, lava=True),
    "gasGiant":    dict(giant=True, bands=7.0, atmo=("#f2d6b0", 0.8), rings=True),
    "iceGiant":    dict(giant=True, bands=3.5, atmo=("#a8e4ff", 1.0)),
}


def new_material(name: str) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    if hasattr(m, "use_nodes") and not m.use_nodes:
        m.use_nodes = True
    return m


def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def ramp(nt, stops):
    r = node(nt, "ShaderNodeValToRGB")
    els = r.color_ramp.elements
    while len(els) > 1:
        els.remove(els[-1])
    els[0].position, els[0].color = stops[0]
    for pos, col in stops[1:]:
        e = els.new(pos)
        e.color = col
    return r


def surface_material(kind: str, pal: dict, look: dict) -> bpy.types.Material:
    m = new_material(f"surface-{kind}")
    nt = m.node_tree
    nt.nodes.clear()
    L = nt.links.new
    out = node(nt, "ShaderNodeOutputMaterial")
    bsdf = node(nt, "ShaderNodeBsdfPrincipled")
    L(bsdf.outputs["BSDF"], out.inputs["Surface"])
    coord = node(nt, "ShaderNodeTexCoord")
    xyz = node(nt, "ShaderNodeSeparateXYZ")
    L(coord.outputs["Object"], xyz.inputs["Vector"])
    absz = node(nt, "ShaderNodeMath", operation="ABSOLUTE")
    L(xyz.outputs["Z"], absz.inputs[0])

    if look.get("giant"):
        # Latitude bands: the height on the sphere, nudged by noise so the band edges swirl and wave.
        swirl = node(nt, "ShaderNodeTexNoise")
        swirl.inputs["Scale"].default_value = 3.0
        swirl.inputs["Detail"].default_value = 6.0
        L(coord.outputs["Object"], swirl.inputs["Vector"])
        nudged = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD")
        L(swirl.outputs["Fac"], nudged.inputs[0])
        nudged.inputs[1].default_value = 0.14
        L(xyz.outputs["Z"], nudged.inputs[2])
        lat = node(nt, "ShaderNodeMapRange")
        L(nudged.outputs[0], lat.inputs["Value"])
        lat.inputs["From Min"].default_value = -1.0
        lat.inputs["From Max"].default_value = 1.2
        base = rgb(pal["base"])
        light, dark, warm = mix(base, (1, 1, 1, 1), 0.55), mix(base, (0, 0, 0, 1), 0.5), mix(base, (0.55, 0.22, 0.12, 1), 0.6)
        n = int(look["bands"])
        cols = [light, dark, base, warm, light, base, dark]
        stops = [(i / n, cols[i % len(cols)]) for i in range(n + 1)]
        r = ramp(nt, stops)
        L(lat.outputs["Result"], r.inputs["Fac"])
        L(r.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.8
        return m

    # Elevation: fractal noise on the sphere, so there are no seams or poles pinching.
    elev = node(nt, "ShaderNodeTexNoise")
    elev.inputs["Scale"].default_value = 1.8
    elev.inputs["Detail"].default_value = 12.0
    elev.inputs["Roughness"].default_value = 0.6
    L(coord.outputs["Object"], elev.inputs["Vector"])
    land = ramp(nt, [(0.3, rgb(pal["plain"])), (0.55, rgb(pal["rough"])), (0.72, rgb(pal["mountain"]))])
    L(elev.outputs["Fac"], land.inputs["Fac"])
    color = land.outputs["Color"]
    rough_val = node(nt, "ShaderNodeValue")
    rough_val.outputs[0].default_value = 0.9
    roughness = rough_val.outputs[0]

    if look.get("craters"):
        vor = node(nt, "ShaderNodeTexVoronoi", feature="F1")
        vor.inputs["Scale"].default_value = 7.0
        L(coord.outputs["Object"], vor.inputs["Vector"])
        rim = ramp(nt, [(0.0, rgb(pal["mountain"])), (0.25, rgb(pal["rough"])), (0.32, rgb(pal["plain"], 1.15)), (0.4, (0, 0, 0, 0))])
        L(vor.outputs["Distance"], rim.inputs["Fac"])
        mx = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        L(rim.outputs["Alpha"], mx.inputs["Factor"])
        L(color, mx.inputs[6])
        L(rim.outputs["Color"], mx.inputs[7])
        color = mx.outputs[2]

    if look["sea"] > 0:
        # Water below sea level: deeper is darker, and it's glossy so the sun glints off it.
        below = node(nt, "ShaderNodeMath", operation="LESS_THAN")
        L(elev.outputs["Fac"], below.inputs[0])
        below.inputs[1].default_value = look["sea"]
        deep = ramp(nt, [(look["sea"] - 0.2, rgb(pal["liquid"], 0.45)), (look["sea"], rgb(pal["liquid"], 1.2))])
        L(elev.outputs["Fac"], deep.inputs["Fac"])
        mx = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        L(below.outputs[0], mx.inputs["Factor"])
        L(color, mx.inputs[6])
        L(deep.outputs["Color"], mx.inputs[7])
        color = mx.outputs[2]
        rmix = node(nt, "ShaderNodeMix", data_type="FLOAT")
        L(below.outputs[0], rmix.inputs["Factor"])
        rmix.inputs[2].default_value = 0.9
        rmix.inputs[3].default_value = 0.15
        roughness = rmix.outputs[0]

    if look.get("lava"):
        warp = node(nt, "ShaderNodeTexNoise")
        warp.inputs["Scale"].default_value = 2.0
        warp.inputs["Detail"].default_value = 4.0
        L(coord.outputs["Object"], warp.inputs["Vector"])
        warped = node(nt, "ShaderNodeVectorMath", operation="MULTIPLY_ADD")
        L(warp.outputs["Color"], warped.inputs[0])
        warped.inputs[1].default_value = (0.6, 0.6, 0.6)
        L(coord.outputs["Object"], warped.inputs[2])
        cracks = node(nt, "ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
        cracks.inputs["Scale"].default_value = 3.2
        L(warped.outputs["Vector"], cracks.inputs["Vector"])
        line = ramp(nt, [(0.0, (1, 1, 1, 1)), (0.03, (0, 0, 0, 1))])
        L(cracks.outputs["Distance"], line.inputs["Fac"])
        # Only some regions are active: lava rivers fade out across the quieter plates.
        active = node(nt, "ShaderNodeTexNoise")
        active.inputs["Scale"].default_value = 1.4
        L(coord.outputs["Object"], active.inputs["Vector"])
        act = ramp(nt, [(0.42, (0, 0, 0, 1)), (0.6, (1, 1, 1, 1))])
        L(active.outputs["Fac"], act.inputs["Fac"])
        glow = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
        glow.inputs["Factor"].default_value = 1.0
        L(line.outputs["Color"], glow.inputs[6])
        L(act.outputs["Color"], glow.inputs[7])
        L(glow.outputs[2], bsdf.inputs["Emission Strength"])
        bsdf.inputs["Emission Color"].default_value = rgb(pal["lava"], 1.4)
        mx = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        L(glow.outputs[2], mx.inputs["Factor"])
        L(color, mx.inputs[6])
        mx.inputs[7].default_value = rgb(pal["lava"])
        color = mx.outputs[2]

    if look["cap"] < 1.5:
        # Polar caps (an ice world is all cap): a noisy edge so they aren't perfect circles.
        capnoise = node(nt, "ShaderNodeTexNoise")
        capnoise.inputs["Scale"].default_value = 4.0
        L(coord.outputs["Object"], capnoise.inputs["Vector"])
        edge = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD")
        L(capnoise.outputs["Fac"], edge.inputs[0])
        edge.inputs[1].default_value = 0.25
        L(absz.outputs[0], edge.inputs[2])
        capf = node(nt, "ShaderNodeMapRange")
        L(edge.outputs[0], capf.inputs["Value"])
        capf.inputs["From Min"].default_value = look["cap"] + 0.1
        capf.inputs["From Max"].default_value = look["cap"] + 0.16
        mx = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        L(capf.outputs["Result"], mx.inputs["Factor"])
        L(color, mx.inputs[6])
        mx.inputs[7].default_value = rgb(pal["ice"], 1.1)
        color = mx.outputs[2]

    L(color, bsdf.inputs["Base Color"])
    L(roughness, bsdf.inputs["Roughness"])
    bump = node(nt, "ShaderNodeBump")
    bump.inputs["Strength"].default_value = look["relief"]
    L(elev.outputs["Fac"], bump.inputs["Height"])
    L(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def cloud_material(cover: float, hexcol: str, opacity: float) -> bpy.types.Material:
    m = new_material("clouds")
    nt = m.node_tree
    nt.nodes.clear()
    L = nt.links.new
    out = node(nt, "ShaderNodeOutputMaterial")
    coord = node(nt, "ShaderNodeTexCoord")
    # Swirled cloud decks: the noise is stretched along longitude and warped.
    mapping = node(nt, "ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 2.6)
    L(coord.outputs["Object"], mapping.inputs["Vector"])
    noise = node(nt, "ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.2
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Distortion"].default_value = 0.5
    L(mapping.outputs["Vector"], noise.inputs["Vector"])
    a = ramp(nt, [(1.0 - cover - 0.06, (0, 0, 0, 1)), (1.0 - cover + 0.1, (opacity, opacity, opacity, 1))])
    L(noise.outputs["Fac"], a.inputs["Fac"])
    diffuse = node(nt, "ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = rgb(hexcol)
    clear = node(nt, "ShaderNodeBsdfTransparent")
    mx = node(nt, "ShaderNodeMixShader")
    L(a.outputs["Color"], mx.inputs["Fac"])
    L(clear.outputs["BSDF"], mx.inputs[1])
    L(diffuse.outputs["BSDF"], mx.inputs[2])
    L(mx.outputs["Shader"], out.inputs["Surface"])
    return m


def atmosphere_material(hexcol: str, strength: float) -> bpy.types.Material:
    """A thin haze in a shell around the globe. It scatters real sunlight, so it brightens at the lit limb
    (where the line of sight through it is longest) and stays dark on the night side."""
    m = new_material("atmosphere")
    nt = m.node_tree
    nt.nodes.clear()
    L = nt.links.new
    out = node(nt, "ShaderNodeOutputMaterial")
    vol = node(nt, "ShaderNodeVolumePrincipled")
    vol.inputs["Color"].default_value = rgb(hexcol, 1.3)
    vol.inputs["Density"].default_value = 0.9 * strength
    vol.inputs["Anisotropy"].default_value = 0.3
    L(vol.outputs["Volume"], out.inputs["Volume"])
    return m


def ring_material(hexcol: str) -> bpy.types.Material:
    m = new_material("rings")
    nt = m.node_tree
    nt.nodes.clear()
    L = nt.links.new
    out = node(nt, "ShaderNodeOutputMaterial")
    coord = node(nt, "ShaderNodeTexCoord")
    length = node(nt, "ShaderNodeVectorMath", operation="LENGTH")
    L(coord.outputs["Object"], length.inputs[0])
    radius = node(nt, "ShaderNodeMath", operation="DIVIDE")  # 0 at the center, 1 at the ring's outer edge
    L(length.outputs["Value"], radius.inputs[0])
    radius.inputs[1].default_value = RING_RADIUS
    # Ringlets: a fine wave on the radius, inside an envelope from the inner to the outer edge.
    wave = node(nt, "ShaderNodeTexWave", wave_type="RINGS")
    wave.inputs["Scale"].default_value = 9.0
    wave.inputs["Distortion"].default_value = 2.0
    wave.inputs["Detail"].default_value = 6.0
    L(coord.outputs["Object"], wave.inputs["Vector"])
    env = ramp(nt, [(0.0, (0, 0, 0, 1)), (0.6, (0, 0, 0, 1)), (0.66, (0.8, 0.8, 0.8, 1)), (0.8, (0.55, 0.55, 0.55, 1)), (0.84, (0.15, 0.15, 0.15, 1)),
                    (0.87, (0.7, 0.7, 0.7, 1)), (0.97, (0.35, 0.35, 0.35, 1)), (1.0, (0, 0, 0, 1))])
    L(radius.outputs[0], env.inputs["Fac"])
    dens = node(nt, "ShaderNodeMath", operation="MULTIPLY")
    L(env.outputs["Color"], dens.inputs[0])
    detail = node(nt, "ShaderNodeMapRange")
    L(wave.outputs["Fac"], detail.inputs["Value"])
    detail.inputs["To Min"].default_value = 0.55
    L(detail.outputs["Result"], dens.inputs[1])
    diffuse = node(nt, "ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = rgb(hexcol)
    clear = node(nt, "ShaderNodeBsdfTransparent")
    mx = node(nt, "ShaderNodeMixShader")
    L(dens.outputs[0], mx.inputs["Fac"])
    L(clear.outputs["BSDF"], mx.inputs[1])
    L(diffuse.outputs["BSDF"], mx.inputs[2])
    L(mx.outputs["Shader"], out.inputs["Surface"])
    return m


RING_RADIUS = 2.15


def sphere(name: str, radius: float, mat, subdiv: int = 6):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=radius)
    ob = bpy.context.active_object
    ob.name = name
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(mat)
    return ob


# The sun is up and to the left, a little behind the planet: about a third of the disc is in night, on the
# right. SUN_DIR points toward the sun (the camera looks along +Y); a sun lamp shines down its own -Z axis.
SUN_DIR = tuple(Vector((-0.86, 0.12, 0.42)).normalized())
SUN_ROT = tuple(Vector(SUN_DIR).to_track_quat("Z", "Y").to_euler())


def setup_scene(size: int, samples: int, wide: bool):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type == kind
            break
        except TypeError:
            continue
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("space")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.005, 0.01, 1)
    sc.world = world
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = 4.6 if wide else 2.35
    cob = bpy.data.objects.new("cam", cam)
    cob.location = (0, -10, 0)
    cob.rotation_euler = (math.radians(90), 0, 0)
    sc.collection.objects.link(cob)
    sc.camera = cob
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 4.0
    sun.angle = math.radians(1.0)
    sob = bpy.data.objects.new("sun", sun)
    sob.rotation_euler = SUN_ROT
    sc.collection.objects.link(sob)
    return sc


def build(kind: str, pal: dict, look: dict):
    tilt = bpy.data.objects.new("tilt", None)
    bpy.context.scene.collection.objects.link(tilt)
    tilt.rotation_euler = (math.radians(14), math.radians(-18), 0)
    spin = bpy.data.objects.new("spin", None)
    bpy.context.scene.collection.objects.link(spin)
    spin.parent = tilt
    globe = sphere("globe", 1.0, surface_material(kind, pal, look))
    globe.parent = spin
    if look.get("lumpy"):
        tex = bpy.data.textures.new("lumps", "CLOUDS")
        tex.noise_scale = 0.6
        mod = globe.modifiers.new("lumps", "DISPLACE")
        mod.texture = tex
        mod.texture_coords = "OBJECT"
        mod.strength = 0.35
    clouds = None
    if look.get("clouds"):
        cover, col, op = look["clouds"]
        clouds = sphere("clouds", 1.012, cloud_material(cover, col, op))
        clouds.parent = tilt
    if look.get("atmo"):
        col, strength = look["atmo"]
        sphere("atmosphere", 1.045, atmosphere_material(col, strength)).parent = tilt
    if look.get("rings"):
        bpy.ops.mesh.primitive_circle_add(vertices=256, radius=RING_RADIUS, fill_type="NGON")
        ring = bpy.context.active_object
        ring.data.materials.append(ring_material(pal["base"]))
        ring.parent = tilt
        ring.rotation_euler = (math.radians(-24), 0, 0)  # nearly edge-on, the near side below the globe
    return spin, clouds


def main():
    root = Path(job["out"])
    only = job.get("only")
    for kind, pal in job["kinds"].items():
        if only and kind not in only:
            continue
        look = LOOK[kind]
        setup_scene(job["size"], job["samples"], bool(look.get("rings")))
        spin, clouds = build(kind, pal, look)
        folder = root / kind
        folder.mkdir(parents=True, exist_ok=True)
        n = job["frames"]
        for f in range(n):
            spin.rotation_euler = (0, 0, 2 * math.pi * f / n)
            if clouds:  # the weather drifts a little faster than the ground
                clouds.rotation_euler = (0, 0, 2 * math.pi * f / n * 1.15)
            bpy.context.scene.render.filepath = str(folder / f"frame_{f:02d}.png")
            bpy.ops.render.render(write_still=True)
        print(f"PLANET {kind}: {n} frames -> {folder}", flush=True)


main()
