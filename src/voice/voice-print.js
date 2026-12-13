// Huella de voz en vivo: escucha el micrófono, detecta cada palabra dicha cerca y la compara con
// las muestras del jugador (kws-core). Decide mientras todavía hablas (~0,2 s) y, si no alcanzó,
// al terminar la palabra. No usa internet ni servicios externos: funciona en cualquier navegador
// con micrófono (Chrome, Edge, Firefox, Safari).

import { FRAME, HOP, frameDb, frameFeatures, Segmenter } from './kws-core.js';
import { baseCmd } from './voice-profiles.js';

const loaded = new WeakSet(); // AudioContext que ya cargaron el worklet

/** ¿El navegador puede usar la huella de voz? */
export function isVoicePrintSupported(ctx) {
  return Boolean(ctx?.audioWorklet && window.AudioWorkletNode);
}

/**
 * @param {AudioContext} ctx
 * @param {MediaStream} stream micrófono sin ganancia automática (el volumen debe ser estable)
 * @param {object} o
 * @param {(cmd:string, info:object)=>void} o.onCommand orden reconocida
 * @param {(segment:{feats:Float32Array[], peakDb:number, frames:number, t:number})=>void} [o.onSegment]
 */
export async function createVoicePrint(ctx, stream, { onCommand, onSegment = () => {}, segment = {} }) {
  if (!loaded.has(ctx)) {
    await ctx.audioWorklet.addModule(new URL('./kws-worklet.js', import.meta.url));
    loaded.add(ctx);
  }
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'vdc-down16k', { numberOfInputs: 1, numberOfOutputs: 0 });
  source.connect(node);

  const seg = new Segmenter(segment); // umbrales según la sensibilidad elegida
  let model = null; // KeywordModel del jugador; null = solo escucha (prueba de voz)
  let buf = new Float32Array(FRAME * 4);
  let len = 0;
  let fired = false;
  let early = true;
  let liveFrames = 0;
  let lastActivity = -Infinity;
  let running = true;

  const audioListeners = new Set(); // otros que usan el mismo audio a 16 kHz (Vosk)
  let maxMs = 0; // lo más que tardó procesar un trozo de audio (diagnóstico de tirones)
  node.port.onmessage = (ev) => {
    if (!running) return;
    const t0 = performance.now();
    process(ev.data);
    for (const fn of audioListeners) fn(ev.data);
    maxMs = Math.max(maxMs, performance.now() - t0);
  };

  function process(chunk) {
    if (len + chunk.length > buf.length) {
      const bigger = new Float32Array((len + chunk.length) * 2);
      bigger.set(buf.subarray(0, len));
      buf = bigger;
    }
    buf.set(chunk, len);
    len += chunk.length;
    let pos = 0;
    while (pos + FRAME <= len) {
      const fr = buf.subarray(pos, pos + FRAME);
      handle(seg.push(frameDb(fr), frameFeatures(fr)));
      pos += HOP;
    }
    buf.copyWithin(0, pos, len);
    len -= pos;
  }

  function handle(e) {
    if (!e) return;
    const now = performance.now();
    lastActivity = now;
    if (e.type === 'start') {
      fired = false;
      liveFrames = 0;
      return;
    }
    if (e.type === 'frame') {
      // Decisión anticipada cada 40 ms mientras se habla
      if (model && early && !fired && ++liveFrames % 4 === 0) {
        const r = model.classify(e.feats, true);
        if (r.cmd) {
          fired = true;
          onCommand(baseCmd(r.cmd), { ...r, early: true });
        }
      }
      return;
    }
    // Fin de la palabra
    if (e.segment) {
      if (model && !fired) {
        const r = model.classify(e.segment.feats);
        if (r.cmd) onCommand(baseCmd(r.cmd), { ...r, early: false });
      }
      onSegment({ ...e.segment, t: now });
    }
    fired = false;
  }

  return {
    /** Modelo del jugador (o null para solo escuchar). */
    setModel(m) {
      model = m;
    },
    getModel: () => model,
    /** Recibe el audio del micrófono ya a 16 kHz. Devuelve cómo dejar de recibirlo. */
    onAudio(fn) {
      audioListeners.add(fn);
      return () => audioListeners.delete(fn);
    },
    /**
     * ¿Decidir mientras hablas? Rápido, pero a veces se adelanta con la orden equivocada; cuando
     * el reconocedor del navegador funciona, la huella espera a que termines la palabra.
     */
    setEarly(v) {
      early = Boolean(v);
    },
    /** Volumen típico de la voz del jugador (dB): lo que llegue mucho más bajo se ignora. */
    setVoiceDb(db) {
      seg.voiceDb = Number.isFinite(db) ? db : null;
    },
    /** ¿Alguien habló cerca del micrófono en los últimos `ms`? (para filtrar lo que oye Chrome) */
    heardRecently(ms = 1500) {
      return seg.active != null || performance.now() - lastActivity < ms;
    },
    noiseDb: () => seg.noiseDb,
    /** Lo más que tardó procesar audio desde la última consulta, en ms (y se reinicia). */
    takeMaxMs() {
      const m = maxMs;
      maxMs = 0;
      return m;
    },
    stop() {
      running = false;
      node.port.onmessage = null;
      try {
        source.disconnect();
      } catch {
        /* ya desconectado */
      }
    },
  };
}
