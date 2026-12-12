// Motor de audio: un AudioContext con dos canales independientes (Música y Sonido).
// Todo el audio del juego se sintetiza en tiempo real: no se descarga ningún archivo.

const STORAGE_KEY = 'vdc.volumes';
const DEFAULTS = { music: 0.5, sfx: 0.8 };

let ctx = null;
let master = null;
const buses = {};
let volumes = loadVolumes();

function loadVolumes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      music: clamp01(saved.music ?? DEFAULTS.music),
      sfx: clamp01(saved.sfx ?? DEFAULTS.sfx),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/** Crea o reanuda el AudioContext. Llamar desde una interacción del jugador (clic/toque). */
export async function unlockAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -12;
    master.ratio.value = 4;
    master.connect(ctx.destination);
    for (const name of ['music', 'sfx']) {
      const g = ctx.createGain();
      g.gain.value = volumes[name];
      g.connect(master);
      buses[name] = g;
    }
  }
  if (ctx.state === 'suspended') await ctx.resume();
  return ctx;
}

export function getContext() {
  return ctx;
}

/** Nodo de destino de un canal ('music' | 'sfx'), o null si el audio no está desbloqueado. */
export function getBus(name) {
  return buses[name] ?? null;
}

export function getVolume(name) {
  return volumes[name];
}

/** Cambia el volumen de un canal (0..1) y lo guarda en el navegador. */
export function setVolume(name, value) {
  volumes[name] = clamp01(value);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    /* almacenamiento no disponible: el volumen vale solo para esta sesión */
  }
  const bus = buses[name];
  if (bus && ctx) bus.gain.setTargetAtTime(volumes[name], ctx.currentTime, 0.02);
}

// Ruido blanco reutilizable (1 s) para explosiones, impactos e impulsos.
let noiseBuffer = null;
export function getNoiseBuffer() {
  if (!noiseBuffer && ctx) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}
