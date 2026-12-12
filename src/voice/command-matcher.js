// Traduce texto reconocido (a menudo mal pronunciado, gritado o alargado) a órdenes del juego.
// Módulo puro: no usa APIs del navegador, se puede probar con Node.
//
// Órdenes: 'left' (izquierda), 'right' (derecha), 'fire' (pium), 'bomb' (bomba).
// «pushhh» (impulso) no es una palabra: lo detecta aparte el analizador de audio.

/** Minúsculas, sin tildes, solo letras y espacios, y letras repetidas colapsadas («bommmba» → «bomba»). */
export function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zñ\s]/g, ' ')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Variantes aceptadas por orden (se normalizan al cargar).
const BASE_ALIASES = {
  left: ['izquierda', 'isquierda', 'esquierda', 'izquierdo', 'isquierdo', 'quierda', 'izkierda', 'iskierda', 'squierda', 'izquier', 'izq'],
  right: ['derecha', 'drecha', 'derecho', 'dereča', 'direcha', 'derechas', 'erecha', 'dereja', 'derrecha'],
  fire: ['pium', 'piu', 'pio', 'pium', 'piun', 'pew', 'piu piu', 'biu', 'bium', 'fiu', 'fium', 'peu', 'piuh', 'pyu', 'pi u', 'tiu', 'kiu'],
  bomb: ['bomba', 'bonba', 'bom', 'bum', 'bomb', 'pompa', 'bombas', 'vomba', 'bomva', 'boma', 'bumba', 'bomba bomba'],
};

// Palabras frecuentes que nunca deben disparar una orden aunque se parezcan.
const STOP_WORDS = new Set(['de', 'que', 'pues', 'pero', 'por', 'para', 'pie', 'pio pio', 'bien', 'eso', 'esa', 'hecha', 'echa', 'era', 'iba', 'pon', 'bo']);

// Prefijos seguros (palabras largas cortadas por el reconocedor a mitad de frase).
const PREFIXES = [
  ['left', ['izqu', 'isqu', 'esqu', 'izk', 'isk']],
  ['right', ['derech', 'drech', 'derec']],
];

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export class CommandMatcher {
  /** @param {Record<string,string[]>} personalAliases alias aprendidos en la calibración */
  constructor(personalAliases = {}) {
    this.exact = new Map();
    this.fuzzy = []; // [alias, command]
    for (const [cmd, list] of Object.entries(BASE_ALIASES)) this.addAliases(cmd, list);
    for (const [cmd, list] of Object.entries(personalAliases)) this.addAliases(cmd, list);
  }

  addAliases(command, list) {
    for (const raw of list) {
      const a = normalize(raw);
      if (!a || STOP_WORDS.has(a)) continue;
      this.exact.set(a, command);
      if (!a.includes(' ') && a.length >= 4) this.fuzzy.push([a, command]);
    }
  }

  /** Orden para una sola palabra ya normalizada, o null. */
  matchWord(word) {
    if (!word || STOP_WORDS.has(word)) return null;
    const exact = this.exact.get(word);
    if (exact) return exact;
    // Repetición pegada: «piupiupiu» → fire
    if (/^(p|b|f)iu(p|b|f|m|n)?/.test(word) && /(piu|biu|fiu)/.test(word)) return 'fire';
    for (const [cmd, prefixes] of PREFIXES) {
      if (prefixes.some((p) => word.startsWith(p))) return cmd;
    }
    if (word.length < 4) return null;
    const maxDist = word.length >= 7 ? 2 : 1;
    let best = null;
    let bestDist = Infinity;
    for (const [alias, cmd] of this.fuzzy) {
      if (Math.abs(alias.length - word.length) > maxDist) continue;
      const d = levenshtein(word, alias);
      if (d < bestDist) {
        bestDist = d;
        best = cmd;
      }
    }
    return bestDist <= maxDist ? best : null;
  }

  /** Lista de órdenes en el orden en que aparecen en una frase. */
  matchText(text) {
    const words = normalize(text).split(' ').filter(Boolean);
    return words.map((w) => this.matchWord(w)).filter(Boolean);
  }
}

/**
 * Consume resultados parciales y finales del reconocedor sin contar dos veces la misma palabra.
 * Una palabra parcial solo se acepta si ya coincide; si aún puede cambiar (última palabra de un
 * parcial que no coincide), se espera al siguiente parcial o al final.
 */
export class CommandStream {
  constructor(matcher) {
    this.matcher = matcher;
    this.consumed = new Map(); // índice del resultado → nº de palabras ya procesadas
    this.finalText = new Map(); // índice → texto final ya contado
  }

  /**
   * @param {number} resultIndex índice del resultado del reconocedor
   * @param {string} transcript texto acumulado de ese resultado
   * @param {boolean} isFinal si el reconocedor ya cerró ese resultado
   * @returns {string[]} órdenes nuevas
   */
  push(resultIndex, transcript, isFinal) {
    const words = normalize(transcript).split(' ').filter(Boolean);
    let done = this.consumed.get(resultIndex) ?? 0;
    if (done === Infinity) {
      // Android a veces reenvía la misma frase final: se ignora.
      if (words.join(' ') === this.finalText.get(resultIndex)) return [];
      // Si reutiliza un índice ya cerrado con otro texto, es una frase nueva.
      done = 0;
    }
    // Si el texto se acortó (el reconocedor corrigió la frase), no se re-procesa lo ya contado.
    if (done > words.length) done = words.length;
    const out = [];
    for (let i = done; i < words.length; i++) {
      const isLast = i === words.length - 1;
      const cmd = this.matcher.matchWord(words[i]);
      if (cmd) {
        out.push(cmd);
        done = i + 1;
      } else if (!isLast || isFinal) {
        done = i + 1; // palabra estable que no es orden: se descarta
      } else {
        break; // última palabra parcial: puede completarse en el próximo parcial
      }
    }
    this.consumed.set(resultIndex, done);
    if (isFinal) {
      this.consumed.set(resultIndex, Infinity);
      this.finalText.set(resultIndex, words.join(' '));
    }
    return out;
  }

  reset() {
    this.consumed.clear();
    this.finalText.clear();
  }
}
