// Órdenes de voz de los menús: «jugar», «puntuaciones», «ajustes», «volver», «jugador dos»,
// «borrar usuario uno», «pausa», «continuar», «salir»…
// Tolera palabras incompletas o mal pronunciadas («ugar», «juar» o «uar» → jugar), igual que las
// órdenes de la partida. Solo se usan fuera del combate (y «pausa» durante el combate).

import { normalize } from './command-matcher.js';

/** Palabras (ya normalizadas) de cada intención. */
const WORDS = {
  play: ['jugar', 'juego', 'nuevo', 'jugamos', 'juguemos', 'empezar', 'empieza', 'comenzar', 'comienza', 'ugar', 'juar', 'uar', 'juga', 'jugal', 'jugr', 'ugal'],
  scores: ['puntuaciones', 'puntuacion', 'puntajes', 'puntaje', 'puntos', 'mejores', 'top', 'ranking', 'records', 'marcadores', 'untuaciones'],
  settings: ['ajustes', 'ajuste', 'configuracion', 'configurar', 'opciones', 'justes', 'ajute', 'ajutes'],
  back: ['volver', 'vuelve', 'vuelva', 'vuelvo', 'atras', 'retroceder', 'retrocede', 'regresar', 'regresa', 'olver', 'bolver'],
  pause: ['pausa', 'pausar', 'pausalo', 'detente', 'detener', 'stop', 'alto', 'ausa'],
  resume: ['continuar', 'continua', 'continuemos', 'seguir', 'sigue', 'sigamos', 'reanudar', 'reanuda', 'ontinuar'],
  quit: ['salir', 'sal', 'salgamos', 'menu', 'terminar', 'termina', 'abandonar', 'alir'],
  again: ['otra', 'repetir', 'revancha'],
  save: ['guardar', 'guarda', 'guardalo', 'uardar'],
  retrain: ['entrenar', 'prueba'],
  choose: ['elegir', 'elijo', 'elige', 'escoger', 'escojo', 'seleccionar', 'este', 'esta', 'listo', 'lista', 'ese', 'eso'],
  yes: ['si', 'confirmar', 'confirmo', 'claro', 'correcto'],
  no: ['no', 'cancelar', 'cancela'],
  accept: ['aceptar', 'acepto', 'acepta', 'aceptas'],
  reject: ['rechazar', 'rechazo', 'rechaza'],
  delete: ['borrar', 'borra', 'borralo', 'eliminar', 'elimina', 'quitar', 'quita', 'orrar'],
  who: ['jugador', 'usuario', 'piloto', 'ugador', 'jugadora', 'usuaria'],
  players: ['jugadores', 'usuarios', 'pilotos', 'ugadores'],
  login: ['iniciar', 'inicia', 'sesion', 'entrar', 'ingresar', 'login'],
  signup: ['registrarme', 'registrar', 'registrarse', 'registro', 'registrame'],
  world: ['mundial', 'mundiales', 'global', 'internet', 'undial'],
  local: ['local', 'locales'],
};
const NUMBERS = {
  uno: 1, un: 1, una: 1, primero: 1, primer: 1, '1': 1,
  dos: 2, segundo: 2, '2': 2,
  tres: 3, tre: 3, tercero: 3, '3': 3,
};

// Órdenes de combate y palabras parecidas a «juego»: nunca son órdenes de menú (si no, «fuego»
// en la pantalla de resultados empezaría otra partida)
const NEVER = new Set(['fuego', 'fuegos', 'luego', 'huego', 'pium', 'pio', 'pum', 'dispara', 'disparar', 'para', 'parar', 'bomba', 'izquierda', 'derecha', 'ataca', 'atacar']);

const lookup = new Map();
for (const [intent, list] of Object.entries(WORDS)) for (const w of list) lookup.set(w, intent);
// Para la tolerancia: solo palabras de 5 letras o más (las cortas se confunden con todo)
const fuzzyList = [...lookup].filter(([w]) => w.length >= 5);

function levenshtein(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Intención de una palabra suelta ya normalizada, o null. */
export function wordIntent(word) {
  if (!word || NEVER.has(word)) return null;
  const exact = lookup.get(word);
  if (exact) return exact;
  if (word.length < 4) return null;
  const max = word.length >= 8 ? 2 : 1;
  let best = null;
  let bestD = Infinity;
  for (const [w, intent] of fuzzyList) {
    if (Math.abs(w.length - word.length) > max) continue;
    const d = levenshtein(word, w);
    if (d < bestD) {
      bestD = d;
      best = intent;
    }
  }
  return bestD <= max ? best : null;
}

const numberOf = (word) => NUMBERS[word] ?? null;

/**
 * Intenciones que hay en una frase, en orden: [{ intent, n? }].
 * - «borrar usuario dos» → delete 2 · «jugador uno» → player 1 · «dos jugadores» → count 2
 * - «uno», «dos», «tres» solos → number n · «otra vez» / «de nuevo» → again
 */
export function matchMenu(text) {
  // El reconocedor a veces escribe cifras («usuario 1»): se pasan a palabra antes de normalizar
  const spelled = String(text).replace(/\d+/g, (d) => ({ 1: ' uno ', 2: ' dos ', 3: ' tres ' })[d] ?? ' ');
  const words = normalize(spelled).split(' ').filter(Boolean);
  const out = [];
  const push = (it) => {
    const last = out[out.length - 1];
    if (last && last.intent === it.intent && last.n === it.n) return; // «vuelve atrás» = una sola vez
    out.push(it);
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const n = numberOf(w);
    const intent = wordIntent(w);
    const nextNum = () => {
      for (let k = i + 1; k <= i + 3 && k < words.length; k++) {
        const m = numberOf(words[k]);
        if (m) return { m, k };
      }
      return null;
    };
    if (intent === 'delete') {
      const nn = nextNum();
      if (nn) {
        push({ intent: 'delete', n: nn.m });
        i = nn.k;
      }
      continue;
    }
    if (intent === 'who' || (intent === 'play' && numberOf(words[i + 1]))) {
      const nn = nextNum();
      if (nn) {
        push({ intent: 'player', n: nn.m });
        i = nn.k;
        continue;
      }
      if (intent === 'who') continue;
    }
    if (n) {
      if (wordIntent(words[i + 1] ?? '') === 'players') {
        push({ intent: 'count', n });
        i++;
      } else push({ intent: 'number', n });
      continue;
    }
    if (intent === 'players') continue;
    // «de nuevo», «otra vez» → otra vez; «nuevo juego» / «juego nuevo» → jugar
    // «cerrar sesión» → salir de la cuenta («cerrar» solo no hace nada)
    if (['cerrar', 'cerar', 'cierra', 'ciera', 'cierre', 'ciere'].includes(w)) { // normalize junta letras repetidas
      if (wordIntent(words[i + 1] ?? '') === 'login') {
        push({ intent: 'logout' });
        i++;
      }
      continue;
    }
    // «iniciar sesión» / «crear cuenta» = una sola intención
    if (intent === 'login' && wordIntent(words[i + 1] ?? '') === 'login') {
      push({ intent: 'login' });
      i++;
      continue;
    }
    if (w === 'crear' && words[i + 1] === 'cuenta') {
      push({ intent: 'signup' });
      i++;
      continue;
    }
    if (w === 'de' && words[i + 1] === 'nuevo') {
      push({ intent: 'again' });
      i++;
      continue;
    }
    if (intent === 'retrain' && words[i + 1] !== 'de' && w === 'prueba') continue; // «prueba» sola no
    if (intent) push({ intent });
  }
  return out;
}
