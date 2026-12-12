// Música chiptune en bucle generada en tiempo real (canal 'music').
// Cada tema es una progresión de acordes + patrones; el secuenciador programa notas con
// antelación (lookahead) para que no dependa del frame rate del juego.
// La melodía pasa por un filtro paso-bajo para dejar espacio a la voz del jugador.

import { getContext, getBus, getNoiseBuffer } from './audio-engine.js';

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CHORD = { maj: [0, 4, 7], min: [0, 3, 7], sus: [0, 5, 7] };

// Notación: progresión de [raíz MIDI, calidad] por compás; melody = 16 pasos por compás
// con semitonos relativos a la raíz (null = silencio).
export const THEMES = {
  menu: {
    bpm: 96,
    progression: [[57, 'min'], [53, 'maj'], [48, 'maj'], [55, 'maj']],
    bass: 'half',
    arp: 'up',
    drums: 'soft',
    melody: [12, null, null, 15, null, 19, null, null, 17, null, 15, null, 12, null, null, null],
  },
  tierra: {
    bpm: 132,
    progression: [[52, 'min'], [52, 'min'], [48, 'maj'], [50, 'maj']],
    bass: 'drive',
    arp: 'updown',
    drums: 'rock',
    melody: [12, null, 12, 15, null, 17, 19, null, 19, null, 17, 15, null, 12, 10, null],
  },
  mar: {
    bpm: 112,
    progression: [[50, 'min'], [55, 'maj'], [48, 'maj'], [57, 'min']],
    bass: 'swing',
    arp: 'wave',
    drums: 'shuffle',
    melody: [12, null, null, 14, 15, null, null, 19, null, null, 17, null, 15, null, 14, null],
  },
  // Entra a los 2:50 de cada misión, junto con el jefe
  boss: {
    bpm: 152,
    progression: [[45, 'min'], [46, 'maj'], [45, 'min'], [52, 'maj']],
    bass: 'drive',
    arp: 'updown',
    drums: 'rock',
    melody: [12, 12, null, 15, null, 13, 12, null, 12, 12, null, 18, null, 17, 15, 13],
    leadAlways: true,
  },
  // Pantalla de felicidades al terminar la campaña
  final: {
    bpm: 104,
    progression: [[48, 'maj'], [53, 'maj'], [55, 'maj'], [48, 'maj']],
    bass: 'half',
    arp: 'up',
    drums: 'soft',
    melody: [12, null, 16, null, 19, null, 24, null, 19, null, 16, null, 17, null, 19, null],
    leadAlways: true,
  },
  espacio: {
    bpm: 120,
    progression: [[45, 'min'], [45, 'sus'], [41, 'maj'], [43, 'sus']],
    bass: 'pulse',
    arp: 'wide',
    drums: 'space',
    melody: [19, null, null, null, 17, null, 15, null, null, null, 12, null, 14, null, null, null],
  },
};

const DRUMS = {
  // k = bombo, s = caja, h = charles (16 pasos)
  soft:    { k: [0, 8],            s: [],        h: [4, 12] },
  rock:    { k: [0, 6, 8, 10],     s: [4, 12],   h: [0, 2, 4, 6, 8, 10, 12, 14] },
  shuffle: { k: [0, 7, 10],        s: [4, 12],   h: [0, 3, 6, 8, 11, 14] },
  space:   { k: [0, 8],            s: [12],      h: [2, 6, 10, 14] },
};

let state = null; // { theme, step, nextTime, timer, nodes }

function voice(ctx, out, type, freq, t, dur, vol) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.setValueAtTime(vol, t + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function drum(ctx, out, kind, t) {
  if (kind === 'k') {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.17);
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer();
  const f = ctx.createBiquadFilter();
  f.type = kind === 'h' ? 'highpass' : 'bandpass';
  f.frequency.value = kind === 'h' ? 7000 : 1800;
  const g = ctx.createGain();
  const dur = kind === 'h' ? 0.03 : 0.12;
  g.gain.setValueAtTime(kind === 'h' ? 0.08 : 0.22, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

function arpNote(style, tones, step) {
  const seq = {
    up: [0, 1, 2, 3],
    updown: [0, 1, 2, 3, 2, 1],
    wave: [0, 2, 1, 3, 1, 2],
    wide: [0, 2, 3, 1],
  }[style];
  const idx = seq[step % seq.length];
  const ext = [...tones, tones[0] + 12];
  return ext[idx] + 12;
}

function scheduleStep(ctx, nodes, theme, step, t) {
  const stepDur = 60 / theme.bpm / 4;
  const bar = Math.floor(step / 16) % theme.progression.length;
  const s = step % 16;
  const [root, quality] = theme.progression[bar];
  const tones = CHORD[quality].map((i) => root + i);

  // Bajo
  const bassHit = {
    half: s % 8 === 0,
    drive: s % 2 === 0,
    swing: [0, 3, 6, 8, 11, 14].includes(s),
    pulse: s % 4 === 0,
  }[theme.bass];
  if (bassHit) {
    const n = theme.bass === 'drive' && s % 4 === 2 ? root - 12 + 12 : root - 12;
    voice(ctx, nodes.bass, 'triangle', midi(n), t, stepDur * (theme.bass === 'half' ? 7 : 1.8), 0.32);
  }

  // Arpegio (cada 1/16)
  if (theme.arp !== 'none') {
    voice(ctx, nodes.arp, 'square', midi(arpNote(theme.arp, tones, s)), t, stepDur * 0.9, 0.045);
  }

  // Melodía (filtrada), entra a partir del segundo ciclo de la progresión y alterna ciclos
  const cycle = Math.floor(step / (16 * theme.progression.length));
  const m = theme.melody[s];
  if (m != null && (theme.leadAlways || cycle % 2 === 1)) {
    voice(ctx, nodes.lead, 'square', midi(root + m), t, stepDur * 1.8, 0.07);
  }

  // Batería
  const d = DRUMS[theme.drums];
  for (const k of ['k', 's', 'h']) if (d[k].includes(s)) drum(ctx, nodes.drums, k, t);
}

/** Inicia (o cambia a) un tema: 'menu' | 'tierra' | 'mar' | 'espacio'. */
export function playMusic(name) {
  const ctx = getContext();
  const bus = getBus('music');
  const theme = THEMES[name];
  if (!ctx || !bus || !theme) return;
  if (state?.name === name) return;
  stopMusic();

  // Mezcla propia del tema, con fundido de entrada
  const mix = ctx.createGain();
  mix.gain.setValueAtTime(0.0001, ctx.currentTime);
  mix.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.6);
  mix.connect(bus);
  const leadFilter = ctx.createBiquadFilter();
  leadFilter.type = 'lowpass';
  leadFilter.frequency.value = 2200;
  leadFilter.connect(mix);
  const nodes = { mix, bass: mix, arp: leadFilter, lead: leadFilter, drums: mix };

  state = { name, theme, step: 0, nextTime: ctx.currentTime + 0.05, nodes, timer: 0 };
  const tick = () => {
    if (!state) return;
    const stepDur = 60 / state.theme.bpm / 4;
    while (state.nextTime < ctx.currentTime + 0.12) {
      scheduleStep(ctx, state.nodes, state.theme, state.step, state.nextTime);
      state.nextTime += stepDur;
      state.step++;
    }
  };
  tick();
  state.timer = setInterval(tick, 25);
}

/** Detiene la música con un fundido corto. */
export function stopMusic() {
  const ctx = getContext();
  if (!state || !ctx) {
    state = null;
    return;
  }
  clearInterval(state.timer);
  const { mix } = state.nodes;
  mix.gain.cancelScheduledValues(ctx.currentTime);
  mix.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
  setTimeout(() => mix.disconnect(), 600);
  state = null;
}

export function currentMusic() {
  return state?.name ?? null;
}
