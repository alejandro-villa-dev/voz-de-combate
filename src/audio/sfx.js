// Efectos de sonido sintetizados con Web Audio (canal 'sfx').
// Regla de diseño: el disparo NO usa un barrido tonal descendente tipo "piu", para que
// el reconocedor de voz no lo confunda con la orden «pium». Es un golpe seco de ruido.

import { getContext, getBus, getNoiseBuffer } from './audio-engine.js';

function ready() {
  const ctx = getContext();
  const bus = getBus('sfx');
  return ctx && bus ? { ctx, bus } : null;
}

/** Oscilador con envolvente de volumen y barrido de frecuencia opcional. */
function tone(ctx, out, { type = 'square', freq, freqEnd, start, dur, vol = 0.3, attack = 0.005 }) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** Ráfaga de ruido filtrado con envolvente. */
function noise(ctx, out, { start, dur, vol = 0.4, filter = 'lowpass', freq = 1200, freqEnd, q = 1, attack = 0.003 }) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer();
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, start);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(out);
  src.start(start, Math.random() * 0.5);
  src.stop(start + dur + 0.02);
}

const SFX = {
  /** Disparo del cañón: golpe seco corto (se repite 6 veces por segundo). */
  shot(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 0.05, vol: 0.25, filter: 'bandpass', freq: 2600, q: 0.8 });
    tone(ctx, out, { type: 'sine', freq: 140, freqEnd: 55, start: t, dur: 0.07, vol: 0.35 });
  },

  /** Impacto de un disparo sobre un enemigo. */
  hit(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 0.12, vol: 0.35, freq: 3000, freqEnd: 400 });
    tone(ctx, out, { type: 'square', freq: 220, freqEnd: 110, start: t, dur: 0.08, vol: 0.12 });
  },

  /** Enemigo destruido. */
  explosion(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 0.6, vol: 0.6, freq: 1800, freqEnd: 120, attack: 0.002 });
    tone(ctx, out, { type: 'sine', freq: 90, freqEnd: 35, start: t, dur: 0.5, vol: 0.5 });
  },

  /** El avión del jugador recibe un disparo (sin perder la vida todavía). */
  playerHit(ctx, out, t) {
    tone(ctx, out, { type: 'square', freq: 330, freqEnd: 180, start: t, dur: 0.12, vol: 0.2 });
    noise(ctx, out, { start: t, dur: 0.1, vol: 0.3, filter: 'bandpass', freq: 1500, q: 2 });
  },

  /** El jugador pierde una vida. */
  lifeLost(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 0.8, vol: 0.5, freq: 900, freqEnd: 80 });
    [523, 392, 311, 233].forEach((f, i) =>
      tone(ctx, out, { type: 'square', freq: f, start: t + i * 0.11, dur: 0.14, vol: 0.18 }),
    );
  },

  /** Recarga PIUM completa (al terminar los 2 s de recarga). */
  reloadDone(ctx, out, t) {
    tone(ctx, out, { type: 'square', freq: 660, start: t, dur: 0.07, vol: 0.15 });
    tone(ctx, out, { type: 'square', freq: 990, start: t + 0.07, dur: 0.14, vol: 0.15 });
  },

  /** Inicio de la recarga: trinquete mecánico corto. */
  itemPickup(ctx, out, t) {
    // arpegio ascendente corto
    [523, 659, 784, 1047].forEach((f, i) => tone(ctx, out, { type: 'square', freq: f, start: t + i * 0.05, dur: 0.07, vol: 0.13 }));
  },
  reloadStart(ctx, out, t) {
    for (let i = 0; i < 3; i++) {
      noise(ctx, out, { start: t + i * 0.06, dur: 0.03, vol: 0.2, filter: 'highpass', freq: 3500 });
    }
  },

  /** «pium» rechazado: arma bloqueada. */
  locked(ctx, out, t) {
    tone(ctx, out, { type: 'square', freq: 150, start: t, dur: 0.12, vol: 0.12 });
  },

  /** Lanzamiento de bomba. */
  bombLaunch(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 0.35, vol: 0.3, filter: 'bandpass', freq: 600, freqEnd: 1800, q: 2 });
  },

  /** Detonación de la bomba. */
  bombBlast(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 1.2, vol: 0.8, freq: 2500, freqEnd: 60, attack: 0.002 });
    tone(ctx, out, { type: 'sine', freq: 70, freqEnd: 28, start: t, dur: 1.0, vol: 0.7 });
  },

  /** Impulso hacia delante (~2 s). */
  boost(ctx, out, t) {
    noise(ctx, out, { start: t, dur: 1.8, vol: 0.35, filter: 'bandpass', freq: 400, freqEnd: 2200, q: 1.5, attack: 0.08 });
    tone(ctx, out, { type: 'sawtooth', freq: 80, freqEnd: 160, start: t, dur: 1.6, vol: 0.08, attack: 0.1 });
  },

  /** Misión superada. */
  victory(ctx, out, t) {
    const notes = [523, 659, 784, 1047, 784, 1047];
    const times = [0, 0.12, 0.24, 0.36, 0.56, 0.68];
    notes.forEach((f, i) =>
      tone(ctx, out, { type: 'square', freq: f, start: t + times[i], dur: i === 5 ? 0.6 : 0.14, vol: 0.16 }),
    );
    tone(ctx, out, { type: 'triangle', freq: 131, start: t, dur: 1.3, vol: 0.3 });
  },

  /** Fin de partida. */
  defeat(ctx, out, t) {
    [392, 370, 349, 330].forEach((f, i) =>
      tone(ctx, out, { type: 'square', freq: f, start: t + i * 0.3, dur: i === 3 ? 0.9 : 0.28, vol: 0.15 }),
    );
    tone(ctx, out, { type: 'triangle', freq: 98, start: t, dur: 2.0, vol: 0.3 });
  },

  /** Clic de menú. */
  uiClick(ctx, out, t) {
    tone(ctx, out, { type: 'square', freq: 880, start: t, dur: 0.04, vol: 0.1 });
  },
};

export const SFX_NAMES = Object.keys(SFX);

/** Reproduce un efecto por nombre. No hace nada si el audio aún no está desbloqueado. */
export function playSfx(name) {
  const r = ready();
  const fn = SFX[name];
  if (!r || !fn) return;
  fn(r.ctx, r.bus, r.ctx.currentTime + 0.001);
}
