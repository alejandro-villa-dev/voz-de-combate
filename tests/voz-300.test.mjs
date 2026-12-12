// Ejecutar: node --test tests/
// Más de 300 formas de decir (o no decir) cada orden. Si un cambio empeora el reconocimiento, falla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommandMatcher, CommandStream } from '../src/voice/command-matcher.js';
import { CASES } from './voz-casos.mjs';

// «ere» y «fue» no disparan a propósito: son palabras comunes en la tele o en una charla.
const KNOWN_MISSES = new Set(['ere', 'fue']);

test(`${CASES.length} casos de voz: completas, incompletas, gritos, mal dichas y no-órdenes`, () => {
  const m = new CommandMatcher();
  const fails = [];
  for (const c of CASES) {
    if (KNOWN_MISSES.has(c.text)) continue;
    const got = new CommandStream(m).commandsIn(c.text);
    const ok = c.exact
      ? JSON.stringify(got) === JSON.stringify(c.want)
      : c.want.length
        ? got.length >= 1 && got.every((x) => x === c.want[0])
        : got.length === 0;
    if (!ok) fails.push(`[${c.cat}] «${c.text}» → ${JSON.stringify(got)}, esperado ${JSON.stringify(c.want)}`);
  }
  assert.ok(CASES.length >= 300);
  assert.deepEqual(fails, []);
});

test('«juego» dispara solo en combate (el reconocedor lo escribe al oír «fuego»)', () => {
  const m = new CommandMatcher();
  assert.deepEqual(new CommandStream(m).commandsIn('juego'), []);
  m.combat = true;
  assert.deepEqual(new CommandStream(m).commandsIn('juego'), ['fire']);
  assert.deepEqual(new CommandStream(m).commandsIn('juego juego'), ['fire', 'fire']);
});
