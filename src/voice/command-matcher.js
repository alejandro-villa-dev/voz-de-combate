// Traduce texto reconocido (a menudo mal pronunciado, gritado o alargado) a órdenes del juego.
// Módulo puro: no usa APIs del navegador, se puede probar con Node.
//
// Órdenes: 'left' (izquierda), 'right' (derecha), 'fire' (pium), 'bomb' (bomba), 'boost' (pushhh).
// «pushhh» lo detecta también el analizador de audio (soplido); aquí se acepta si el reconocedor
// lo escribe como palabra («push», «ush», «fush»…).
//
// Regla general: basta con que la palabra contenga un trozo de al menos 3 letras de la orden
// («pim», «ium» → pium; «omba» → bomba; «ush» → pushhh; «recha» → derecha).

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
  // «pium» y como suele escribirlo el reconocedor («PM», «pi», «pío», «Pío Pío», «yum»…)
  fire: ['pium', 'piu', 'pio', 'piun', 'pew', 'piu piu', 'biu', 'bium', 'fiu', 'fium', 'peu', 'piuh', 'pyu', 'pi u', 'tiu', 'kiu',
    'pm', 'pi', 'pim', 'pin', 'pium pium', 'pio pio', 'puim', 'pyum', 'yum', 'ium', 'iun', 'iu', 'piom', 'pion', 'pum pum', 'bim', 'fim',
    // Chrome descarta un «pium» suelto (no es una palabra): también valen palabras reales
    'fuego', 'dispara', 'disparo', 'disparen', 'dispare', 'tiro', 'tiros'],
  bomb: ['bomba', 'bonba', 'bom', 'bum', 'bomb', 'pompa', 'bombas', 'vomba', 'bomva', 'boma', 'bumba', 'bomba bomba', 'omba', 'bon'],
  // «despegar» (pantalla de historia): también sus trozos «despega», «espegar», «egar»
  launch: ['despegar', 'despega', 'despeguen', 'despegue', 'despeguemos', 'espegar', 'espega', 'egar', 'despegamos'],
  boost: ['push', 'pushh', 'ush', 'fush', 'bush', 'puch', 'fuch', 'shh', 'sh', 'pus', 'fus', 'chu', 'shu'],
};

// Trozos (de 3 letras o más) que delatan cada orden aunque el resto de la palabra salga mal.
// Se revisan en este orden; están elegidos para no chocar entre sí ni con palabras comunes.
const FRAGMENTS = [
  ['boost', /sh|^[pfbv]?u(s|ch|x)$|^[pfbv]u(s|ch)h?[aeiou]?$/],
  ['fire', /piu|ium|pim|biu|fiu|pyu|pew|bium|^p[iy][nmo]$|^[ptkb]iu|^iu|^pi$|^pm$|^yum$|^dispar|^fueg/],
  ['bomb', /bom|omba|omb|umba|bonb|vomb|pomp|^bum|^bon$|^bomb/],
  ['launch', /despeg|espeg|spega|^egar$|^despe/],
  ['left', /izq|isq|esq|zqu|squ|izk|isk|quierd|kierd|ierda|ierdo|^izqu/],
  ['right', /derech|drech|direch|rech|dereh|derej|reja$|^dere|^der[eaio]?c|^de?h?e?cha$/],
];

// Palabras frecuentes que nunca deben disparar una orden aunque se parezcan.
const STOP_WORDS = new Set(['de', 'que', 'pues', 'pero', 'por', 'para', 'pie', 'bien', 'eso', 'esa', 'hecha', 'echa', 'era', 'iba', 'pon', 'bo', 'mucho', 'mucha', 'quiero', 'quieres', 'quiere', 'juego', 'juegos', 'luego']);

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
      // «despegar»: sus trozos cortos solo valen exactos (no confundir «pagar», «llegar»…)
      if (!a.includes(' ') && a.length >= (command === 'launch' ? 7 : 4)) this.fuzzy.push([a, command]);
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
    for (const [cmd, re] of FRAGMENTS) if (re.test(word)) return cmd;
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
      let cmd = this.matcher.matchWord(words[i]);
      // Palabra partida por el reconocedor: «de recha», «bom ba», «iz quierda» → se prueban juntas
      if (!cmd && i + 1 < words.length && !this.matcher.matchWord(words[i + 1])) {
        const joined = this.matcher.matchWord(normalize(words[i] + words[i + 1]));
        if (joined) {
          out.push(joined);
          done = i += 2;
          i -= 1; // el for suma 1
          continue;
        }
      }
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

  /**
   * Texto completo de la sesión de reconocimiento (todos los resultados unidos, finales y
   * provisionales). Las palabras ya contadas no se vuelven a contar aunque Chrome reacomode
   * los trozos; la última palabra, si aún no es una orden, espera a completarse.
   * @returns {string[]} órdenes nuevas
   */
  pushSession(text) {
    return this.push('session', text, false);
  }

  reset() {
    this.consumed.clear();
    this.finalText.clear();
  }
}
