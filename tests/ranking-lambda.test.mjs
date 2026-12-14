// Lambda del ranking (infra/ranking.yml): se extrae el código del YAML y se prueba con DynamoDB y
// Cognito simulados en memoria. Así se prueba exactamente lo que se despliega.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { validateScore, LIMITS, INPUT_MODES } from '../src/data/score-rules.js';
import * as C from '../src/config.js';

const yml = readFileSync(new URL('../infra/ranking.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = (() => {
  const lines = yml.split('\n');
  const start = lines.findIndex((l) => /ZipFile: \|/.test(l));
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (/^ {2}\S/.test(l)) break; // siguiente recurso
    out.push(l.replace(/^ {10}/, ''));
  }
  return out.join('\n');
})();

// Módulos de AWS simulados (en la Lambda real vienen incluidos en el runtime de Node.js)
const dir = mkdtempSync(join(tmpdir(), 'vdc-lambda-'));
const mod = (name, src) => {
  mkdirSync(join(dir, 'node_modules', '@aws-sdk', name), { recursive: true });
  writeFileSync(join(dir, 'node_modules', '@aws-sdk', name, 'index.js'), src);
};
mod('client-dynamodb', `
const store = new Map();
class C { constructor(i) { this.input = i; } }
class PutItemCommand extends C {} class DeleteItemCommand extends C {} class QueryCommand extends C {} class UpdateItemCommand extends C {}
let queries = 0;
const key = (k) => k.pk.S + '|' + k.sk.S;
const fail = () => { const e = new Error('condición'); e.name = 'ConditionalCheckFailedException'; throw e; };
class DynamoDBClient { async send(c) { const i = c.input;
  if (c instanceof PutItemCommand) { if (i.ConditionExpression && store.has(key(i.Item))) fail(); store.set(key(i.Item), i.Item); return {}; }
  if (c instanceof DeleteItemCommand) { const it = store.get(key(i.Key)); if (!it || it.sub.S !== i.ExpressionAttributeValues[':u'].S) fail(); store.delete(key(i.Key)); return { Attributes: it }; }
  if (c instanceof UpdateItemCommand) { const k = key(i.Key); const cur = Number(store.get(k)?.cuenta?.N ?? 0);
    if (cur >= Number(i.ExpressionAttributeValues[':max'].N)) fail();
    store.set(k, { ...i.Key, cuenta: { N: String(cur + 1) }, expira: i.ExpressionAttributeValues[':exp'] }); return {}; }
  if (c instanceof QueryCommand) { queries++; const items = [...store.values()].filter((x) => x.pk.S === 'TOP').sort((a, b) => (a.sk.S < b.sk.S ? -1 : 1)).slice(0, i.Limit);
    return { Items: items.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => ['name','score','time','plane','mission','mode','fecha'].includes(k)))) }; } } }
module.exports = { DynamoDBClient, PutItemCommand, DeleteItemCommand, QueryCommand, UpdateItemCommand, store, queries: () => queries };`);
mod('client-cognito-identity-provider', `
const users = new Map(); const calls = [];
class ListUsersCommand { constructor(i) { this.input = i; } }
class CognitoIdentityProviderClient { async send(c) { calls.push(c.input);
  const sub = /^sub = "(.*)"$/.exec(c.input.Filter)?.[1]; const u = users.get(sub);
  return { Users: u ? [{ Attributes: [{ Name: 'nickname', Value: u }] }] : [] }; } }
module.exports = { CognitoIdentityProviderClient, ListUsersCommand, users, calls };`);
writeFileSync(join(dir, 'index.js'), code);
const req = createRequire(join(dir, 'x.js'));
process.env.TABLE = 'tabla';
process.env.USER_POOL_ID = 'us-east-2_Prueba';
const L = req('./index.js');
const { store, queries } = req('@aws-sdk/client-dynamodb');
const idp = req('@aws-sdk/client-cognito-identity-provider');
test.after(() => rmSync(dir, { recursive: true, force: true }));

const ANA = '11111111-2222-3333-4444-555555555555';
const BETO = '99999999-8888-7777-6666-555555555555';
idp.users.set(ANA, 'AnaPiloto');
idp.users.set(BETO, 'Beto <b>');

const ev = (routeKey, claims, body) => ({
  routeKey,
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  requestContext: claims ? { authorizer: { jwt: { claims } } } : {},
});
const call = async (...a) => {
  const r = await L.handler(ev(...a));
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
/** Abre una partida y la «envejece» los segundos dados (como si se hubiera jugado). */
async function openRun(claims, ageSeconds = 400) {
  const r = await call('POST /partidas', claims, { players: 1, slot: 1 });
  assert.equal(r.status, 201);
  store.get(`RUN#${r.body.runId}|RUN`).ini.N = String(Date.now() - ageSeconds * 1000);
  return r.body.runId;
}
const parts = { killPoints: 9800, itemPoints: 800, time: 300, mission: '1-2', difficulty: 'normal', plane: 'avion-azul', mode: 'voz' };

test('Lambda: las reglas coinciden con las del juego (mismas constantes y mismos resultados)', () => {
  const R = L.RULES;
  assert.deepEqual(R.missions, C.MISSIONS.map((m) => m.id));
  assert.deepEqual(R.worldOf, C.MISSIONS.map((m) => m.world));
  assert.deepEqual(R.planes, C.PLANES.map((p) => p.id));
  assert.deepEqual(R.difficulties, Object.keys(C.DIFFICULTY));
  assert.deepEqual(R.modes, INPUT_MODES);
  assert.deepEqual(
    [R.killPointsPerSecond, R.itemsPerMission, R.minMissionSeconds, R.maxMissionSeconds, R.nameMax, R.bossAt, R.bossScore, R.itemPoints],
    [LIMITS.killPointsPerSecond, LIMITS.itemsPerMission, LIMITS.minMissionSeconds, LIMITS.maxMissionSeconds, LIMITS.nameMax, C.BOSS_AT, C.BOSS.score, C.ITEMS.points],
  );
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 20000; i++) {
    const e = {
      killPoints: pick([0, 10, 9800, Math.floor(rnd() * 400000) * pick([1, 10]), -10, 1.5, '10']),
      itemPoints: pick([0, 200, 800, 50, Math.floor(rnd() * 100) * 200]),
      time: pick([0, 60, 300, Math.floor(rnd() * 6000), 12.5]),
      mission: pick([...R.missions, '9-9', '__proto__']),
      difficulty: pick(['normal', 'toString', 'dificil']),
      plane: pick([...R.planes, 'ovni']),
      mode: pick(['voz', 'teclado', 'voz-teclado', undefined, '<b>']),
    };
    assert.deepEqual(L.validate(e), validateScore(e), JSON.stringify(e));
  }
});

test('Lambda: sin sesión no se abre partida ni se guarda; el ranking se consulta sin sesión', async () => {
  assert.equal((await call('POST /partidas', null, { players: 1, slot: 1 })).status, 401);
  assert.equal((await call('POST /puntuaciones', { sub: 'no-es-uuid' }, parts)).status, 401);
  assert.equal((await call('GET /puntuaciones', null)).status, 200);
});

test('Lambda: solo partidas individuales del Jugador 1 (2 o 3 jugadores → rechazado)', async () => {
  const claims = { sub: ANA };
  for (const body of [{ players: 2, slot: 1 }, { players: 3, slot: 1 }, { players: 1, slot: 2 }, { players: '1', slot: 1 }, {}]) {
    const r = await call('POST /partidas', claims, body);
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  assert.equal((await call('POST /partidas', claims, 'no es json')).status, 400);
});

test('Lambda: el nombre es el nickname de Cognito (del token o pedido a Cognito), nunca el del navegador', async () => {
  // Token de acceso: no trae nickname → se pide a Cognito con ListUsers
  idp.calls.length = 0;
  let runId = await openRun({ sub: ANA });
  let r = await call('POST /puntuaciones', { sub: ANA, token_use: 'access' }, { ...parts, runId, name: 'Hacker' });
  assert.equal(r.status, 201);
  assert.equal(r.body.name, 'AnaPiloto');
  assert.equal(idp.calls.length, 1);
  assert.equal(idp.calls[0].Filter, `sub = "${ANA}"`);
  assert.deepEqual(idp.calls[0].AttributesToGet, ['nickname']);
  // Token con nickname (ya verificado por API Gateway): se usa directo y se limpia
  runId = await openRun({ sub: BETO });
  r = await call('POST /puntuaciones', { sub: BETO, nickname: 'Beto <img>' }, { ...parts, runId, name: 'Otro' });
  assert.equal(r.body.name, 'Beto img');
});

test('Lambda: la partida pertenece a quien la abrió y se registra una sola vez', async () => {
  const runId = await openRun({ sub: ANA });
  // Cambio de cuenta: otra identidad no puede cerrar la partida de Ana
  assert.equal((await call('POST /puntuaciones', { sub: BETO }, { ...parts, runId })).status, 409);
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId })).status, 201);
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId })).status, 409, 'repetida');
  // Partida inventada
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' })).status, 409);
});

test('Lambda: antitrampas (tiempo real, score imposible, datos basura)', async () => {
  let runId = await openRun({ sub: ANA }, 30); // abierta hace 30 s pero dice 300 s de juego
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId })).body.error, 'el tiempo no cuadra');
  runId = await openRun({ sub: ANA });
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId, killPoints: 9e7 })).body.error, 'demasiados enemigos');
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId, mode: '<b>' })).status, 400);
  // La partida no se gastó con datos inválidos: aún sirve para una puntuación correcta
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId })).status, 201);
  // Partida vencida (más de 4 h)
  runId = await openRun({ sub: ANA }, 5 * 3600);
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId })).body.error, 'partida vencida');
});

test('Lambda: el ranking público no expone sub ni correo; top 20 con desempate por menor tiempo', async () => {
  store.clear();
  await call('GET /puntuaciones', null); // vacía la memoria de 10 s de pruebas anteriores
  await new Promise((r) => setTimeout(r, 0));
  const a = await openRun({ sub: ANA }, 1000);
  await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId: a, killPoints: 10, itemPoints: 0, time: 600 });
  const b = await openRun({ sub: BETO }, 1000);
  await call('POST /puntuaciones', { sub: BETO }, { ...parts, runId: b, killPoints: 20, itemPoints: 0, time: 300 }); // mismo score (6000), menos tiempo
  const r = await call('GET /puntuaciones', null);
  assert.equal(r.body.puntuaciones.length, 2);
  assert.equal(r.body.puntuaciones[0].score, r.body.puntuaciones[1].score);
  assert.equal(r.body.puntuaciones[0].time, 300, 'con el mismo score gana el menor tiempo');
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes(ANA) && !text.includes(BETO) && !text.includes('@'), 'sin sub ni correo');
  assert.deepEqual(Object.keys(r.body.puntuaciones[0]).sort(), ['date', 'mission', 'mode', 'name', 'plane', 'score', 'time']);
});

test('Lambda: permisos mínimos en el YAML (sin comodines; ListUsers solo en el grupo del juego)', () => {
  assert.ok(!/Action:\s*['"]?\*/.test(yml) && !/Resource:\s*['"]?\*/.test(yml), 'sin comodines');
  assert.match(yml, /Action: cognito-idp:ListUsers\n\s+Resource: !Sub 'arn:\$\{AWS::Partition\}:cognito-idp:\$\{AWS::Region\}:\$\{AWS::AccountId\}:userpool\/\$\{UserPoolId\}'/);
  assert.ok(!/AllowOrigins:\s*\[?\s*['"]?\*/.test(yml), 'CORS nunca abierto a todos');
});

test('infra/ranking.yml es solo ASCII (al subirlo, CloudFormation cambió los acentos por «?»)', () => {
  const raw = readFileSync(new URL('../infra/ranking.yml', import.meta.url), 'utf8');
  const bad = [...raw].filter((c) => c.charCodeAt(0) > 127);
  assert.equal(bad.length, 0, `caracteres no ASCII: ${[...new Set(bad)].join(' ')}`);
  // Los mensajes siguen con acento gracias a los escapes \uXXXX del código
  assert.equal(L.validate({ ...parts, mission: '9-9' }).reason, 'misión desconocida');
});

test('Lambda: límite por cuenta de 40 partidas por hora (otra cuenta no se ve afectada)', async () => {
  const CARLA = '22222222-3333-4444-5555-666666666666';
  idp.users.set(CARLA, 'Carla');
  for (let i = 0; i < 40; i++) assert.equal((await call('POST /partidas', { sub: CARLA }, { players: 1, slot: 1 })).status, 201);
  const r = await call('POST /partidas', { sub: CARLA }, { players: 1, slot: 1 });
  assert.equal(r.status, 429);
  assert.match(r.body.error, /espera/);
  assert.equal((await call('POST /partidas', { sub: BETO }, { players: 1, slot: 1 })).status, 201, 'otra cuenta sigue jugando');
  // El contador vence solo (TTL) y no aparece en el ranking público
  const lim = [...store.values()].find((x) => x.pk.S === `LIMIT#${CARLA}`);
  assert.ok(Number(lim.expira.N) > Date.now() / 1000);
  assert.ok(!JSON.stringify((await call('GET /puntuaciones', null)).body).includes(CARLA));
});

test('Lambda: el ranking público se guarda 10 s en memoria y se refresca al guardar una puntuación', async () => {
  const before = queries();
  await call('GET /puntuaciones', null);
  await call('GET /puntuaciones', null);
  await call('GET /puntuaciones', null);
  assert.ok(queries() - before <= 1, 'tres consultas seguidas leen la tabla como mucho una vez');
  const runId = await openRun({ sub: ANA });
  assert.equal((await call('POST /puntuaciones', { sub: ANA }, { ...parts, runId })).status, 201);
  const n = queries();
  await call('GET /puntuaciones', null);
  assert.equal(queries(), n + 1, 'tras guardar, la siguiente consulta lee la tabla');
});
