// Orquestación: pantallas, voz, simulación, render, HUD y audio.

import { PLANES, ROLL_POSES, TEST_STAGE } from './config.js';
import { createGame, step, command, drainEvents, STEP } from './game/simulation.js';
import { createRenderer } from './game/renderer.js';
import { loadAll, heroPose, enemySprite, envSprite } from './game/assets.js';
import { createHud } from './hud/hud.js';
import { unlockAudio, getContext, getVolume, setVolume } from './audio/audio-engine.js';
import { playSfx } from './audio/sfx.js';
import { playMusic, stopMusic } from './audio/music.js';
import { createVoiceInput } from './voice/voice-input.js';
import { createVoiceCheck } from './voice/voice-check.js';
import { scoresStore } from './data/scores-store.js';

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
  const notice = $('[data-storage-notice]');
  notice.hidden = name !== 'menu' || storageNoticeSeen();
  if (name === 'menu' || name === 'planes' || name === 'settings' || name === 'scores') {
    if (getContext()) playMusic('menu');
  }
  if (name === 'scores') renderScores();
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
    const cells = [i + 1, s.name, String(s.score).padStart(6, '0'), fmtTime(s.time), s.difficulty === 'dificil' ? 'Difícil' : 'Normal'];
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
  onCommand: (cmd) => (voiceCheck.isRunning() ? voiceCheck.onCommand(cmd) : handleCommand(cmd)),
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

async function startGame() {
  $('[data-modal="mic"]').hidden = true;
  $('[data-overlay="results"]').hidden = true;
  $('[data-overlay="pause"]').hidden = true;
  const stage = TEST_STAGE;
  // Solo las imágenes de este tramo/misión
  const sprites = { tile: envSprite(stage.tile), arboles: envSprite('arboles'), matorral: envSprite('matorral') };
  for (const id of [...stage.air, ...stage.ground, ...stage.water]) sprites[id] = enemySprite(id);
  for (const id of stage.buildings) sprites[id] = envSprite(id);
  for (const pose of ROLL_POSES) sprites[pose] = heroPose(state.plane, pose);
  state.images = await loadAll(sprites);

  state.game = createGame({ difficulty: state.difficulty, stage });
  hud.setPlane(state.plane);
  show('game');
  renderer.resize();
  playMusic(stage.music);
  state.paused = false;
  state.acc = 0;
  state.lastFrame = performance.now();
  cancelAnimationFrame(state.rafId);
  state.rafId = requestAnimationFrame(frame);
}

function frame(now) {
  const g = state.game;
  if (!g) return;
  const dt = Math.min(0.25, (now - state.lastFrame) / 1000);
  state.lastFrame = now;
  if (!state.paused) {
    state.acc += dt;
    while (state.acc >= STEP) {
      step(g, STEP);
      state.acc -= STEP;
    }
  }
  // Eventos → sonido (máx. un efecto de cada tipo por frame)
  for (const ev of new Set(drainEvents(g))) {
    playSfx(ev);
    if (ev === 'victory' || ev === 'defeat') stopMusic();
  }
  renderer.draw(g, state.images, { showLanes: DEBUG });
  hud.update(g);
  if (g.status !== 'playing') {
    showResults(g);
    return;
  }
  state.rafId = requestAnimationFrame(frame);
}

async function showResults(g) {
  const won = g.status === 'won';
  $('[data-result-title]').textContent = won ? '¡Tramo superado!' : 'Derribado';
  $('[data-result-score]').textContent = String(g.score).padStart(6, '0');
  $('[data-result-time]').textContent = `Tiempo ${fmtTime(g.t)} · ${g.difficulty === 'dificil' ? 'Difícil' : 'Normal'}`;
  const form = $('[data-save-form]');
  form.hidden = !(await scoresStore.qualifies(g.score));
  form.dataset.saved = '';
  $('[data-overlay="results"]').hidden = false;
}

$('[data-save-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (form.dataset.saved || !state.game) return;
  form.dataset.saved = '1';
  const g = state.game;
  const entry = await scoresStore.save({
    name: form.elements.name.value,
    score: g.score,
    time: g.t,
    difficulty: g.difficulty,
    plane: state.plane,
    mission: g.stage.id,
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
  quit: () => quitToMenu(),
  replay: () => startGame(),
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
  'storage-ok': () => {
    localStorage.setItem('vdc.storageNotice', '1');
    $('[data-storage-notice]').hidden = true;
  },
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
function storageNoticeSeen() {
  try {
    return localStorage.getItem('vdc.storageNotice') === '1';
  } catch {
    return false;
  }
}
show('menu');

// Modo demo de pruebas (?demo): arranca directo y emite órdenes automáticas, sin micrófono.
if (new URLSearchParams(location.search).has('demo')) {
  const script = ['right', 'fire', 'right', 'fire', 'left', 'left', 'left', 'bomb', 'fire', 'boost', 'right'];
  let i = 0;
  startGame().then(() => setInterval(() => handleCommand(script[i++ % script.length]), 700));
}

// Caché sin conexión: el Service Worker guarda código e imágenes tras la primera visita
if ('serviceWorker' in navigator && location.hostname !== '127.0.0.1' && !DEBUG) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
