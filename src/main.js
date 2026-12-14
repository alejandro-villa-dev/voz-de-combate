// Orquestación: pantallas, voz, simulación, render, HUD y audio.

import { PLANES, ROLL_POSES, MISSIONS, BOSS, GAME_VERSION, RANKING } from './config.js';
import { matchMenu } from './voice/menu-voice.js';
import { INPUT_MODE_LABEL } from './data/score-rules.js';
import { isAuthConfigured, signIn, signOut, handleRedirect, currentUser, accessToken } from './auth/cognito-auth.js';
import { WORLD_NOTICE, displayName, canEditName, isGuest, worldEligibility, endCheck, createWorldApi } from './data/world-ranking.js';
import { createGame, step, command, drainEvents, computeFinalScore, STEP } from './game/simulation.js';
import { createRenderer } from './game/renderer.js';
import { loadAll, loadImage, heroPose, enemySprite, envSprite } from './game/assets.js';
import { isVoskSupported, preloadVosk } from './voice/vosk-input.js';
import { createHud } from './hud/hud.js';
import { unlockAudio, getContext, getVolume, setVolume, isSfxBusy } from './audio/audio-engine.js';
import { playSfx } from './audio/sfx.js';
import { playMusic, stopMusic } from './audio/music.js';
import { createVoiceInput } from './voice/voice-input.js';
import { createVoiceCheck, loadProfiles, saveProfiles } from './voice/voice-check.js';
import { scoresStore } from './data/scores-store.js';
import { getConsent, setConsent, prefs, requestPersistence } from './consent.js';
import { log, cmdName } from './log.js';
import { ensurePlayers, hasVoice, cleanName, PLAYER_COUNT_KEY, MAX_PROFILES } from './voice/voice-profiles.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
// Depuración (?debug) solo en el equipo de desarrollo: en AWS no se expone nada extra en la consola
const IS_LOCAL = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname);
// Parámetros de prueba (?demo, ?mision=, ?jefe, ?items, ?historia…): solo en local, para que en AWS
// nadie pueda saltarse misiones ni dejar que el juego juegue solo y luego guardar ese puntaje.
const TEST_PARAMS = IS_LOCAL ? new URLSearchParams(location.search) : new URLSearchParams();
const DEBUG = TEST_PARAMS.has('debug');

// ---------- Depuración en vivo (?debug) ----------
// Registro de lo que oye y hace el juego. En localhost se envía al servidor local de desarrollo
// (tools/serve.mjs lo muestra en consola); nunca sale del equipo.
function debugLog(msg) {
  log.debug(msg.trim()); // siempre en la consola (nivel «Detallado»)
  if (DEBUG) (window.__vdcLog ??= []).push(`${(performance.now() / 1000).toFixed(2)}s ${msg}`);
}
if (DEBUG && ['localhost', '127.0.0.1'].includes(location.hostname)) {
  let sent = 0;
  setInterval(() => {
    const log = window.__vdcLog ?? [];
    if (log.length <= sent) return;
    const lines = log.slice(sent);
    sent = log.length;
    fetch('/__log', { method: 'POST', body: lines.join('\n'), keepalive: true }).catch(() => {});
  }, 1000);
}

const state = {
  difficulty: 'normal',
  plane: PLANES[0].id,
  game: null,
  images: null,
  paused: false,
  rafId: 0,
  lastFrame: 0,
  acc: 0,
  lastSavedId: null,
  voicePassed: false,
  player: 1, // lugar (1..3) del jugador que juega ahora
  inputs: new Set(), // cómo se juega la partida actual: «voz» y/o «teclado» (columna «Modo» del ranking)
  world: null, // ranking mundial de la partida actual: { ok, reason, startSub, runId, runPromise, sent }
  scoresView: RANKING.apiUrl ? 'world' : 'local', // pestaña de «Mejores puntuaciones»
};
// API del ranking mundial (vacía hasta llenar RANKING.apiUrl: entonces todo queda en local)
const worldApi = createWorldApi({ apiUrl: RANKING.apiUrl, getToken: accessToken });

// ---------- Pantallas ----------
let screen = 'loading';
function show(name) {
  screen = name;
  menuVoice.pendingDelete = null;
  for (const s of $$('[data-screen]')) s.hidden = s.dataset.screen !== name;
  renderVoiceBar();
  if (name === 'players') renderPlayers();
  if (name === 'planes') {
    $('[data-planes-player]').textContent = `Piloto: ${playerName(currentPlayer())}`;
    renderWorldNotice();
    focusPlane(PLANES.findIndex((p) => p.id === state.plane));
  }
  if (name === 'menu' || name === 'players' || name === 'planes' || name === 'settings' || name === 'scores') {
    if (getContext()) playMusic('menu');
  }
  if (name === 'scores') renderScores();
  if (name === 'scores' || name === 'menu') renderAccount();
  if (name === 'settings') {
    renderNoiseFilter();
    renderSensitivity();
    renderVoices();
  }
}

// Voces guardadas (Ajustes): hasta 3 personas, cada una con su huella de voz
function renderVoices() {
  const ul = $('[data-voices]');
  ul.textContent = '';
  const profiles = loadProfiles();
  for (const p of profiles) {
    const li = document.createElement('li');
    const days = Math.floor((Date.now() - p.lastUsed) / 86400000);
    const when = days <= 0 ? 'usada hoy' : days === 1 ? 'usada ayer' : `usada hace ${days} días`;
    const status = !hasVoice(p) ? 'sin voz entrenada' : p.lastUsed ? when : 'voz guardada';
    li.innerHTML = `<span><b></b> · ${status}</span><button class="chip">Borrar</button>`;
    li.querySelector('button').dataset.voiceDel = p.id; // el id viene del almacenamiento: nunca dentro del HTML
    li.querySelector('b').textContent = p.name;
    ul.append(li);
  }
  if (!profiles.length) {
    const li = document.createElement('li');
    li.textContent = 'Aún no hay jugadores: se crean en «Juego nuevo».';
    ul.append(li);
  }
  $('[data-voices-hint]').textContent =
    getConsent() === 'all'
      ? 'Solo se guardan números que describen cómo suenan tus órdenes, nunca el audio, y no salen de este navegador.'
      : 'Sin aceptar el almacenamiento, tu voz se olvida al cerrar la pestaña. Puedes cambiarlo en «Preferencias de almacenamiento».';
}
document.addEventListener('click', (e) => {
  const del = e.target.closest('[data-voice-del]');
  if (!del) return;
  saveProfiles(loadProfiles().filter((p) => p.id !== del.dataset.voiceDel));
  playSfx('uiClick');
  renderVoices();
});

// ---------- Jugadores (hasta 3, cada uno con su nombre y su voz) ----------
// Se guardan en el navegador (localStorage, vía prefs) junto a su huella de voz: no se usan
// cookies (pesan ~4 KB y viajarían al servidor en cada petición) y nada sale del equipo.
function playerCount() {
  const n = Number(prefs.get(PLAYER_COUNT_KEY));
  if (n >= 1 && n <= MAX_PROFILES) return n;
  return Math.max(1, loadProfiles().filter(hasVoice).length);
}

/** Jugador que juega ahora (se crea si aún no existe). */
function currentPlayer() {
  const list = ensurePlayers(loadProfiles(), state.player);
  return list.find((p) => p.slot === state.player);
}
const currentName = (slot) => loadProfiles().find((p) => p.slot === slot)?.name ?? `Jugador ${slot}`;
/** Nombre visible: el Jugador 1 con sesión usa su nickname de Cognito (su nombre local no se toca). */
const playerName = (p) => displayName(p, currentUser());

/** ¿La partida que va a empezar cuenta para el ranking mundial? */
const eligibility = () =>
  worldEligibility({ apiUrl: RANKING.apiUrl, user: currentUser(), playerCount: playerCount(), slot: state.player });

/** Aviso en «Elige tu avión»: si la partida solo cuenta para el ranking local, se dice antes de jugar. */
function renderWorldNotice() {
  const el = $('[data-world-notice]');
  if (!el) return;
  const e = eligibility();
  // Sin API ni cuenta configuradas no se muestra nada (todo es local, como siempre)
  el.hidden = e.reason === 'no-api' && !isAuthConfigured();
  el.textContent = e.ok ? `🌎 ${WORLD_NOTICE.ok}` : `🏠 ${WORLD_NOTICE[e.reason]}`;
  el.classList.toggle('is-world', e.ok);
}

function renderPlayers() {
  const count = playerCount();
  for (const chip of $$('[data-player-count]')) {
    const on = Number(chip.dataset.playerCount) === count;
    chip.classList.toggle('is-selected', on);
    chip.setAttribute('aria-checked', String(on));
  }
  const loaded = loadProfiles();
  const players = ensurePlayers(loaded, count);
  if (players.length !== loaded.length) saveProfiles(players); // los nuevos quedan guardados
  const ul = $('[data-players]');
  ul.textContent = '';
  const user = currentUser();
  for (const p of players.filter((x) => x.slot <= count)) {
    const li = document.createElement('li');
    li.innerHTML =
      `<span class="player-tag"></span>` +
      `<input maxlength="12" autocomplete="off" aria-label="Nombre del jugador ${p.slot}" data-player-name="${p.slot}">` +
      `<button class="btn btn--primary" data-player-play="${p.slot}">Jugar</button>` +
      `<span class="player-voice${hasVoice(p) ? ' is-good' : ''}"></span>` +
      (hasVoice(p) ? `<button class="btn btn--link" data-player-retrain="${p.slot}">Repetir prueba de voz</button>` : '');
    const input = li.querySelector('input');
    input.value = playerName(p);
    // Jugador 1 con sesión: su nombre es el nickname de Cognito y no se edita aquí
    input.readOnly = !canEditName(p.slot, user);
    if (input.readOnly) input.title = 'Nombre de tu cuenta: se cambia en Cognito';
    const tag = li.querySelector('.player-tag');
    tag.textContent = isGuest(p.slot, user) ? `Jugador ${p.slot} · invitado` : `Jugador 1 · 🔒 sesión iniciada`;
    tag.classList.toggle('is-auth', !isGuest(p.slot, user));
    li.querySelector('.player-voice').textContent = hasVoice(p)
      ? '✔ Voz guardada: dirá cada orden una vez'
      : 'Falta entrenar su voz (dirá cada orden 3 veces)';
    ul.append(li);
  }
  $('[data-players-hint]').textContent =
    getConsent() === 'all'
      ? 'Los jugadores y sus voces quedan guardados en este navegador (no el audio, solo números).'
      : 'Sin aceptar el almacenamiento, los jugadores se olvidan al cerrar la pestaña. Cámbialo en «Preferencias de almacenamiento».';
}

function renamePlayer(slot, name) {
  if (!canEditName(slot, currentUser())) return; // el nickname de la cuenta nunca pisa el nombre local
  const players = ensurePlayers(loadProfiles(), slot);
  const p = players.find((x) => x.slot === slot);
  const clean = cleanName(name, slot);
  if (p.name === clean) return;
  p.name = clean;
  saveProfiles(players);
}

document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-player-count]');
  if (chip) {
    prefs.set(PLAYER_COUNT_KEY, chip.dataset.playerCount);
    playSfx('uiClick');
    renderPlayers();
    return;
  }
  const retrain = e.target.closest('[data-player-retrain]');
  if (retrain) {
    const slot = Number(retrain.dataset.playerRetrain);
    const input = $(`[data-player-name="${slot}"]`);
    if (input) renamePlayer(slot, input.value);
    state.player = slot;
    playSfx('uiClick');
    retrainVoice();
    return;
  }
  const play = e.target.closest('[data-player-play]');
  if (play) choosePlayer(Number(play.dataset.playerPlay));
});

/** Elige quién juega ahora (clic en «Jugar» o «jugador dos» por voz) y pasa a elegir avión. */
function choosePlayer(slot) {
  const input = $(`[data-player-name="${slot}"]`);
  if (input) renamePlayer(slot, input.value);
  if (state.player !== slot) state.voicePassed = false; // otra persona: su propia prueba de voz
  state.player = slot;
  if (getConsent() === 'all') requestPersistence();
  playSfx('uiClick');
  show('planes');
}
document.addEventListener('change', (e) => {
  const input = e.target.closest?.('[data-player-name]');
  if (!input) return;
  const slot = Number(input.dataset.playerName);
  renamePlayer(slot, input.value);
  input.value = playerName(loadProfiles().find((p) => p.slot === slot) ?? { slot, name: currentName(slot) });
});

// ---------- Audio: se desbloquea con la primera interacción ----------
let audioReady = false;
async function ensureAudio() {
  if (audioReady) return;
  await unlockAudio();
  audioReady = true;
  if (!state.game) playMusic('menu');
}
document.addEventListener('pointerdown', ensureAudio, { once: false, passive: true });
document.addEventListener('keydown', ensureAudio, { once: false });

// ---------- Menú ----------
// Filtro de ruido del micrófono (Ajustes)
const NOISE_HINTS = {
  off: 'Sin filtro: el reconocedor escucha el micrófono tal cual.',
  normal: 'Reduce el ruido y zumbidos (ventilador). Tras la prueba de voz ignora voces lejanas, como la TV.',
  fuerte: 'Solo escucha tu voz cercana y fuerte. Para TV encendida, gente hablando o cuartos ruidosos.',
};
function renderNoiseFilter() {
  const level = voice.getNoiseFilter();
  for (const c of $$('[data-noise]')) {
    const sel = c.dataset.noise === level;
    c.classList.toggle('is-selected', sel);
    c.setAttribute('aria-checked', String(sel));
  }
  $('[data-noise-hint]').textContent = NOISE_HINTS[level];
}
// Sensibilidad del micrófono (Ajustes): 50–200 %, se aplica al momento
const sensInput = $('[data-mic-sens]');
function renderSensitivity() {
  const v = voice.getSensitivity();
  sensInput.value = v;
  $('[data-mic-sens-out]').textContent = `${v} %`;
  $('[data-mic-sens-hint]').textContent =
    v > 130
      ? 'Sensibilidad alta: oye voces bajas, pero también más ruido de fondo.'
      : v < 90
        ? 'Sensibilidad baja: solo hace caso a voces fuertes y cercanas.'
        : 'Sensibilidad del micrófono. Súbela si no te oye; bájala si reacciona al ruido o a la TV.';
}
sensInput.addEventListener('input', () => {
  $('[data-mic-sens-out]').textContent = `${sensInput.value} %`;
});
sensInput.addEventListener('change', async () => {
  await voice.setSensitivity(sensInput.value);
  renderSensitivity();
});

for (const chip of $$('[data-noise]')) {
  chip.addEventListener('click', async () => {
    await voice.setNoiseFilter(chip.dataset.noise);
    renderNoiseFilter();
    playSfx('uiClick');
  });
}

// ---------- Selección de avión ----------
const planesEl = $('[data-planes]');
let planeFocus = 0;
/** Ilumina un avión (por voz: «izquierda» / «derecha» lo cambian). */
function focusPlane(i) {
  planeFocus = (Math.max(0, i) + PLANES.length) % PLANES.length;
  state.plane = PLANES[planeFocus].id;
  [...planesEl.children].forEach((c, k) => c.classList.toggle('is-focus', k === planeFocus));
}
function choosePlane(id) {
  state.plane = id;
  playSfx('uiClick');
  if (voice.isActive() && state.voicePassed) startGame(); // prueba de voz ya superada en esta sesión
  else if (voice.isActive()) beginVoiceCheck();
  else $('[data-modal="mic"]').hidden = false;
}
for (const p of PLANES) {
  const card = document.createElement('button');
  card.className = 'plane-card';
  card.innerHTML = `<img src="${heroPose(p.id, 'level')}" alt="" loading="lazy"><b>${p.name}</b><span>${p.desc}</span>`;
  card.querySelector('img').style.transform = `scale(${p.scale ?? 1})`; // mismo tamaño relativo que en la partida
  card.addEventListener('click', () => choosePlane(p.id));
  planesEl.append(card);
}

// ---------- Ajustes (volúmenes persistentes por canal) ----------
for (const input of $$('[data-volume]')) {
  const ch = input.dataset.volume;
  const out = $(`[data-volume-out="${ch}"]`);
  input.value = Math.round(getVolume(ch) * 100);
  out.textContent = input.value;
  input.addEventListener('input', () => {
    setVolume(ch, input.value / 100);
    out.textContent = input.value;
  });
  input.addEventListener('change', () => ch === 'sfx' && playSfx('hit'));
}

// ---------- Puntuaciones ----------
// Dos pestañas: «Mundial» (AWS, consulta pública) y «Local» (este navegador). Top 20, desempate por menor tiempo.
let scoresRender = 0;
async function renderScores() {
  const world = Boolean(RANKING.apiUrl) && state.scoresView === 'world';
  const tabs = $('[data-scores-tabs]');
  tabs.hidden = !RANKING.apiUrl;
  for (const chip of $$('[data-scores-view]', tabs)) {
    const on = chip.dataset.scoresView === (world ? 'world' : 'local');
    chip.classList.toggle('is-selected', on);
    chip.setAttribute('aria-checked', String(on));
  }
  $('[data-scores-note]').textContent = world
    ? 'Ranking mundial: las 20 mejores de los pilotos con cuenta. Sin correos: solo el nickname.'
    : 'Ranking local: guardado en este navegador (invitados y partidas de 2 o 3 jugadores).';
  const empty = $('[data-scores-empty]');
  const body = $('[data-scores]');
  const ticket = ++scoresRender; // si se cambia de pestaña mientras carga, gana la última
  if (world) {
    body.textContent = '';
    empty.hidden = false;
    empty.textContent = 'Cargando el ranking mundial…';
  }
  const list = world ? await worldApi.top() : await scoresStore.top(20);
  if (ticket !== scoresRender) return;
  body.textContent = '';
  if (!list) {
    empty.hidden = false;
    empty.textContent = 'No se pudo cargar el ranking mundial. Revisa tu conexión; el ranking local sigue disponible.';
    return;
  }
  empty.textContent = world ? 'Todavía no hay puntuaciones mundiales. ¡Sé el primero!' : 'Todavía no hay puntuaciones. ¡Sé el primero!';
  list.forEach((s, i) => {
    const tr = document.createElement('tr');
    if (s.date === state.lastSavedId) tr.className = 'is-new';
    const cells = [i + 1, s.name, Math.round(s.score).toLocaleString('es-MX'), fmtTime(s.time), s.mission ?? '-', INPUT_MODE_LABEL[s.mode] ?? 'Voz'];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c; // textContent: los nombres nunca se interpretan como HTML
      tr.append(td);
    }
    body.append(tr);
  });
  empty.hidden = list.length > 0;
}
function setScoresView(view) {
  if (!RANKING.apiUrl || state.scoresView === view) return false;
  state.scoresView = view;
  playSfx('uiClick');
  renderScores();
  return true;
}
document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-scores-view]');
  if (chip) setScoresView(chip.dataset.scoresView);
});

const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- Cuenta (Cognito): registro e inicio de sesión para el ranking mundial ----------
let authNotice = '';
// Aparece en el menú principal y en «Mejores puntuaciones»
function renderAccount() {
  const user = currentUser();
  for (const box of $$('[data-account]')) {
    box.hidden = !isAuthConfigured();
    if (box.hidden) continue;
    const results = box.dataset.accountContext === 'results';
    $('[data-account-status]', box).textContent =
      authNotice ||
      (user
        ? `✔ Sesión iniciada · Jugador 1: ${user.nickname || 'tu cuenta'}`
        : results
          ? 'Regístrate o inicia sesión (Jugador 1, partida de 1 jugador) para que tu próxima puntuación vaya al ranking mundial.'
          : 'Regístrate o inicia sesión para el ranking mundial. Puedes jugar sin cuenta.');
    $('[data-action="sign-in"]', box).hidden = Boolean(user);
    $('[data-action="sign-up"]', box).hidden = Boolean(user);
    $('[data-action="sign-out"]', box).hidden = !user;
  }
  renderVoiceBar();
}
function goSignIn(mode) {
  if (!isAuthConfigured()) return false;
  log.info(mode === 'signup' ? 'Cuenta: abriendo el registro de Cognito' : 'Cuenta: abriendo el inicio de sesión de Cognito');
  const returnTo = screen === 'scores' ? 'scores' : 'menu'; // desde resultados: al menú, lista la próxima partida
  signIn({ mode, returnTo }).catch((err) => log.warn(`Cuenta: ${err?.message ?? err}`));
  return true;
}
// Al volver de la página de Cognito: se cambia el código por la sesión (los tokens no se muestran)
let afterGate = 'menu';
const authReturn = handleRedirect().then((r) => {
  if (!r) return;
  afterGate = r.returnTo === 'scores' ? 'scores' : 'menu';
  authNotice = r.ok ? '' : 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  if (r.ok) log.info('Cuenta: sesión iniciada (el Jugador 1 usa el nickname de la cuenta)');
  else log.warn(`Cuenta: no se pudo iniciar sesión (${r.error})`);
  if (screen === 'scores' || screen === 'menu') renderAccount();
  if (screen === 'players') renderPlayers();
});

// ---------- Voz ----------
const micEl = $('[data-mic-status]');
const heardEl = $('[data-heard]');
heardEl.hidden = false; // el jugador ve qué entendió el reconocedor
const HEARD_WORD = { left: 'izquierda', right: 'derecha', fire: 'disparo', bomb: 'bomba', boost: 'pushhh', launch: 'despegar' };
const MIC_TEXT = {
  off: 'Micrófono apagado',
  requesting: 'Pidiendo permiso…',
  listening: 'Escuchando',
  denied: 'Micrófono bloqueado para este sitio: actívalo en el candado de la barra de direcciones y recarga',
  'denied-system': 'El sistema bloquea el micrófono: en Windows, Configuración → Privacidad → Micrófono → permite el acceso a Chrome',
  nomic: 'No se encontró ningún micrófono: conecta uno (o unos audífonos con micrófono) y recarga',
  busy: 'El micrófono no responde: puede estar en uso por otro programa (Zoom, Meet, Discord…) o con un error. Ciérralo y recarga',
  lost: 'Se desconectó el micrófono: vuelve a conectarlo y recarga la página',
  silent: 'No llega sonido del micrófono: revisa que no esté silenciado (botón del equipo o del sistema)',
  insecure: 'El micrófono solo funciona en una página segura (https)',
  'nomic-api': 'Este navegador no permite usar el micrófono: usa Chrome actualizado',
  unsupported: 'Este navegador no reconoce voz: usa Chrome',
  error: 'Error de micrófono',
  network: 'Sin voz del navegador: usa Google Chrome y revisa tu conexión',
  'network-print': 'Voz del navegador sin conexión · sigo con tu huella de voz',
  'network-vosk': 'Escuchando (reconocimiento en tu equipo, sin internet)',
  installing: 'Descargando reconocimiento de voz en el dispositivo…',
};
const checkStatusEl = $('[data-check-status]');
const voice = createVoiceInput({
  getAudioContext: getContext,
  isOutputBusy: isSfxBusy, // el soplido no se confunde con los efectos del propio juego
  inCombat: () => Boolean(state.game && state.game.status === 'playing' && !state.paused && !state.inStory),
  voskGameMode: () => voiceCheck.isRunning(), // la prueba de voz entrena las órdenes de combate
  // Con el micrófono abierto Chrome deja encender el sonido sin ningún toque (máx. 1,5 s de espera)
  onMicOpen: () => Promise.race([ensureAudio(), new Promise((r) => setTimeout(r, 1500))]),
  onCommand: (cmd, source) => {
    // La barrita de abajo también muestra lo que reconoce la huella y el soplido (no solo Chrome)
    if ((source === 'print' || source === 'hiss') && !voiceCheck.isRunning()) heardEl.textContent = `✔ ${HEARD_WORD[cmd] ?? cmd} · ${source === 'print' ? 'tu voz' : 'soplido'}`;
    debugLog(`${cmd} (${{ print: 'huella', voice: 'chrome', vosk: 'vosk', hiss: 'soplido' }[source] ?? source})`);
    return voiceCheck.isRunning() ? voiceCheck.onCommand(cmd, source) : handleCommand(cmd);
  },
  onStatus: (status, detail) => {
    if (status === 'network' && voice.hasVosk?.()) status = 'network-vosk'; // Vosk no necesita internet
    else if (status === 'network' && voice.hasVoicePrint?.()) status = 'network-print'; // el juego sigue con la huella
    const msg = `Micrófono: ${MIC_TEXT[status] ?? status}${detail ? ` (${detail})` : ''}`;
    const on = status === 'listening' || status === 'network-vosk';
    if (on || status === 'requesting' || status === 'off' || status === 'installing') log.info(msg);
    else log.warn(msg);
    const text = MIC_TEXT[status] + (status === 'listening' && DEBUG ? ` (${detail})` : status === 'error' && detail ? ` (${detail})` : '');
    micEl.textContent = text;
    checkStatusEl.textContent = on ? '' : text;
    micEl.classList.toggle('is-on', on);
    micEl.classList.toggle('is-off', !on);
    micOn = on;
    micText = text;
    renderVoiceBar();
  },
  onGate: (info) => debugLog(`  filtro de voz cercana: ${info}`),
  onTranscript: (text, isFinal, source = 'chrome') => {
    debugLog(`  ${source} oyó «${text.trim()}»${isFinal ? ' [final]' : ''}`);
    if (voiceCheck.isRunning()) voiceCheck.onTranscript(text, isFinal, source);
    heardEl.textContent = `${isFinal ? '✔' : '…'} ${text}`;
    if (screen !== 'game' && !voiceCheck.isRunning()) voiceBarHeard.textContent = `${isFinal ? '✔' : '…'} ${text}`;
    if (isFinal) onMenuVoice(text, source);
  },
});

if (DEBUG) {
  window.__vdcVoice = voice; // diagnóstico en desarrollo (?debug)
  setInterval(() => {
    const ms = voice.printMaxMs?.() ?? 0;
    if (ms > 8) debugLog(`huella: procesar el audio tardó hasta ${ms.toFixed(0)} ms (puede causar tirones)`);
  }, 2000);
}

// Prueba de voz: se hace al encender el micrófono; al superarla empieza la partida
const voiceCheck = createVoiceCheck(
  $('[data-screen="voicecheck"]'),
  voice,
  () => {
    state.voicePassed = true;
    playSfx('reloadDone');
    startGame();
  },
  // cada palabra aprobada suena; el Jugador 1 con sesión se ve con su nickname (su perfil no cambia)
  { onStepOk: () => playSfx('itemPickup'), nameOf: (p) => playerName(p) },
);

const CMD_LABEL = { left: '◀ IZQUIERDA', right: 'DERECHA ▶', fire: 'PIUM!', bomb: 'BOMBA!', boost: 'PUSHHH!' };
const lastCmdEl = $('[data-last-command]');
let lastCmdTimer = 0;
/** Anota cómo se juega la partida (voz o teclado) para mostrarlo en el ranking. */
function markInput(via) {
  if (state.game && state.game.status === 'playing') state.inputs.add(via);
}
function inputMode() {
  const v = state.inputs.has('voz');
  const k = state.inputs.has('teclado');
  return v && k ? 'voz-teclado' : k ? 'teclado' : 'voz';
}

function handleCommand(cmd, via = 'voz') {
  if (state.inStory) {
    if (cmd === 'fire' || cmd === 'launch') endStory(); // «pium» o «despegar»
    else log.info(`Orden «${cmdName(cmd)}» ignorada: en la historia solo sirven «despegar», «comienza» o «pium»`);
    return;
  }
  if (cmd === 'launch') return; // fuera de la historia «despegar» no hace nada
  if (screen === 'planes' && (cmd === 'left' || cmd === 'right')) {
    focusPlane(planeFocus + (cmd === 'left' ? -1 : 1));
    playSfx('uiClick');
    return;
  }
  if (!state.game || state.paused) {
    log.info(`Orden «${cmdName(cmd)}» ignorada: ${state.paused ? 'el juego está en pausa' : 'no hay partida en curso'}`);
    debugLog(`  → ${cmd} ignorada (${state.paused ? 'juego en pausa' : 'sin partida'})`);
    return;
  }
  if (state.game.status !== 'playing') log.info(`Orden «${cmdName(cmd)}» ignorada: la partida ya terminó`);
  markInput(via);
  const before = state.game.events.length;
  command(state.game, cmd);
  {
    const w = state.game.weapon;
    const blocked = state.game.events.slice(before).includes('locked');
    if (cmd === 'fire' && blocked) log.info(`Disparo no ejecutado: sin cargas, recargando (${w.meter.toFixed(1)}/3)`);
    else if (cmd === 'bomb' && blocked) log.info('Bomba no ejecutada: no te quedan bombas');
    else log.info(`Orden «${cmdName(cmd)}» ejecutada`);
  }
  if (DEBUG) {
    const w = state.game.weapon;
    const blocked = state.game.events.slice(before).includes('locked');
    if (cmd === 'fire') debugLog(blocked ? `  → disparo BLOQUEADO: sin cargas (recarga ${w.meter.toFixed(1)}/3)` : `  → disparo OK (quedan ${w.ammo} cargas, ${w.queue} ráfagas en cola)`);
    else if (cmd === 'bomb' && blocked) debugLog('  → bomba BLOQUEADA: no quedan bombas');
    else debugLog(`  → ${cmd} ejecutada`);
  }
  lastCmdEl.textContent = CMD_LABEL[cmd] ?? cmd;
  lastCmdEl.classList.add('is-visible');
  clearTimeout(lastCmdTimer);
  lastCmdTimer = setTimeout(() => lastCmdEl.classList.remove('is-visible'), 450);
}

// Teclado de prueba (desarrollo / accesibilidad)
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ' ': 'fire', b: 'bomb', B: 'bomb', ArrowUp: 'boost' };
document.addEventListener('keydown', (e) => {
  if (!state.game || e.repeat || e.target.closest('input')) return;
  if (e.key === 'Escape' || e.key === 'p') {
    markInput('teclado');
    return togglePause();
  }
  const cmd = KEYS[e.key];
  if (cmd) {
    e.preventDefault();
    handleCommand(cmd, 'teclado');
  }
});

// ---------- Partida ----------
const canvas = $('[data-canvas]');
const renderer = createRenderer(canvas);
const hud = createHud($('[data-hud-root]'));
window.addEventListener('resize', () => state.game && renderer.resize());

// Imágenes de una misión (solo las que usa)
function missionSprites(m) {
  const sprites = {};
  if (m.background.tile) sprites[m.background.tile] = envSprite(m.background.tile);
  for (const id of m.decor ?? []) sprites[id] = envSprite(id);
  if (m.clouds) sprites.nubes = envSprite('nubes');
  for (const id of [...m.air, ...m.ground, ...m.water]) sprites[id] = enemySprite(id);
  for (const id of m.buildings) sprites[id] = envSprite(id);
  if (m.boss) sprites[m.boss.sprite] = `assets/sprites/bosses/${m.boss.sprite}.webp`;
  sprites['item-bombas'] = 'assets/sprites/items/bombas.webp';
  sprites['item-doble'] = 'assets/sprites/items/doble.webp';
  sprites['item-vida'] = 'assets/sprites/items/vida.webp';
  return sprites;
}

/** Carga (o completa) las imágenes de una misión y las añade al mapa actual. */
async function loadMission(m) {
  const missing = Object.fromEntries(Object.entries(missionSprites(m)).filter(([k]) => !state.images?.[k]));
  const loaded = await loadAll(missing);
  state.images = { ...state.images, ...loaded };
}

async function startGame() {
  $('[data-modal="mic"]').hidden = true;
  $('[data-overlay="results"]').hidden = true;
  $('[data-overlay="pause"]').hidden = true;
  const params = TEST_PARAMS;
  // Pruebas: ?mision=2-1 empieza en esa misión; ?jefe adelanta el reloj hasta el jefe
  const startIdx = Math.max(0, MISSIONS.findIndex((m) => m.id === params.get('mision')));
  const missions = MISSIONS.slice(startIdx);

  const poses = {};
  for (const pose of ROLL_POSES) poses[pose] = heroPose(state.plane, pose);
  state.images = await loadAll(poses);
  await loadMission(missions[0]);
  if (missions[1]) loadMission(missions[1]); // la siguiente se prepara en segundo plano

  state.game = createGame({ difficulty: state.difficulty, missions });
  state.inputs = new Set(); // modo de juego de esta partida (voz / teclado)
  startWorldRun();
  if (params.has('jefe')) state.game.mt = missions[0].bossAt - 2;
  // ?items: los ítems caen en los primeros segundos (capturas y pruebas)
  if (params.has('items')) state.game.itemQueue = ['doble', 'bombas', 'doble', 'bombas'].map((kind, i) => ({ kind, at: 0.5 + i * 1.6 }));
  hud.setPlane(state.plane);
  show('game');
  renderer.resize();
  playMusic(missions[0].music);
  state.paused = false;
  // Historia antes de la 1-1 (la partida espera hasta despegar)
  const showStory = (startIdx === 0 && !params.has('demo') && !state.storySeen) || params.has('historia');
  $('[data-overlay="story"]').hidden = !showStory;
  state.inStory = showStory;
  state.acc = 0;
  state.lastFrame = performance.now();
  cancelAnimationFrame(state.rafId);
  state.rafId = requestAnimationFrame(frame);
}

/**
 * Ranking mundial: al empezar se decide si la partida cuenta y, si cuenta, se abre en el servidor
 * (en segundo plano: si AWS no responde, la partida empieza igual y queda en local).
 */
function startWorldRun() {
  const e = eligibility();
  const w = { ...e, startSub: currentUser()?.sub ?? null, runId: null, runFail: null, runPromise: null, sent: false };
  if (e.ok) {
    w.runPromise = worldApi.startRun({ players: 1, slot: 1 }).then(({ runId, reason }) => {
      w.runId = runId;
      w.runFail = reason; // offline, sesión vencida, límite por hora o rechazo
      if (!runId) log.warn(`Ranking mundial: no se pudo abrir la partida en AWS (${reason}); el resultado quedará en local`);
    });
  }
  state.world = w;
}

/** Al terminar: envía la puntuación al ranking mundial si la partida cumple todo. Nunca bloquea los resultados. */
async function submitWorld(c) {
  const w = state.world;
  const el = $('[data-world-status]');
  if (!w || !el) return;
  el.hidden = !(isAuthConfigured() || RANKING.apiUrl);
  el.classList.remove('is-world');
  if (!w.ok) {
    el.textContent = `🏠 ${WORLD_NOTICE[w.reason]}`;
    return;
  }
  if (w.sent) return; // una partida se envía una sola vez
  if (!(c.score > 0)) {
    el.textContent = '🏠 Sin puntos: no se envía al ranking mundial.';
    return;
  }
  w.sent = true;
  el.textContent = '🌎 Enviando al ranking mundial…';
  await w.runPromise;
  const check = endCheck({ startSub: w.startSub, user: currentUser(), runId: w.runId });
  if (check !== 'ok') {
    // Si AWS no abrió la partida, se dice por qué (p. ej. el límite de partidas por hora)
    const why = check === 'offline' && WORLD_NOTICE[w.runFail] ? w.runFail : check;
    el.textContent = `🏠 ${WORLD_NOTICE[why]}`;
    return;
  }
  const res = await worldApi.submit({
    runId: w.runId,
    killPoints: Math.floor(c.killPoints),
    itemPoints: Math.floor(c.itemPoints),
    time: Math.floor(c.time),
    mission: c.missionId,
    difficulty: state.game?.difficulty ?? state.difficulty,
    plane: state.plane,
    mode: state.result.mode,
  });
  if (res.ok) {
    el.textContent = `🌎 ✔ Guardada en el ranking mundial como ${res.entry?.name ?? 'tu nickname'}`;
    el.classList.add('is-world');
    log.info('Ranking mundial: puntuación guardada');
  } else {
    el.textContent = `🏠 ${WORLD_NOTICE[res.reason]}`;
    log.warn(`Ranking mundial: no se guardó (${res.reason}${res.detail ? `: ${res.detail}` : ''})`);
  }
}

function endStory() {
  if (!state.inStory) return;
  state.inStory = false;
  state.storySeen = true; // en «Jugar de nuevo» no se repite
  $('[data-overlay="story"]').hidden = true;
}

function handleGameEvent(g, ev) {
  playSfx(ev);
  if (ev === 'missionIntro') {
    // Nueva misión: música del mundo, y se prepara la siguiente durante la transición
    loadMission(g.mission);
    const next = g.missions[g.missionIndex + 1];
    if (next) loadMission(next);
    playMusic(g.mission.music);
  } else if (ev === 'bossIncoming') {
    playMusic('boss'); // a los 2:50 cambia la música
  } else if (ev === 'bossDefeated') {
    stopMusic();
    playSfx('victory');
  } else if (ev === 'victory') {
    playMusic('final');
  } else if (ev === 'defeat') {
    stopMusic();
  }
}

function frame(now) {
  const g = state.game;
  if (!g) return;
  const dt = Math.min(0.25, (now - state.lastFrame) / 1000);
  state.lastFrame = now;
  if (DEBUG && dt > 0.06 && !state.paused && !state.inStory) debugLog(`TIRÓN: un cuadro tardó ${Math.round(dt * 1000)} ms`);
  if (!state.paused && !state.inStory) {
    state.acc += dt;
    while (state.acc >= STEP) {
      step(g, STEP);
      state.acc -= STEP;
    }
  }
  // Eventos → sonido y música (máx. un efecto de cada tipo por frame)
  for (const ev of new Set(drainEvents(g))) handleGameEvent(g, ev);
  renderer.draw(g, state.images, { playerScale: PLANES.find((p) => p.id === state.plane)?.scale ?? 1 });
  hud.update(g);
  if (g.status !== 'playing') {
    showResults(g);
    return;
  }
  state.rafId = requestAnimationFrame(frame);
}

const fmtNum = (n) => Math.round(n).toLocaleString('es-MX');

async function showResults(g) {
  const won = g.status === 'won';
  // La puntuación se toma al pasar cada misión o mundo, al ganar y al perder las 3 vidas.
  // Si el jugador sale desde la pausa, cuenta la última puntuación tomada.
  const c = g.checkpoint ?? {
    killPoints: g.score, itemPoints: g.itemPoints, time: g.t, kills: g.kills,
    world: g.mission.world, missionId: g.mission.id, score: computeFinalScore(g),
  };
  state.result = { ...c, mode: inputMode() };
  state.finalScore = c.score;
  const overlay = $('[data-overlay="results"]');
  overlay.classList.toggle('is-victory', won);
  $('[data-result-title]').textContent = won ? '¡FELICIDADES!' : g.status === 'quit' ? 'Retirada' : 'Derribado';
  $('[data-result-sub]').textContent = won
    ? 'Completaste los 3 mundos: Tierra, Mar y Espacio'
    : g.status === 'quit'
      ? `Puntuación tomada al completar la misión ${c.missionId}`
      : `Caíste en la misión ${g.mission.id} (${g.mission.name})`;
  $('[data-result-score]').textContent = fmtNum(c.score);
  $('[data-result-formula]').textContent =
    `${fmtNum(c.killPoints)} pts por enemigos × ${fmtNum(Math.floor(c.time))} s de juego × mundo ${c.world}` +
    ` + ${fmtNum(c.itemPoints)} pts de ítems`;
  $('[data-result-time]').textContent = `Tiempo total ${fmtTime(c.time)} · ${c.kills} enemigos`;
  const form = $('[data-save-form]');
  form.hidden = !(c.score > 0 && (await scoresStore.qualifies(c.score)));
  if (!form.hidden && !form.elements.name.value) form.elements.name.value = playerName(currentPlayer());
  form.dataset.saved = '';
  overlay.hidden = false;
  renderAccount();
  submitWorld(c); // en segundo plano: el resultado local ya está a la vista
  $('[data-results-hint]').textContent =
    isAuthConfigured() && !currentUser()
      ? 'Di «otra vez», «guardar», «puntuaciones», «salir», «iniciar sesión» o «registrarme»'
      : 'Di «otra vez», «guardar», «puntuaciones» o «salir»';
}

$('[data-save-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (form.dataset.saved || !state.game) return;
  form.dataset.saved = '1';
  const g = state.game;
  // El score no se envía: el almacén lo recalcula desde sus partes y rechaza lo imposible
  const entry = await scoresStore.save({
    name: form.elements.name.value,
    killPoints: state.result.killPoints,
    itemPoints: state.result.itemPoints,
    time: state.result.time,
    difficulty: g.difficulty,
    plane: state.plane,
    mission: state.result.missionId,
    mode: state.result.mode,
  });
  form.hidden = true;
  if (!entry) {
    playSfx('locked');
    $('[data-result-sub]').textContent = 'Esta puntuación no es válida y no se guardó.';
    return;
  }
  state.lastSavedId = entry.date;
  playSfx('reloadDone');
});

function togglePause(force) {
  if (!state.game || state.game.status !== 'playing') return;
  state.paused = force ?? !state.paused;
  $('[data-overlay="pause"]').hidden = !state.paused;
}

function beginVoiceCheck(opts = {}) {
  $('[data-modal="mic"]').hidden = true;
  show('voicecheck');
  voiceCheck.start(currentPlayer(), opts);
}

/** Repetir la prueba de voz cuando el jugador quiera (entrena su voz de nuevo). */
async function retrainVoice() {
  if (state.game) {
    cancelAnimationFrame(state.rafId);
    state.game = null;
    state.paused = false;
    $('[data-overlay="pause"]').hidden = true;
    stopMusic();
  }
  state.voicePassed = false;
  await ensureAudio();
  if (!voice.isActive()) await voice.start();
  beginVoiceCheck({ retrain: true });
}

function quitToMenu() {
  cancelAnimationFrame(state.rafId);
  state.game = null;
  voiceCheck.stop();
  // El micrófono sigue encendido: los menús también se manejan con la voz
  $('[data-overlay="results"]').hidden = true;
  $('[data-overlay="pause"]').hidden = true;
  state.paused = false;
  stopMusic();
  show('menu');
}

// Pausa automática al cambiar de pestaña o bloquear el teléfono
document.addEventListener('visibilitychange', () => {
  if (document.hidden) togglePause(true);
});

// ---------- Menús por voz ----------
// Lo que entienden Chrome y Vosk (frases completas) se traduce con matchMenu() según la pantalla.
const voiceBarEl = $('[data-voice-bar]');
const voiceBarHint = $('[data-voice-hint]');
const voiceBarHeard = $('[data-voice-heard]');
let micOn = false;
let micText = MIC_TEXT.off;
// En el menú y en las puntuaciones la pista cambia según haya sesión (ver screenHint)
const SCREEN_HINT = {
  menu: 'Di «jugar», «puntuaciones» o «ajustes»',
  players: 'Di «jugador uno» (dos, tres), «dos jugadores» o «volver»',
  planes: 'Di «izquierda» o «derecha» para mirar los aviones, «elegir» para despegar o «volver»',
  settings: 'Di «borrar usuario uno» (dos, tres) o «volver»',
  scores: 'Di «jugar», «mundial», «local», «iniciar sesión», «registrarme» o «volver»',
  voicecheck: 'Di «salir» para volver al menú',
};
const menuVoice = { last: '', lastAt: 0, pendingDelete: null, deleteTimer: 0 };

function screenHint() {
  const base = SCREEN_HINT[screen];
  if (!base || !isAuthConfigured() || (screen !== 'menu' && screen !== 'scores')) return base;
  const account = currentUser() ? '«cerrar sesión»' : '«iniciar sesión», «registrarme»';
  return screen === 'menu'
    ? `Di «jugar», «puntuaciones», «ajustes», ${account}`
    : `Di «jugar»,${RANKING.apiUrl ? ' «mundial», «local»,' : ''} ${account} o «volver»`;
}

function renderVoiceBar() {
  if (!voiceBarEl) return;
  const hint = screenHint();
  voiceBarEl.hidden = !hint;
  if (!hint) return;
  const pd = menuVoice.pendingDelete;
  voiceBarHint.textContent = !micOn
    ? `🎤 ${micText}`
    : pd
      ? `¿Borrar a «${pd.name}» y su voz? Di «sí» o «no»`
      : `🎤 ${hint}`;
  voiceBarEl.classList.toggle('is-off', !micOn);
  voiceBarEl.classList.toggle('is-ask', Boolean(pd));
}

function askDelete(slot) {
  const p = loadProfiles().find((x) => x.slot === slot);
  if (!p) {
    voiceBarHeard.textContent = `No hay usuario ${slot}`;
    return true;
  }
  menuVoice.pendingDelete = { slot, name: p.name };
  clearTimeout(menuVoice.deleteTimer);
  menuVoice.deleteTimer = setTimeout(() => {
    menuVoice.pendingDelete = null;
    renderVoiceBar();
  }, 12000);
  playSfx('uiClick');
  renderVoiceBar();
  return true;
}

function confirmDelete(yes) {
  const pd = menuVoice.pendingDelete;
  menuVoice.pendingDelete = null;
  clearTimeout(menuVoice.deleteTimer);
  if (yes && pd) {
    saveProfiles(loadProfiles().filter((p) => p.slot !== pd.slot));
    if (state.player === pd.slot) state.voicePassed = false;
    voiceBarHeard.textContent = `Borrado: ${pd.name}`;
    log.info(`Usuario ${pd.slot} («${pd.name}») borrado por voz`);
    playSfx('itemPickup');
    if (screen === 'settings') renderVoices();
    if (screen === 'players') renderPlayers();
  } else voiceBarHeard.textContent = 'No se borró nada';
  renderVoiceBar();
  return true;
}

function setPlayerCount(n) {
  prefs.set(PLAYER_COUNT_KEY, String(n));
  playSfx('uiClick');
  renderPlayers();
  return true;
}

/** Ejecuta una intención según la pantalla. Devuelve true si hizo algo. */
function runMenuIntent({ intent, n }) {
  // Banner de privacidad abierto: «aceptar» / «rechazar»
  if (!$('[data-consent]').hidden) {
    if (intent === 'accept') return decideConsent('all'), true;
    if (intent === 'reject') return decideConsent('necessary'), true;
  }
  if (menuVoice.pendingDelete) {
    if (intent === 'yes' || intent === 'accept') return confirmDelete(true);
    if (intent === 'no' || intent === 'back' || intent === 'reject') return confirmDelete(false);
  }
  if (intent === 'delete' && ['menu', 'settings', 'players'].includes(screen)) return askDelete(n);
  // Cuenta (Cognito): desde el menú principal y desde «Mejores puntuaciones»
  if (screen === 'scores' || screen === 'menu') {
    if (intent === 'login' && !currentUser()) return goSignIn('login');
    if (intent === 'signup' && !currentUser()) return goSignIn('signup');
    if (intent === 'logout' && currentUser()) return signOut(), true;
  }

  if (screen === 'menu') {
    if (intent === 'play' || intent === 'again') return ACTIONS['new-game'](), true;
    if (intent === 'scores') return ACTIONS.scores(), true;
    if (intent === 'settings') return ACTIONS.settings(), true;
    if (intent === 'player') return show('players'), choosePlayer(n), true;
    return false;
  }
  if (screen === 'players') {
    if (intent === 'count') return setPlayerCount(n);
    if (intent === 'player' || intent === 'number') {
      if (n > playerCount()) prefs.set(PLAYER_COUNT_KEY, String(n));
      return choosePlayer(n), true;
    }
    if (intent === 'play' || intent === 'choose') return choosePlayer(Math.min(state.player, playerCount())), true;
    if (intent === 'back' || intent === 'quit') return show('menu'), true;
    if (intent === 'settings') return show('settings'), true;
    if (intent === 'scores') return show('scores'), true;
    return false;
  }
  if (screen === 'planes') {
    if (intent === 'choose' || intent === 'play' || intent === 'yes') return choosePlane(PLANES[planeFocus].id), true;
    if (intent === 'number' && n <= PLANES.length) return focusPlane(n - 1), playSfx('uiClick'), true;
    if (intent === 'back') return show('players'), true;
    if (intent === 'quit') return show('menu'), true;
    return false;
  }
  if (screen === 'settings' || screen === 'scores') {
    if (screen === 'scores' && (intent === 'world' || intent === 'local')) return setScoresView(intent);
    if (intent === 'back' || intent === 'quit') return show('menu'), true;
    if (intent === 'play') return show('players'), true;
    if (intent === 'scores' && screen !== 'scores') return show('scores'), true;
    if (intent === 'settings' && screen !== 'settings') return show('settings'), true;
    return false;
  }
  if (screen === 'voicecheck') {
    if (intent === 'back' || intent === 'quit') return quitToMenu(), true;
    return false;
  }
  if (screen === 'game' && state.game) {
    const g = state.game;
    if (state.inStory) {
      if (intent === 'play' || intent === 'yes') return endStory(), true;
      return false;
    }
    if (!$('[data-overlay="results"]').hidden) {
      if (intent === 'again' || intent === 'play') return ACTIONS.replay(), true;
      if (intent === 'save') {
        const form = $('[data-save-form]');
        if (form.hidden || form.dataset.saved) return false;
        form.requestSubmit();
        return true;
      }
      if (intent === 'scores') return ACTIONS.scores(), true;
      if (intent === 'quit' || intent === 'back') return quitToMenu(), true;
      if (intent === 'login' && !currentUser()) return goSignIn('login');
      if (intent === 'signup' && !currentUser()) return goSignIn('signup');
      return false;
    }
    if (g.status !== 'playing') return false;
    if (!state.paused) {
      if (intent === 'pause') return togglePause(true), true;
      return false;
    }
    if (intent === 'resume' || intent === 'play' || intent === 'back') return togglePause(false), true;
    if (intent === 'retrain') return retrainVoice(), true;
    if (intent === 'quit') return ACTIONS.quit(), true;
  }
  return false;
}

function onMenuVoice(text, source) {
  if (voiceCheck.isRunning() && screen !== 'voicecheck') return;
  const intents = matchMenu(text);
  if (!intents.length) return;
  // Con la huella entrenada, las frases de voces lejanas (la TV) no manejan el menú
  if (!voice.heardNearby?.(2500)) {
    debugLog(`  menú: «${text}» ignorado (no se oyó una voz cercana)`);
    return;
  }
  const now = performance.now();
  for (const it of intents) {
    const key = it.intent + (it.n ?? '');
    // Chrome y Vosk suelen entregar la misma frase: cuenta una sola vez
    if (key === menuVoice.last && now - menuVoice.lastAt < 2000) return;
    if (runMenuIntent(it)) {
      menuVoice.last = key;
      menuVoice.lastAt = now;
      log.info(`Menú por voz: «${text}» → ${it.intent}${it.n ? ` ${it.n}` : ''} (${source})`);
      return;
    }
  }
}

// ---------- Acciones de botones ----------
const ACTIONS = {
  'new-game': () => show('players'),
  menu: () => show('menu'),
  settings: () => show('settings'),
  scores: () => {
    if (state.game && state.game.status !== 'playing') quitToMenu();
    show('scores');
  },
  pause: () => togglePause(),
  resume: () => togglePause(false),
  quit: () => {
    // Con una misión ya superada, salir muestra la última puntuación tomada (se puede guardar)
    const g = state.game;
    if (g && g.status === 'playing' && g.checkpoint) {
      g.status = 'quit';
      state.paused = false;
      $('[data-overlay="pause"]').hidden = true;
      stopMusic();
      return;
    }
    quitToMenu();
  },
  replay: () => startGame(),
  'story-go': () => endStory(),
  'mic-allow': async () => {
    await ensureAudio();
    await voice.start();
    beginVoiceCheck(); // primero se comprueba que la voz se entiende; luego empieza la partida
  },
  'check-restart': () => voiceCheck.start(currentPlayer()),
  'check-retrain': () => voiceCheck.start(currentPlayer(), { retrain: true }),
  'voice-retrain': () => retrainVoice(),
  'check-skip': () => {
    voiceCheck.stop();
    startGame();
  },
  'mic-cancel': () => ($('[data-modal="mic"]').hidden = true),
  'consent-accept': () => decideConsent('all'),
  'consent-reject': () => decideConsent('necessary'),
  'consent-open': () => ($('[data-consent]').hidden = false),
  'sign-in': () => goSignIn('login'),
  'sign-up': () => goSignIn('signup'),
  'sign-out': () => signOut(),
};
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const fn = ACTIONS[btn.dataset.action];
  if (fn) {
    if (btn.dataset.action !== 'pause') playSfx('uiClick');
    fn();
  }
});

// ---------- Inicio ----------
// ---------- Secciones de la página (menú superior) ----------
// «Jugar» muestra solo el juego; las demás, solo su información. Salir de «Jugar» pausa la partida.
const VIEWS = ['jugar', 'como-se-juega', 'historia', 'proyecto'];
function showView() {
  const view = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'jugar';
  for (const el of $$('[data-view]')) el.hidden = !el.dataset.view.split(' ').includes(view);
  for (const a of $$('.site-nav a')) a.classList.toggle('is-current', a.getAttribute('href') === `#${view}`);
  if (view !== 'jugar') togglePause(true);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showView);
showView();

// Consentimiento: el banner aparece hasta que se acepte o rechace; se puede cambiar desde el pie.
async function decideConsent(value) {
  $('[data-consent]').hidden = true;
  await setConsent(value);
  registerServiceWorker();
}
if (!getConsent() && !TEST_PARAMS.has('demo')) $('[data-consent]').hidden = false;
// Qué puede usar este navegador (para entender fallos de voz en la consola)
{
  const brands = navigator.userAgentData?.brands?.map((b) => b.brand).filter((b) => !/Not.?A.?Brand/i.test(b)) ?? [];
  log.info('Navegador:', {
    navegador: brands.join(', ') || navigator.userAgent,
    reconocimientoDeVoz: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    huellaDeVoz: Boolean(window.AudioWorkletNode),
    paginaSegura: window.isSecureContext,
    almacenamiento: getConsent() ?? 'sin decidir',
  });
  if (brands.length && !brands.includes('Google Chrome')) {
    log.warn('Este navegador no es Google Chrome: su reconocimiento de voz puede no funcionar (la huella de voz sí).');
  }
}

/**
 * Carga inicial, antes de cualquier otra cosa: los aviones y el reconocedor de voz Vosk. Así,
 * cuando el jugador llega a la prueba de voz, todo está listo y no parece que el juego no responde.
 */
async function preloadResources() {
  const fill = $('[data-loading-fill]');
  const bar = $('.loading-bar');
  const detail = $('[data-loading-detail]');
  const t0 = performance.now();
  const setProgress = (fraction, text) => {
    const pct = Math.round(fraction * 100);
    fill.style.width = `${pct}%`;
    bar.setAttribute('aria-valuenow', String(pct));
    if (text) detail.textContent = text;
  };
  setProgress(0.02, 'Cargando los aviones…');
  await Promise.allSettled(PLANES.flatMap((p) => ROLL_POSES.map((pose) => loadImage(heroPose(p.id, pose)))));
  setProgress(0.08);
  if (isVoskSupported()) {
    try {
      await preloadVosk((f, text) => setProgress(0.08 + 0.92 * f, text));
    } catch (err) {
      log.warn(`Carga inicial: el reconocedor de voz no se pudo preparar (${err?.message ?? err})`);
      detail.textContent = 'No se pudo cargar el reconocimiento de voz: usaremos el del navegador';
      await new Promise((r) => setTimeout(r, 1800));
    }
  }
  setProgress(1);
  // Que la pantalla se alcance a ver (sin parpadeo cuando todo sale de la caché)
  const rest = 1200 - (performance.now() - t0);
  if (rest > 0) await new Promise((r) => setTimeout(r, rest));
}

// Las capturas y la demo de pruebas (solo localhost) no esperan la carga
const skipPreload = TEST_PARAMS.has('demo') || TEST_PARAMS.has('historia');
if (skipPreload) show('menu');
else {
  show('loading');
  preloadResources().finally(autoStart);
}

// Inicio SIN tocar nada: al terminar la carga se enciende el micrófono (la primera vez el navegador
// pregunta y se elige «Permitir»). Con el micrófono activo, Chrome también deja encender el sonido,
// así que se pasa directo al menú. Solo si el navegador no lo permite se pide un toque como respaldo.
function enterGame() {
  show(afterGate); // al volver de iniciar sesión, directo a «Mejores puntuaciones»
  afterGate = 'menu';
}
async function autoStart() {
  show('start');
  await authReturn;
  if (!voice.isActive()) await voice.start();
  if (voice.isActive()) {
    if (!audioReady) log.info('Sonido: se activará con el primer toque o tecla (el navegador lo bloquea)');
    return enterGame();
  }
  $('[data-start-cta]').textContent = 'Toca la pantalla o presiona una tecla para activar el micrófono';
  $('[data-start-hint]').textContent = micText;
}
// Respaldo: un toque o una tecla en la pantalla de inicio
async function startFromGate(e) {
  if (screen !== 'start') return;
  if (e?.target?.closest?.('a')) return; // los enlaces del pie siguen funcionando
  await authReturn;
  await ensureAudio();
  if (!voice.isActive()) await voice.start();
  if (voice.isActive() && screen === 'start') enterGame();
}
document.addEventListener('pointerdown', startFromGate, { passive: true });
document.addEventListener('keydown', startFromGate);

$('[data-version]').textContent = `Versión ${GAME_VERSION}`;
log.info(`Voz de Combate · versión ${GAME_VERSION}`);

// Modo demo de pruebas (?demo): arranca directo y emite órdenes automáticas, sin micrófono.
if (TEST_PARAMS.has('historia')) startGame(); // capturas: pantalla de historia
else if (TEST_PARAMS.has('demo')) {
  const script = ['right', 'fire', 'right', 'fire', 'left', 'left', 'left', 'bomb', 'fire', 'boost', 'right'];
  let i = 0;
  // Espera el regreso de Cognito (si lo hay) para que la demo pruebe también el ranking mundial
  authReturn.then(() => startGame()).then(() => {
    setInterval(() => handleCommand(script[i++ % script.length]), 700);
    // ?felicidades: muestra la pantalla final con valores de ejemplo (capturas del README)
    if (TEST_PARAMS.has('felicidades')) {
      const g = state.game;
      Object.assign(g, { score: 18450, kills: 196, t: 1112, itemPoints: 2400, missionIndex: g.missions.length - 1 });
      g.mission = g.missions[g.missionIndex];
      g.status = 'won';
      g.events.push('victory');
    }
  });
}

// Caché sin conexión: el Service Worker guarda código e imágenes tras la primera visita.
// Es opcional: solo se activa si se aceptó el almacenamiento.
function registerServiceWorker() {
  if (getConsent() !== 'all') return;
  if ('serviceWorker' in navigator && location.hostname !== '127.0.0.1' && !DEBUG) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
registerServiceWorker();
