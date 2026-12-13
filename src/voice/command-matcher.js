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
  // Chrome escribe «ierda» (izquierda cortada) como «mierda»
  left: ['izquierda', 'isquierda', 'esquierda', 'izquierdo', 'isquierdo', 'quierda', 'izkierda', 'iskierda', 'squierda', 'izquier', 'izq', 'mierda'],
  right: ['derecha', 'drecha', 'derecho', 'dereča', 'direcha', 'derechas', 'erecha', 'dereja', 'derrecha'],
  // «pium» y como suele escribirlo el reconocedor («PM», «pi», «pío», «Pío Pío», «yum»…)
  // «para»: así escribe Chrome un «dispara» dicho a medias. Es común en la TV, pero tras la prueba
  // de voz solo cuenta si la huella oyó tu voz cerca del micrófono.
  fire: ['para', 'pium', 'pum', 'ataca', 'atacar', 'ataquen', 'ataque', 'piu', 'pio', 'piun', 'pew', 'piu piu', 'biu', 'bium', 'fiu', 'fium', 'peu', 'piuh', 'pyu', 'pi u', 'tiu', 'kiu',
    'pm', 'pi', 'pim', 'pin', 'pium pium', 'pio pio', 'puim', 'pyum', 'yum', 'ium', 'iun', 'iu', 'piom', 'pion', 'pum pum', 'bim', 'fim',
    // Chrome descarta un «pium» suelto (no es una palabra): también valen palabras reales
    'fuego', 'dispara', 'disparo', 'disparen', 'dispare', 'tiro', 'tiros',
    // cómo escribe Chrome «disara» y «dispárale»
    'dishara', 'lisara', 'disara', 'disparale', 'dispa'],
  bomb: ['bomba', 'bonba', 'bom', 'bum', 'bomb', 'pompa', 'bombas', 'vomba', 'bomva', 'boma', 'bumba', 'bomba bomba', 'omba', 'bon'],
  // «despegar» (pantalla de historia): también sus trozos «despega», «espegar», «egar»
  // Chrome escribe «espegar» como «es pegar» (se unen solas) y «epegar» como «en pegar» o «pegar».
  // Solo cuenta en la pantalla de historia, así que «pegar» no estorba durante la partida.
  launch: ['despegar', 'despega', 'despeguen', 'despegue', 'despeguemos', 'espegar', 'espega', 'epegar', 'epega', 'egar', 'despegamos',
    'pegar', 'enpegar', 'enpega',
    // «comienza» también arranca la misión (solo cuenta en la pantalla de historia)
    'comienza', 'comenzar', 'comienzo', 'comience', 'comiencen', 'comenzamos', 'comenza', 'omienza', 'mienza', 'comiensa'],
  boost: ['push', 'pushh', 'ush', 'fush', 'bush', 'puch', 'fuch', 'shh', 'sh', 'pus', 'fus', 'chu', 'shu'],
};

// Trozos (de 3 letras o más) que delatan cada orden aunque el resto de la palabra salga mal.
// Se revisan en este orden; están elegidos para no chocar entre sí ni con palabras comunes.
const FRAGMENTS = [
  // «sh» al principio o al final («shh», «ush», «fush»); en medio no («dishara» es «dispara»)
  ['boost', /^sh|sh$|^[pfbv]?u(s|ch|x)$|^[pfbv]u(s|ch)h?[aeiou]?$/],
  ['fire', /piu|ium|pim|biu|fiu|pyu|pew|bium|^p[iy][nmo]$|^[ptkb]iu|^iu|^pi$|^pm$|^yum$|^dispar|^fueg/],
  ['bomb', /bom|omba|omb|umba|bonb|vomb|pomp|^bum|^bon$|^bomb/],
  ['launch', /despeg|espeg|spega|^epeg|^egar$|^despe/],
  ['left', /izq|isq|esq|zqu|squ|izk|isk|quierd|kierd|ierda|ierdo|^izqu/],
  ['right', /derech|drech|direch|rech|dereh|derej|reja$|^dere|^der[eaio]?c|^de?h?e?cha$/],
];

// Solo durante el combate: el reconocedor suele escribir «juego» cuando dices «fuego».
const COMBAT_FIRE = new Set(['juego', 'juegos', 'huego']);

// Palabras frecuentes que nunca deben disparar una orden aunque se parezcan.
const STOP_WORDS = new Set(['de', 'que', 'pues', 'pero', 'por', 'pie', 'bien', 'eso', 'esa', 'hecha', 'echa', 'era', 'iba', 'pon', 'bo', 'mucho', 'mucha', 'quiero', 'quieres', 'quiere', 'juego', 'juegos', 'luego',
  // se parecen a trozos de las órdenes
  'fue', 'par', 'pega', 'pagar', 'llegar', 'fecha', 'mecha', 'quiera', 'quieras', 'quieren', 'separa', 'repara', 'des', 'dis', 'ego', 'tir',
  'quien', 'quienes', 'hombre', 'hombres', 'nombre', 'nombres', 'sombra', 'hecho', 'hechos', 'pecho', 'techo', 'dicho', 'lecho',
  'pierda', 'pierdas', 'tira', 'tiran', 'giro', 'puso', 'pimienta', 'pimiento', 'ere', 'esperar', 'espera', 'empezar',
  'despertar', 'despierta']);

// Palabras completas de cada orden. De ellas salen solos todos sus trozos de 3 letras o más
// («dispara» → «ispara», «ipara»… y con una letra perdida, «disara»). Así se acepta la orden
// aunque el reconocedor oiga solo una parte de la palabra.
const COMMAND_WORDS = {
  left: ['izquierda', 'izquierdo'],
  right: ['derecha', 'derecho'],
  fire: ['pium', 'dispara', 'disparo', 'disparen', 'fuego', 'tiro'],
  bomb: ['bomba'],
  boost: ['push'],
  launch: ['despegar', 'despega'],
};

/** Trozos de 3 letras o más de cada orden que no se repiten entre órdenes. */
function buildParts() {
  const owner = new Map();
  for (const [cmd, words] of Object.entries(COMMAND_WORDS)) {
    for (const w of words) {
      for (let i = 0; i < w.length; i++) {
        for (let j = i + 3; j <= w.length; j++) {
          const p = w.slice(i, j);
          const prev = owner.get(p);
          owner.set(p, prev && prev !== cmd ? null : cmd); // compartido entre órdenes: no vale
        }
      }
    }
  }
  return new Map([...owner].filter(([p, c]) => c && !STOP_WORDS.has(p)));
}
const PARTS = buildParts();
// Trozos largos (5+ letras): se aceptan con una letra cambiada, de más o de menos.
// «despegar» queda fuera: «pagar», «llegar» quedarían a una letra.
const LONG_PARTS = [...PARTS].filter(([p, c]) => p.length >= 5 && c !== 'launch');

// Prefijos seguros (palabras largas cortadas por el reconocedor a mitad de frase).
const PREFIXES = [
  ['left', ['izqu', 'isqu', 'esqu', 'izk', 'isk']],
  ['right', ['derech', 'drech', 'derec']],
];

// Palabras de referencia de cada orden (para validar alias personales).
const CANONICAL = {
  left: ['izquierda'],
  right: ['derecha'],
  fire: ['pium', 'dispara', 'disparar', 'fuego'],
  bomb: ['bomba'],
  boost: ['push'],
  launch: ['despegar', 'despega', 'comienza'],
};

/**
 * ¿Una palabra puede ser otra forma de decir esta orden (acento, pronunciación)? Debe parecerse a
 * la palabra de la orden: «isquierda» sí; «abajo» no, aunque el jugador la repita.
 */
export function plausibleAlias(cmd, word) {
  const w = normalize(word).replace(/ /g, '');
  if (w.length < 3 || STOP_WORDS.has(w)) return false;
  return (CANONICAL[cmd] ?? []).some((c) => levenshtein(w, c) <= Math.max(2, Math.floor(c.length * 0.4)));
}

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
    // En combate, «juego» es casi siempre «fuego» mal oído; fuera de él no hace nada.
    this.combat = false;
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
    if (this.combat && COMBAT_FIRE.has(word)) return 'fire';
    if (!word || STOP_WORDS.has(word)) return null;
    const exact = this.exact.get(word);
    if (exact) return exact;
    // Repetición pegada: «piupiupiu» → fire
    if (/^(p|b|f)iu(p|b|f|m|n)?/.test(word) && /(piu|biu|fiu)/.test(word)) return 'fire';
    for (const [cmd, prefixes] of PREFIXES) {
      if (prefixes.some((p) => word.startsWith(p))) return cmd;
    }
    for (const [cmd, re] of FRAGMENTS) if (re.test(word)) return cmd;
    // Trozo de 3+ letras de una orden («ispara», «ierda», «omba»)
    const part = PARTS.get(word);
    if (part) return part;
    // Palabra que contiene un trozo largo («disparale» → dispara)
    for (const [p, cmd] of LONG_PARTS) if (word.includes(p)) return cmd;
    // Trozo largo con una letra perdida o cambiada («disara», «iquierda», «derecja»)
    if (word.length >= 5) {
      for (const [p, cmd] of LONG_PARTS) {
        if (Math.abs(p.length - word.length) <= 1 && levenshtein(word, p) <= 1) return cmd;
      }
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

  /**
   * Dos palabras unidas («de recha», «es pegar»): solo valen si juntas forman exactamente una
   * orden o un trozo de ella; así «no pierda» de una película no se vuelve «izquierda».
   */
  matchJoined(raw) {
    const w = normalize(raw);
    return this.exact.get(w) ?? PARTS.get(w) ?? null;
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
    this.sessionRef = []; // órdenes ya emitidas en la sesión actual del reconocedor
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
    // Se cuentan las órdenes (no las palabras): si Chrome corrige «a la» → «derecha», o borra
    // palabras de la TV, la orden igual se emite. Chrome también achica y vuelve a agrandar la
    // frase («bomba bomba» → «bomba y a dónde» → «bomba bomba»): lo ya emitido no se repite.
    const cmds = this.commandsIn(text);
    const ref = this.sessionRef;
    let p = 0;
    while (p < cmds.length && p < ref.length && cmds[p] === ref[p]) p++;
    // Órdenes nuevas: las que sobran respecto de lo ya emitido desde donde difieren
    const left = new Map();
    for (const c of ref.slice(p)) left.set(c, (left.get(c) ?? 0) + 1);
    const fresh = [];
    for (const c of cmds.slice(p)) {
      if (left.get(c)) left.set(c, left.get(c) - 1);
      else fresh.push(c);
    }
    // Si la frase se achicó, se recuerda lo emitido (por si vuelve a crecer)
    this.sessionRef = cmds.length >= ref.length ? cmds : cmds.concat(ref.slice(cmds.length));
    return fresh;
  }

  /** Órdenes de un texto, uniendo palabras partidas («de recha»). */
  commandsIn(text) {
    const words = normalize(text).split(' ').filter(Boolean);
    const out = [];
    for (let i = 0; i < words.length; i++) {
      const cmd = this.matcher.matchWord(words[i]);
      if (cmd) {
        out.push(cmd);
        continue;
      }
      if (i + 1 < words.length && !this.matcher.matchWord(words[i + 1])) {
        const joined = this.matcher.matchJoined(words[i] + words[i + 1]);
        if (joined) {
          out.push(joined);
          i++;
        }
      }
    }
    return out;
  }

  reset() {
    this.consumed.clear();
    this.finalText.clear();
    this.sessionRef = [];
  }
}
