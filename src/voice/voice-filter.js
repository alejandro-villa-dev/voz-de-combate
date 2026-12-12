// Filtro de voz para el reconocedor: limpia el audio del micrófono ANTES de que lo escuche
// el reconocedor del navegador (SpeechRecognition.start(audioTrack), Chrome/Edge recientes).
//
// Niveles:
//  - 'off'     sin filtro: el reconocedor abre el micrófono por su cuenta (como antes)
//  - 'normal'  reducción de ruido del navegador + corte de graves (zumbido del ventilador, golpes)
//              + puerta de voz cercana cuando ya se calibró la voz del jugador
//  - 'fuerte'  puerta siempre activa y más exigente: solo pasa el audio claramente más fuerte que
//              el ruido de fondo y cercano al volumen de la voz del jugador
//
// Voz cercana: el jugador habla cerca del micrófono; una TV, una película u otras personas llegan
// bastante más bajo. Al reconocer una orden en la prueba de voz se mide el volumen de la voz del
// jugador; desde ahí la puerta no deja pasar lo que llegue muy por debajo de ese volumen.
//
// Todo corre en el navegador del jugador: no usa servidores ni genera costos.

import { LevelMeter } from './level-meter.js';

export const NOISE_FILTER_LEVELS = ['off', 'normal', 'fuerte'];

export const GATE_DEFAULTS = {
  highpassHz: 150, // por debajo casi no hay voz útil; sí zumbidos de ventilador y golpes
  lookaheadMs: 40, // el audio se retrasa un poco para que la puerta abra antes de la palabra
  minOpen: 0.004, // nivel absoluto mínimo para abrir
  holdMs: 350, // se mantiene abierta tras la última sílaba (no corta finales de palabra)
  closedGain: 0, // ganancia con la puerta cerrada
  makeupGain: 2, // ganancia fija (reemplaza la ganancia automática, que subía la TV en silencio)
  peakWindowMs: 1500, // ventana para medir el volumen de la última orden dicha
  // por nivel: cuántas veces el ruido de fondo, y qué fracción de la voz calibrada
  noiseFactor: { normal: 2.5, fuerte: 3 },
  nearFactor: { normal: 0.3, fuerte: 0.45 },
};

/**
 * Umbral de apertura de la puerta (función pura, probada aparte).
 * @param {{noise:number, voiceLevel:number, level:'normal'|'fuerte'}} s
 * @returns {number|null} nivel RMS a superar, o null si la puerta queda siempre abierta
 */
export function gateThreshold({ noise, voiceLevel, level }, cfg = GATE_DEFAULTS) {
  if (level === 'normal' && !voiceLevel) return null; // sin calibrar, «normal» no corta nada
  const byNoise = noise * cfg.noiseFactor[level];
  const byVoice = voiceLevel ? voiceLevel * cfg.nearFactor[level] : 0;
  return Math.max(cfg.minOpen, byNoise, byVoice);
}

/**
 * @param {AudioContext} ctx
 * @param {MediaStream} stream micrófono (con reducción de ruido del navegador, sin ganancia automática)
 * @param {'normal'|'fuerte'} level
 */
export function createVoiceFilter(ctx, stream, level, opts = {}) {
  const cfg = { ...GATE_DEFAULTS, ...opts };
  const source = ctx.createMediaStreamSource(stream);
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = cfg.highpassHz;
  highpass.Q.value = 0.7;
  const delay = ctx.createDelay(0.2);
  delay.delayTime.value = cfg.lookaheadMs / 1000;
  const gate = ctx.createGain();
  gate.gain.value = 1;
  const makeup = ctx.createGain();
  makeup.gain.value = cfg.makeupGain;
  const out = ctx.createMediaStreamDestination();
  source.connect(highpass).connect(delay).connect(gate).connect(makeup).connect(out);

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  highpass.connect(analyser); // mide antes del retraso: la puerta se adelanta a la voz
  const buf = new Float32Array(analyser.fftSize);

  const started = performance.now();
  const recent = []; // [{t, rms}] de la última ventana, para medir la voz del jugador
  let running = true;
  let open = true;
  let noiseRms = 0;
  let voiceLevel = 0;
  let lastLoud = 0;
  let timer = 0;
  const meter = new LevelMeter();

  const loop = () => {
    if (!running) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();
    recent.push({ t: now, rms });
    meter.push(rms, now);
    while (recent.length && now - recent[0].t > cfg.peakWindowMs) recent.shift();

    const warming = now - started < 600;
    const base = gateThreshold({ noise: noiseRms, voiceLevel, level }, cfg);
    // Más sensibilidad = la puerta se abre con menos volumen
    const threshold = base === null ? null : base / (cfg.sensitivity ?? 1);
    const loud = threshold === null ? true : !warming && rms > threshold;
    if (loud) lastLoud = now;
    // El fondo se aprende de lo que no pasa la puerta (rápido al inicio, luego ~2 s)
    if (threshold === null || !loud) noiseRms += (rms - noiseRms) * (warming ? 0.15 : 0.01);
    const shouldOpen = threshold === null || now - lastLoud < cfg.holdMs;
    if (shouldOpen !== open) {
      open = shouldOpen;
      // abre al instante (ataque 3 ms), cierra suave (60 ms) para no cortar en seco
      gate.gain.setTargetAtTime(open ? 1 : cfg.closedGain, ctx.currentTime, open ? 0.003 : 0.06);
    }
    timer = setTimeout(loop, 10);
  };
  loop();

  return {
    track: out.stream.getAudioTracks()[0],
    isOpen: () => open,
    noise: () => noiseRms,
    /** Volumen máximo de los últimos ~1,5 s (la orden que se acaba de decir). */
    recentPeak: () => recent.reduce((m, r) => Math.max(m, r.rms), 0),
    /** Ruido de fondo y pico reciente, sin ganancia automática (lo que oye el reconocedor). */
    levels: () => meter.levels(),
    /** Fija el volumen de referencia de la voz del jugador (0 = sin calibrar). */
    setVoiceLevel(v) {
      voiceLevel = v > 0 ? v : 0;
    },
    stop() {
      running = false;
      clearTimeout(timer);
      source.disconnect();
      out.stream.getTracks().forEach((t) => t.stop());
    },
  };
}
