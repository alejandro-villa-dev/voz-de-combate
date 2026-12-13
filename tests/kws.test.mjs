import test from 'node:test';
import assert from 'node:assert/strict';
import { SR, Segmenter, KeywordModel, framesOf, dtw } from '../src/voice/kws-core.js';
import {
  PRINT_CMDS,
  MAX_PROFILES,
  parseProfiles,
  serializeProfiles,
  identifySpeaker,
  profileToReplace,
  storeTraining,
  freeName,
  ensurePlayers,
  applyTraining,
  hasVoice,
  cleanName,
  baseCmd,
} from '../src/voice/voice-profiles.js';
import { pickConsistent, learnSet, quietPeak } from '../src/voice/voice-check.js';

// «Palabras» sintéticas: barridos de tono con su envolvente. `pitch` simula otra voz (más aguda).
const SHAPES = {
  left: [[300, 900], [900, 500]],
  right: [[1200, 400], [400, 400]],
  fire: [[2000, 2600]],
  bomb: [[250, 250], [700, 300]],
};
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

function word(cmd, { pitch = 1, speed = 1, amp = 0.3 } = {}) {
  const parts = SHAPES[cmd];
  const partLen = Math.round((SR * 0.18) / speed);
  const out = new Float32Array(partLen * parts.length);
  let ph = 0;
  parts.forEach(([f0, f1], k) => {
    for (let i = 0; i < partLen; i++) {
      const f = (f0 + ((f1 - f0) * i) / partLen) * pitch;
      ph += (2 * Math.PI * f) / SR;
      const env = Math.sin((Math.PI * i) / partLen);
      out[k * partLen + i] = amp * env * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph));
    }
  });
  return out;
}

/** 0,6 s de fondo + palabra + 0,4 s, con ruido. */
function scene(w, noise = 0.003) {
  const pad = SR * 0.6;
  const out = new Float32Array(pad + w.length + SR * 0.4);
  for (let i = 0; i < out.length; i++) out[i] = rand() * noise;
  for (let i = 0; i < w.length; i++) out[pad + i] += w[i];
  return out;
}

function segmentOf(samples) {
  const seg = new Segmenter();
  let best = null;
  for (const { db, feat } of framesOf(samples)) {
    const e = seg.push(db, feat);
    if (e?.type === 'end' && e.segment && (!best || e.segment.frames > best.frames)) best = e.segment;
  }
  return best;
}

function train(pitch) {
  const m = new KeywordModel();
  for (const cmd of PRINT_CMDS) for (const speed of [0.9, 1, 1.1]) m.add(cmd, segmentOf(scene(word(cmd, { pitch, speed }))).feats);
  return m;
}

test('segmentador: encuentra la palabra dentro del ruido y la recorta', () => {
  const s = segmentOf(scene(word('left')));
  assert.ok(s, 'debe detectar la palabra');
  assert.ok(s.frames >= 25 && s.frames <= 55, `duración ${s.frames} tramas`);
});

test('DTW: la misma orden dicha más rápido se parece más que otra orden', () => {
  const a = segmentOf(scene(word('left'))).feats;
  const b = segmentOf(scene(word('left', { speed: 1.2 }))).feats;
  const c = segmentOf(scene(word('right'))).feats;
  assert.ok(dtw(a, b) < dtw(a, c));
});

test('modelo: reconoce cada orden entrenada y no confunde una con otra', () => {
  const m = train(1);
  for (const cmd of PRINT_CMDS) {
    const r = m.classify(segmentOf(scene(word(cmd, { speed: 1.05 }))).feats);
    assert.equal(r.cmd, cmd, `${cmd}: ${JSON.stringify({ best: r.best, dist: r.dist, margin: r.margin })}`);
  }
});

test('modelo: un sonido que no es orden (ruido) no dispara nada', () => {
  const m = train(1);
  const noise = new Float32Array(SR * 0.5).map(() => rand() * 0.2);
  const s = segmentOf(scene(noise));
  if (s) assert.equal(m.classify(s.feats).cmd, null);
});

test('modelo: se guarda y se recupera igual (JSON)', () => {
  const m = train(1);
  const back = KeywordModel.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
  const f = segmentOf(scene(word('bomb', { speed: 0.95 }))).feats;
  assert.equal(back.classify(f).cmd, 'bomb');
});

test('prueba de voz: de 5 palabras oídas elige las 3 del jugador (no la TV)', () => {
  const mk = (cmd, opts) => ({ ...segmentOf(scene(word(cmd, opts))), id: cmd });
  const cands = [mk('left'), mk('right', { pitch: 1.3 }), mk('left', { speed: 1.1 }), mk('fire', { pitch: 0.8 }), mk('left', { speed: 0.9 })];
  const set = pickConsistent(cands);
  assert.ok(set, 'debe encontrar 3 coherentes');
  assert.deepEqual(set.map((s) => s.id), ['left', 'left', 'left']);
});

test('perfiles: identifica a quién pertenece la voz y no confunde una voz distinta', () => {
  const p1 = { id: 'a', name: 'Jugador 1', created: 1, lastUsed: 1, model: train(1) };
  const samplesOf = (pitch) => PRINT_CMDS.map((cmd) => ({ cmd, feats: segmentOf(scene(word(cmd, { pitch, speed: 1.05 }))).feats }));
  assert.equal(identifySpeaker([p1], samplesOf(1))?.profile, p1);
  assert.equal(identifySpeaker([p1], samplesOf(1.8)), null, 'una voz mucho más aguda es otra persona');
});

test('perfiles: hasta 3; la 4.ª persona reemplaza a la que no juega hace más tiempo', () => {
  let profiles = [];
  for (let i = 0; i < MAX_PROFILES; i++) {
    const r = storeTraining(profiles, { model: train(1 + i * 0.5), samples: [], now: 100 + i });
    profiles = r.profiles;
    assert.equal(r.isNew, true);
  }
  assert.deepEqual(profiles.map((p) => p.name), ['Jugador 1', 'Jugador 2', 'Jugador 3']);
  profiles[0].lastUsed = 500; // el Jugador 1 jugó hace poco
  assert.equal(profileToReplace(profiles).name, 'Jugador 2');
  const r = storeTraining(profiles, { model: train(2.6), samples: [], now: 900 });
  assert.equal(r.replaced.name, 'Jugador 2');
  assert.equal(r.profiles.length, MAX_PROFILES);
  assert.ok(r.profiles.some((p) => p.name === 'Jugador 2' && p.created === 900));
});

test('perfiles: la misma persona que falló al principio actualiza su perfil (no crea otro)', () => {
  const p1 = { id: 'a', name: 'Jugador 1', created: 1, lastUsed: 1, model: train(1) };
  const samples = PRINT_CMDS.map((cmd) => ({ cmd, feats: segmentOf(scene(word(cmd, { speed: 0.95 }))).feats }));
  const r = storeTraining([p1], { model: train(1), samples, now: 50 });
  assert.equal(r.isNew, false);
  assert.equal(r.profile, p1);
  assert.equal(p1.lastUsed, 50);
});

test('perfiles: se guardan sin el ruido de fondo y se recuperan', () => {
  const m = train(1);
  m.addReject(segmentOf(scene(word('fire', { pitch: 0.5 }))).feats);
  const txt = serializeProfiles([{ id: 'a', name: 'Jugador 1', created: 1, lastUsed: 2, model: m }]);
  const back = parseProfiles(txt);
  assert.equal(back.length, 1);
  assert.equal(back[0].model.reject.length, 0);
  assert.equal(back[0].model.count('left'), 3);
  assert.deepEqual(parseProfiles('basura'), []);
  assert.equal(freeName([{ name: 'Jugador 1' }, { name: 'Jugador 3' }]), 'Jugador 2');
});

test('jugadores: se crean los que falten (sin voz) sin borrar a nadie, cada uno en su lugar', () => {
  const p2 = { id: 'b', slot: 2, name: 'Ana', created: 1, lastUsed: 5, model: train(1) };
  const list = ensurePlayers([p2], 3, 10);
  assert.deepEqual(list.map((p) => [p.slot, p.name, hasVoice(p)]), [[1, 'Jugador 1', false], [2, 'Ana', true], [3, 'Jugador 3', false]]);
  assert.equal(ensurePlayers(list, 1).length, 3, 'elegir menos jugadores no borra a los demás');
  assert.equal(ensurePlayers([], 9).length, MAX_PROFILES);
});

test('jugadores: nombre y lugar se guardan y se recuperan; lugares repetidos se corrigen', () => {
  const list = ensurePlayers([], 2, 10);
  list[1].name = cleanName('  Sofía   la  piloto larga ', 2);
  assert.equal(list[1].name, 'Sofía la pil');
  assert.equal(cleanName('   ', 3), 'Jugador 3');
  // Solo letras, números, espacio y guiones: nada de HTML, comillas ni símbolos
  assert.equal(cleanName('<img src=x onerror=alert(1)>', 1), 'img srcx one'); // sin < > = ( ), máx. 12
  assert.equal(cleanName('"; DROP TABLE--', 1), 'DROP TABLE--');
  assert.equal(cleanName('Ñandú José_1', 1), 'Ñandú José_1');
  assert.equal(cleanName('<>{}', 2), 'Jugador 2');
  const back = parseProfiles(serializeProfiles(list));
  assert.deepEqual(back.map((p) => [p.slot, p.name]), [[1, 'Jugador 1'], [2, 'Sofía la pil']]);
  const dup = JSON.stringify({ v: 1, profiles: [{ id: 'x', slot: 1, name: 'A', model: new KeywordModel().toJSON() }, { id: 'y', slot: 1, name: 'B', model: new KeywordModel().toJSON() }, { id: 'z', name: 'C', model: new KeywordModel().toJSON() }] });
  assert.deepEqual(parseProfiles(dup).map((p) => p.slot), [1, 2, 3]);
});

test('jugadores: la prueba de voz guarda la huella en su lugar; la 4.ª voz reemplaza primero a quien no tiene voz', () => {
  const list = ensurePlayers([], 3, 10);
  const session = train(1);
  applyTraining(list[1], { session, samples: [], now: 77 });
  assert.equal(hasVoice(list[1]), true);
  assert.equal(list[1].lastUsed, 77);
  assert.equal(list[1].model.count('fire'), 3);
  assert.equal(profileToReplace(list).slot, 1, 'un jugador sin voz se reemplaza antes que uno entrenado');
  const r = storeTraining(list, { model: train(2.4), samples: [], now: 90 });
  assert.equal(r.profile.slot, 1);
  assert.equal(r.profiles.length, MAX_PROFILES);
});

test('disparar con 3 palabras: dos formas parecidas de disparar no se anulan entre sí', () => {
  const m = new KeywordModel();
  for (const speed of [0.9, 1, 1.1]) {
    m.add('left', segmentOf(scene(word('left', { speed }))).feats);
    m.add('fire', segmentOf(scene(word('fire', { speed }))).feats);
    m.add('fire.fuego', segmentOf(scene(word('fire', { speed, pitch: 1.05 }))).feats); // casi igual a «pium»
  }
  const r = m.classify(segmentOf(scene(word('fire', { speed: 1.05 }))).feats);
  assert.ok(r.cmd && r.cmd.startsWith('fire'), `debería disparar, dio ${r.cmd}`);
  assert.equal(baseCmd('fire.fuego'), 'fire');
  assert.equal(baseCmd('left'), 'left');
  assert.equal(m.classify(segmentOf(scene(word('left', { speed: 1.05 }))).feats).cmd, 'left');
});

test('prueba de voz: no se queda pegada si tu voz varía; tolera más con cada intento', () => {
  // 3 repeticiones que varían bastante (como una voz real): la regla estricta no las acepta
  const varied = [1, 1.1, 1.2].map((pitch) => segmentOf(scene(word('left', { pitch }))));
  assert.equal(learnSet(varied, { tries: 3 }), null, 'al 3.er intento aún pide muestras más parecidas');
  assert.equal(learnSet(varied, { tries: 4 })?.length, 3, 'al 4.º intento ya las acepta');
  // Palabras que no se parecen en nada (ruidos sueltos) nunca se aprenden como orden
  const noise = [1, 1.6, 2.4].map((pitch) => segmentOf(scene(word('left', { pitch }))));
  assert.equal(learnSet(noise, { tries: 6 }), null);
  // Con la confirmación del navegador bastan 2 parecidas
  const two = [1, 1.05].map((pitch) => segmentOf(scene(word('fire', { pitch }))));
  assert.equal(learnSet(two, { tries: 2, chromeOk: 1 })?.length, 2);
});

test('calibración: si en la prueba hablaste fuerte, tu voz normal en la partida igual pasa', () => {
  // muestras de la prueba: varias gritadas (−8 dB) y algunas normales (−20 dB)
  const ref = quietPeak([-8, -9, -20, -8, -21, -10, -19, -8]);
  assert.ok(ref <= -21, `la referencia sale del cuarto más suave con margen (${ref})`);
  assert.equal(quietPeak([]), null);
});
