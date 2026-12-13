// Reconocedor de voz Vosk (Apache-2.0) dentro del navegador: no envía audio a ningún servidor
// y funciona en cualquier navegador moderno, con o sin internet (después de la primera descarga).
// Solo escucha una lista cerrada de palabras: elige la orden más parecida a lo que oyó, aunque
// esté gritada, alargada o mal pronunciada («dereeeecha», «isquierda», «bonba»).
// Los archivos (assets/voz/) se bajan con: node tools/get-vosk.mjs

import { log } from '../log.js';

// Palabras de las órdenes → orden. «pium» no existe en su diccionario, pero «pío» sí y es como
// Vosk lo oye («pium», «piu», «piuuum» gritado). «pum» también dispara.
const WORDS = {
  izquierda: 'left',
  pío: 'fire',
  pum: 'fire',
  ataca: 'fire',
  atacar: 'fire',
  ataquen: 'fire',
  derecha: 'right',
  dispara: 'fire',
  disparar: 'fire',
  fuego: 'fire',
  bomba: 'bomb',
  despegar: 'launch',
  despega: 'launch',
  comienza: 'launch',
};
// Señuelos: palabras comunes parecidas a las órdenes. Si Vosk oye «hasta luego», elige «luego»
// (que no hace nada) en vez de forzarlo a «fuego». Con demasiados, se pierden órdenes reales.
/** Palabras de la prueba de voz que Vosk puede confirmar («pium» lo oye como «pío»). */
export const VOSK_WORDS = new Set([...Object.keys(WORDS), 'pium']);

// «pues» y «puedo» sonaban a «fuego», y «tío», «mío», «frío» o «piso» a «pío».
const DECOYS = ['luego', 'juego', 'comer', 'momento', 'hasta', 'vamos', 'casa', 'días', 'película', 'perro', 'luz', 'verdad', 'mañana', 'hora',
  'pues', 'puedo', 'tío', 'mío', 'pie', 'frío', 'río', 'vio', 'piso', 'acaba', 'estaca'];
// Dos listas: en combate solo las órdenes (y «pausa»); en los menús, además, las palabras de
// navegación. Así «salir» o «menú» nunca se cuelan en plena partida.
const PAUSE_WORDS = ['pausa', 'pausar', 'detente'];
const MENU_WORDS = ['jugar', 'nuevo', 'empezar', 'puntuaciones', 'puntuación', 'mejores', 'ajustes', 'configuración', 'opciones',
  'volver', 'vuelve', 'atrás', 'retroceder', 'regresar', 'borrar', 'usuario', 'jugador', 'jugadores', 'uno', 'dos', 'tres',
  'sí', 'no', 'cancelar', 'elegir', 'este', 'listo', 'aceptar', 'rechazar', 'continuar', 'seguir', 'salir', 'menú',
  'otra', 'vez', 'guardar', 'repetir', 'prueba', 'voz', 'de',
  'iniciar', 'sesión', 'cerrar', 'entrar', 'registrarme', 'registro', 'crear', 'cuenta', 'mundial', 'local'];
export const GRAMMARS = {
  game: JSON.stringify([...Object.keys(WORDS), ...PAUSE_WORDS, ...DECOYS, '[unk]']),
  menu: JSON.stringify([...new Set([...Object.keys(WORDS), ...PAUSE_WORDS, ...MENU_WORDS, ...DECOYS]), '[unk]']),
};
const ENGINE_URL = 'assets/voz/vosk.js';
const MODEL_URL = 'assets/voz/modelo-es.tar.gz';
const LOAD_TIMEOUT_MS = 120000; // primera descarga (~42 MB) en conexiones lentas
const CHUNK = 800; // 50 ms de audio por envío al reconocedor
// Una palabra provisional cuenta si Vosk la mantiene este tiempo: a veces adelanta una orden
// (p. ej. «izquierda» al oír «pium» rápido) y la retira al terminar la frase.
export const STABLE_MS = 250;

let modelPromise = null;

function loadEngine() {
  if (window.Vosk) return Promise.resolve(window.Vosk);
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = new URL(ENGINE_URL, document.baseURI).href;
    s.onload = () => (window.Vosk ? ok(window.Vosk) : fail(new Error('vosk.js no definió Vosk')));
    s.onerror = () => fail(new Error(`no se pudo cargar ${ENGINE_URL}`));
    document.head.append(s);
  });
}

/** Descarga (o toma de la caché) el modelo una sola vez por página. */
export function loadVoskModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const t0 = performance.now();
      const Vosk = await loadEngine();
      // El reconocedor corre en un Worker creado desde un blob: necesita la dirección completa
      const url = new URL(MODEL_URL, document.baseURI).href;
      const model = await Promise.race([
        Vosk.createModel(url, -1),
        new Promise((_, fail) => setTimeout(() => fail(new Error('tardó demasiado en cargar')), LOAD_TIMEOUT_MS)),
      ]);
      log.info(`Reconocedor de voz Vosk listo en ${Math.round(performance.now() - t0)} ms (funciona sin enviar audio a internet)`);
      return model;
    })().catch((err) => {
      log.warn(`Reconocedor Vosk no disponible (${err?.message ?? err}): se sigue con el del navegador y la huella de voz`);
      modelPromise = null; // se puede reintentar en el próximo inicio del micrófono
      throw err;
    });
  }
  return modelPromise;
}

/**
 * Convierte los resultados de Vosk (provisionales que se van corrigiendo, y el final de cada frase)
 * en órdenes, sin contar dos veces la misma palabra. Exportado para las pruebas.
 * @param {(cmd:string)=>void} onCommand
 */
export function createWordTracker(onCommand, stableMs = STABLE_MS) {
  let done = 0; // palabras de la frase actual ya contadas
  let seen = []; // [{ word, since }] por posición
  const words = (text) => text.split(' ').filter(Boolean);
  const count = (word) => {
    const cmd = WORDS[word];
    if (cmd) onCommand(cmd);
  };
  return {
    partial(text, now) {
      const list = words(text);
      seen = list.map((word, i) => (seen[i]?.word === word ? seen[i] : { word, since: now }));
      if (list.length < done) done = list.length; // Vosk rehízo la frase: no se repite lo contado
      while (done < list.length && now - seen[done].since >= stableMs) count(list[done++]);
      return list;
    },
    final(text) {
      const list = words(text);
      for (let i = done; i < list.length; i++) count(list[i]);
      done = 0;
      seen = [];
      return list;
    },
  };
}

// Tamaño aproximado de cada archivo (para la barra de progreso de la carga inicial)
const ENGINE_BYTES = 5.8e6;
const MODEL_BYTES = 39.8e6;

/** Descarga un archivo informando el avance (0..1). Lo deja en la caché del navegador. */
async function fetchWithProgress(path, expected, onFraction) {
  const res = await fetch(new URL(path, document.baseURI).href);
  if (!res.ok) throw new Error(`${path} respondió ${res.status}`);
  if (!res.body?.getReader) {
    await res.arrayBuffer();
    return;
  }
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    onFraction(Math.min(1, got / expected));
  }
}

/**
 * Carga inicial: baja el motor y el modelo (o los toma de la caché) y deja el reconocedor listo,
 * antes de mostrar el menú. Así la prueba de voz no tiene que esperar la descarga.
 * @param {(fraction:number, text:string)=>void} onProgress
 */
export async function preloadVosk(onProgress = () => {}) {
  const t0 = performance.now();
  onProgress(0, 'Descargando el reconocedor de voz…');
  await fetchWithProgress(ENGINE_URL, ENGINE_BYTES, (f) => onProgress(0.12 * f, 'Descargando el reconocedor de voz…'));
  await fetchWithProgress(MODEL_URL, MODEL_BYTES, (f) => onProgress(0.12 + 0.73 * f, 'Descargando el modelo de voz en español…'));
  // Preparar el modelo no informa avance: la barra avanza despacio mientras tanto
  let p = 0.85;
  const tick = setInterval(() => onProgress((p += (0.99 - p) * 0.08), 'Preparando el reconocimiento de voz…'), 200);
  try {
    await loadVoskModel();
  } finally {
    clearInterval(tick);
  }
  onProgress(1, '¡Voz lista!');
  log.info(`Carga inicial del reconocedor de voz: ${Math.round(performance.now() - t0)} ms`);
}

export function isVoskSupported() {
  return typeof WebAssembly === 'object' && typeof Worker === 'function';
}

/**
 * Conecta Vosk al audio de la huella de voz (16 kHz).
 * @param {{onAudio:(fn:(chunk:Float32Array)=>void)=>()=>void}} audio
 * @param {object} o
 * @param {(cmd:string)=>void} o.onCommand
 * @param {(text:string, isFinal:boolean)=>void} [o.onTranscript]
 * @param {()=>'game'|'menu'} [o.getMode] qué lista de palabras usar ahora
 */
export async function createVoskInput(audio, { onCommand, onTranscript = () => {}, getMode = () => 'game' }) {
  const model = await loadVoskModel();
  const recs = {};
  let mode = getMode();
  let tracker = createWordTracker(onCommand);
  let lastText = '';
  for (const key of Object.keys(GRAMMARS)) {
    const rec = new model.KaldiRecognizer(16000, GRAMMARS[key]);
    recs[key] = rec;
    // Solo cuenta lo que entrega el reconocedor activo (el otro puede cerrar su última frase)
    rec.on('partialresult', (m) => {
      if (key !== mode) return;
      const list = tracker.partial(m.result.partial ?? '', performance.now());
      const text = list.filter((w) => w !== '[unk]').join(' ');
      if (text && text !== lastText) onTranscript(text, false);
      lastText = text;
    });
    rec.on('result', (m) => {
      if (key !== mode) return;
      const list = tracker.final(m.result.text ?? '');
      const text = list.filter((w) => w !== '[unk]').join(' ');
      if (text) onTranscript(text, true);
      lastText = '';
    });
    rec.on('error', (m) => log.warn('Vosk:', m.error));
  }

  let buf = new Float32Array(CHUNK * 2);
  let len = 0;
  const stopAudio = audio.onAudio((chunk) => {
    if (len + chunk.length > buf.length) {
      const bigger = new Float32Array((len + chunk.length) * 2);
      bigger.set(buf.subarray(0, len));
      buf = bigger;
    }
    buf.set(chunk, len);
    len += chunk.length;
    if (len >= CHUNK) {
      const want = getMode();
      if (want !== mode && recs[want]) {
        recs[mode].retrieveFinalResult(); // cierra la frase a medias del otro modo (se ignora)
        mode = want;
        tracker = createWordTracker(onCommand);
        lastText = '';
      }
      recs[mode].acceptWaveformFloat(buf.slice(0, len), 16000);
      len = 0;
    }
  });
  return {
    stop() {
      stopAudio();
      for (const rec of Object.values(recs)) {
        try {
          rec.remove();
        } catch {
          /* ya eliminado */
        }
      }
    },
  };
}
