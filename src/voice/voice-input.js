// Entrada de voz: reconocimiento del navegador (Web Speech API) + matcher tolerante +
// detector de siseo para «pushhh». Emite órdenes: left | right | fire | bomb | boost.
//
// Nota de privacidad: en Chrome el reconocimiento puede procesarse en servidores de Google.
// Si el navegador ofrece reconocimiento en el dispositivo, se usa ese modo.

import { prefs } from '../consent.js';
import { CommandMatcher, CommandStream } from './command-matcher.js';
import { createHissDetector } from './hiss-detector.js';

const ALIASES_KEY = 'vdc.voiceAliases';

export function loadPersonalAliases() {
  try {
    return JSON.parse(prefs.get(ALIASES_KEY) || '{}');
  } catch {
    return {};
  }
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
 * @param {()=>AudioContext|null} [o.getAudioContext]
 */
export function createVoiceInput({ onCommand, onStatus = () => {}, onTranscript = () => {}, getAudioContext = () => null, isOutputBusy = () => false, lang = 'es-MX' }) {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let matcher = new CommandMatcher(loadPersonalAliases());
  let stream = new CommandStream(matcher);
  let rec = null;
  let active = false;
  let micStream = null;
  let hiss = null;
  let restartTimer = 0;
  let networkErrors = 0;
  let enabled = true; // si es false, se oye pero no se emiten órdenes (p. ej. en calibración)

  async function start() {
    if (active) return;
    if (!Rec) {
      onStatus('unsupported');
      return;
    }
    onStatus('requesting');
    try {
      // Micrófono con cancelación de eco (la música del juego no se cuela) y ganancia automática
      // (sube las voces bajas). Sin supresión de ruido: borraría el soplido «pushhh».
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      });
    } catch (err) {
      onStatus(err?.name === 'NotAllowedError' ? 'denied' : 'error', err?.message);
      return;
    }
    active = true;
    const ctx = getAudioContext();
    if (ctx) hiss = createHissDetector(ctx, micStream, () => enabled && onCommand('boost', 'hiss'), { isOutputBusy });
    await createRecognizer();
    listen();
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
      // Chrome reparte lo que oye en trozos provisionales y los reacomoda mientras hablas
      // («derecha» + «derecha» → «derecha derecha»). Contar por trozo perdía órdenes repetidas:
      // se cuenta sobre el texto completo de la sesión, que solo crece.
      const parts = [];
      for (let i = 0; i < ev.results.length; i++) parts.push(bestAlternative(ev.results[i], matcher));
      const last = ev.results[ev.results.length - 1];
      if (last) onTranscript(parts[parts.length - 1], last.isFinal);
      if (!enabled) return;
      for (const cmd of stream.pushSession(parts.join(' '))) onCommand(cmd, 'voice');
    };
    rec.onerror = async (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        active = false;
        onStatus('denied', ev.error);
      } else if (ev.error === 'network') {
        // El servicio de reconocimiento no responde (sin internet, o navegador sin servicio de voz:
        // navegador de VS Code, Edge, Brave, Opera...). Se intenta el modo en el dispositivo.
        networkErrors++;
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
    try {
      rec.start();
      if (!networkErrors) onStatus('listening', rec.processLocally ? 'local' : 'nube');
    } catch {
      /* ya estaba escuchando */
    }
  }

  function stop() {
    active = false;
    clearTimeout(restartTimer);
    try {
      rec?.stop();
    } catch {
      /* ignorar */
    }
    hiss?.stop();
    hiss = null;
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = null;
    onStatus('off');
  }

  return {
    start,
    stop,
    isActive: () => active,
    micLevel: () => hiss?.level() ?? 0,
    setEnabled(v) {
      enabled = v;
    },
    /** Recarga los alias personales tras una calibración. */
    reloadAliases() {
      matcher = new CommandMatcher(loadPersonalAliases());
      stream = new CommandStream(matcher);
    },
  };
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
