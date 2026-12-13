// Reglas del ranking: ¿esta puntuación es posible?
//
// El juego corre en el navegador, así que nada de lo que llega desde ahí es de fiar: alguien puede
// editar los datos guardados, cambiar valores con las herramientas del navegador o enviar una
// petición inventada. Por eso el score NUNCA se acepta tal cual:
//  - se recalcula desde sus partes (puntos por enemigos, tiempo, mundo e ítems) con la fórmula oficial;
//  - cada parte se compara con lo máximo que permite el juego (enemigos por segundo, jefes, ítems
//    por misión, duración mínima de cada misión);
//  - lo imposible se rechaza.
// Este mismo archivo lo usa el ranking local y lo usará la Lambda del ranking en AWS, que es donde
// la validación es definitiva (el navegador del jugador no puede saltársela).

import { finalScore, MISSIONS, BOSS, BOSS_AT, ITEMS, SCORE, PLANES, DIFFICULTY } from '../config.js';

const ENEMY_STEP = 10; // todos los puntos de enemigos son múltiplos de 10 (30, 50, 70, 100, 500)

export const LIMITS = {
  // Lo más que se puede ganar por segundo destruyendo enemigos (en Difícil, misión intensa, sin fallar
  // ninguno salen ~1,7 naves/s × 100 + edificios ≈ 182 pts/s); se deja margen.
  killPointsPerSecond: 220,
  itemsPerMission: 13, // 5 bombas + 4 doble disparo + 2 vidas, + margen
  minMissionSeconds: BOSS_AT - 5, // una misión no se supera antes de que aparezca el jefe (2:50)
  maxMissionSeconds: 900, // 15 min por misión: más que eso no es una partida normal
  nameMax: 12,
};

/** Cómo se jugó la partida: solo voz, solo teclado o ambos. */
export const INPUT_MODES = ['voz', 'teclado', 'voz-teclado'];
export const INPUT_MODE_LABEL = { voz: 'Voz', teclado: 'Teclado', 'voz-teclado': 'Voz/Teclado' };

const isInt = (v) => Number.isInteger(v) && v >= 0 && Number.isSafeInteger(v);

/**
 * Valida una puntuación y devuelve el score oficial recalculado.
 * @param {{killPoints:number, itemPoints:number, time:number, mission:string, difficulty:string, plane:string, score?:number}} e
 * @returns {{ok:true, score:number, world:number} | {ok:false, reason:string}}
 */
export function validateScore(e) {
  if (!e || typeof e !== 'object') return { ok: false, reason: 'formato' };
  const killPoints = e.killPoints;
  const itemPoints = e.itemPoints;
  const time = e.time;
  if (![killPoints, itemPoints, time].every(isInt)) return { ok: false, reason: 'números inválidos' };

  const idx = MISSIONS.findIndex((m) => m.id === e.mission);
  if (idx < 0) return { ok: false, reason: 'misión desconocida' };
  const missions = idx + 1; // misiones jugadas (la actual incluida)
  const world = MISSIONS[idx].world; // el mundo sale de la misión, no de lo que diga el cliente

  if (!Object.hasOwn(DIFFICULTY, e.difficulty)) return { ok: false, reason: 'dificultad' };
  if (!PLANES.some((p) => p.id === e.plane)) return { ok: false, reason: 'avión' };
  if (e.mode != null && !INPUT_MODES.includes(e.mode)) return { ok: false, reason: 'modo de juego' };

  // Tiempo: para llegar a la misión N hay que haber superado las anteriores (cada una dura al menos 2:50)
  if (time < idx * LIMITS.minMissionSeconds) return { ok: false, reason: 'demasiado rápido' };
  if (time > missions * LIMITS.maxMissionSeconds) return { ok: false, reason: 'demasiado largo' };

  // Enemigos: múltiplos de 10, y no más de lo que se puede destruir en ese tiempo (+ los jefes)
  if (killPoints % ENEMY_STEP !== 0) return { ok: false, reason: 'puntos de enemigos' };
  const fightTime = Math.min(time, missions * BOSS_AT);
  const maxKills = LIMITS.killPointsPerSecond * fightTime + BOSS.score * missions;
  if (killPoints > maxKills) return { ok: false, reason: 'demasiados enemigos' };

  // Ítems: 200 cada uno, como máximo los que caen en las misiones jugadas
  if (itemPoints % ITEMS.points !== 0) return { ok: false, reason: 'puntos de ítems' };
  if (itemPoints > ITEMS.points * LIMITS.itemsPerMission * missions) return { ok: false, reason: 'demasiados ítems' };

  const score = finalScore({ killPoints, totalTime: time, world }) + itemPoints;
  if (!Number.isSafeInteger(score)) return { ok: false, reason: 'score' };
  // Si el cliente mandó su propio score, debe coincidir con el recalculado
  if (e.score != null && e.score !== score) return { ok: false, reason: 'score no coincide' };
  return { ok: true, score, world };
}

/** Puntos de cada enemigo y del jefe (las pruebas comprueban que todos son múltiplos de 10). */
export const ENEMY_SCORES = Object.values(SCORE).concat(BOSS.score);
