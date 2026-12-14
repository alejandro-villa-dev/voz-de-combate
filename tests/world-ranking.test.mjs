// Ranking mundial (cliente): invitados, sesión, cierre de sesión, multijugador, cambio de cuenta,
// sesión vencida y fallos de conexión. Ejecutar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_NOTICE, displayName, canEditName, isGuest, worldEligibility, endCheck, createWorldApi,
} from '../src/data/world-ranking.js';
import { sessionFromTokens, isSessionValid } from '../src/auth/cognito-auth.js';

const API = 'https://api.ejemplo.test';
const ana = { sub: '11111111-2222-3333-4444-555555555555', nickname: 'AnaPiloto' };
const beto = { sub: '99999999-8888-7777-6666-555555555555', nickname: 'Beto' };
const p1 = { slot: 1, name: 'Mamá' };
const p2 = { slot: 2, name: 'Tío' };
const p3 = { slot: 3, name: 'Prima' };

test('invitados: sin sesión los 3 jugadores juegan con su nombre local y solo van al ranking local', () => {
  for (const p of [p1, p2, p3]) {
    assert.equal(displayName(p, null), p.name);
    assert.equal(canEditName(p.slot, null), true);
    assert.equal(isGuest(p.slot, null), true);
    const e = worldEligibility({ apiUrl: API, user: null, playerCount: 1, slot: p.slot });
    assert.deepEqual(e, { ok: false, reason: 'no-session' });
  }
});

test('sesión: el Jugador 1 usa el nickname de Cognito y no se edita; los jugadores 2 y 3 siguen invitados', () => {
  assert.equal(displayName(p1, ana), 'AnaPiloto');
  assert.equal(canEditName(1, ana), false);
  assert.equal(isGuest(1, ana), false);
  for (const p of [p2, p3]) {
    assert.equal(displayName(p, ana), p.name, 'su nombre local no cambia');
    assert.equal(canEditName(p.slot, ana), true);
    assert.equal(isGuest(p.slot, ana), true);
  }
  // El perfil guardado no se modifica: el nickname solo se muestra encima
  assert.equal(p1.name, 'Mamá');
  // Sin nickname en la cuenta se ve el nombre local
  assert.equal(displayName(p1, { sub: ana.sub, nickname: '' }), 'Mamá');
});

test('cierre de sesión: vuelve el nombre local original del Jugador 1', () => {
  assert.equal(displayName(p1, ana), 'AnaPiloto');
  assert.equal(displayName(p1, null), 'Mamá');
  assert.equal(canEditName(1, null), true);
});

test('ranking mundial: solo partida individual del Jugador 1 con sesión y API configurada', () => {
  assert.deepEqual(worldEligibility({ apiUrl: API, user: ana, playerCount: 1, slot: 1 }), { ok: true, reason: 'ok' });
  assert.equal(worldEligibility({ apiUrl: '', user: ana, playerCount: 1, slot: 1 }).reason, 'no-api');
  // Multijugador: 2 o 3 jugadores configurados → solo local, aunque juegue el Jugador 1
  assert.equal(worldEligibility({ apiUrl: API, user: ana, playerCount: 2, slot: 1 }).reason, 'multi');
  assert.equal(worldEligibility({ apiUrl: API, user: ana, playerCount: 3, slot: 1 }).reason, 'multi');
  // Otro lugar distinto del 1 → local
  assert.equal(worldEligibility({ apiUrl: API, user: ana, playerCount: 1, slot: 2 }).reason, 'not-p1');
  for (const r of ['no-api', 'no-session', 'multi', 'not-p1', 'expired', 'changed', 'offline', 'rejected', 'limit']) {
    assert.ok(WORLD_NOTICE[r], `hay aviso para «${r}»`);
  }
});

test('al terminar: misma identidad, sesión vigente y partida abierta; si no, se queda en local', () => {
  const runId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  assert.equal(endCheck({ startSub: ana.sub, user: ana, runId }), 'ok');
  assert.equal(endCheck({ startSub: ana.sub, user: null, runId }), 'expired', 'sesión vencida');
  assert.equal(endCheck({ startSub: ana.sub, user: beto, runId }), 'changed', 'cambio de cuenta');
  assert.equal(endCheck({ startSub: ana.sub, user: ana, runId: null }), 'offline', 'AWS no abrió la partida');
});

test('sesión: se arma con sub y nickname (nunca el correo) y vence con margen de 30 s', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const id = `${b64({ alg: 'none' })}.${b64({ sub: ana.sub, nickname: 'AnaPiloto', email: 'ana@ejemplo.com' })}.x`;
  const now = 1_000_000;
  const s = sessionFromTokens({ access_token: 'acc', id_token: id, expires_in: 3600 }, now);
  assert.equal(s.sub, ana.sub);
  assert.equal(s.nickname, 'AnaPiloto');
  assert.ok(!('email' in s), 'el correo no se guarda en la sesión');
  assert.equal(isSessionValid(s, now + 60_000), true);
  assert.equal(isSessionValid(s, now + 3600_000 - 10_000), false, 'a 10 s de vencer ya no se usa');
  assert.equal(isSessionValid(null, now), false);
  // Sin identidad no hay sesión
  assert.equal(sessionFromTokens({ access_token: 'acc', id_token: `${b64({})}.${b64({ nickname: 'x' })}.x` }), null);
  assert.equal(sessionFromTokens(null), null);
});

/** fetch falso: anota lo que se envía y responde lo que se le diga. */
function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const r = await handler(url, init);
    if (r instanceof Error) throw r;
    return { status: r.status, json: async () => r.body };
  };
  fn.calls = calls;
  return fn;
}

const parts = { killPoints: 9800, itemPoints: 800, time: 300, mission: '1-2', difficulty: 'normal', plane: 'avion-azul', mode: 'voz' };

test('API: abre la partida con sesión y envía solo las partes (nunca el score ni el nombre)', async () => {
  const runId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const f = fakeFetch((url) =>
    url.endsWith('/partidas') ? { status: 201, body: { runId } } : { status: 201, body: { name: 'AnaPiloto', score: 2940800 } });
  const api = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: f });
  assert.deepEqual(await api.startRun({ players: 1, slot: 1 }), { runId, reason: null });
  const res = await api.submit({ runId, ...parts, name: 'Hacker', score: 999999999 });
  assert.equal(res.ok, true);
  const sent = f.calls[1];
  assert.equal(sent.init.headers.Authorization, 'Bearer tok');
  assert.equal(sent.init.credentials, 'omit');
  assert.ok(!('name' in sent.body) && !('score' in sent.body), 'el servidor pone el nombre y calcula el score');
  assert.deepEqual(f.calls[0].body, { players: 1, slot: 1 });
});

test('API: sin conexión, sesión vencida o rechazo → nunca lanza error y el resultado queda en local', async () => {
  const runId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const offline = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => new TypeError('Failed to fetch')) });
  assert.deepEqual(await offline.startRun({ players: 1, slot: 1 }), { runId: null, reason: 'offline' });
  assert.deepEqual(await offline.submit({ runId, ...parts }), { ok: false, reason: 'offline' });
  assert.equal(await offline.top(), null);

  const expired = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 401, body: { message: 'Unauthorized' } })) });
  assert.equal((await expired.submit({ runId, ...parts })).reason, 'expired');

  const noToken = createWorldApi({ apiUrl: API, getToken: () => null, fetchImpl: fakeFetch(() => ({ status: 201, body: {} })) });
  assert.equal((await noToken.submit({ runId, ...parts })).reason, 'expired', 'sin token ni siquiera se envía');

  const rejected = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 409, body: { error: 'partida no válida o ya usada' } })) });
  assert.deepEqual(await rejected.submit({ runId, ...parts }), { ok: false, reason: 'rejected', detail: 'partida no válida o ya usada' });

  const busy = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 503, body: null })) });
  assert.equal((await busy.submit({ runId, ...parts })).reason, 'offline');

  // Un runId raro del servidor no se usa
  const weird = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 201, body: { runId: '<script>' } })) });
  assert.equal((await weird.startRun({ players: 1, slot: 1 })).runId, null);

  // Sin API configurada no se llama a nada
  const f = fakeFetch(() => ({ status: 200, body: {} }));
  const none = createWorldApi({ apiUrl: '', getToken: () => 'tok', fetchImpl: f });
  assert.equal(await none.top(), null);
  assert.equal(f.calls.length, 0);
});

test('API: el ranking mundial se consulta sin sesión', async () => {
  const f = fakeFetch(() => ({ status: 200, body: { puntuaciones: [{ name: 'AnaPiloto', score: 10 }] } }));
  const api = createWorldApi({ apiUrl: API, getToken: () => null, fetchImpl: f });
  assert.deepEqual(await api.top(), [{ name: 'AnaPiloto', score: 10 }]);
  assert.ok(!f.calls[0].init.headers.Authorization, 'consultar no envía token');
});

test('API: límite por cuenta (429 de la Lambda) se distingue del límite general de la API', async () => {
  const byUser = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 429, body: { error: 'demasiadas partidas: espera un rato' } })) });
  assert.deepEqual(await byUser.startRun({ players: 1, slot: 1 }), { runId: null, reason: 'limit' });
  const general = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 429, body: { message: 'Too Many Requests' } })) });
  assert.deepEqual(await general.startRun({ players: 1, slot: 1 }), { runId: null, reason: 'offline' });
  const expired = createWorldApi({ apiUrl: API, getToken: () => 'tok', fetchImpl: fakeFetch(() => ({ status: 401, body: {} })) });
  assert.equal((await expired.startRun({ players: 1, slot: 1 })).reason, 'expired');
});
