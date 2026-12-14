// Ranking mundial: quién puede participar y cómo se habla con la API de AWS.
//
// Reglas (el servidor las vuelve a comprobar; esto solo evita enviar lo que se va a rechazar):
//  - Sin sesión de Cognito, los jugadores 1, 2 y 3 son invitados: juegan igual y sus puntuaciones
//    van solo al ranking local.
//  - Con sesión, el Jugador 1 toma el nickname de Cognito (no se puede editar mientras dure la
//    sesión). Los jugadores 2 y 3 siguen siendo invitados con su nombre local.
//  - Al ranking mundial solo va una partida individual (1 jugador configurado) del Jugador 1, con
//    la misma identidad al empezar y al terminar, y con la puntuación validada por el servidor.
//  - Si la sesión vence o AWS no responde, la partida termina igual y el resultado queda en local.
//
// El nombre local del Jugador 1 nunca se sobrescribe: el nickname solo se muestra encima. Al
// cerrar sesión vuelve a verse su nombre local. Las huellas de voz no se tocan.

/** Por qué una partida va (o no) al ranking mundial. Textos para el jugador. */
export const WORLD_NOTICE = {
  ok: 'Partida válida para el ranking mundial.',
  'no-api': 'Esta partida solo cuenta para el ranking local (el ranking mundial no está disponible).',
  'no-session': 'Sin sesión: esta partida solo cuenta para el ranking local.',
  multi: 'Partida de 2 o 3 jugadores: solo cuenta para el ranking local.',
  'not-p1': 'Solo el Jugador 1 con sesión entra al ranking mundial: esta partida es local.',
  expired: 'Tu sesión venció durante la partida: el resultado queda en el ranking local.',
  changed: 'La sesión cambió durante la partida: el resultado queda en el ranking local.',
  offline: 'No se pudo conectar con AWS: el resultado queda en el ranking local.',
  rejected: 'El servidor no aceptó la puntuación: queda solo en el ranking local.',
  limit: 'Llegaste al límite de partidas por hora del ranking mundial: esta cuenta solo en local. Espera un rato.',
};

/** Nombre que se ve de un jugador: el Jugador 1 con sesión usa su nickname de Cognito. */
export function displayName(profile, user) {
  const local = profile?.name ?? `Jugador ${profile?.slot ?? 1}`;
  if (profile?.slot === 1 && user?.nickname) return user.nickname;
  return local;
}

/** ¿Se puede editar el nombre de este jugador? (el del Jugador 1 no, mientras haya sesión) */
export const canEditName = (slot, user) => !(slot === 1 && user);

/** ¿Es invitado? (todos sin sesión; con sesión, los jugadores 2 y 3) */
export const isGuest = (slot, user) => !(slot === 1 && user);

/**
 * ¿Puede esta partida ir al ranking mundial? Se decide al empezar.
 * @returns {{ok:boolean, reason:keyof WORLD_NOTICE}}
 */
export function worldEligibility({ apiUrl, user, playerCount, slot }) {
  if (!apiUrl) return { ok: false, reason: 'no-api' };
  if (!user) return { ok: false, reason: 'no-session' };
  if (playerCount !== 1) return { ok: false, reason: 'multi' };
  if (slot !== 1) return { ok: false, reason: 'not-p1' };
  return { ok: true, reason: 'ok' };
}

/**
 * Al terminar: ¿sigue siendo la misma identidad, con sesión vigente y partida abierta en AWS?
 * @param {{startSub:string|null, user:{sub:string}|null, runId:string|null}} o
 * @returns {'ok'|'expired'|'changed'|'offline'}
 */
export function endCheck({ startSub, user, runId }) {
  if (!user) return 'expired';
  if (user.sub !== startSub) return 'changed';
  if (!runId) return 'offline'; // no se pudo abrir la partida en el servidor
  return 'ok';
}

const UUID = /^[0-9a-f-]{36}$/;

/**
 * Cliente de la API del ranking. Nunca lanza errores: ante cualquier fallo devuelve null
 * (el juego sigue y el resultado se queda en el ranking local).
 * @param {{apiUrl:string, getToken:()=>string|null, fetchImpl?:typeof fetch, timeoutMs?:number}} o
 */
export function createWorldApi({ apiUrl, getToken, fetchImpl = (...a) => fetch(...a), timeoutMs = 8000 }) {
  async function call(path, { method = 'GET', body, auth = false } = {}) {
    if (!apiUrl) return null;
    const headers = {};
    if (auth) {
      const token = getToken();
      if (!token) return { status: 401, data: null };
      headers.Authorization = `Bearer ${token}`;
    }
    if (body) headers['Content-Type'] = 'application/json';
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : 0;
    try {
      const res = await fetchImpl(`${apiUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl?.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        /* respuesta sin JSON */
      }
      return { status: res.status, data };
    } catch {
      return null; // sin conexión, tiempo agotado o CORS
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    /** Las 20 mejores del mundo (público). null si no hay conexión. */
    async top() {
      const r = await call('/puntuaciones');
      if (!r || r.status !== 200 || !Array.isArray(r.data?.puntuaciones)) return null;
      return r.data.puntuaciones;
    },
    /**
     * Abre la partida en el servidor.
     * @returns {Promise<{runId:string, reason:null} | {runId:null, reason:'offline'|'expired'|'limit'|'rejected'}>}
     */
    async startRun({ players, slot }) {
      const r = await call('/partidas', { method: 'POST', auth: true, body: { players, slot } });
      if (!r) return { runId: null, reason: 'offline' };
      if (r.status === 201) {
        const id = r.data?.runId;
        return typeof id === 'string' && UUID.test(id) ? { runId: id, reason: null } : { runId: null, reason: 'rejected' };
      }
      if (r.status === 401) return { runId: null, reason: 'expired' };
      if (r.status === 429 && r.data?.error) return { runId: null, reason: 'limit' }; // límite por cuenta (Lambda)
      if (r.status >= 500 || r.status === 429) return { runId: null, reason: 'offline' }; // límite general de la API
      return { runId: null, reason: 'rejected' };
    },
    /**
     * Envía las partes de la puntuación (nunca el score ni el nombre: los pone el servidor).
     * @returns {Promise<{ok:true, entry:object}|{ok:false, reason:'offline'|'expired'|'rejected', detail?:string}>}
     */
    async submit({ runId, killPoints, itemPoints, time, mission, difficulty, plane, mode }) {
      const r = await call('/puntuaciones', {
        method: 'POST',
        auth: true,
        body: { runId, killPoints, itemPoints, time, mission, difficulty, plane, mode },
      });
      if (!r) return { ok: false, reason: 'offline' };
      if (r.status === 201) return { ok: true, entry: r.data };
      if (r.status === 401) return { ok: false, reason: 'expired' };
      if (r.status >= 500 || r.status === 429) return { ok: false, reason: 'offline' };
      return { ok: false, reason: 'rejected', detail: r.data?.error };
    },
  };
}
