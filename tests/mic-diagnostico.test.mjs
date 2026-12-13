import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseLevels, barPercent } from '../src/voice/voice-check.js';
import { micErrorStatus, sensitivityOptions, SENSITIVITY } from '../src/voice/voice-input.js';

test('sensibilidad: más % = umbrales más bajos en los tres oídos; 100 % = valores de fábrica', () => {
  const base = sensitivityOptions(100);
  const up = sensitivityOptions(SENSITIVITY.default);
  assert.equal(SENSITIVITY.default, 130); // versión 1.2: micrófono al 130 % por defecto
  assert.ok(up.seg.startDb < base.seg.startDb);
  assert.ok(up.seg.nearDb > base.seg.nearDb);
  assert.ok(up.hiss.riseFactor < base.hiss.riseFactor && up.hiss.minLevel < base.hiss.minLevel);
  assert.ok(Math.abs(up.sensitivity - 1.3) < 1e-9);
  assert.equal(sensitivityOptions(999).sensitivity, 2); // se limita al rango
});
import { LevelMeter } from '../src/voice/level-meter.js';

const db = (d) => 10 ** (d / 20); // dB → RMS

test('diagnóstico: voz clara, voz tapada por la TV, voz baja, saturada y ruido sin hablar', () => {
  assert.equal(diagnoseLevels(db(-60), db(-25)).tone, 'good');
  assert.match(diagnoseLevels(db(-35), db(-26)).text, /apenas supera el ruido/);
  assert.match(diagnoseLevels(db(-70), db(-50)).text, /muy bajo/);
  assert.match(diagnoseLevels(db(-50), db(-3)).text, /saturado/);
  const quietTv = diagnoseLevels(db(-35), db(-33));
  assert.equal(quietTv.speaking, false);
  assert.match(quietTv.text, /ruido de fondo/);
  assert.equal(diagnoseLevels(db(-65), db(-63)).tone, '');
});

test('medidor: con una película hablando, el fondo es la película y no sus pausas', () => {
  const m = new LevelMeter();
  let t = 0;
  // 5 s: película a −30 dB con pausas a −50 dB un cuarto del tiempo, y una orden corta a −15 dB
  for (let i = 0; i < 500; i++, t += 10) {
    const pause = i % 100 >= 75;
    const order = i >= 200 && i < 230;
    m.push(db(order ? -15 : pause ? -50 : -30), t);
  }
  const { floor, peak } = m.levels();
  assert.ok(Math.abs(20 * Math.log10(floor) + 30) < 1.5, `fondo ${20 * Math.log10(floor)}`);
  assert.ok(peak < db(-15));
  assert.match(diagnoseLevels(floor, db(-20)).text, /justo|apenas/);
});

test('barras en decibeles: vacía en silencio total, llena con sonido fuerte', () => {
  assert.equal(barPercent(0), 0);
  assert.equal(barPercent(db(-10)), 100);
  assert.equal(Math.round(barPercent(db(-40))), 50);
});

test('errores del micrófono con un mensaje para cada causa', () => {
  const e = (name, message = '') => Object.assign(new Error(message), { name });
  assert.deepEqual(micErrorStatus(e('NotAllowedError', 'Permission denied')), ['denied']);
  assert.deepEqual(micErrorStatus(e('NotAllowedError', 'Permission denied by system')), ['denied-system']);
  assert.deepEqual(micErrorStatus(e('NotFoundError')), ['nomic']);
  assert.deepEqual(micErrorStatus(e('NotReadableError', 'Could not start audio source')), ['busy']);
  assert.deepEqual(micErrorStatus(e('SecurityError')), ['insecure']);
  assert.deepEqual(micErrorStatus(e('RareError', 'algo raro')), ['error', 'algo raro']);
});
