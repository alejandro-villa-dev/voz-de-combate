"""Renderiza poses cenitales de alabeo de un avión GLB a sprites WebP RGBA.

Uso:
  blender -b --factory-startup --python-exit-code 1 --python tools/blender/render_roll_sprites.py -- \
      <modelo.glb> <carpeta_salida> [resolucion=256] [angulos=-30,-15,0,15,30]

Convención: el GLB de Hunyuan llega con el largo del avión en +Z (morro arriba) y la cara
superior mirando a -Y. La cámara ortográfica mira desde -Y; el alabeo gira sobre Z (eje nariz-cola).
Cámara, escala y pivote son idénticos para todas las poses de un mismo avión.
"""
import bpy, sys, math
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
glb, out = Path(args[0]).resolve(), Path(args[1]).resolve()
res = int(args[2]) if len(args) > 2 else 256
angles = [int(a) for a in args[3].split(',')] if len(args) > 3 else [-30, -15, 0, 15, 30]
out.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(glb))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']

# Pivote: centro de la caja envolvente, bajo un Empty que hace el alabeo.
mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
center = (mn + mx) / 2
size = mx - mn
pivot = bpy.data.objects.new('pivot', None)
bpy.context.scene.collection.objects.link(pivot)
for o in bpy.context.scene.objects:
    if o.parent is None and o is not pivot:
        o.location -= center
        o.parent = pivot

scene = bpy.context.scene
cam_data = bpy.data.cameras.new('cam'); cam_data.type = 'ORTHO'
cam_data.ortho_scale = max(size.x, size.z) * 1.08
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam); scene.camera = cam
cam.location = (0, -10, 0)
cam.rotation_euler = (math.radians(90), 0, 0)  # mira hacia +Y, con +Z arriba en la imagen

# Luz: sol fijo desde arriba-izquierda (respecto al jugador) + ambiente blanco suave.
sun_data = bpy.data.lights.new('sun', 'SUN'); sun_data.energy = 3.0
sun = bpy.data.objects.new('sun', sun_data); scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(70), math.radians(-25), math.radians(-20))
world = bpy.data.worlds.new('w'); scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.7

engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else ('BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else engines[0])
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = scene.render.resolution_y = res
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
fmts = [i.identifier for i in bpy.types.ImageFormatSettings.bl_rna.properties['file_format'].enum_items]
use_webp = 'WEBP' in fmts
scene.render.image_settings.file_format = 'WEBP' if use_webp else 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
if use_webp:
    scene.render.image_settings.quality = 85

for a in angles:
    pivot.rotation_euler = (0, 0, math.radians(a))
    name = 'level' if a == 0 else (f'roll_left_{abs(a)}' if a < 0 else f'roll_right_{a}')
    scene.render.filepath = str(out / (name + ('.webp' if use_webp else '.png')))
    bpy.ops.render.render(write_still=True)
    print('WROTE', scene.render.filepath)
