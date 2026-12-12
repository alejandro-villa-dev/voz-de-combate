// Detecta el sonido «pushhh» (soplido / siseo) directamente del micrófono.
// Un siseo es ruido de banda ancha con mucha energía aguda y sin tono de voz; las palabras
// tienen energía concentrada en graves/medios. Criterio: proporción de energía sobre 3 kHz
// alta y sostenida al menos `minMs`. Es independiente del idioma y no usa red.

export const HISS_DEFAULTS = {
  minMs: 130, // duración mínima del siseo (corta: el impulso responde casi al instante)
  highRatio: 0.45, // fracción de energía por encima de splitHz
  splitHz: 2800,
  minLevel: 0.005, // nivel RMS mínimo tras la ganancia (descarta silencio)
  gain: 3, // amplificación de la señal antes de analizarla (más sensibilidad)
  cooldownMs: 900, // evita dobles activaciones del mismo soplido
};

/**
 * @param {AudioContext} ctx
 * @param {MediaStream} stream micrófono
 * @param {() => void} onHiss
 */
export function createHissDetector(ctx, stream, onHiss, opts = {}) {
  const cfg = { ...HISS_DEFAULTS, ...opts };
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.3;
  const boost = ctx.createGain();
  boost.gain.value = cfg.gain;
  source.connect(boost).connect(analyser); // no se conecta a la salida: no se oye el micrófono

  const freq = new Float32Array(analyser.frequencyBinCount);
  const time = new Float32Array(analyser.fftSize);
  const binHz = ctx.sampleRate / analyser.fftSize;
  const splitBin = Math.floor(cfg.splitHz / binHz);
  const minBin = Math.floor(150 / binHz);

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

    analyser.getFloatFrequencyData(freq);
    let low = 0;
    let high = 0;
    for (let i = minBin; i < freq.length; i++) {
      const p = Math.pow(10, freq[i] / 10);
      if (i < splitBin) low += p;
      else high += p;
    }
    const ratio = high / (low + high + 1e-12);
    const now = performance.now();
    if (rms > cfg.minLevel && ratio > cfg.highRatio) {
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
    stop() {
      running = false;
      source.disconnect();
    },
  };
}
