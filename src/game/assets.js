// Carga de imágenes WebP. Solo se piden las del tramo/misión actual.

const cache = new Map();

export function loadImage(src) {
  if (!cache.has(src)) {
    cache.set(
      src,
      new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
        img.src = src;
      }),
    );
  }
  return cache.get(src);
}

/** Carga un mapa { clave: ruta } y devuelve { clave: HTMLImageElement }. */
export async function loadAll(map) {
  const entries = await Promise.all(Object.entries(map).map(async ([k, src]) => [k, await loadImage(src)]));
  return Object.fromEntries(entries);
}

export const heroPose = (planeId, pose) => `assets/sprites/heroes/${planeId}/${pose}.webp`;
export const enemySprite = (id) => `assets/sprites/enemies/${id}.webp`;
export const envSprite = (id) => `assets/env/${id}.webp`;
