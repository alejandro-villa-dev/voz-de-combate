// Prueba de voz antes de jugar.
//
// 1. Ruido de fondo: 2 s de silencio; lo que suene (TV, ventilador) se guarda como «no es orden».
// 2. Cada orden:
//    - Si la voz coincide con un perfil guardado (hasta 3 personas), basta con decirla 1 vez:
//      el juego sabe quién juega y carga su huella.
//    - Si no (persona nueva o voz distinta), se dice 3 veces igual y se aprende su forma de decirla.
//    - El reconocedor de Chrome también confirma: tras 3 confirmaciones se acepta igual.
//    - El turbo («pushhh») lo confirma el detector de soplido.
// 3. Al terminar, la huella se guarda en el perfil del jugador (en el navegador, nunca el audio)
//    y desde ahí reconoce las órdenes en la partida.
// Si el reconocedor oye otra palabra y el jugador la repite igual dos veces, se aprende como
// alias personal (acento, pronunciación).

import { prefs } from '../consent.js';
import { log, cmdName } from '../log.js';
import { CommandMatcher, normalize, plausibleAlias } from './command-matcher.js';
import { VOSK_WORDS } from './vosk-input.js';
import { loadPersonalAliases, savePersonalAliases } from './voice-input.js';
import { KeywordModel, dtw } from './kws-core.js';

const DEBUG =
  typeof location !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname) &&
  new URLSearchParams(location.search).has('debug');
import {
  PRINT_KEYS,
  SAMPLES_PER_CMD,
  PROFILES_KEY,
  MAX_PROFILES,
  parseProfiles,
  serializeProfiles,
  profileToReplace,
  storeTraining,
  applyTraining,
  hasVoice,
} from './voice-profiles.js';

// key: palabra que aprende la huella · cmd: orden del juego. Disparar se entrena con sus 3 palabras.
// said: trozos que Chrome debe escribir para contar como esa palabra (y no otra forma de disparar).
const FIRE_NOTE = 'Para disparar sirven 3 palabras: «pium», «disparar» y «fuego». Las vas a entrenar las 3.';
export const CHECK_STEPS = [
  { key: 'left', cmd: 'left', word: 'izquierda', hint: 'Di «izquierda»' },
  { key: 'right', cmd: 'right', word: 'derecha', hint: 'Di «derecha»' },
  { key: 'fire', cmd: 'fire', word: 'pium', hint: 'Disparo 1 de 3: di «pium»', intro: FIRE_NOTE, said: /p[iy]?u|pum|pio|bio/ },
  { key: 'fire.dispara', cmd: 'fire', word: 'disparar', hint: 'Disparo 2 de 3: di «disparar»', said: /spar|ispa|para|sha/ },
  { key: 'fire.fuego', cmd: 'fire', word: 'fuego', hint: 'Disparo 3 de 3: di «fuego»', said: /fue|ueg|ego|ueo/ },
  { key: 'bomb', cmd: 'bomb', word: 'bomba', hint: 'Di «bomba»' },
  { key: 'boost', cmd: 'boost', word: 'pushhh', hint: 'Sopla «pushhh» (un siseo largo)' },
];

export const AMBIENT_MS = 2000;
export const CONSIST_MAX = 3.2; // 3 muestras de la misma orden deben parecerse al menos esto
const CHROME_CONFIRMS = 3; // confirmaciones de Chrome que bastan aunque la huella dude

/** Perfiles de voz guardados en este navegador. */
export function loadProfiles() {
  return parseProfiles(prefs.get(PROFILES_KEY));
}

export function saveProfiles(profiles) {
  try {
    if (profiles.length) prefs.set(PROFILES_KEY, serializeProfiles(profiles));
    else prefs.remove(PROFILES_KEY);
  } catch {
    /* sin almacenamiento: dura mientras la pestaña esté abierta */
  }
}

const toDb = (rms) => 20 * Math.log10(Math.max(rms, 1e-7));
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

/** Volumen de referencia de tu voz: el cuarto más suave de las muestras, menos 3 dB de margen. */
export function quietPeak(peaks) {
  if (!peaks.length) return null;
  const s = [...peaks].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 4)] - 3;
}

/** Ancho de barra (0–100 %) en escala de decibeles: −70 dB vacío, −10 dB lleno. */
export function barPercent(rms) {
  return Math.max(0, Math.min(100, ((toDb(rms) + 70) / 60) * 100));
}

/**
 * Diagnóstico para el jugador a partir del ruido de fondo y del pico reciente del micrófono.
 * @returns {{ text: string, tone: 'good'|'bad'|'', speaking: boolean }}
 */
export function diagnoseLevels(floor, peak) {
  const floorDb = toDb(floor);
  const peakDb = toDb(peak);
  const snr = peakDb - floorDb;
  const speaking = floor > 0 && snr > 8; // menos que eso es el propio vaivén del fondo
  if (!speaking) {
    if (floorDb > -40) return { text: 'Hay bastante ruido de fondo (TV, música, ventilador): bájalo si puedes', tone: 'bad', speaking };
    return { text: 'Ambiente tranquilo: habla cuando quieras', tone: '', speaking };
  }
  if (peakDb > -6) return { text: 'Te oigo saturado: aléjate un poco del micrófono', tone: 'bad', speaking };
  if (snr < 12) return { text: 'Tu voz apenas supera el ruido: baja la TV o acércate al micrófono', tone: 'bad', speaking };
  if (peakDb < -42) return { text: 'Te oigo muy bajo: habla más fuerte o acércate al micrófono', tone: 'bad', speaking };
  if (snr < 20) return { text: 'Se te oye, pero justo: acércate un poco al micrófono', tone: '', speaking };
  return { text: 'Buena señal: tu voz se oye clara', tone: 'good', speaking };
}

/**
 * De las palabras oídas en un paso, elige 3 que se parezcan entre sí (las del jugador); las de
 * la TV o ruidos sueltos no se parecen entre ellas y quedan fuera. Devuelve los segmentos o null.
 */
export function pickConsistent(cands, k = SAMPLES_PER_CMD, maxDist = CONSIST_MAX) {
  if (cands.length < k) return null;
  // Lo que llega mucho más bajo que lo más fuerte del paso no es el jugador
  const top = Math.max(...cands.map((c) => c.peakDb));
  const near = cands.filter((c) => c.peakDb >= top - 12);
  const best = new KeywordModel().consistentSet(near.map((c) => c.feats), k);
  if (!best || best.worst > maxDist) return null;
  return best.set.map((f) => near.find((c) => c.feats === f));
}

export const MAX_TRIES = 6; // intentos por palabra antes de seguir sin huella (nunca se queda pegada)

/**
 * Muestras para aprender una palabra, cada vez más tolerante según los intentos: una voz real nunca
 * suena idéntica dos veces (tono, volumen, ruido), así que exigir siempre lo mismo deja la prueba pegada.
 *  - desde el 3.er intento: 3 muestras muy parecidas (o 2 si el reconocedor del navegador confirmó)
 *  - desde el 4.º: 3 muestras algo menos parecidas
 *  - desde el 5.º: 2 muestras parecidas, o 3 bastante distintas
 * @returns {object[]|null} segmentos elegidos
 */
export function learnSet(usable, { tries, chromeOk = 0 }) {
  const options = [() => pickConsistent(usable)];
  if (chromeOk >= 1) options.push(() => pickConsistent(usable, 2));
  if (tries >= 4) options.push(() => pickConsistent(usable, 3, CONSIST_MAX * 1.3));
  if (tries >= 5) options.push(() => pickConsistent(usable, 2, CONSIST_MAX * 1.3), () => pickConsistent(usable, 3, CONSIST_MAX * 1.6));
  for (const pick of options) {
    const set = pick();
    if (set) return set;
  }
  return null;
}

/**
 * @param {HTMLElement} root contenedor con los elementos [data-check=...]
 * @param {object} voice entrada de voz (createVoiceInput)
 * @param {(info:{profile:object|null})=>void} onPassed se llama cuando todas las órdenes fueron reconocidas
 * @param {{onStepOk?:(step:object)=>void, nameOf?:(profile:object)=>string}} [hooks] aviso al aprobar cada
 *   palabra (sonido) y nombre visible de cada jugador (el Jugador 1 con sesión: su nickname; el perfil no cambia)
 */
export function createVoiceCheck(root, voice, onPassed, hooks = {}) {
  const nameOf = (p) => hooks.nameOf?.(p) ?? p.name;
  const list = root.querySelector('[data-check="list"]');
  const prompt = root.querySelector('[data-check="prompt"]');
  const heard = root.querySelector('[data-check="heard"]');
  const meter = root.querySelector('[data-check="meter"]');
  const noiseBar = root.querySelector('[data-check="noise"]');
  const diag = root.querySelector('[data-check="diag"]');
  const okBanner = root.querySelector('[data-check="ok"]');
  let okTimer = 0;
  let lastText = ''; // último texto de Chrome (para saber cuál de las 3 palabras de disparo se dijo)
  let lastTextAt = 0;
  let stepIdx = 0;
  let lastUnknown = null;
  let quietUntil = 0; // tras acertar, no se pisa el mensaje de ✔ con el texto final
  let running = false;
  let raf = 0;
  let matcher = new CommandMatcher(loadPersonalAliases());

  // Huella de voz
  let phase = 'steps'; // 'ambient' | 'steps'
  let ambientTimer = 0;
  let unsubscribe = null;
  let profiles = [];
  let mode = 'train'; // 'identify' (hay perfiles: ¿quién es?) | 'known' (ya se sabe) | 'train' (persona nueva)
  let known = null;
  let player = null; // jugador elegido en «¿Cuántos jugadores?» (su voz se guarda en su lugar)
  let session = new KeywordModel(); // muestras aprendidas en esta prueba
  let rejects = []; // ruido de fondo de esta sesión
  let samples = []; // {cmd, feats, peakDb} aceptadas (identificación y volumen de la voz)
  let cands = []; // palabras oídas en el paso actual que aún no se aceptaron
  let chromeOk = 0; // confirmaciones de Chrome en el paso actual
  let tries = 0; // palabras oídas en el paso actual
  let lastSeg = null;
  let pendingMark = null; // marca para la palabra que aún se está diciendo (Vosk entiende antes de que termine)

  const usePrint = () => voice.hasVoicePrint?.() ?? false;
  /**
   * ¿Algún reconocedor puede confirmar la palabra de este paso? (Chrome con servicio, o Vosk si la
   * palabra está en su diccionario: «pium» no lo está). Si puede, solo se aprenden muestras que
   * confirmó: así no se aprende «abajo» como si fuera «izquierda».
   */
  const canConfirm = () => {
    const r = voice.textRecognizers?.() ?? { chrome: false, vosk: false };
    // Chrome casi nunca escribe «pium» (no es una palabra): para ese paso solo confirma Vosk
    const word = step().word;
    return (r.chrome && word !== 'pium') || (r.vosk && VOSK_WORDS.has(word));
  };
  const step = () => CHECK_STEPS[stepIdx];

  function render() {
    list.textContent = '';
    CHECK_STEPS.forEach((s, i) => {
      const li = document.createElement('li');
      li.textContent = s.word.toUpperCase();
      li.className = i < stepIdx ? (i === stepIdx - 1 ? 'is-done is-new' : 'is-done') : i === stepIdx && phase === 'steps' ? 'is-current' : '';
      list.append(li);
    });
    if (phase === 'ambient') prompt.textContent = 'Silencio un momento: escucho el ruido de fondo…';
    else prompt.textContent = stepIdx < CHECK_STEPS.length ? step().hint : '¡Voz lista! Despegando…';
  }

  let diagHoldUntil = 0;
  let diagAt = 0;
  let utterMax = 0;
  let utterStart = 0;
  function meterLoop() {
    const { floor, peak } = voice.micLevels?.() ?? { floor: 0, peak: voice.micLevel() };
    // «Tu voz» solo sube si algo suena claramente por encima del fondo (si no, es el mismo ruido)
    meter.style.width = `${diagnoseLevels(floor, peak).speaking ? barPercent(peak) : 0}%`;
    if (noiseBar) noiseBar.style.width = `${barPercent(floor)}%`;
    const now = performance.now();
    if (diag && now - diagAt > 250) {
      diagAt = now;
      const now0 = diagnoseLevels(floor, peak);
      // Cada palabra se juzga por su momento más fuerte (no por cómo se va apagando) y el
      // veredicto se mantiene un rato después de callarse.
      if (now0.speaking && !utterMax) utterStart = now;
      utterMax = now0.speaking ? Math.max(utterMax, peak) : 0;
      const d = now0.speaking ? diagnoseLevels(floor, utterMax) : now0;
      // Recién empezando a hablar aún no se sabe cuán fuerte será: se espera ~0,4 s
      const settled = !now0.speaking || now - utterStart > 400;
      if (d.speaking) diagHoldUntil = now + 2500;
      if (settled && (d.speaking || now > diagHoldUntil)) {
        diag.textContent = d.text;
        diag.className = `check-diag${d.tone ? ` is-${d.tone}` : ''}`;
      }
    }
    if (running) raf = requestAnimationFrame(meterLoop);
  }

  /** Aviso grande y claro de que la palabra quedó aprobada. */
  function showOk(st) {
    if (!okBanner) return;
    okBanner.textContent = `✔ «${st.word.toUpperCase()}» APROBADA`;
    okBanner.hidden = false;
    okBanner.classList.remove('is-show');
    void okBanner.offsetWidth; // reinicia la animación
    okBanner.classList.add('is-show');
    clearTimeout(okTimer);
    okTimer = setTimeout(() => (okBanner.hidden = true), 1400);
  }

  function advance(note, ok = true) {
    const done = step();
    log.info(`Prueba de voz: «${done.word}» ${ok ? 'aprobada' : 'sin aprender'} → ${note.replace(/^✔\s*/, '')}`);
    if (ok) showOk(done);
    hooks.onStepOk?.(done);
    stepIdx++;
    lastUnknown = null;
    cands = [];
    chromeOk = 0;
    tries = 0;
    lastSeg = null;
    pendingMark = null;
    quietUntil = performance.now() + 1200;
    const next = step();
    heard.textContent = next?.intro ? `${note}. ${next.intro}` : note;
    render();
    if (stepIdx >= CHECK_STEPS.length) finish();
  }

  /** Acepta el paso con estas muestras (si `trained`, son la nueva huella de la orden). */
  function accept(segs, note, trained) {
    const cmd = step().key;
    if (trained) session.set(cmd, segs.map((s) => s.feats));
    for (const s of segs) samples.push({ cmd, feats: s.feats, peakDb: s.peakDb, trained });
    advance(note);
  }

  /**
   * Marca la palabra que acaba de entender un reconocedor como confirmada (o equivocada).
   * Chrome responde ~1 s después de que terminas: es la última palabra cortada. Vosk suele
   * responder mientras todavía hablas: la marca queda en espera para la palabra que termina enseguida.
   */
  function markSeg(source, flag) {
    const now = performance.now();
    const win = source === 'vosk' ? 700 : 2500;
    if (lastSeg && now - lastSeg.t < win && !lastSeg.confirmed && !lastSeg.wrong) {
      lastSeg[flag] = true;
      return;
    }
    if (source === 'vosk') pendingMark = { flag, until: now + 1500 };
  }

  // Cada palabra que detecta la huella de voz
  function onSegment(s) {
    if (!running) return;
    if (phase === 'ambient') {
      rejects.push(s.feats); // la TV, un golpe, el ventilador: «esto no es una orden»
      if (rejects.length > 8) rejects.shift();
      return;
    }
    if (performance.now() < quietUntil || stepIdx >= CHECK_STEPS.length) return;
    const st = step();
    if (!PRINT_KEYS.includes(st.key)) return; // el turbo va por el detector de soplido
    lastSeg = s;
    if (pendingMark && performance.now() < pendingMark.until) s[pendingMark.flag] = true;
    pendingMark = null;
    // ¿Es la voz de alguien guardado?
    const pool = mode === 'known' ? [known] : mode === 'identify' ? profiles.filter(hasVoice) : [];
    for (const p of pool) {
      p.model.reject = rejects;
      if (p.model.classify(s.feats).cmd === st.key) {
        if (mode === 'identify') {
          known = p;
          mode = 'known';
        }
        accept([s], `✔ ¡Entendido: ${st.word}! (voz de ${nameOf(p)})`, false);
        return;
      }
    }
    if (DEBUG) {
      const d = cands.map((c) => dtw(c.feats, s.feats).toFixed(2)).join(' ');
      (window.__vdcLog ??= []).push(`  palabra ${st.key}: ${s.frames} tramas, ${s.peakDb.toFixed(0)} dB, dist. a las anteriores [${d}]`);
    }
    cands.push(s);
    if (cands.length > 6) cands.shift();
    tries++;
    if (tryLearn()) return;
    if (tries >= SAMPLES_PER_CMD) log.info(`Prueba de voz: intento ${tries} de «${st.word}» sin aprobar (las muestras aún no se parecen lo suficiente)`);
    const who = mode === 'known' ? '' : mode === 'identify' && tries === 1 ? 'No reconocí tu voz todavía. ' : '';
    heard.textContent =
      tries < SAMPLES_PER_CMD
        ? `${who}Muestra ${tries}/${SAMPLES_PER_CMD}: repite «${st.word}» como lo dices normalmente.`
        : canConfirm() && !chromeOk
          ? `Aún no te entendí «${st.word}». Dilo claro, como lo dices normalmente.`
          : `Intento ${tries}: repite «${st.word}» con tu voz normal.`;
  }

  /**
   * ¿Ya hay muestras suficientes de la orden de este paso? 3 que se parezcan entre sí, o 2 si
   * Chrome también entendió la palabra. Nunca se aceptan si se parecen a otra orden ya aprendida
   * (p. ej. si el jugador se adelantó y dijo la siguiente).
   */
  function tryLearn() {
    const st = step();
    const needConfirm = canConfirm();
    const usable = cands.filter((c) => !c.wrong && (!needConfirm || c.confirmed));
    const set = learnSet(usable, { tries, chromeOk });
    const other = set && session.commands().length ? session.classify(set[0].feats).cmd : null;
    if (set && (!other || other === st.key)) {
      if (mode === 'identify') mode = 'train'; // no coincide con nadie: persona nueva
      accept(set, `✔ Aprendí cómo dices «${st.word}»`, true);
      return true;
    }
    // Seguir sin huella solo si la palabra se entendió alguna vez (o nadie puede confirmarla):
    // otra palabra repetida («abajo») nunca aprueba el paso.
    if (needConfirm && !chromeOk && tries >= MAX_TRIES * 2) {
      // Nunca se queda pegada, pero tampoco aprende otra palabra («abajo») como si fuera la orden
      advance(`Seguimos: no logré entender «${st.word}», así que no la aprendí. Puedes repetir la prueba cuando quieras`, false);
      return true;
    }
    if (tries >= MAX_TRIES && (!needConfirm || chromeOk >= 1)) {
      // Tu voz varió mucho en esta palabra: se sigue igual, y en la partida la reconoce el navegador
      advance(`✔ Sigamos: «${st.word}» lo reconocerá el navegador (puedes repetir la prueba cuando quieras)`);
      return true;
    }
    return false;
  }

  function finish() {
    running = false;
    cancelAnimationFrame(raf);
    unsubscribe?.();
    unsubscribe = null;
    let profile = null;
    if (usePrint() && samples.some((s) => PRINT_KEYS.includes(s.cmd))) {
      const target = player ?? known;
      if (target) {
        const isNew = !hasVoice(target);
        applyTraining(target, { session, samples });
        profile = target;
        if (isNew) heard.textContent = `✔ Voz de ${nameOf(profile)} guardada`;
      } else {
        const res = storeTraining(profiles, { model: session, samples });
        profiles = res.profiles;
        profile = res.profile;
        if (res.replaced) heard.textContent = `✔ Voz guardada como ${nameOf(profile)} (reemplazó a la que no se usaba hace más tiempo)`;
        else if (res.isNew) heard.textContent = `✔ Voz nueva guardada como ${nameOf(profile)}`;
        else heard.textContent = `✔ Voz de ${nameOf(profile)} actualizada`;
      }
      saveProfiles(profiles);
      profile.model.reject = rejects;
      // Volumen típico de la voz de hoy: lo que llegue mucho más bajo (TV, gente lejos) se ignora
      // Se calibra con las muestras más suaves (no la mediana): si en la prueba hablaste fuerte
      // o repetiste mucho, en la partida tu voz normal igual pasa.
      voice.setVoiceModel?.(profile.model, quietPeak(samples.map((s) => s.peakDb)));
      prompt.textContent = `¡Voz lista, ${nameOf(profile)}! Despegando…`;
    }
    setTimeout(() => onPassed({ profile }), 900);
  }

  return {
    /** @param {object} [who] jugador que juega (de «¿Cuántos jugadores?»); sin él se adivina quién es */
    start(who = null, { retrain = false } = {}) {
      stepIdx = 0;
      if (okBanner) okBanner.hidden = true;
      lastUnknown = null;
      running = true;
      matcher = new CommandMatcher(loadPersonalAliases());
      session = new KeywordModel();
      rejects = [];
      samples = [];
      cands = [];
      chromeOk = 0;
      tries = 0;
      known = null;
      profiles = loadProfiles();
      player = null;
      if (who) {
        // El jugador ya dijo quién es: se usa su huella (o se entrena si aún no tiene)
        player = profiles.find((p) => p.slot === who.slot) ?? who;
        player.name = who.name;
        if (!profiles.includes(player)) profiles = [...profiles, player].sort((a, b) => a.slot - b.slot);
        known = hasVoice(player) && !retrain ? player : null; // repetir prueba: se entrena de nuevo
        mode = known ? 'known' : 'train';
      } else {
        mode = profiles.some(hasVoice) ? 'identify' : 'train';
      }
      voice.setVoiceModel?.(null); // durante la prueba nadie dispara órdenes por la huella
      unsubscribe?.();
      unsubscribe = voice.onSegment?.(onSegment) ?? null;
      clearTimeout(ambientTimer);
      if (usePrint()) {
        phase = 'ambient';
        const victim = player ? null : profileToReplace(profiles);
        heard.textContent = player
          ? known
            ? `Hola, ${nameOf(player)}: basta con decir cada orden una vez.`
            : retrain
              ? `${nameOf(player)}: entrenamos tu voz de nuevo. Dirás cada orden 3 veces (tu voz anterior se reemplaza al terminar).`
              : `${nameOf(player)}: primera vez, dirás cada orden 3 veces para que aprenda tu voz.`
          : victim
          ? `Hay ${MAX_PROFILES} voces guardadas. Si eres una persona nueva, tu voz reemplazará a ${nameOf(victim)} (la que no juega hace más tiempo).`
          : profiles.some(hasVoice)
            ? `Voces guardadas: ${profiles.filter(hasVoice).map(nameOf).join(', ')}. Si eres una de ellas, basta con decir cada orden una vez.`
            : 'Primera vez: dirás cada orden 3 veces para que aprenda tu voz.';
        ambientTimer = setTimeout(() => {
          phase = 'steps';
          quietUntil = 0;
          render();
        }, AMBIENT_MS);
      } else {
        phase = 'steps';
        heard.textContent = 'Escuchando…';
      }
      render();
      cancelAnimationFrame(raf);
      meterLoop();
    },
    stop() {
      running = false;
      clearTimeout(ambientTimer);
      cancelAnimationFrame(raf);
      unsubscribe?.();
      unsubscribe = null;
    },
    isRunning: () => running,

    /** Orden reconocida por Vosk, el reconocedor de Chrome o el detector de siseo. */
    onCommand(cmd, source) {
      if (!running || phase !== 'steps' || performance.now() < quietUntil) return;
      const byText = source === 'voice' || source === 'vosk'; // reconocedores de palabras
      const st = step();
      // El detector de soplido solo cuenta en su paso: así no tapa lo que se está diciendo
      if (source === 'hiss' && st.cmd !== 'boost') return;
      if (!CHECK_STEPS.some((s) => s.cmd === cmd)) return; // «despegar» no es parte de la prueba
      // Disparar tiene 3 palabras: solo cuenta la que pide este paso («pium» no vale en «fuego»)
      if (byText && cmd === st.cmd && st.said && !(performance.now() - lastTextAt < 1500 && st.said.test(lastText))) {
        heard.textContent = `Eso también dispara, pero ahora toca «${st.word}». ${st.hint}.`;
        markSeg(source, 'wrong');
        return;
      }
      if (cmd !== st.cmd) {
        log.info(`Prueba de voz: se pedía «${st.word}» pero se entendió otra orden («${cmdName(cmd)}»)`);
        // La última palabra oída era otra orden: no sirve como muestra de este paso
        if (byText) markSeg(source, 'wrong');
        heard.textContent = `Eso sonó a «${CHECK_STEPS.find((s) => s.cmd === cmd)?.word}». ${st.hint}.`;
        return;
      }
      if (byText) voice.calibrateVoice(); // así suena tu voz: lo lejano se ignora
      // Sin huella de voz (o en el paso del turbo) basta con que Chrome lo entienda
      if (!usePrint() || !PRINT_KEYS.includes(st.key)) {
        advance(`✔ ¡Entendido: ${st.word}!`);
        return;
      }
      // Con huella: Chrome lo confirma, pero hace falta oír tu voz para aprenderla
      chromeOk++;
      markSeg(source, 'confirmed');
      if (tryLearn()) return;
      if (chromeOk >= CHROME_CONFIRMS) {
        const confirmed = cands.filter((c) => c.confirmed).slice(-SAMPLES_PER_CMD);
        if (confirmed.length) {
          if (mode === 'identify') mode = 'train';
          accept(confirmed, `✔ ¡Entendido: ${st.word}!`, true);
        } else {
          advance(`✔ ¡Entendido: ${st.word}! (sin huella: te reconocerá Chrome)`);
        }
        return;
      }
      if (performance.now() >= quietUntil) {
        heard.textContent = `✔ Te entendí (${chromeOk}/${CHROME_CONFIRMS}). Repite «${st.word}» para aprender tu voz.`;
      }
    },

    /** Texto oído: si no es ninguna orden y se repite igual, se aprende como alias. */
    onTranscript(text, isFinal, source = 'chrome') {
      lastText = normalize(text).split(' ').slice(-2).join(' ');
      lastTextAt = performance.now();
      if (!running || phase !== 'steps' || performance.now() < quietUntil) return;
      const st = step();
      if (!st) return;
      if (!usePrint()) heard.textContent = `Oí: «${text.trim()}»`;
      if (!isFinal || st.cmd === 'boost') return;
      const said = normalize(text);
      if (!said || said.split(' ').length > 2 || said.length < 2) return; // solo palabras sueltas
      if (matcher.matchText(said).length) return; // ya es una orden: lo atiende onCommand
      // Alias solo desde Chrome (Vosk solo dice palabras de su lista) y si se parece a la orden
      if (source !== 'chrome' || !plausibleAlias(st.cmd, said)) return;
      if (lastUnknown === said) {
        const aliases = loadPersonalAliases();
        aliases[st.cmd] = [...new Set([...(aliases[st.cmd] ?? []), said])];
        savePersonalAliases(aliases);
        voice.reloadAliases();
        matcher = new CommandMatcher(aliases);
        if (!usePrint()) advance(`✔ Aprendí tu forma de decir «${st.word}»: «${said}»`);
      } else {
        lastUnknown = said;
        if (!usePrint()) heard.textContent = `Oí «${said}». Si así lo dices, repítelo igual para aprenderlo.`;
      }
    },
  };
}
