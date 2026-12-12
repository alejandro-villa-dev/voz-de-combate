// Ejecutar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommandMatcher, CommandStream, normalize } from '../src/voice/command-matcher.js';

const m = new CommandMatcher();

test('normaliza gritos, tildes y letras alargadas', () => {
  assert.equal(normalize('¡¡BOMMMBAAA!!'), 'bomba');
  assert.equal(normalize('Piuuuuu'), 'piu');
  assert.equal(normalize('IZQUIERDAAAA'), 'izquierda');
  assert.equal(normalize('Derécha'), 'derecha');
});

test('acepta variantes y malas pronunciaciones', () => {
  const cases = {
    left: ['izquierda', 'isquierda', 'esquierda', 'izquierdo', 'IZQUIERDAAA', 'izkierda', 'isquiera', 'izquerda', 'quierda'],
    right: ['derecha', 'drecha', 'DERECHAAA', 'derecho', 'dereca', 'derrecha', 'direcha'],
    fire: ['pium', 'piu', 'PIUUUM', 'pio', 'piun', 'biu', 'fiu', 'pew', 'piupiupiu', 'piuu'],
    bomb: ['bomba', 'BOMMMBA', 'bonba', 'bom', 'bum', 'pompa', 'bomva', 'bumba'],
  };
  for (const [cmd, words] of Object.entries(cases)) {
    for (const w of words) assert.equal(m.matchWord(normalize(w)), cmd, `«${w}» debería ser ${cmd}`);
  }
});

test('no dispara con palabras comunes', () => {
  for (const w of ['de', 'que', 'pues', 'pero', 'bien', 'hecha', 'echa', 'casa', 'hola', 'vamos', 'dale', 'pie', 'perro', 'bonito', 'piedra']) {
    assert.equal(m.matchWord(normalize(w)), null, `«${w}» no debería ser orden`);
  }
});

test('frase con varias órdenes en orden', () => {
  assert.deepEqual(m.matchText('izquierda izquierda PIUUU bommba derecha'), ['left', 'left', 'fire', 'bomb', 'right']);
  assert.deepEqual(m.matchText('vamos dale izquierda'), ['left']);
});

test('alias personales de la calibración', () => {
  const p = new CommandMatcher({ fire: ['chiu'] });
  assert.equal(p.matchWord('chiu'), 'fire');
});

test('los parciales no cuentan dos veces la misma palabra', () => {
  const s = new CommandStream(m);
  assert.deepEqual(s.push(0, 'izq', false), ['left']);
  assert.deepEqual(s.push(0, 'izquierda', false), []);
  assert.deepEqual(s.push(0, 'izquierda pi', false), ['fire']); // «pi» ya dispara: respuesta inmediata
  assert.deepEqual(s.push(0, 'izquierda pium', false), []); // y no cuenta dos veces al completarse
  assert.deepEqual(s.push(0, 'izquierda pium bo', false), []); // «bo» aún puede completarse
  assert.deepEqual(s.push(0, 'izquierda pium', true), []);
  assert.deepEqual(s.push(1, 'derecha derecha', true), ['right', 'right']);
});

test('un índice reutilizado tras un final es una frase nueva (Android)', () => {
  const s = new CommandStream(m);
  assert.deepEqual(s.push(0, 'izquierda', true), ['left']);
  assert.deepEqual(s.push(0, 'derecha', true), ['right']);
  assert.deepEqual(s.push(0, 'piu', false), ['fire']);
  assert.deepEqual(s.push(0, 'pium', true), []);
  assert.deepEqual(s.push(0, 'BOMMMBA', true), ['bomb']);
  assert.deepEqual(s.push(0, 'BOMMMBA', true), [], 'reenvío duplicado de Android: no cuenta dos veces');
});

test('basta un trozo de 3 letras de la orden («pim», «ium», «omba», «ushhh»…)', () => {
  const m = new CommandMatcher();
  const cases = {
    fire: ['pium', 'pim', 'ium', 'piuuu', 'pin', 'piupiu', 'piu', 'pío', 'PM', 'pi', 'Pium!', 'yum', 'iun', 'fuego', 'dispara', 'tiro'],
    bomb: ['bomba', 'omba', 'bommmba', 'bom', 'bumba'],
    boost: ['pushhh', 'ushhh', 'fushh', 'push', 'shhh'],
    left: ['izquierda', 'isquierda', 'quierda', 'esquierda', 'izq'],
    right: ['derecha', 'drecha', 'recha', 'dereja', 'dercha'],
  };
  for (const [cmd, words] of Object.entries(cases)) for (const w of words) assert.deepEqual(m.matchText(w), [cmd], w);
  for (const w of ['de', 'que', 'pues', 'mucho', 'quiero', 'hola', 'juego', 'luego', 'casa', 'um', 'pie']) assert.deepEqual(m.matchText(w), [], w);
});

test('palabra partida por el reconocedor: «de recha», «de echa», «bom ba»', () => {
  const m = new CommandMatcher();
  assert.deepEqual(new CommandStream(m).push(0, 'de recha', true), ['right']);
  assert.deepEqual(new CommandStream(m).push(0, 'de echa', true), ['right']);
  assert.deepEqual(new CommandStream(m).push(0, 'bom ba', true), ['bomb']);
  assert.deepEqual(new CommandStream(m).push(0, 'a la derecha pium', true), ['right', 'fire']);
});

test('«despegar» y sus trozos: despega, espegar, egar', () => {
  const m = new CommandMatcher();
  for (const w of ['despegar', 'Despega', 'espegar', 'egar', 'despeguen', 'DESPEGAAAR']) assert.deepEqual(m.matchText(w), ['launch'], w);
  for (const w of ['llegar', 'pagar', 'pega']) assert.notDeepEqual(m.matchText(w), ['launch'], w);
});

test('órdenes repetidas no se pierden aunque Chrome reacomode los trozos de la frase', () => {
  const s = new CommandStream(new CommandMatcher());
  // Chrome: [«derecha»] → [«derecha», «derecha»] → [«derecha derecha»] → [«derecha derecha», «derecha»]
  assert.deepEqual(s.pushSession('derecha'), ['right']);
  assert.deepEqual(s.pushSession('derecha derecha'), ['right']);
  assert.deepEqual(s.pushSession('derecha derecha'), []);
  assert.deepEqual(s.pushSession('derecha derecha derecha'), ['right']);
  assert.deepEqual(s.pushSession('derecha derecha derecha pium bom'), ['fire', 'bomb']);
  assert.deepEqual(s.pushSession('derecha derecha derecha pium bomba'), []);
});
