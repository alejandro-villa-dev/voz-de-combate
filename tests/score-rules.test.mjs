// Ejecutar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScore, LIMITS, ENEMY_SCORES } from '../src/data/score-rules.js';
import { localScores, sealOf, isGenuine } from '../src/data/scores-store.js';
import { prefs } from '../src/consent.js';
import { finalScore } from '../src/config.js';

// Partida real de ejemplo: murió en la misión 1-2 tras 5 min
const real = { killPoints: 9800, itemPoints: 800, time: 300, mission: '1-2', difficulty: 'normal', plane: 'avion-azul' };

test('ranking: una partida posible se acepta y el score se recalcula con la fórmula oficial', () => {
  const v = validateScore(real);
  assert.equal(v.ok, true);
  assert.equal(v.score, finalScore({ killPoints: 9800, totalTime: 300, world: 1 }) + 800);
  assert.equal(validateScore({ ...real, score: v.score }).ok, true);
});

test('ranking: se rechaza un score inventado o que no coincide con sus partes', () => {
  assert.equal(validateScore({ ...real, score: 999999999 }).ok, false);
  assert.equal(validateScore({ ...real, killPoints: 9_000_000 }).reason, 'demasiados enemigos');
  assert.equal(validateScore({ ...real, killPoints: 9805 }).ok, false, 'los enemigos dan múltiplos de 10');
  assert.equal(validateScore({ ...real, itemPoints: 50 }).ok, false, 'los ítems valen 200');
  assert.equal(validateScore({ ...real, itemPoints: 200 * 100 }).reason, 'demasiados ítems');
  // Modo de juego: solo voz, teclado o voz/teclado (sin modo = puntuación anterior a la 1.3)
  for (const mode of ['voz', 'teclado', 'voz-teclado', undefined]) assert.equal(validateScore({ ...real, mode }).ok, true, String(mode));
  assert.equal(validateScore({ ...real, mode: '<b>hack</b>' }).reason, 'modo de juego');
});

test('ranking: no se puede llegar al mundo 3 en pocos segundos ni jugar horas en una misión', () => {
  assert.equal(validateScore({ ...real, mission: '3-2', time: 60 }).reason, 'demasiado rápido');
  assert.equal(validateScore({ ...real, mission: '3-2', time: 5 * LIMITS.minMissionSeconds, killPoints: 50000 }).ok, true);
  assert.equal(validateScore({ ...real, mission: '1-1', time: 3600 }).reason, 'demasiado largo');
});

test('ranking: datos raros (negativos, decimales, textos, misión/avión/dificultad inexistentes) se rechazan', () => {
  for (const bad of [
    { killPoints: -10 },
    { time: 12.5 },
    { killPoints: '9800' },
    { itemPoints: Infinity },
    { mission: '9-9' },
    { mission: '__proto__' },
    { plane: 'ovni' },
    { difficulty: 'facilisimo' },
    { difficulty: 'toString' },
  ]) {
    assert.equal(validateScore({ ...real, ...bad }).ok, false, JSON.stringify(bad));
  }
  assert.equal(validateScore(null).ok, false);
});

test('ranking: todos los puntos de enemigos son múltiplos de 10 (base de la validación)', () => {
  for (const p of ENEMY_SCORES) assert.equal(p % 10, 0, String(p));
});

test('ranking local: guarda el score recalculado, ignora el que llega y descarta lo editado a mano', async () => {
  await localScores.clear();
  const saved = await localScores.save({ ...real, name: 'Ana', score: 999999999 });
  assert.equal(saved.score, validateScore(real).score, 'el score enviado no se usa');
  assert.equal(isGenuine(saved), true);
  assert.equal(await localScores.save({ ...real, killPoints: 9_000_000, name: 'Trampa' }), null);

  // Alguien edita el almacenamiento del navegador: sube su score y agrega una entrada inventada
  const list = JSON.parse(prefs.get('vdc.scores'));
  list[0].score *= 10;
  const fake = { name: 'Hacker', score: 5000000, killPoints: 10, itemPoints: 0, time: 10, difficulty: 'normal', plane: 'avion-azul', mission: '1-1', date: 'x' };
  fake.seal = 'deadbeefdeadbeef';
  list.push(fake);
  prefs.set('vdc.scores', JSON.stringify(list));
  assert.deepEqual(await localScores.top(), [], 'lo modificado no aparece en el ranking');

  // Ni copiando la fórmula del sello: una puntuación imposible sigue fuera
  const forged = { ...fake, killPoints: 9_000_000 };
  forged.seal = sealOf(forged);
  assert.equal(isGenuine(forged), false);
  assert.throws(() => {
    'use strict';
    localScores.save = async () => null;
  }, TypeError);
  await localScores.clear();
});

test('ranking local: guarda el modo de juego y las puntuaciones anteriores (sin modo) siguen valiendo', async () => {
  await localScores.clear();
  const saved = await localScores.save({ ...real, name: 'Leo', mode: 'voz-teclado' });
  assert.equal(saved.mode, 'voz-teclado');
  assert.equal(isGenuine(saved), true);
  assert.equal(isGenuine({ ...saved, mode: 'voz' }), false, 'cambiar el modo a mano rompe el sello');
  const old = { ...saved };
  delete old.mode;
  old.seal = sealOf(old); // una puntuación guardada con la versión 1.2
  assert.equal(isGenuine(old), true);
  assert.equal(await localScores.save({ ...real, name: 'X', mode: 'trampa' }), null);
  await localScores.clear();
});
