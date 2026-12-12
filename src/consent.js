// Consentimiento de almacenamiento. El juego no usa cookies; lo opcional es guardar en el navegador
// (localStorage) puntuaciones, volúmenes y voz aprendida, y la caché sin conexión (Service Worker).
//
//  - 'all'        Aceptar: se guarda en el navegador y se activa la caché sin conexión.
//  - 'necessary'  Rechazar: el juego funciona igual, pero todo vive en memoria y se pierde al cerrar.
//  - null         Aún no decide: se comporta como 'necessary' hasta que acepte.
//
// La propia decisión se guarda (vdc.consent): es estrictamente necesaria para no volver a preguntar.

const KEY = 'vdc.consent';
const memory = new Map();
const listeners = new Set();

export function getConsent() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'all' || v === 'necessary' ? v : null;
  } catch {
    return null;
  }
}

const allowed = () => getConsent() === 'all';

/** Almacén de preferencias que respeta el consentimiento. */
export const prefs = {
  get(key) {
    if (allowed()) {
      try {
        return localStorage.getItem(key);
      } catch {
        /* sin almacenamiento */
      }
    }
    return memory.has(key) ? memory.get(key) : null;
  },
  set(key, value) {
    memory.set(key, String(value));
    if (!allowed()) return;
    try {
      localStorage.setItem(key, String(value));
    } catch {
      /* almacenamiento lleno o bloqueado: queda solo en memoria */
    }
  },
  remove(key) {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      /* nada */
    }
  },
};

/** Guarda la decisión. Al aceptar, lo que ya estaba en memoria pasa al navegador; al rechazar, se borra todo. */
export async function setConsent(value) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* sin almacenamiento: se volverá a preguntar */
  }
  if (value === 'all') {
    requestPersistence();
    for (const [k, v] of memory) {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* nada */
      }
    }
  } else {
    await clearOptionalStorage();
  }
  for (const fn of listeners) fn(value);
}

/**
 * Pide al navegador que no borre estos datos por falta de espacio (jugadores y sus voces).
 * Si no lo concede, localStorage igual se conserva al cerrar el navegador.
 */
export function requestPersistence() {
  try {
    navigator.storage?.persist?.().catch(() => {});
  } catch {
    /* navegador sin StorageManager */
  }
}

export function onConsentChange(fn) {
  listeners.add(fn);
}

/** Borra los datos opcionales (vdc.* salvo la decisión), la caché y el Service Worker. */
async function clearOptionalStorage() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('vdc.') && k !== KEY) {
        memory.set(k, localStorage.getItem(k)); // la sesión actual conserva sus datos en memoria
        localStorage.removeItem(k);
      }
    }
  } catch {
    /* nada */
  }
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = (await globalThis.caches?.keys?.()) ?? [];
    await Promise.all(keys.filter((k) => k.startsWith('vdc-')).map((k) => caches.delete(k)));
  } catch {
    /* nada */
  }
}
