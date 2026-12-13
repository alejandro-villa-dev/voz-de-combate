// Registro e inicio de sesión de los jugadores con Amazon Cognito (para el ranking mundial).
//
// Usa la página de inicio de sesión de Cognito (managed login) con el flujo «authorization code + PKCE»,
// el recomendado para páginas web sin servidor propio: el juego nunca ve ni guarda contraseñas y no
// necesita ningún secreto. Sin librerías: solo fetch y Web Crypto (cumple la CSP del juego).
//
// Seguridad:
// - Los tokens quedan SOLO en la memoria de la pestaña (nunca en localStorage ni en pantalla).
//   Al cerrar o recargar la pestaña se olvidan y hay que volver a iniciar sesión.
// - sessionStorage guarda únicamente el «state» y el verificador PKCE durante el viaje a Cognito
//   (se borran al volver). Son de un solo uso y no dan acceso a nada por sí solos.
// - Del token de ID solo se leen el identificador único (sub) y el nickname, para mostrarlo en el
//   juego. El correo nunca se muestra. Quien de verdad comprueba los tokens es API Gateway
//   (autorizador JWT), y la Lambda saca el nickname de Cognito, no de lo que diga el navegador.

import { AUTH } from '../config.js';

const FLOW_KEY = 'vdc.authFlow';
let session = null; // { accessToken, sub, nickname, expiresAt }
const SKEW_MS = 30_000; // la sesión se da por vencida 30 s antes, para no enviar un token a punto de caducar

/** ¿Están los datos de Cognito en la configuración? */
export function isAuthConfigured() {
  return Boolean(AUTH.domain && AUTH.clientId);
}

const redirectUri = () => `${location.origin}/`;

function base64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(bytes = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** Lee los datos (sin verificar la firma: eso lo hace API Gateway) de un JWT. */
export function decodeJwt(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      [...atob(part)].map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Arma la sesión a partir de la respuesta de /oauth2/token. Sin «sub» no hay sesión válida.
 * @returns {{accessToken:string, sub:string, nickname:string, expiresAt:number} | null}
 */
export function sessionFromTokens(t, now = Date.now()) {
  if (!t || typeof t.access_token !== 'string' || typeof t.id_token !== 'string') return null;
  const claims = decodeJwt(t.id_token) ?? {};
  if (typeof claims.sub !== 'string' || !claims.sub) return null;
  return {
    accessToken: t.access_token,
    sub: claims.sub,
    nickname: typeof claims.nickname === 'string' ? claims.nickname : '',
    expiresAt: now + (Number(t.expires_in) || 3600) * 1000,
  };
}

/** ¿La sesión sigue vigente en este momento? */
export function isSessionValid(s, now = Date.now()) {
  return Boolean(s && now < s.expiresAt - SKEW_MS);
}

/**
 * Lleva al jugador a la página de Cognito (iniciar sesión o registrarse).
 * @param {object} [o]
 * @param {'login'|'signup'} [o.mode] «signup» abre directamente el registro
 * @param {string} [o.returnTo] pantalla a la que volver (se recuerda durante el viaje)
 */
export async function signIn({ mode = 'login', returnTo = 'scores' } = {}) {
  if (!isAuthConfigured()) throw new Error('Cognito no está configurado');
  const verifier = randomString(48);
  const state = randomString(16);
  sessionStorage.setItem(FLOW_KEY, JSON.stringify({ verifier, state, returnTo }));
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: AUTH.clientId,
    redirect_uri: redirectUri(),
    scope: AUTH.scopes,
    state,
    code_challenge_method: 'S256',
    code_challenge: await pkceChallenge(verifier),
    lang: 'es',
  });
  location.assign(`${AUTH.domain}/${mode === 'signup' ? 'signup' : 'oauth2/authorize'}?${params}`);
}

/**
 * Si la página vuelve de Cognito (?code=…&state=…), cambia el código por la sesión.
 * Devuelve { ok, returnTo, error } o null si no venía de Cognito.
 */
export async function handleRedirect() {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  if (!code && !error) return null;
  // El código es de un solo uso: se quita de la barra de direcciones pase lo que pase
  history.replaceState(null, '', url.pathname + url.hash);
  let flow = null;
  try {
    flow = JSON.parse(sessionStorage.getItem(FLOW_KEY) || 'null');
  } catch {
    /* flujo dañado */
  }
  sessionStorage.removeItem(FLOW_KEY);
  if (error) return { ok: false, returnTo: flow?.returnTo, error };
  if (!flow || flow.state !== state) return { ok: false, returnTo: flow?.returnTo, error: 'state' }; // posible ataque CSRF
  try {
    const res = await fetch(`${AUTH.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: AUTH.clientId,
        code,
        redirect_uri: redirectUri(),
        code_verifier: flow.verifier,
      }),
    });
    if (!res.ok) return { ok: false, returnTo: flow.returnTo, error: `token ${res.status}` };
    session = sessionFromTokens(await res.json());
    if (!session) return { ok: false, returnTo: flow.returnTo, error: 'token sin identidad' };
    return { ok: true, returnTo: flow.returnTo };
  } catch (err) {
    return { ok: false, returnTo: flow.returnTo, error: err?.message ?? 'red' };
  }
}

/** Jugador con sesión vigente, o null. Solo el identificador y el nickname: nunca tokens ni correo. */
export function currentUser() {
  if (!session) return null;
  if (!isSessionValid(session)) {
    session = null; // vencida: hay que volver a iniciar sesión
    return null;
  }
  return { sub: session.sub, nickname: session.nickname };
}

/** Token para llamar a la API del ranking (solo lo usa el módulo de puntuaciones). */
export function accessToken() {
  return currentUser() ? session.accessToken : null;
}

/** Cierra la sesión en el juego y en Cognito, y vuelve al juego. */
export function signOut() {
  session = null;
  if (!isAuthConfigured()) return;
  const params = new URLSearchParams({ client_id: AUTH.clientId, logout_uri: redirectUri() });
  location.assign(`${AUTH.domain}/logout?${params}`);
}
