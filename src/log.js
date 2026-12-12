// Registro en la consola del navegador (F12 → Consola): por qué no se reconoce el micrófono, por qué
// una orden no se ejecutó, qué oyó el reconocedor. Solo se escribe en la consola de este navegador:
// no se envía a ningún servidor.
//  - error: el micrófono no se pudo usar
//  - warn:  algo falla pero el juego sigue (reconocedor sin servicio, micrófono perdido…)
//  - info:  órdenes ejecutadas o ignoradas (y por qué), palabras oídas que no son órdenes
//  - debug: todo lo que oye el reconocedor (nivel «Detallado» de la consola, oculto por defecto)

const TAG = '%c[Voz de Combate]';
const STYLE = 'color:#ffb020;font-weight:bold';

function write(level, args) {
  try {
    console[level](TAG, STYLE, ...args);
  } catch {
    /* sin consola */
  }
}

export const log = {
  error: (...a) => write('error', a),
  warn: (...a) => write('warn', a),
  info: (...a) => write('info', a),
  debug: (...a) => write('debug', a),
};

const CMD_NAMES = { left: 'izquierda', right: 'derecha', fire: 'disparo', bomb: 'bomba', boost: 'pushhh', launch: 'despegar' };
/** Nombre de la orden en español para los mensajes. */
export const cmdName = (cmd) => CMD_NAMES[cmd] ?? cmd;
