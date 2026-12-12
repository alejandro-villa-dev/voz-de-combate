// HUD en HTML: vidas, tiempo, score, medidor PIUM y estado del micrófono.
// Solo escribe en el DOM cuando un valor cambia.

import { WEAPON } from '../config.js';

export function createHud(root) {
  const el = {
    livesIcon: root.querySelector('[data-hud="lives-icon"]'),
    lives: root.querySelector('[data-hud="lives"]'),
    time: root.querySelector('[data-hud="time"]'),
    score: root.querySelector('[data-hud="score"]'),
    piumColor: root.querySelector('[data-hud="pium-color"]'),
    piumLock: root.querySelector('[data-hud="pium-lock"]'),
    pium: root.querySelector('[data-hud="pium"]'),
  };
  const last = {};

  function set(key, value, apply) {
    if (last[key] === value) return;
    last[key] = value;
    apply(value);
  }

  return {
    setPlane(planeId) {
      el.livesIcon.src = `assets/sprites/heroes/${planeId}/level.webp`;
    },
    update(g) {
      set('lives', g.lives, (v) => (el.lives.textContent = `×${Math.max(0, v)}`));
      const secs = Math.floor(g.t);
      set('time', secs, (v) => {
        el.time.textContent = `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
      });
      set('score', g.score, (v) => (el.score.textContent = String(v).padStart(6, '0')));
      // Medidor: 3 cargas = icono completo a color; la parte gastada queda en gris (recorte por la derecha)
      const frac = Math.max(0, Math.min(1, g.weapon.meter / WEAPON.charges));
      const pct = Math.round(frac * 1000) / 10;
      set('meter', pct, (v) => (el.piumColor.style.clipPath = `inset(0 ${100 - v}% 0 0)`));
      set('locked', g.weapon.locked, (v) => {
        el.piumLock.hidden = !v;
        el.pium.classList.toggle('is-locked', v);
      });
    },
  };
}
