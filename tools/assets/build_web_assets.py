"""Convierte los PNG originales (pesados) a WebP livianos para el navegador.

Uso (desde la raíz del repo):  python tools/assets/build_web_assets.py
- No modifica los originales; escribe en assets/sprites/, assets/env/ y assets/hud/.
- Recorta el margen transparente (salvo baldosas sin costuras), reescala al tamaño máximo
  útil en el juego (lógica 540x960, pensado para pantallas HiDPI) y guarda WebP con alfa.
- Genera assets/manifest.json con tamaño y peso de cada derivado.
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]

# (origen, destino, lado máximo en px, recortar alfa, calidad)
JOBS = [
    # Enemigos: naves (aéreas), barcos y tanques (anclados al escenario)
    ('enemigos/naves/Explorador extraterrestre de media luna-1.png', 'assets/sprites/enemies/explorador.webp', 256, True, 82),
    ('enemigos/naves/Interceptor alienígena angular en vista cenital-2.png', 'assets/sprites/enemies/interceptor.webp', 256, True, 82),
    ('enemigos/naves/Jefe escarabajo de obsidiana-3.png', 'assets/sprites/enemies/jefe-escarabajo.webp', 512, True, 82),
    ('enemigos/barcos/Acorazado alienígena de asedio violeta-2.png', 'assets/sprites/enemies/acorazado.webp', 384, True, 82),
    ('enemigos/barcos/Catamarán biomecánico con cañones ámbar.png', 'assets/sprites/enemies/catamaran.webp', 320, True, 82),
    ('enemigos/barcos/Patrullera hidroala de plasma turquesa-3.png', 'assets/sprites/enemies/patrullera.webp', 256, True, 82),
    ('enemigos/tanques/Tanque alienígena de media luna-2.png', 'assets/sprites/enemies/tanque-media-luna.webp', 256, True, 82),
    ('enemigos/tanques/Tanque de asedio de obsidiana-3.png', 'assets/sprites/enemies/tanque-asedio.webp', 320, True, 82),
    # Jefes (uno por mundo). El espacial se renderiza desde su GLB con Blender:
    #   blender -b --factory-startup --python tools/blender/render_roll_sprites.py -- "<glb>" <salida> 512 0
    ('enemigos/tanques/boss/Jefe alienígena acorazado con núcleo naranja-1.png', 'assets/sprites/bosses/boss-tierra.webp', 384, True, 82),
    ('enemigos/barcos/boss/Jefe alienígena acorazado de tres cascos-2.png', 'assets/sprites/bosses/boss-mar.webp', 384, True, 82),
    ('tools/blender/boss-espacio-render.webp', 'assets/sprites/bosses/boss-espacio.webp', 384, True, 85),
    # Entorno: baldosas sin costuras (sin recorte) y decorados
    ('entorno/Baldosa de agua verde azulado sin costuras-2.png', 'assets/env/agua.webp', 512, False, 80),
    ('entorno/Baldosa de tierra marrón desgastada-3.png', 'assets/env/tierra.webp', 512, False, 80),
    ('entorno/Borde montañoso rocoso con vegetación-6.png', 'assets/env/borde-montana.webp', 768, True, 80),
    ('entorno/Racimo de tres árboles frondosos-1.png', 'assets/env/arboles.webp', 320, True, 80),
    ('entorno/Matorral bajo de hojas oliva y musgo-4.png', 'assets/env/matorral.webp', 256, True, 80),
    ('entorno/Racimo de nubes esponjosas-5.png', 'assets/env/nubes.webp', 512, True, 80),
    ('entorno/Trío de edificios industriales futuristas-7.png', 'assets/env/edificios.webp', 384, True, 80),
    ('entorno/Racimo de asteroides en nebulosa índigo-8.png', 'assets/env/asteroides.webp', 512, True, 80),
    ('entorno/Central eléctrica futurista con tres transformadores-9.png', 'assets/env/central-electrica.webp', 384, True, 80),
    ('entorno/Depósito industrial futurista con tanques oxidados-10.png', 'assets/env/deposito.webp', 384, True, 80),
    ('entorno/Estación futurista con antena satelital-11.png', 'assets/env/estacion-antena.webp', 384, True, 80),
    # HUD: panel vacío de cuatro bahías (base) e icono PIUM. «Barra HUD ejemplo» es solo maqueta.
    ('items/Cápsula de doble disparo-1.png', 'assets/sprites/items/doble.webp', 128, True, 85),
    ('items/Cápsula de recarga de bombas-2.png', 'assets/sprites/items/bombas.webp', 128, True, 85),
    ('items/Medallón verde de vida extra.png', 'assets/sprites/items/vida.webp', 128, True, 85),
    ('HUD/Panel HUD arcade industrial de cuatro bahías.png', 'assets/hud/panel-hud.webp', 1080, True, 85),
    ('HUD/PIUM explosivo de cómic noventero.png', 'assets/hud/pium-comic.webp', 512, True, 88),
]


def convert(src, dst, max_side, trim, quality):
    im = Image.open(ROOT / src).convert('RGBA')
    if trim:
        bbox = im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
    scale = min(1.0, max_side / max(im.size))
    if scale < 1.0:
        im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    out = ROOT / dst
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out, 'WEBP', quality=quality, method=6)
    return {'file': dst, 'width': im.width, 'height': im.height, 'bytes': out.stat().st_size}


def main():
    manifest = {}
    total = 0
    for src, dst, max_side, trim, q in JOBS:
        info = convert(src, dst, max_side, trim, q)
        manifest[Path(dst).stem] = info
        total += info['bytes']
        print(f"{info['bytes'] / 1024:7.1f} KB  {info['width']}x{info['height']}  {dst}")
    # Sprites de aviones (renderizados desde los GLB con tools/blender/render_roll_sprites.py)
    for f in sorted((ROOT / 'assets/sprites/heroes').glob('*/*.webp')):
        im = Image.open(f)
        rel = f.relative_to(ROOT).as_posix()
        manifest[f'{f.parent.name}/{f.stem}'] = {'file': rel, 'width': im.width, 'height': im.height, 'bytes': f.stat().st_size}
        total += f.stat().st_size
    (ROOT / 'assets/manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding='utf-8')
    print(f'TOTAL {total / 1024:.1f} KB en {len(manifest)} archivos')


if __name__ == '__main__':
    main()
