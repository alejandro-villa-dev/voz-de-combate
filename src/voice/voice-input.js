// Entrada de voz: Vosk (en el propio navegador) + reconocimiento del navegador (Web Speech API)
// + huella de voz del jugador + detector de siseo para «pushhh».
// Emite órdenes: left | right | fire | bomb | boost. La primera fuente que reconoce una orden la
// ejecuta; las demás, si la confirman, no la repiten.
//
// Nota de privacidad: en Chrome el reconocimiento del navegador puede procesarse en servidores de
// Google. Vosk y la huella de voz funcionan en el equipo, sin enviar audio.

import { prefs } from '../consent.js';
import { log, cmdName } from '../log.js';
import { CommandMatcher, CommandStream, plausibleAlias } from './command-matcher.js';
import { createHissDetector, HISS_DEFAULTS } from './hiss-detector.js';
import { SEG_DEFAULTS } from './kws-core.js';
import { createVoiceFilter, NOISE_FILTER_LEVELS } from './voice-filter.js';
import { createVoicePrint, isVoicePrintSupported } from './voice-print.js';
import { createVoskInput, isVoskSupported } from './vosk-input.js';

const ALIASES_KEY = 'vdc.voiceAliases';
const FILTER_KEY = 'vdc.noiseFilter';

export function loadNoiseFilter() {
  const v = prefs.get(FILTER_KEY);
  return NOISE_FILTER_LEVELS.includes(v) ? v : 'fuerte'; // por defecto: ignora TV y voces lejanas
}

// Sensibilidad del micrófono (Ajustes): 100 % = valores de fábrica; más alto = oye voces y
// soplidos más bajos (y también más ruido); más bajo = solo sonidos fuertes y cercanos.
const SENS_KEY = 'vdc.micSensitivity';
export const SENSITIVITY = { min: 50, max: 200, step: 5, default: 130 };

export function loadSensitivity() {
  const v = Number(prefs.get(SENS_KEY));
  return Number.isFinite(v) && v >= SENSITIVITY.min && v <= SENSITIVITY.max ? v : SENSITIVITY.default;
}

/** Umbrales de cada «oído» del juego para una sensibilidad dada (en %). */
export function sensitivityOptions(pct) {
  const s = Math.max(SENSITIVITY.min, Math.min(SENSITIVITY.max, pct)) / 100;
  return {
    // Soplido: menos volumen y menos subida sobre el fondo para dispararse
    hiss: {
      minLevel: HISS_DEFAULTS.minLevel / s,
      riseFactor: Math.max(1.5, HISS_DEFAULTS.riseFactor / s),
      rmsFactor: Math.max(1.2, HISS_DEFAULTS.rmsFactor / s),
    },
    // Huella: empieza a escuchar más cerca del ruido y acepta voces algo más lejanas
    seg: { startDb: SEG_DEFAULTS.startDb / s, nearDb: SEG_DEFAULTS.nearDb * s },
    // Filtro de Chrome: la puerta de voz se abre con menos volumen
    sensitivity: s,
  };
}

export function loadPersonalAliases() {
  let saved;
  try {
    saved = JSON.parse(prefs.get(ALIASES_KEY) || '{}');
  } catch {
    return {};
  }
  // Versiones anteriores aprendían cualquier palabra repetida («abajo»): se descartan las que no
  // se parecen a su orden.
  const clean = {};
  for (const [cmd, list] of Object.entries(saved ?? {})) {
    const ok = (Array.isArray(list) ? list : []).filter((w) => typeof w === 'string' && plausibleAlias(cmd, w));
    if (ok.length) clean[cmd] = ok;
    const dropped = (Array.isArray(list) ? list : []).filter((w) => !ok.includes(w));
    if (dropped.length) log.info(`Alias descartados para «${cmdName(cmd)}» (no se parecen a la orden): ${dropped.map((w) => `«${w}»`).join(', ')}`);
  }
  if (JSON.stringify(clean) !== JSON.stringify(saved)) savePersonalAliases(clean);
  return clean;
}

export function savePersonalAliases(aliases) {
  try {
    prefs.set(ALIASES_KEY, JSON.stringify(aliases));
  } catch {
    /* sin almacenamiento */
  }
}

export function isSpeechSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * @param {object} o
 * @param {(cmd:string, source:'voice'|'hiss')=>void} o.onCommand
 * @param {(status:string, detail?:string)=>void} [o.onStatus] off|requesting|listening|denied|unsupported|error
 * @param {(text:string, isFinal:boolean)=>void} [o.onTranscript] texto oído (depuración y calibración)
 * @param {()=>Promise<void>|void} [o.onMicOpen] se llama al abrir el micrófono (con el micrófono activo, Chrome
 *   deja encender el sonido sin que el jugador toque nada: aquí se prepara el AudioContext)
 * @param {()=>boolean} [o.voskGameMode] fuera del combate, ¿usar igual la lista de órdenes de combate? (prueba de voz)
 * @param {()=>AudioContext|null} [o.getAudioContext]
 * @param {(info:string)=>void} [o.onGate] órdenes descartadas por el filtro de voz cercana (depuración)
 */
export function createVoiceInput({ onCommand, onStatus = () => {}, onTranscript = () => {}, onGate = () => {}, getAudioContext = () => null, isOutputBusy = () => false, inCombat = () => false, voskGameMode = () => false, onMicOpen = () => {}, lang = 'es-MX' }) {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let matcher = new CommandMatcher(loadPersonalAliases());
  let stream = new CommandStream(matcher);
  let rec = null;
  let active = false;
  let micStream = null;
  let hiss = null;
  let restartTimer = 0;
  let silenceTimer = 0;
  let networkErrors = 0;
  let chromeOk = false; // ¿el reconocedor del navegador está respondiendo?
  let vosk = null; // reconocedor Vosk en vivo (null = cargando o no disponible)
  let voskGen = 0; // invalida un Vosk que termina de cargar cuando ya se cambió de micrófono
  // Con otro reconocedor funcionando, la huella espera a que termines la palabra (se equivoca
  // menos); si es lo único que queda, decide al instante.
  const updateEarly = () => print?.setEarly(!(chromeOk || vosk));
  const setChromeOk = (v) => {
    if (v === chromeOk) return;
    chromeOk = v;
    updateEarly();
    log.debug(v ? 'Reconocedor del navegador activo' : 'Sin reconocedor del navegador');
  };
  let enabled = true; // si es false, se oye pero no se emiten órdenes (p. ej. en calibración)
  let noiseLevel = loadNoiseFilter();
  let sensitivity = loadSensitivity();
  let recMic = null; // micrófono para el reconocedor (con reducción de ruido del navegador)
  let filter = null; // filtro de voz que alimenta al reconocedor
  let trackOk = null; // ¿el navegador acepta start(audioTrack)? null = aún no se sabe
  const voiceSamples = []; // volumen de la voz del jugador en sus últimas órdenes reconocidas
  let voiceLevel = 0;
  let print = null; // huella de voz en vivo
  let printModel = null; // huella del jugador (null = aún sin prueba de voz)
  let printVoiceDb = null;
  let printVoiceDb0 = null; // calibración de la prueba (el umbral nunca baja más de MAX_RELAX_DB de ahí)
  let gateDrops = []; // órdenes de Chrome descartadas hace poco (no se oyó tu voz cerca)
  const segmentListeners = new Set(); // la prueba de voz escucha cada palabra detectada
  const recent = []; // órdenes recientes de cada fuente (para no repetir la misma)
  const DEDUPE_MS = 2000; // Chrome a veces tarda hasta ~1,5 s en entregar una palabra
  const QUIET_DB = -50; // fondo más bajo que esto: no hay TV ni ruido, no hace falta filtrar
  const RELAX_DB = 4; // cuánto se baja el umbral cuando se pierden órdenes seguidas
  const MAX_RELAX_DB = 12;

  async function start() {
    if (active) return;
    // Sin reconocedor del navegador (Firefox, Safari antiguos) igual se juega con la huella de voz
    // Sin getUserMedia: la página no está en https (o el navegador es muy antiguo)
    if (!navigator.mediaDevices?.getUserMedia) {
      log.error('Micrófono: el navegador no permite usarlo aquí', { paginaSegura: window.isSecureContext, direccion: location.origin });
      onStatus(window.isSecureContext === false ? 'insecure' : 'nomic-api');
      return;
    }
    // ¿Hay algún micrófono conectado? (se sabe aun sin permiso)
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (devices.length && !devices.some((d) => d.kind === 'audioinput')) {
        log.error('Micrófono: el equipo no tiene ningún micrófono conectado o habilitado');
        onStatus('nomic');
        return;
      }
    } catch {
      /* no se pudo consultar: se intenta igual */
    }
    onStatus('requesting');
    try {
      // Micrófono con cancelación de eco (la música del juego no se cuela) y ganancia automática
      // (sube las voces bajas). Sin supresión de ruido: borraría el soplido «pushhh».
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      });
    } catch (err) {
      const [status, detail] = micErrorStatus(err);
      log.error(`Micrófono: no se pudo abrir (${err?.name}: ${err?.message}) → ${status}`);
      onStatus(status, detail);
      return;
    }
    log.info('Micrófono abierto:', micStream.getAudioTracks()[0]?.label || '(sin nombre)');
    active = true;
    watchMic();
    try {
      await onMicOpen();
    } catch {
      /* sin sonido del juego: la voz sigue funcionando */
    }
    const ctx = getAudioContext();
    buildHiss();
    await buildFilter();
    if (Rec) {
      await createRecognizer();
      listen();
    } else if (print) {
      showListening(false); // solo huella de voz
    } else {
      active = false;
      onStatus('unsupported');
    }
  }

  function buildHiss() {
    hiss?.stop();
    hiss = null;
    const ctx = getAudioContext();
    if (!ctx || !micStream) return;
    const opts = sensitivityOptions(sensitivity).hiss;
    hiss = createHissDetector(ctx, micStream, () => enabled && onCommand('boost', 'hiss'), { isOutputBusy, ...opts });
  }

  /**
   * Segundo micrófono, ahora sí con reducción de ruido (y aislamiento de voz si el equipo lo
   * ofrece) y sin ganancia automática (volumen estable). Alimenta al filtro de voz (que limpia lo
   * que oye el reconocedor de Chrome) y a la huella de voz. El soplido usa el otro micrófono.
   */
  async function buildFilter() {
    filter?.stop();
    filter = null;
    stopVosk();
    print?.stop();
    print = null;
    recMic?.getTracks().forEach((t) => t.stop());
    recMic = null;
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      recMic = await navigator.mediaDevices.getUserMedia({
        // Sin ganancia automática: subía el volumen en los silencios y con eso la TV de fondo
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, voiceIsolation: true },
      });
    } catch (err) {
      log.warn(`Micrófono filtrado no disponible (${err?.name}): sin filtro de ruido ni huella de voz`);
      return; // sin segundo micrófono: el reconocedor escucha como antes
    }
    const sens = sensitivityOptions(sensitivity);
    if (noiseLevel !== 'off' && trackOk !== false) {
      filter = createVoiceFilter(ctx, recMic, noiseLevel, { sensitivity: sens.sensitivity });
      filter.setVoiceLevel(voiceLevel);
    }
    if (isVoicePrintSupported(ctx)) {
      try {
        print = await createVoicePrint(ctx, recMic, {
          segment: sens.seg,
          onCommand: (cmd) => emit(cmd, 'print'),
          onSegment: (s) => segmentListeners.forEach((fn) => fn(s)),
        });
        print.setModel(printModel);
        print.setVoiceDb(printVoiceDb);
        updateEarly();
        startVosk();
      } catch (err) {
        log.warn('Huella de voz no disponible en este navegador:', err?.message ?? err);
        print = null; // navegador sin AudioWorklet: solo Chrome
      }
    }
  }

  /**
   * Árbitro entre la huella de voz y Chrome: la primera que reconoce una orden la ejecuta al
   * instante; si la otra reconoce la misma orden poco después, no se repite.
   * Con la huella entrenada, lo que oye Chrome solo vale si alguien habló cerca del micrófono
   * (así la TV o una película no mueven el avión).
   */
  /**
   * El navegador entendió una orden pero la huella no oyó tu voz cerca: ¿es la TV o hablas más bajo
   * que en la prueba de voz? En silencio no hay nada que filtrar. Con ruido, si se pierden 2 órdenes
   * en 8 s se baja el umbral de tu voz (hasta 12 dB) y se acepta: el juego se ajusta solo.
   */
  function passGate(now, cmd) {
    if (print.noiseDb() < QUIET_DB) return true;
    gateDrops = gateDrops.filter((t) => now - t < 8000);
    gateDrops.push(now);
    onGate('descartada');
    log.info(`Orden «${cmdName(cmd)}» descartada: el navegador la entendió, pero no se oyó tu voz cerca del micrófono (fondo ${print.noiseDb().toFixed(0)} dB, tu voz calibrada en ${printVoiceDb?.toFixed(0)} dB). Si se repite, el juego baja el umbral solo.`);
    if (gateDrops.length < 2 || printVoiceDb == null) return false;
    const floor = printVoiceDb0 - MAX_RELAX_DB;
    if (printVoiceDb <= floor) return false; // ya no se baja más: puede ser la TV
    printVoiceDb = Math.max(floor, printVoiceDb - RELAX_DB);
    print.setVoiceDb(printVoiceDb);
    gateDrops = [];
    onGate(`umbral de voz bajado a ${printVoiceDb.toFixed(0)} dB`);
    log.info(`Se perdieron órdenes seguidas: umbral de tu voz bajado a ${printVoiceDb.toFixed(0)} dB`);
    return true;
  }

  /** Conecta Vosk al audio de la huella (se descarga la primera vez; luego sale de la caché). */
  function startVosk() {
    if (!print || !isVoskSupported()) return;
    const gen = ++voskGen;
    const audio = print;
    createVoskInput(audio, {
      onCommand: (cmd) => emit(cmd, 'vosk'),
      onTranscript: (text, isFinal) => onTranscript(text, isFinal, 'vosk'),
      getMode: () => (inCombat() || voskGameMode() ? 'game' : 'menu'),
    })
      .then((v) => {
        if (gen !== voskGen || audio !== print) return v.stop(); // el micrófono cambió mientras cargaba
        vosk = v;
        updateEarly();
        if (networkErrors) onStatus('network-vosk'); // el aviso de «sin voz» ya no aplica
      })
      .catch(() => {
        /* ya se avisó en la consola: sigue Chrome + huella */
      });
  }

  function stopVosk() {
    voskGen++;
    vosk?.stop();
    vosk = null;
  }

  function emit(cmd, source) {
    if (!enabled) {
      log.debug(`Orden «${cmdName(cmd)}» ignorada: el reconocimiento está en pausa`);
      return;
    }
    const now = performance.now();
    while (recent.length && now - recent[0].t > DEDUPE_MS) recent.shift();
    // Chrome y Vosk también oyen la TV: con la huella entrenada, solo vale si se oyó tu voz cerca
    const heardByText = source === 'voice' || source === 'vosk';
    if (heardByText && printModel && print && !print.heardRecently(1500) && !passGate(now, cmd)) return;
    // La misma orden de otra fuente que aún no la había dicho: era la misma palabra, no se repite
    const twin = recent.find((r) => r.cmd === cmd && !r.sources.has(source));
    if (twin) {
      twin.sources.add(source);
      return;
    }
    recent.push({ cmd, sources: new Set([source]), t: now });
    onCommand(cmd, source);
  }

  async function createRecognizer() {
    rec = new Rec();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3; // si la 1.ª transcripción no es una orden, se miran las otras
    // Reconocimiento en el dispositivo si el navegador lo ofrece (menos latencia y sin enviar audio).
    try {
      if ('processLocally' in rec && typeof Rec.available === 'function') {
        const avail = await Rec.available({ langs: [lang], processLocally: true });
        if (avail === 'available') rec.processLocally = true;
      }
    } catch {
      /* se usa el modo estándar */
    }

    rec.onresult = (ev) => {
      networkErrors = 0;
      setChromeOk(true);
      matcher.combat = inCombat();
      // Chrome reparte lo que oye en trozos provisionales y los reacomoda mientras hablas
      // («derecha» + «derecha» → «derecha derecha»). Contar por trozo perdía órdenes repetidas:
      // se cuenta sobre el texto completo de la sesión, que solo crece.
      const parts = [];
      for (let i = 0; i < ev.results.length; i++) parts.push(bestAlternative(ev.results[i], matcher));
      const last = ev.results[ev.results.length - 1];
      if (last) onTranscript(parts[parts.length - 1], last.isFinal);
      if (!enabled) return;
      if (last?.isFinal) {
        const said = parts[parts.length - 1].trim();
        if (said && !matcher.matchText(said).length) log.info(`Oí «${said}», pero no es ninguna orden`);
      }
      for (const cmd of stream.pushSession(parts.join(' '))) emit(cmd, 'voice');
    };
    rec.onerror = async (ev) => {
      if (['no-speech', 'aborted'].includes(ev.error)) log.debug(`Reconocedor del navegador: ${ev.error}`);
      else log.warn(`Reconocedor del navegador: error «${ev.error}»${ev.message ? ` (${ev.message})` : ''}${ev.error === 'network' ? ' → el servicio de voz de Google no responde: usa Google Chrome (no Edge, Brave, Opera ni el navegador de VS Code) y revisa internet' : ''}`);
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        active = false;
        onStatus('denied', ev.error);
      } else if (ev.error === 'audio-capture') {
        onStatus('busy'); // el reconocedor no pudo abrir el micrófono
      } else if (ev.error === 'network') {
        // El servicio de reconocimiento no responde (sin internet, o navegador sin servicio de voz:
        // navegador de VS Code, Edge, Brave, Opera...). Se intenta el modo en el dispositivo.
        networkErrors++;
        setChromeOk(false);
        if (!rec.processLocally && (await tryOnDevice())) return;
        onStatus('network');
      } else if (!['no-speech', 'aborted', 'phrases-not-supported'].includes(ev.error)) {
        onStatus('error', ev.error);
      }
    };
    rec.onend = () => {
      // Chrome corta la sesión tras silencios: se reanuda mientras la partida siga activa.
      // Tras errores de red, se espera cada vez más para no reintentar en bucle.
      if (active) {
        clearTimeout(restartTimer);
        const wait = networkErrors ? Math.min(8000, 1000 * 2 ** (networkErrors - 1)) : 120;
        restartTimer = setTimeout(listen, wait);
      } else {
        onStatus('off');
      }
    };
  }

  // Descarga (si hace falta) y activa el reconocimiento en el dispositivo (Chrome reciente).
  async function tryOnDevice() {
    try {
      if (!('processLocally' in rec) || typeof Rec.available !== 'function') return false;
      let avail = await Rec.available({ langs: [lang], processLocally: true });
      if ((avail === 'downloadable' || avail === 'downloading') && typeof Rec.install === 'function') {
        onStatus('installing');
        const ok = await Rec.install({ langs: [lang], processLocally: true });
        avail = ok ? 'available' : avail;
      }
      if (avail !== 'available') return false;
      rec.processLocally = true;
      networkErrors = 0;
      return true;
    } catch {
      return false;
    }
  }

  function listen() {
    if (!active || !rec) return;
    stream.reset(); // los índices de resultado empiezan de cero en cada sesión
    let filtered = false;
    if (filter && trackOk !== false) {
      try {
        rec.start(filter.track); // el reconocedor escucha el audio ya limpio
        trackOk = true;
        filtered = true;
      } catch {
        // Navegador sin start(audioTrack): se deja de intentar y se escucha como antes
        if (trackOk === null) trackOk = false;
      }
    }
    if (!filtered) {
      try {
        rec.start();
      } catch {
        /* ya estaba escuchando */
      }
    }
    if (!networkErrors) showListening(filtered);
  }

  function showListening(filtered) {
    const mode = !rec ? 'solo huella' : rec.processLocally ? 'local' : 'nube';
    const cal = voiceLevel ? ' · voz calibrada' : '';
    const hp = print ? (printModel ? ' · huella activa' : ' · huella lista') : '';
    onStatus('listening', `${filtered ? `${mode} · filtro ${noiseLevel}${cal}` : mode}${hp}`);
  }

  /**
   * Vigila el micrófono mientras se juega: desconectado, permiso quitado o sin sonido
   * (silenciado con un botón del equipo o del sistema).
   */
  function watchMic() {
    const track = micStream?.getAudioTracks()[0];
    if (!track) return;
    track.addEventListener('ended', () => {
      if (!active) return;
      log.error('Micrófono: se desconectó o el sistema lo cortó');
      stop();
      onStatus('lost');
    });
    try {
      navigator.permissions?.query({ name: 'microphone' }).then((p) => {
        p.onchange = () => {
          if (p.state === 'denied' && active) {
            log.error('Micrófono: se retiró el permiso del sitio');
            stop();
            onStatus('denied');
          }
        };
      }, () => {});
    } catch {
      /* navegador sin Permissions API */
    }
    let silentFor = 0;
    let warned = false;
    clearInterval(silenceTimer);
    silenceTimer = setInterval(() => {
      if (!active || !hiss) return;
      // Un micrófono real siempre capta algo de ruido; cero absoluto = silenciado o roto
      const dead = track.muted || hiss.level() < 0.00001;
      silentFor = dead ? silentFor + 1 : 0;
      if (silentFor >= 10 && !warned) {
        warned = true;
        log.warn('Micrófono: 5 s de silencio absoluto (¿silenciado en Windows o con un botón del micrófono?)');
        onStatus('silent');
      } else if (!dead && warned) {
        warned = false;
        showListening(rec && filter && trackOk);
      }
    }, 500);
  }

  function stop() {
    active = false;
    clearTimeout(restartTimer);
    clearInterval(silenceTimer);
    try {
      rec?.stop();
    } catch {
      /* ignorar */
    }
    hiss?.stop();
    hiss = null;
    filter?.stop();
    filter = null;
    stopVosk();
    print?.stop();
    print = null;
    recMic?.getTracks().forEach((t) => t.stop());
    recMic = null;
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = null;
    onStatus('off');
  }

  return {
    start,
    stop,
    isActive: () => active,
    micLevel: () => hiss?.level() ?? 0,
    /** Ruido de fondo y pico de voz recientes (barras de diagnóstico de la prueba de voz). */
    micLevels: () => filter?.levels() ?? hiss?.levels() ?? { floor: 0, peak: 0 },
    setEnabled(v) {
      enabled = v;
    },
    getNoiseFilter: () => noiseLevel,
    getSensitivity: () => sensitivity,
    /** Cambia la sensibilidad del micrófono (%); si ya escucha, se aplica al momento. */
    async setSensitivity(pct) {
      const v = Math.round(Number(pct));
      if (!Number.isFinite(v)) return;
      sensitivity = Math.max(SENSITIVITY.min, Math.min(SENSITIVITY.max, v));
      prefs.set(SENS_KEY, String(sensitivity));
      if (!active) return;
      buildHiss();
      await buildFilter();
      try {
        rec?.abort(); // al reanudarse, el reconocedor escucha el filtro nuevo
      } catch {
        /* nada */
      }
    },
    /** ¿Está disponible la huella de voz en este navegador? */
    hasVoicePrint: () => Boolean(print),
    /** ¿Vosk está escuchando? (reconocimiento sin internet) */
    hasVosk: () => Boolean(vosk),
    /** ¿Se oyó una voz cerca del micrófono hace poco? (con la huella entrenada; si no, siempre sí) */
    heardNearby: (ms = 2000) => !(printModel && print) || print.heardRecently(ms),
    /** ¿Qué reconocedores de palabras están funcionando ahora? (para confirmar la prueba de voz) */
    textRecognizers: () => ({ chrome: chromeOk, vosk: Boolean(vosk) }),
    /** Diagnóstico: lo más que tardó la huella en procesar audio (ms) desde la última consulta. */
    printMaxMs: () => print?.takeMaxMs() ?? 0,
    /** Escucha cada palabra que detecta la huella (prueba de voz). Devuelve cómo dejar de escuchar. */
    onSegment(fn) {
      segmentListeners.add(fn);
      return () => segmentListeners.delete(fn);
    },
    /** Huella del jugador para reconocer órdenes (null = desactivada) y volumen de su voz en dB. */
    setVoiceModel(model, voiceDb = null) {
      printModel = model;
      printVoiceDb = voiceDb;
      printVoiceDb0 = voiceDb;
      gateDrops = [];
      print?.setModel(model);
      print?.setVoiceDb(voiceDb);
      if (active && !networkErrors) showListening(Boolean(filter && trackOk));
    },
    /**
     * Mide el volumen con que el jugador acaba de decir una orden reconocida. Con la mediana de
     * las últimas mediciones, el filtro deja de pasar voces lejanas (TV, película, otras personas).
     */
    calibrateVoice() {
      const peak = filter?.recentPeak() ?? 0;
      if (peak <= 0) return;
      voiceSamples.push(peak);
      if (voiceSamples.length > 5) voiceSamples.shift();
      const sorted = [...voiceSamples].sort((a, b) => a - b);
      voiceLevel = sorted[Math.floor(sorted.length / 2)];
      filter?.setVoiceLevel(voiceLevel);
    },
    /** Cambia el filtro de ruido ('off' | 'normal' | 'fuerte'); si ya escucha, se aplica al momento. */
    async setNoiseFilter(level) {
      if (!NOISE_FILTER_LEVELS.includes(level)) return;
      noiseLevel = level;
      prefs.set(FILTER_KEY, level);
      if (!active) return;
      await buildFilter();
      try {
        rec?.abort(); // al terminar la sesión, onend vuelve a escuchar con el filtro nuevo
      } catch {
        /* nada */
      }
    },
    /** Recarga los alias personales tras una calibración. */
    reloadAliases() {
      matcher = new CommandMatcher(loadPersonalAliases());
      stream = new CommandStream(matcher);
    },
  };
}

/**
 * Traduce el error de getUserMedia a un estado que el jugador entienda.
 * @returns {[string, string?]}
 */
export function micErrorStatus(err) {
  const name = err?.name ?? '';
  const msg = err?.message ?? '';
  // Bloqueado por el sistema operativo (Windows: Privacidad → Micrófono), no por el sitio
  if (name === 'NotAllowedError' && /system|sistema/i.test(msg)) return ['denied-system'];
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return ['denied'];
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return ['nomic'];
  // Otro programa lo está usando (Zoom, Meet, Discord…) o falló el controlador
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return ['busy'];
  if (name === 'SecurityError') return ['insecure'];
  return ['error', msg || name];
}

/** La alternativa con más órdenes reconocidas; a igualdad, la más probable (la primera). */
function bestAlternative(res, matcher) {
  let best = res[0].transcript;
  let bestCount = matcher.matchText(best).length;
  for (let a = 1; a < res.length; a++) {
    const t = res[a].transcript;
    const n = matcher.matchText(t).length;
    if (n > bestCount) {
      best = t;
      bestCount = n;
    }
  }
  return best;
}
