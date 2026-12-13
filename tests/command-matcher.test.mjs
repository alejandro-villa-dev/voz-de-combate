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
  for (const w of ['despegar', 'Despega', 'espegar', 'epegar', 'Epega', 'egar', 'despeguen', 'DESPEGAAAR']) assert.deepEqual(m.matchText(w), ['launch'], w);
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

test('trozos de 3+ letras de cada orden, también con una letra perdida o cambiada', () => {
  const m = new CommandMatcher();
  const cases = {
    fire: ['dispara', 'ispara', 'ipara', 'disara', 'spara', 'isparo', 'uego', 'fueg', 'iro', 'ium', 'pim'],
    left: ['zquierda', 'uierda', 'ierda', 'izqui', 'iquierda', 'izquerda'],
    right: ['erecha', 'recha', 'derec', 'dereca', 'ereca'],
    bomb: ['omba', 'mba', 'bonba', 'boma'],
    boost: ['ush', 'shh', 'fush'],
    launch: ['espegar', 'spegar', 'epegar', 'egar', 'despe'],
  };
  for (const [cmd, words] of Object.entries(cases)) for (const w of words) assert.equal(m.matchWord(w), cmd, w);
});

test('Chrome achica y vuelve a agrandar la frase: la orden no se repite', () => {
  const s = new CommandStream(new CommandMatcher());
  assert.deepEqual(s.pushSession('bomba'), ['bomb']);
  assert.deepEqual(s.pushSession('bomba bomba'), ['bomb']); // Chrome la duplicó: se acepta (no se sabe)
  assert.deepEqual(s.pushSession('bomba Y a dónde'), []);
  assert.deepEqual(s.pushSession('bomba bomba'), []); // vuelve a crecer: ya estaba contada
  assert.deepEqual(s.pushSession('bomba bomba izquierda'), ['left']);
  const t = new CommandStream(new CommandMatcher());
  t.pushSession('derecha derecha');
  assert.deepEqual(t.pushSession('derecha'), []);
  assert.deepEqual(t.pushSession('derecha izquierda'), ['left']); // corrección: no se pierde
});

test('palabras de una película unidas no forman órdenes («no pierda» no es izquierda)', () => {
  const s = new CommandStream(new CommandMatcher());
  assert.deepEqual(s.pushSession('no pierda problemas'), []);
  assert.deepEqual(new CommandStream(new CommandMatcher()).pushSession('de recha'), ['right']);
});

test('cómo escribe Chrome los trozos (medido con su reconocedor real)', () => {
  const s = () => new CommandStream(new CommandMatcher());
  assert.deepEqual(s().pushSession('mierda'), ['left']); // «ierda»
  assert.deepEqual(s().pushSession('es pegar'), ['launch']); // «espegar»
  assert.deepEqual(s().pushSession('en pegar'), ['launch']); // «epegar»
  assert.deepEqual(s().pushSession('dishara'), ['fire']); // «disara» (antes salía turbo por la «sh»)
  assert.deepEqual(s().pushSession('lisara'), ['fire']);
  assert.deepEqual(s().pushSession('dispárale'), ['fire']);
  assert.deepEqual(s().pushSession('y para'), ['fire']); // «ipara» (pedido: «para» también dispara)
});

test('palabras comunes que se parecen a trozos de órdenes no disparan nada', () => {
  const m = new CommandMatcher();
  for (const w of ['quien', 'hombre', 'nombre', 'hecho', 'techo', 'fecha', 'pierda', 'tira', 'giro', 'puso', 'fue',
    'separa', 'luego', 'juego', 'quiero', 'esperar', 'pagar', 'llegar', 'tierra', 'cuerda', 'verdad', 'sabia', 'donde', 'estaba']) {
    assert.equal(m.matchWord(w), null, w);
  }
});

test('si Chrome corrige palabras de la TV por una orden, la orden no se pierde', () => {
  const s = new CommandStream(new CommandMatcher());
  // La TV mete «a la casa» y Chrome lo reescribe como «derecha»: antes se perdía
  assert.deepEqual(s.pushSession('a la casa'), []);
  assert.deepEqual(s.pushSession('derecha'), ['right']);
  assert.deepEqual(s.pushSession('y entonces derecha izquierda'), ['left']);
  assert.deepEqual(s.pushSession('derecha izquierda'), []);
  assert.deepEqual(s.pushSession('derecha izquierda de recha'), ['right']);
});

test('despegar: también «despega» y sus variantes, aunque el reconocedor lo parta en dos', () => {
  const m = new CommandMatcher();
  for (const t of ['despega', 'despegar', 'despegue', 'despego', 'espega', 'epega', 'DESPEGAAA', 'ya despega']) {
    assert.deepEqual(m.matchText(t), ['launch'], t);
  }
  const s = new CommandStream(m);
  for (const t of ['des pega', 'es pega', 'des pegar']) assert.deepEqual(s.commandsIn(t), ['launch'], t);
});

test('arrancar la misión: «comienza» también cuenta como despegar, sin confundir «como» o «comida»', () => {
  const s = new CommandStream(new CommandMatcher());
  for (const t of ['comienza', 'COMIENZAAA', 'comenzar', 'mienza', 'ya comienza']) assert.deepEqual(s.commandsIn(t), ['launch'], t);
  for (const t of ['como', 'comida', 'empieza']) assert.deepEqual(s.commandsIn(t), [], t);
});

test('«para» también dispara (sin volver órdenes «separa», «paraguas» ni «parada»)', () => {
  const m = new CommandMatcher();
  assert.deepEqual(m.matchText('para'), ['fire']);
  assert.deepEqual(m.matchText('PARAAA'), ['fire']);
  assert.deepEqual(m.matchText('parar'), ['fire']); // «disparar» a medias
  for (const w of ['separa', 'paraguas', 'parada']) assert.equal(m.matchWord(normalize(w)), null, w);
});

test('alias personales: solo palabras parecidas a la orden («abajo» nunca)', async () => {
  const { plausibleAlias } = await import('../src/voice/command-matcher.js');
  for (const [cmd, w] of [['left', 'isquierda'], ['left', 'izquielda'], ['right', 'dereja'], ['right', 'direcha'], ['bomb', 'bomva'], ['fire', 'fuejo'], ['fire', 'pio'], ['launch', 'despegal']]) {
    assert.ok(plausibleAlias(cmd, w), `${w} → ${cmd}`);
  }
  for (const [cmd, w] of [['left', 'abajo'], ['right', 'abajo'], ['bomb', 'abajo'], ['fire', 'abajo'], ['left', 'arriba'], ['right', 'hola'], ['fire', 'luego'], ['bomb', 'nombre']]) {
    assert.ok(!plausibleAlias(cmd, w), `${w} no es ${cmd}`);
  }
});

test('«ataca», «atacar» y «pum» también disparan', () => {
  for (const w of ['ataca', 'atacar', '¡ATACAAA!', 'ataquen', 'pum', 'pum pum']) assert.ok(new CommandStream(m).commandsIn(w).every((c) => c === 'fire') && new CommandStream(m).commandsIn(w).length, w);
  for (const w of ['hasta', 'acaba', 'estaca', 'hasta luego']) assert.deepEqual(new CommandStream(m).commandsIn(w), [], w);
});
