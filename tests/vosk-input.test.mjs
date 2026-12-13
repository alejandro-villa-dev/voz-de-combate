// Ejecutar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWordTracker } from '../src/voice/vosk-input.js';

const run = (events, stableMs = 250) => {
  const out = [];
  const t = createWordTracker((c) => out.push(c), stableMs);
  for (const [kind, text, now] of events) kind === 'p' ? t.partial(text, now) : t.final(text);
  return out;
};

test('una palabra provisional cuenta cuando se mantiene 250 ms', () => {
  assert.deepEqual(run([['p', 'izquierda', 0], ['p', 'izquierda', 100]]), []);
  assert.deepEqual(run([['p', 'izquierda', 0], ['p', 'izquierda', 260]]), ['left']);
});

test('una orden que Vosk adelanta y luego retira no se ejecuta', () => {
  assert.deepEqual(run([['p', 'izquierda', 0], ['p', 'izquierda', 150], ['f', '[unk]']]), []);
});

test('no se repite la misma palabra entre provisional y final', () => {
  assert.deepEqual(run([['p', 'bomba', 0], ['p', 'bomba', 300], ['p', 'bomba', 400], ['f', 'bomba']]), ['bomb']);
});

test('varias órdenes en una frase y señuelos que no hacen nada', () => {
  assert.deepEqual(run([['p', 'derecha', 0], ['p', 'derecha fuego', 300], ['p', 'derecha fuego', 600], ['f', 'derecha fuego hasta luego']]), ['right', 'fire']);
  assert.deepEqual(run([['f', 'hasta luego juego']]), []);
});

test('si cambia la palabra, se vuelve a esperar', () => {
  assert.deepEqual(run([['p', 'derecha', 0], ['p', 'izquierda', 200], ['p', 'izquierda', 300]]), []);
  assert.deepEqual(run([['p', 'derecha', 0], ['p', 'izquierda', 200], ['p', 'izquierda', 460]]), ['left']);
});
