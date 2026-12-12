// Orquestación: pantallas, voz, simulación, render, HUD y audio.

import { PLANES, ROLL_POSES, MISSIONS, BOSS } from './config.js';
import { createGame, step, command, drainEvents, computeFinalScore, STEP } from './game/simulation.js';
import { createRenderer } from './game/renderer.js';
import { loadAll, heroPose, enemySprite, envSprite } from './game/assets.js';
import { createHud } from './hud/hud.js';
import { unlockAudio, getContext, getVolume, setVolume, isSfxBusy } from './audio/audio-engine.js';
import { playSfx } from './audio/sfx.js';
import { playMusic, stopMusic } from './audio/music.js';
import { createVoiceInput } from './voice/voice-input.js';
import { createVoiceCheck } from './voice/voice-check.js';
import { scoresStore } from './data/scores-store.js';
import { getConsent, setConsent } from './consent.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const DEBUG = new URLSearchParams(location.search).has('debug');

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
};

// ---------- Pantallas ----------
function show(name) {
  for (const s of $$('[data-screen]')) s.hidden = s.dataset.screen !== name;
  if (name === 'menu' || name === 'planes' || name === 'settings' || name === 'scores') {
    if (getContext()) playMusic('menu');
  }
  if (name === 'scores') renderScores();
  if (name === 'settings') renderNoiseFilter();
}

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
for (const chip of $$('[data-noise]')) {
  chip.addEventListener('click', async () => {
    await voice.setNoiseFilter(chip.dataset.noise);
    renderNoiseFilter();
    playSfx('uiClick');
  });
}

for (const chip of $$('[data-difficulty]')) {
  chip.addEventListener('click', () => {
    state.difficulty = chip.dataset.difficulty;
    for (const c of $$('[data-difficulty]')) {
      const sel = c === chip;
      c.classList.toggle('is-selected', sel);
      c.setAttribute('aria-checked', String(sel));
    }
    playSfx('uiClick');
  });
}

// ---------- Selección de avión ----------
const planesEl = $('[data-planes]');
for (const p of PLANES) {
  const card = document.createElement('button');
  card.className = 'plane-card';
  card.innerHTML = `<img src="${heroPose(p.id, 'level')}" alt="" loading="lazy"><b>${p.name}</b><span>${p.desc}</span>`;
  card.addEventListener('click', () => {
    state.plane = p.id;
    playSfx('uiClick');
    if (voice.isActive() && state.voicePassed) startGame(); // prueba de voz ya superada en esta sesión
    else if (voice.isActive()) beginVoiceCheck();
    else $('[data-modal="mic"]').hidden = false;
  });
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
async function renderScores() {
  const list = await scoresStore.top(20);
  const body = $('[data-scores]');
  body.textContent = '';
  list.forEach((s, i) => {
    const tr = document.createElement('tr');
    if (s.date === state.lastSavedId) tr.className = 'is-new';
    const cells = [i + 1, s.name, Math.round(s.score).toLocaleString('es-MX'), fmtTime(s.time), s.mission ?? '-'];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c; // textContent: los nombres nunca se interpretan como HTML
      tr.append(td);
    }
    body.append(tr);
  });
  $('[data-scores-empty]').hidden = list.length > 0;
}

const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- Voz ----------
const micEl = $('[data-mic-status]');
const heardEl = $('[data-heard]');
heardEl.hidden = false; // el jugador ve qué entendió el reconocedor
const MIC_TEXT = {
  off: 'Micrófono apagado',
  requesting: 'Pidiendo permiso…',
  listening: 'Escuchando',
  denied: 'Micrófono bloqueado: actívalo en el candado de la barra de direcciones',
  unsupported: 'Este navegador no reconoce voz: usa Chrome',
  error: 'Error de micrófono',
  network: 'Sin servicio de voz: abre el juego en Google Chrome y revisa tu conexión',
  installing: 'Descargando reconocimiento de voz en el dispositivo…',
};
const checkStatusEl = $('[data-check-status]');
const voice = createVoiceInput({
  getAudioContext: getContext,
  isOutputBusy: isSfxBusy, // el soplido no se confunde con los efectos del propio juego
  onCommand: (cmd, source) => (voiceCheck.isRunning() ? voiceCheck.onCommand(cmd, source) : handleCommand(cmd)),
  onStatus: (status, detail) => {
    const text = MIC_TEXT[status] + (status === 'listening' && DEBUG ? ` (${detail})` : status === 'error' && detail ? ` (${detail})` : '');
    micEl.textContent = text;
    checkStatusEl.textContent = status === 'listening' ? '' : text;
    micEl.classList.toggle('is-on', status === 'listening');
    micEl.classList.toggle('is-off', status !== 'listening');
  },
  onTranscript: (text, isFinal) => {
    if (voiceCheck.isRunning()) voiceCheck.onTranscript(text, isFinal);
    heardEl.textContent = `${isFinal ? '✔' : '…'} ${text}`;
  },
});

// Prueba de voz: se hace al encender el micrófono; al superarla empieza la partida
const voiceCheck = createVoiceCheck($('[data-screen="voicecheck"]'), voice, () => {
  state.voicePassed = true;
  playSfx('reloadDone');
  startGame();
});

const CMD_LABEL = { left: '◀ IZQUIERDA', right: 'DERECHA ▶', fire: 'PIUM!', bomb: 'BOMBA!', boost: 'PUSHHH!' };
const lastCmdEl = $('[data-last-command]');
let lastCmdTimer = 0;
function handleCommand(cmd) {
  if (state.inStory) {
    if (cmd === 'fire' || cmd === 'launch') endStory(); // «pium» o «despegar»
    return;
  }
  if (cmd === 'launch') return; // fuera de la historia «despegar» no hace nada
  if (!state.game || state.paused) return;
  command(state.game, cmd);
  lastCmdEl.textContent = CMD_LABEL[cmd] ?? cmd;
  lastCmdEl.classList.add('is-visible');
  clearTimeout(lastCmdTimer);
  lastCmdTimer = setTimeout(() => lastCmdEl.classList.remove('is-visible'), 450);
}

// Teclado de prueba (desarrollo / accesibilidad)
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ' ': 'fire', b: 'bomb', B: 'bomb', ArrowUp: 'boost' };
document.addEventListener('keydown', (e) => {
  if (!state.game || e.repeat || e.target.closest('input')) return;
  if (e.key === 'Escape' || e.key === 'p') return togglePause();
  const cmd = KEYS[e.key];
  if (cmd) {
    e.preventDefault();
    handleCommand(cmd);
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
  const params = new URLSearchParams(location.search);
  // Pruebas: ?mision=2-1 empieza en esa misión; ?jefe adelanta el reloj hasta el jefe
  const startIdx = Math.max(0, MISSIONS.findIndex((m) => m.id === params.get('mision')));
  const missions = MISSIONS.slice(startIdx);

  const poses = {};
  for (const pose of ROLL_POSES) poses[pose] = heroPose(state.plane, pose);
  state.images = await loadAll(poses);
  await loadMission(missions[0]);
  if (missions[1]) loadMission(missions[1]); // la siguiente se prepara en segundo plano

  state.game = createGame({ difficulty: state.difficulty, missions });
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
  if (!state.paused && !state.inStory) {
    state.acc += dt;
    while (state.acc >= STEP) {
      step(g, STEP);
      state.acc -= STEP;
    }
  }
  // Eventos → sonido y música (máx. un efecto de cada tipo por frame)
  for (const ev of new Set(drainEvents(g))) handleGameEvent(g, ev);
  renderer.draw(g, state.images, { showLanes: DEBUG });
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
  state.result = c;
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
  $('[data-result-time]').textContent = `Tiempo total ${fmtTime(c.time)} · ${c.kills} enemigos · ${g.difficulty === 'dificil' ? 'Difícil' : 'Normal'}`;
  const form = $('[data-save-form]');
  form.hidden = !(c.score > 0 && (await scoresStore.qualifies(c.score)));
  form.dataset.saved = '';
  overlay.hidden = false;
}

$('[data-save-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (form.dataset.saved || !state.game) return;
  form.dataset.saved = '1';
  const g = state.game;
  const entry = await scoresStore.save({
    name: form.elements.name.value,
    score: state.finalScore, // score final: puntos × tiempo × mundo + ítems
    killPoints: state.result.killPoints,
    itemPoints: state.result.itemPoints,
    time: state.result.time,
    difficulty: g.difficulty,
    plane: state.plane,
    mission: state.result.missionId,
  });
  state.lastSavedId = entry.date;
  form.hidden = true;
  playSfx('reloadDone');
});

function togglePause(force) {
  if (!state.game || state.game.status !== 'playing') return;
  state.paused = force ?? !state.paused;
  $('[data-overlay="pause"]').hidden = !state.paused;
}

function beginVoiceCheck() {
  $('[data-modal="mic"]').hidden = true;
  show('voicecheck');
  voiceCheck.start();
}

function quitToMenu() {
  cancelAnimationFrame(state.rafId);
  state.game = null;
  voiceCheck.stop();
  voice.stop();
  state.voicePassed = false; // al volver a encender el micrófono se repite la prueba
  stopMusic();
  show('menu');
}

// Pausa automática al cambiar de pestaña o bloquear el teléfono
document.addEventListener('visibilitychange', () => {
  if (document.hidden) togglePause(true);
});

// ---------- Acciones de botones ----------
const ACTIONS = {
  'new-game': () => show('planes'),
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
  'check-restart': () => voiceCheck.start(),
  'check-skip': () => {
    voiceCheck.stop();
    startGame();
  },
  'mic-cancel': () => ($('[data-modal="mic"]').hidden = true),
  'consent-accept': () => decideConsent('all'),
  'consent-reject': () => decideConsent('necessary'),
  'consent-open': () => ($('[data-consent]').hidden = false),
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
if (!getConsent() && !new URLSearchParams(location.search).has('demo')) $('[data-consent]').hidden = false;
show('menu');

// Modo demo de pruebas (?demo): arranca directo y emite órdenes automáticas, sin micrófono.
if (new URLSearchParams(location.search).has('historia')) startGame(); // capturas: pantalla de historia
else if (new URLSearchParams(location.search).has('demo')) {
  const script = ['right', 'fire', 'right', 'fire', 'left', 'left', 'left', 'bomb', 'fire', 'boost', 'right'];
  let i = 0;
  startGame().then(() => {
    setInterval(() => handleCommand(script[i++ % script.length]), 700);
    // ?felicidades: muestra la pantalla final con valores de ejemplo (capturas del README)
    if (new URLSearchParams(location.search).has('felicidades')) {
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
