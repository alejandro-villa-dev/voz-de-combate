import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateThreshold } from '../src/voice/voice-filter.js';

test('«normal» sin calibrar no corta nada', () => {
  assert.equal(gateThreshold({ noise: 0.01, voiceLevel: 0, level: 'normal' }), null);
});

test('con la voz calibrada, una TV más baja queda bajo el umbral y la voz cercana encima', () => {
  const voiceLevel = 0.3; // el jugador, cerca del micrófono
  for (const level of ['normal', 'fuerte']) {
    const t = gateThreshold({ noise: 0.01, voiceLevel, level });
    assert.ok(0.06 < t, `${level}: la TV (0,06) no pasa`);
    assert.ok(0.3 > t, `${level}: la voz del jugador (0,3) pasa`);
  }
});

test('«fuerte» exige más que «normal» y nunca baja del ruido de fondo', () => {
  const n = gateThreshold({ noise: 0.02, voiceLevel: 0.2, level: 'normal' });
  const f = gateThreshold({ noise: 0.02, voiceLevel: 0.2, level: 'fuerte' });
  assert.ok(f > n);
  assert.ok(gateThreshold({ noise: 0.05, voiceLevel: 0, level: 'fuerte' }) >= 0.15);
});
