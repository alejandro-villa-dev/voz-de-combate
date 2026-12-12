// Detecta el sonido «pushhh» (soplido / siseo) directamente del micrófono.
// Un siseo es ruido de banda ancha con mucha energía aguda y sin tono de voz; las palabras
// tienen energía concentrada en graves/medios. Criterio: proporción de energía sobre 3 kHz
// alta y sostenida al menos `minMs`. Es independiente del idioma y no usa red.

import { LevelMeter } from './level-meter.js';

export const HISS_DEFAULTS = {
  minMs: 150, // duración mínima del siseo (corta: el impulso responde casi al instante)
  highRatio: 0.5, // fracción de energía por encima de splitHz
  maxVoiced: 0.12, // fracción máxima de energía grave (150–900 Hz): las vocales tienen mucha, el «shhh» casi nada
  splitHz: 2800,
  minLevel: 0.005, // nivel RMS mínimo tras la ganancia (descarta silencio)
  gain: 3, // amplificación de la señal antes de analizarla (más sensibilidad)
  riseFactor: 6, // el agudo debe ser ~6× (≈ +8 dB) el ruido de fondo medido (ventilador, aire…)
  rmsFactor: 2, // y el volumen, el doble del fondo
  warmupMs: 800, // al empezar solo mide el ruido de fondo
  cooldownMs: 900, // evita dobles activaciones del mismo soplido
};

/**
 * Ruido de fondo: los sonidos constantes (ventilador del notebook, aire acondicionado, la música)
 * se van promediando y quedan como «fondo». Un soplido se reconoce porque sube de golpe muy por
 * encima de ese fondo, no por su volumen absoluto.
 *
 * @param {AudioContext} ctx
 * @param {MediaStream} stream micrófono
 * @param {() => void} onHiss
 * @param {object} [opts] HISS_DEFAULTS + isOutputBusy(): true mientras suena un efecto del juego
 */
export function createHissDetector(ctx, stream, onHiss, opts = {}) {
  const cfg = { ...HISS_DEFAULTS, ...opts };
  const source = ctx.createMediaStreamSource(stream);
  const boost = ctx.createGain();
  boost.gain.value = cfg.gain;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.3;
  source.connect(boost).connect(analyser); // no se conecta a la salida: no se oye el micrófono

  const freq = new Float32Array(analyser.frequencyBinCount);
  const time = new Float32Array(analyser.fftSize);
  const binHz = ctx.sampleRate / analyser.fftSize;
  const splitBin = Math.floor(cfg.splitHz / binHz);
  const minBin = Math.floor(150 / binHz);
  const voicedBin = Math.floor(900 / binHz);

  const started = performance.now();
  let noiseHigh = 0; // energía aguda del fondo
  let noiseRms = 0; // volumen del fondo
  const meter = new LevelMeter();
  let hissSince = 0;
  let lastFire = 0;
  let running = true;
  let lastLevel = 0;

  const loop = () => {
    if (!running) return;
    analyser.getFloatTimeDomainData(time);
    let rms = 0;
    for (let i = 0; i < time.length; i++) rms += time[i] * time[i];
    rms = Math.sqrt(rms / time.length);
    lastLevel = rms;
    meter.push(rms / cfg.gain, performance.now()); // barras de diagnóstico (si no hay filtro de voz)

    analyser.getFloatFrequencyData(freq);
    let low = 0;
    let high = 0;
    let voiced = 0; // graves de la voz (tono y primer formante de las vocales)
    for (let i = minBin; i < freq.length; i++) {
      const p = Math.pow(10, freq[i] / 10);
      if (i < splitBin) low += p;
      else high += p;
      if (i < voicedBin) voiced += p;
    }
    const total = low + high + 1e-12;
    const ratio = high / total;
    const isVoice = voiced / total > cfg.maxVoiced; // «piii», «iii»: vocal aguda, no es soplido
    const now = performance.now();
    const warming = now - started < cfg.warmupMs;
    const gameSound = cfg.isOutputBusy?.() ?? false;

    const candidate =
      !warming &&
      !gameSound &&
      rms > Math.max(cfg.minLevel, noiseRms * cfg.rmsFactor) &&
      ratio > cfg.highRatio &&
      !isVoice &&
      high > noiseHigh * cfg.riseFactor;

    // El fondo se aprende de lo que no es soplido (~1,5 s); si algo «sopla» sin parar
    // (un ventilador que acelera) también termina entrando al fondo, más despacio.
    if (!gameSound) {
      const a = warming ? 0.1 : candidate ? 0.002 : 0.01;
      noiseHigh += (high - noiseHigh) * a;
      noiseRms += (rms - noiseRms) * a;
    }

    if (candidate) {
      if (!hissSince) hissSince = now;
      if (now - hissSince >= cfg.minMs && now - lastFire > cfg.cooldownMs) {
        lastFire = now;
        hissSince = 0;
        onHiss();
      }
    } else {
      hissSince = 0;
    }
    setTimeout(loop, 15); // ~66 Hz, independiente del frame rate
  };
  loop();

  return {
    /** Nivel RMS actual del micrófono (para el indicador de micrófono del HUD). */
    level: () => lastLevel,
    /** Nivel del ruido de fondo medido (diagnóstico). */
    noise: () => noiseRms,
    /** Ruido de fondo (piso) y pico reciente del micrófono, en RMS. */
    levels: () => meter.levels(),
    stop() {
      running = false;
      source.disconnect();
    },
  };
}
