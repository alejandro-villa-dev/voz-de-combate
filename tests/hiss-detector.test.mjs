import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHissDetector } from '../src/voice/hiss-detector.js';

// Micrófono simulado: «scene» define el volumen y la energía grave/aguda del momento.
function fakeMic(scene) {
  const ctx = {
    sampleRate: 48000,
    createMediaStreamSource: () => ({ connect: (n) => n, disconnect() {} }),
    createGain: () => ({ gain: { value: 1 }, connect: (n) => n }),
    createAnalyser: () => ({
      fftSize: 1024,
      frequencyBinCount: 512,
      getFloatTimeDomainData(a) {
        a.fill(scene.rms);
      },
      getFloatFrequencyData(a) {
        const binHz = 48000 / 1024;
        const split = Math.floor(2800 / binHz);
        const voiced = Math.floor(900 / binHz);
        for (let i = 0; i < a.length; i++) {
          const p = i < voiced && scene.voiced ? scene.voiced : i < split ? scene.low : scene.high;
          a[i] = 10 * Math.log10(p + 1e-15);
        }
      },
    }),
  };
  return ctx;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FAN = { rms: 0.02, low: 1e-6, high: 2e-6 }; // ventilador: siseo suave y constante
const HISS = { rms: 0.08, low: 2e-6, high: 4e-5 }; // soplido «pushhh» cerca del micrófono

test('el ventilador constante no activa el impulso; un soplido por encima del fondo sí', async () => {
  const scene = { ...FAN };
  let hits = 0;
  const d = createHissDetector(fakeMic(scene), {}, () => hits++);
  await wait(1600);
  assert.equal(hits, 0, 'el ventilador solo no cuenta');
  Object.assign(scene, HISS);
  await wait(350);
  Object.assign(scene, FAN);
  d.stop();
  assert.equal(hits, 1, 'el soplido sí cuenta');
});

test('mientras suena un efecto del juego no se cuenta el soplido', async () => {
  const scene = { ...FAN };
  let hits = 0;
  let busy = false;
  const d = createHissDetector(fakeMic(scene), {}, () => hits++, { isOutputBusy: () => busy });
  await wait(1000);
  busy = true; // explosión por los parlantes
  Object.assign(scene, HISS);
  await wait(350);
  d.stop();
  assert.equal(hits, 0);
});

test('decir «piii…um» (vocal aguda) no se confunde con el soplido', async () => {
  const scene = { ...FAN };
  let hits = 0;
  const d = createHissDetector(fakeMic(scene), {}, () => hits++);
  await wait(1000);
  // la «i» tiene agudos fuertes, pero también mucha energía grave (tono de voz)
  Object.assign(scene, { rms: 0.09, voiced: 2e-3, low: 2e-5, high: 4e-5 });
  await wait(400);
  d.stop();
  assert.equal(hits, 0);
});
