// Acceso a datos de puntuaciones, separado de la partida.
// Adaptador local (localStorage) para el desarrollo. En la fase AWS se reemplaza por un
// adaptador que llama a la API (API Gateway + Lambda + DynamoDB) con la misma interfaz.
//
// Protección del ranking local:
//  - El score nunca se guarda tal como llega: se recalcula desde sus partes y se rechaza si es
//    imposible (score-rules.js, las mismas reglas que usará la Lambda en AWS).
//  - Cada puntuación lleva un sello calculado desde sus datos. Si alguien la edita a mano en el
//    almacenamiento del navegador (o agrega una inventada), el sello deja de coincidir y se descarta.
//  Esto frena las ediciones a mano, pero el ranking local vive en el navegador del propio jugador:
//  el ranking que vale (el de AWS) valida todo en el servidor, donde el jugador no tiene acceso.

import { prefs } from '../consent.js';
import { validateScore } from './score-rules.js';

const KEY = 'vdc.scores';
const MAX = 20;
const FIELDS = ['name', 'score', 'killPoints', 'itemPoints', 'time', 'difficulty', 'plane', 'mission', 'date'];

/** Sello de 64 bits (dos FNV-1a de 32 bits) sobre los datos de la puntuación. */
export function sealOf(entry) {
  // El modo de juego (versión 1.3) entra al sello solo si existe: las puntuaciones anteriores siguen valiendo
  const keys = entry.mode == null ? FIELDS : [...FIELDS, 'mode'];
  const text = `vdc|${keys.map((k) => String(entry[k] ?? '')).join('|')}`;
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c ^ (i & 0xff), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** ¿La puntuación guardada está intacta y es posible? */
export function isGenuine(entry) {
  if (!entry || typeof entry !== 'object' || entry.seal !== sealOf(entry)) return false;
  const v = validateScore(entry);
  return v.ok && v.score === entry.score;
}

function readAll() {
  try {
    const list = JSON.parse(prefs.get(KEY) || '[]');
    return Array.isArray(list) ? list.filter(isGenuine) : []; // lo editado a mano no cuenta
  } catch {
    return [];
  }
}

/** Limpia el nombre visible: 1–12 caracteres, letras/números/espacios. */
export function sanitizeName(name) {
  const clean = String(name ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 12);
  return clean || 'PILOTO';
}

const byRank = (a, b) => b.score - a.score || a.time - b.time;

export const localScores = {
  async top(limit = MAX) {
    return readAll().sort(byRank).slice(0, limit);
  },

  /** ¿Entra este score en el top 20? */
  async qualifies(score) {
    if (score <= 0) return false;
    const top = await this.top();
    return top.length < MAX || score > top[top.length - 1].score;
  },

  /**
   * Guarda una puntuación. El score se recalcula aquí desde sus partes (no se usa el que llega).
   * @returns {Promise<object|null>} la entrada guardada, o null si la puntuación no es válida
   */
  async save({ name, killPoints, itemPoints, time, difficulty, plane, mission, mode = 'voz' }) {
    const parts = {
      killPoints: Math.floor(killPoints),
      itemPoints: Math.floor(itemPoints),
      time: Math.floor(time),
      difficulty,
      plane,
      mission,
      mode,
    };
    const v = validateScore(parts);
    if (!v.ok) return null;
    const entry = { name: sanitizeName(name), score: v.score, ...parts, date: new Date().toISOString() };
    entry.seal = sealOf(entry);
    const list = [...readAll(), entry].sort(byRank).slice(0, MAX);
    try {
      prefs.set(KEY, JSON.stringify(list));
    } catch {
      /* sin almacenamiento disponible */
    }
    return entry;
  },

  async clear() {
    prefs.remove(KEY);
  },
};

// Sin propiedades modificables desde fuera (p. ej. reemplazar save() desde otro script)
Object.freeze(localScores);

export const scoresStore = localScores;
