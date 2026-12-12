// Casos de voz para tests/voz-300.test.mjs: palabras completas, incompletas, gritadas, mal dichas,
// con acento, en secuencia y frases que NO son órdenes (como las escribiría el reconocedor).
export const CASES = [];
const add = (cat, text, want) => CASES.push({ cat, text, want });
const W = {
  left:   { words: ['izquierda'], completa: ['izquierda', 'a la izquierda', 'izquierda!', 've a la izquierda', 'izquierda izquierda'],
            incompleta: ['quierda', 'zquierda', 'izquier', 'izquie', 'ierda', 'izqui'],
            grito: ['IZQUIERDA', 'IZQUIEEEERDA', 'izquierdaaaa', '¡¡IZQUIERDA!!', 'IIIZQUIERDA', 'izquieeerdaaa'],
            mal: ['isquierda', 'esquierda', 'izquerda', 'izkierda', 'isquierdo', 'izquieda', 'iskierda', 'izquiera', 'ezquierda', 'izquierta'] },
  right:  { completa: ['derecha', 'a la derecha', 'derecha!', 've a la derecha', 'derecha derecha'],
            incompleta: ['erecha', 'recha', 'derech', 'dere', 'echa derecha'.split(' ')[1], 'derec'],
            grito: ['DERECHA', 'DEREEECHA', 'derechaaaa', '¡¡DERECHA!!', 'DERECHAAA', 'deereechaa'],
            mal: ['derecho', 'de recha', 'derrecha', 'dereja', 'deresha', 'dereca', 'derecha s', 'direcha', 'derechas', 'drecha'] },
  fire:   { completa: ['pium', 'dispara', 'disparar', 'fuego', 'pium pium', 'dispárale'],
            incompleta: ['ium', 'pi', 'ispara', 'spara', 'para', 'uego', 'fueg', 'dispa', 'ipara'],
            grito: ['PIUM', 'PIUUUUM', 'FUEGOOO', 'DISPARAAA', '¡¡FUEGO!!', 'piuuum'],
            mal: ['pio', 'bium', 'piun', 'pium!', 'disara', 'dishara', 'disparo', 'fuegos', 'fuejo', 'pew'] },
  bomb:   { completa: ['bomba', 'una bomba', 'bomba!', 'lanza bomba', 'bomba bomba'],
            incompleta: ['omba', 'bomb', 'bom', 'mba bomba'.split(' ')[1], 'bombi'],
            grito: ['BOMBA', 'BOOOMBA', 'bombaaaa', '¡¡BOMBA!!', 'BOMBAAA', 'bommmba'],
            mal: ['bonba', 'vomba', 'pomba', 'bomva', 'bombas', 'bomba s', 'bompa', 'bumba'] },
  boost:  { completa: ['push', 'pushh', 'pushhh'],
            incompleta: ['ush', 'shh', 'sh'],
            grito: ['PUSHHHH', 'PUUUSH', 'pushhhhhh'],
            mal: ['fush', 'bush', 'puch'] },
  launch: { completa: ['despegar', 'despega', 'comienza', 'despeguen'],
            incompleta: ['espega', 'epega', 'despeg', 'mienza', 'espegar'],
            grito: ['DESPEGAR', 'DESPEGAAA', 'COMIENZAAA', '¡¡DESPEGA!!'],
            mal: ['despegue', 'des pega', 'es pega', 'despego', 'comiensa', 'despejar'] },
};
for (const [cmd, g] of Object.entries(W)) for (const cat of ['completa', 'incompleta', 'grito', 'mal']) for (const t of g[cat] ?? []) add(cat, t, [cmd]);
// Frases comunes (TV, conversación): no deben ser órdenes
const NO = ['hola', 'qué tal', 'buenos días', 'de nada', 'pues sí', 'por favor', 'el juego', 'luego vemos', 'quiero agua', 'mucho gusto',
  'la casa', 'vamos', 'dale', 'pero bueno', 'estaba ahí', 'donde está', 'la verdad', 'separa eso', 'repara la moto', 'el hombre',
  'un nombre', 'la fecha', 'el techo', 'qué hecho', 'tierra', 'cuerda', 'pagar la cuenta', 'llegar tarde', 'esperar', 'empieza',
  'como siempre', 'la comida', 'pimienta', 'el pecho', 'la sombra', 'quién es', 'puso eso', 'giro', 'no pierdas', 'fue ayer',
  'tira eso', 'la película', 'música', 'noticias', 'el partido', 'gol', 'ok', 'sí', 'no', 'bueno',
  'perro', 'gato', 'piedra', 'pie', 'bien', 'café', 'mesa', 'silla', 'ventana', 'puerta'];
for (const t of NO) add('no-orden', t, []);
// --- 100 casos más difíciles ---
const HARD = {
  left: { incompleta: ['izq', 'quier', 'zquier', 'izquierd', 'kierda', 'squierda'],
          grito: ['IZ-QUIER-DA', 'IZ QUIER DA', 'izquierdaaaaa!!!'],
          acento: ['ihquierda', 'izquielda', 'isquielda', 'esquielda', 'izquiela', 'iquierda'] },
  right: { incompleta: ['rech', 'erech', 'derech', 'dere cha', 'ere'],
           grito: ['DE-RE-CHA', 'DE RE CHA', 'derechaaaaa!!!'],
           acento: ['delecha', 'derecha', 'deresha', 'dereeha', 'derrecha', 'derechá'] },
  fire: { incompleta: ['pium pi', 'spar', 'dispar', 'fue', 'uego fuego'.split(' ')[0], 'piu'],
          grito: ['PI-UM', 'FUE-GO', 'DIS-PA-RA', 'PIUUUUUM!!!'],
          acento: ['dihpara', 'dispala', 'dispalal', 'huego', 'fuejo', 'piúm', 'pyum', 'fium', 'piyum'] },
  bomb: { incompleta: ['omb', 'bomba bo'.split(' ')[0], 'ombaa'],
          grito: ['BOM-BA', 'BOM BA', 'BOMBAAAAA!!!'],
          acento: ['bomvha', 'bonva', 'vonba', 'pomba', 'bomma', 'bompa'] },
  launch: { incompleta: ['despe', 'spega', 'pegar'],
            grito: ['DES-PE-GA', 'DES PE GAR', 'COMIEN-ZA'],
            acento: ['ehpegar', 'dehpega', 'despegal', 'dehpegal', 'comiensa', 'comenza'] },
};
for (const [cmd, g] of Object.entries(HARD)) for (const [cat, list] of Object.entries(g)) for (const t of list) add(cat === 'acento' ? 'acento' : cat, t, [cmd]);
// Frases con varias órdenes (se espera la secuencia exacta)
const SEQ = [['izquierda pium', ['left', 'fire']], ['derecha bomba', ['right', 'bomb']], ['pium pium pium', ['fire', 'fire', 'fire']],
  ['izquierda izquierda derecha', ['left', 'left', 'right']], ['fuego a la derecha', ['fire', 'right']], ['bomba y luego izquierda', ['bomb', 'left']],
  ['dispara dispara', ['fire', 'fire']], ['a la izquierda y dispara', ['left', 'fire']], ['derecha fuego bomba', ['right', 'fire', 'bomb']], ['PIUM BOMBA', ['fire', 'bomb']]];
for (const [t, w] of SEQ) CASES.push({ cat: 'secuencia', text: t, want: w, exact: true });
const NO2 = ['buenas noches', 'hasta mañana', 'qué hora es', 'la cena está lista', 'apaga la luz', 'cierra la puerta', 'ya voy', 'espera un momento',
  'en las noticias de hoy', 'el presidente dijo', 'mañana llueve', 'la temperatura', 'en el estadio', 'el equipo ganó', 'qué bonito',
  'me gusta', 'no sé', 'claro que sí', 'tengo hambre', 'vamos a comer', 'pásame el control', 'sube el volumen', 'baja la voz',
  'mira eso', 'qué pasó', 'nada', 'después', 'ahora no', 'otra vez', 'ya está'];
for (const t of NO2) add('no-orden', t, []);
