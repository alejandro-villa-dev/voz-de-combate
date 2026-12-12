// Acceso a datos de puntuaciones, separado de la partida.
// Adaptador local (localStorage) para el desarrollo. En la fase AWS se reemplaza por un
// adaptador que llama a la API (API Gateway + Lambda + DynamoDB) con la misma interfaz.

import { prefs } from '../consent.js';
const KEY = 'vdc.scores';
const MAX = 20;

function readAll() {
  try {
    const list = JSON.parse(prefs.get(KEY) || '[]');
    return Array.isArray(list) ? list : [];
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

export const localScores = {
  async top(limit = MAX) {
    return readAll()
      .sort((a, b) => b.score - a.score || a.time - b.time)
      .slice(0, limit);
  },

  /** ¿Entra este score en el top 20? */
  async qualifies(score) {
    if (score <= 0) return false;
    const top = await this.top();
    return top.length < MAX || score > top[top.length - 1].score;
  },

  async save({ name, score, time, difficulty, plane, mission }) {
    const entry = {
      name: sanitizeName(name),
      score: Math.max(0, Math.floor(score)),
      time: Math.floor(time),
      difficulty,
      plane,
      mission,
      date: new Date().toISOString(),
    };
    const list = [...readAll(), entry].sort((a, b) => b.score - a.score || a.time - b.time).slice(0, MAX);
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

export const scoresStore = localScores;
