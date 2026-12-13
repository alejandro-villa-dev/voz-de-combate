// Perfiles de voz: hasta 3 personas, cada una con su huella (muestras de cada orden).
// Se guardan en el navegador (si el jugador aceptó el almacenamiento) y sobreviven a cerrarlo.
// Solo se guardan números que describen el sonido, nunca el audio, y nada sale del equipo.

import { KeywordModel } from './kws-core.js';

export const MAX_PROFILES = 3;
export const PRINT_CMDS = ['left', 'right', 'fire', 'bomb']; // el turbo («pushhh») va por el detector de soplido
/**
 * Palabras que aprende la huella. Disparar tiene 3 formas («pium», «disparar», «fuego»): cada una
 * se aprende por separado (suenan distinto) y en el juego las 3 disparan.
 */
export const PRINT_KEYS = ['left', 'right', 'fire', 'fire.dispara', 'fire.fuego', 'bomb'];
/** Orden del juego a la que corresponde una palabra aprendida ('fire.fuego' → 'fire'). */
export const baseCmd = (key) => (key ? key.split('.')[0] : key);
export const SAMPLES_PER_CMD = 3;
export const PROFILES_KEY = 'vdc.voiceProfiles';

export const PLAYER_COUNT_KEY = 'vdc.playerCount';
export const NAME_MAX = 12;

/**
 * Jugadores guardados: [{ id, slot (1..3), name, created, lastUsed, model: KeywordModel }].
 * Un jugador sin muestras en su huella aún no entrenó su voz.
 */
export function parseProfiles(raw) {
  try {
    const o = JSON.parse(raw || 'null');
    if (!o || o.v !== 1 || !Array.isArray(o.profiles)) return [];
    const used = new Set();
    const list = o.profiles.slice(0, MAX_PROFILES).map((p) => ({ ...p, model: KeywordModel.fromJSON(p.model) }));
    for (const p of list) {
      if (!Number.isInteger(p.slot) || p.slot < 1 || p.slot > MAX_PROFILES || used.has(p.slot)) p.slot = null;
      else used.add(p.slot);
    }
    for (const p of list) if (!p.slot) p.slot = freeSlot(list);
    for (const p of list) p.name = cleanName(p.name, p.slot); // un nombre editado a mano también se limpia
    return list.sort((a, b) => a.slot - b.slot);
  } catch {
    return [];
  }
}

export function serializeProfiles(profiles) {
  return JSON.stringify({
    v: 1,
    profiles: profiles.map((p) => {
      const m = p.model.toJSON();
      m.reject = []; // el ruido de fondo cambia en cada sesión: no se guarda
      return { id: p.id, slot: p.slot, name: p.name, created: p.created, lastUsed: p.lastUsed, model: m };
    }),
  });
}

/** ¿El perfil tiene muestras de todas las órdenes? */
export function isComplete(model) {
  return PRINT_CMDS.every((c) => model.count(c) >= 1);
}

/** ¿El jugador ya entrenó su voz (al menos una orden)? */
export function hasVoice(p) {
  return Boolean(p?.model && PRINT_KEYS.some((c) => p.model.count(c) > 0));
}

/** Primer lugar libre (1..3) o null. */
export function freeSlot(profiles) {
  for (let s = 1; s <= MAX_PROFILES; s++) if (!profiles.some((p) => p.slot === s)) return s;
  return null;
}

/** Nombre de jugador limpio: sin espacios de más, máx. 12 letras; vacío = «Jugador N». */
export function cleanName(name, slot) {
  // Solo letras (con acentos y ñ), números, espacio, guion y guion bajo: lo mismo que acepta el ranking
  const n = String(name ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
  return n || `Jugador ${slot}`;
}

/**
 * Asegura que existan los jugadores 1..count (los que falten se crean sin voz).
 * No borra a nadie: si se elige menos jugadores, los demás siguen guardados.
 */
export function ensurePlayers(profiles, count, now = Date.now()) {
  const n = Math.max(1, Math.min(MAX_PROFILES, Math.round(count) || 1));
  const list = [...profiles];
  for (let s = 1; s <= n; s++) {
    if (!list.some((p) => p.slot === s)) {
      list.push({ id: `v${now.toString(36)}${s}`, slot: s, name: `Jugador ${s}`, created: now, lastUsed: 0, model: new KeywordModel() });
    }
  }
  return list.sort((a, b) => a.slot - b.slot);
}

/** Guarda las muestras de una prueba de voz en el jugador (las órdenes entrenadas se reemplazan). */
export function applyTraining(player, { session, samples, now = Date.now() }) {
  for (const cmd of PRINT_KEYS) {
    if (session.count(cmd)) player.model.set(cmd, session.templates[cmd]);
    else for (const s of samples) if (s.cmd === cmd && !s.trained) player.model.add(cmd, s.feats); // se adapta a su voz de hoy
  }
  player.lastUsed = now;
  return player;
}

/** Nombre libre: «Jugador 1», «Jugador 2» o «Jugador 3». */
export function freeName(profiles) {
  for (let n = 1; n <= MAX_PROFILES; n++) {
    const name = `Jugador ${n}`;
    if (!profiles.some((p) => p.name === name)) return name;
  }
  return `Jugador ${profiles.length + 1}`;
}

/** Perfil que se reemplazaría por una voz nueva (el que no juega hace más tiempo), o null si hay espacio. */
export function profileToReplace(profiles) {
  if (profiles.length < MAX_PROFILES) return null;
  // Primero un jugador que nunca entrenó su voz; si no, el que no juega hace más tiempo
  return profiles.find((p) => !hasVoice(p)) ?? profiles.reduce((a, b) => (a.lastUsed <= b.lastUsed ? a : b));
}

/**
 * ¿De quién es esta voz? Cada muestra se compara con la huella de cada perfil; gana el que
 * reconoce correctamente más órdenes. Devuelve { profile, hits } o null si nadie la reconoce.
 * @param {{cmd:string, feats:Float32Array[]}[]} samples
 * @param {number} [minHits] órdenes reconocidas necesarias
 */
export function identifySpeaker(profiles, samples, minHits = Math.min(2, samples.length)) {
  let best = null;
  for (const p of profiles.filter(hasVoice)) {
    const hits = samples.filter((s) => p.model.classify(s.feats).cmd === s.cmd).length;
    if (hits >= minHits && (!best || hits > best.hits)) best = { profile: p, hits };
  }
  return best;
}

/**
 * Guarda el resultado de una prueba de voz.
 * - known: perfil que se reconoció (se actualizan sus muestras)
 * - si no hay known, se busca si coincide con alguien (misma persona que falló al principio);
 *   si no, es una persona nueva: ocupa un lugar libre o el del perfil usado hace más tiempo.
 * @returns {{ profiles: object[], profile: object, replaced: object|null, isNew: boolean }}
 */
export function storeTraining(profiles, { known = null, model, samples, now = Date.now() }) {
  let target = known;
  if (!target) target = identifySpeaker(profiles, samples, 3)?.profile ?? null;
  if (target) {
    for (const cmd of PRINT_KEYS) if (model.count(cmd)) target.model.set(cmd, model.templates[cmd]);
    target.lastUsed = now;
    target.model.reject = []; // (se vuelve a medir en cada sesión)
    return { profiles, profile: target, replaced: null, isNew: false };
  }
  const replaced = profileToReplace(profiles);
  const rest = replaced ? profiles.filter((p) => p !== replaced) : profiles;
  const profile = {
    id: `v${now.toString(36)}`,
    slot: replaced ? replaced.slot : freeSlot(rest),
    name: replaced ? replaced.name : freeName(rest),
    created: now,
    lastUsed: now,
    model,
  };
  return { profiles: [...rest, profile], profile, replaced, isNew: true };
}
