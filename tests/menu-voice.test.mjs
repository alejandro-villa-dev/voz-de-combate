// Menús por voz: frases tolerantes («ugar», «juar»…) → intención de menú.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchMenu, wordIntent } from '../src/voice/menu-voice.js';
import { GRAMMARS } from '../src/voice/vosk-input.js';

const first = (text) => matchMenu(text)[0] ?? null;

test('jugar y sus formas mal pronunciadas', () => {
  for (const t of ['jugar', 'ugar', 'juar', 'uar', 'juego nuevo', 'nuevo juego', 'empezar', 'Jugar!']) {
    assert.equal(first(t)?.intent, 'play', t);
  }
});

test('puntuaciones, ajustes, volver', () => {
  for (const t of ['mejores puntuaciones', 'puntuaciones', 'top puntuaciones', 'top', 'puntuación']) assert.equal(first(t)?.intent, 'scores', t);
  for (const t of ['ajustes', 'configuración', 'opciones', 'ajuste']) assert.equal(first(t)?.intent, 'settings', t);
  for (const t of ['volver', 'atrás', 'retroceder', 'regresar']) assert.equal(first(t)?.intent, 'back', t);
  assert.deepEqual(matchMenu('vuelve atrás'), [{ intent: 'back' }]); // una sola vez
});

test('pausa: «para» y «parar» NO pausan (en combate son disparo)', () => {
  for (const t of ['pausa', 'pausar', 'detente', 'stop', 'alto']) assert.equal(first(t)?.intent, 'pause', t);
  for (const t of ['para', 'parar', 'dispara']) assert.equal(first(t), null, t);
});

test('órdenes de combate no son órdenes de menú', () => {
  for (const t of ['izquierda', 'derecha', 'pium', 'bomba', 'fuego', 'luego', 'ataca', 'hola cómo estás', '']) assert.equal(first(t), null, t);
});

test('borrar usuario con número (en palabra o cifra)', () => {
  assert.deepEqual(first('borrar usuario 1'), { intent: 'delete', n: 1 });
  assert.deepEqual(first('borrar usuario dos'), { intent: 'delete', n: 2 });
  assert.deepEqual(first('eliminar jugador tres'), { intent: 'delete', n: 3 });
  assert.equal(first('borrar'), null); // sin número no borra nada
});

test('jugador / cantidad de jugadores / número suelto', () => {
  assert.deepEqual(first('jugador uno'), { intent: 'player', n: 1 });
  assert.deepEqual(first('jugar dos'), { intent: 'player', n: 2 });
  assert.deepEqual(first('usuario 3'), { intent: 'player', n: 3 });
  assert.deepEqual(first('dos jugadores'), { intent: 'count', n: 2 });
  assert.deepEqual(first('tres'), { intent: 'number', n: 3 });
});

test('pausa, resultados y confirmaciones', () => {
  assert.equal(first('continuar')?.intent, 'resume');
  assert.equal(first('salir')?.intent, 'quit');
  assert.equal(first('menú')?.intent, 'quit');
  assert.equal(first('otra vez')?.intent, 'again');
  assert.equal(first('de nuevo')?.intent, 'again');
  assert.equal(first('guardar')?.intent, 'save');
  assert.equal(first('prueba de voz')?.intent, 'retrain');
  assert.equal(first('prueba'), null);
  assert.equal(first('elegir')?.intent, 'choose');
  assert.equal(first('sí')?.intent, 'yes');
  assert.equal(first('no')?.intent, 'no');
  assert.equal(first('aceptar')?.intent, 'accept');
  assert.equal(first('rechazar')?.intent, 'reject');
});

test('tolerancia solo para palabras largas', () => {
  assert.equal(wordIntent('configurasion'), 'settings');
  assert.equal(wordIntent('puntuasiones'), 'scores');
  assert.equal(wordIntent('casa'), null);
  assert.equal(wordIntent('mar'), null);
});

test('Vosk: la lista del menú incluye las palabras de los menús; la de combate, solo órdenes y pausa', () => {
  const game = JSON.parse(GRAMMARS.game);
  const menu = JSON.parse(GRAMMARS.menu);
  for (const w of ['jugar', 'volver', 'ajustes', 'borrar', 'usuario', 'uno', 'dos', 'tres', 'sí', 'no', 'salir']) {
    assert.ok(menu.includes(w), w);
    assert.ok(!game.includes(w), `en combate no: ${w}`);
  }
  for (const w of ['izquierda', 'derecha', 'pío', 'bomba', 'pausa', 'detente']) {
    assert.ok(game.includes(w), w);
    assert.ok(menu.includes(w), w);
  }
  assert.equal(new Set(menu).size, menu.length); // sin repetidas
  assert.equal(menu.at(-1), '[unk]');
});

test('cuenta: iniciar sesión, registrarme y cerrar sesión', () => {
  assert.deepEqual(matchMenu('iniciar sesión'), [{ intent: 'login' }]);
  assert.equal(first('entrar')?.intent, 'login');
  assert.equal(first('registrarme')?.intent, 'signup');
  assert.equal(first('crear cuenta')?.intent, 'signup');
  assert.deepEqual(matchMenu('cerrar sesión'), [{ intent: 'logout' }]);
  assert.equal(first('cerrar'), null); // «cerrar» solo no hace nada
  assert.equal(first('salir')?.intent, 'quit'); // «salir» sigue siendo salir del menú
});
