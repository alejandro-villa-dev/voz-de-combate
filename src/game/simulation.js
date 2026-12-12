// Simulación de la partida con paso fijo. No dibuja ni toca el DOM ni el audio:
// recibe órdenes (left/right/fire/bomb/boost) y expone estado + eventos para render, HUD y audio.

import { VIEW, PLAYER, WEAPON, BOMB, BOOST, DIFFICULTY, ENEMY_HP, TARGET_KINDS, LIVES } from '../config.js';

export const STEP = 1 / 120; // paso fijo de simulación (s)

const laneWidth = (VIEW.width - 2 * PLAYER.laneMargin) / (2 * PLAYER.lanesPerSide);
export const laneX = (lane) => VIEW.width / 2 + lane * laneWidth;
const clampLane = (l) => Math.max(-PLAYER.lanesPerSide, Math.min(PLAYER.lanesPerSide, l));

export function createGame({ difficulty = 'normal', stage }) {
  const diff = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
  return {
    difficulty,
    diff,
    stage,
    t: 0, // tiempo activo de partida (s)
    score: 0,
    lives: LIVES,
    status: 'playing', // playing | won | lost
    scroll: 0,
    events: [],
    player: {
      lane: 0, // último carril lógico alcanzado
      target: 0, // carril destino
      x: laneX(0),
      y: PLAYER.baseY,
      vx: 0,
      returning: false,
      lastMoveCmd: -Infinity,
      invuln: 0, // tras perder una vida (parpadea)
      hitGrace: 0, // tras recibir un disparo
      damage: 0, // disparos recibidos en la vida actual (0..hitsPerLife-1)
      hurtFlash: 0,
      boost: null, // { start }
    },
    weapon: {
      ammo: WEAPON.charges, // cargas enteras disponibles
      meter: WEAPON.charges, // medidor visible (0..3, continuo durante la recarga)
      queue: 0, // ráfagas aceptadas pendientes (incluida la actual)
      burstStart: 0,
      shotsLeft: 0,
      nextShot: 0,
      locked: false,
      reloading: false,
    },
    bombReadyAt: 0,
    bullets: [],
    enemyBullets: [],
    enemies: [], // naves, tanques, barcos y edificios
    craters: [], // marcas en el suelo de lo terrestre destruido
    bombs: [],
    fx: [],
    nextSpawn: 1.2,
  };
}

/** Aplica una orden reconocida. */
export function command(g, cmd) {
  if (g.status !== 'playing') return;
  const p = g.player;
  if (cmd === 'left' || cmd === 'right') {
    const dir = cmd === 'left' ? -1 : 1;
    p.target = clampLane((p.returning ? p.lane : p.target) + dir);
    p.returning = false;
    p.lastMoveCmd = g.t; // cada orden reinicia la espera, incluso en el extremo
  } else if (cmd === 'fire') {
    fire(g);
  } else if (cmd === 'bomb') {
    if (g.t < g.bombReadyAt) return;
    g.bombReadyAt = g.t + BOMB.cooldown;
    const line = VIEW.playHeight * 0.5;
    const targetY = p.y > line ? line : Math.max(0, p.y - VIEW.playHeight * 0.5);
    g.bombs.push({ x: p.x, y: p.y - 20, targetY });
    g.events.push('bombLaunch');
  } else if (cmd === 'boost') {
    if (p.boost) return;
    p.boost = { start: g.t };
    g.events.push('boost');
  }
}

function fire(g) {
  const w = g.weapon;
  if (w.locked || w.ammo <= 0) {
    g.events.push('locked');
    return;
  }
  w.ammo -= 1;
  w.reloading = false; // un «pium» interrumpe la recarga parcial
  w.meter = w.ammo;
  if (w.ammo === 0) w.locked = true;
  w.queue += 1;
  if (w.shotsLeft === 0 && w.queue === 1) startBurst(g, g.t);
}

function startBurst(g, at) {
  const w = g.weapon;
  w.burstStart = at;
  w.shotsLeft = WEAPON.shotsPerBurst;
  w.nextShot = at;
}

function updateWeapon(g, dt) {
  const w = g.weapon;
  const p = g.player;
  while (w.shotsLeft > 0 && g.t >= w.nextShot) {
    g.bullets.push({ x: p.x, y: p.y - 30 });
    g.events.push('shot');
    w.shotsLeft -= 1;
    w.nextShot += WEAPON.burstDuration / WEAPON.shotsPerBurst;
  }
  if (w.queue > 0 && w.shotsLeft === 0 && g.t >= w.burstStart + WEAPON.burstDuration) {
    w.queue -= 1;
    if (w.queue > 0) startBurst(g, w.burstStart + WEAPON.burstDuration);
  }
  if (w.queue === 0 && w.ammo < WEAPON.charges) {
    if (!w.reloading) {
      w.reloading = true;
      g.events.push('reloadStart');
    }
    w.meter += (WEAPON.charges / WEAPON.reloadTime) * dt;
    if (w.meter >= WEAPON.charges) {
      w.meter = w.ammo = WEAPON.charges;
      w.locked = false;
      w.reloading = false;
      g.events.push('reloadDone');
    }
  }
}

function updatePlayer(g, dt) {
  const p = g.player;
  // Retorno al centro tras 1.5 s sin órdenes de movimiento
  if (!p.returning && g.t - p.lastMoveCmd >= PLAYER.returnDelay && (p.lane !== 0 || p.target !== 0)) {
    if (p.x === laneX(p.target)) p.lane = p.target;
    p.returning = true;
    p.target = p.lane === 0 ? 0 : p.lane - Math.sign(p.lane);
  }
  const speed = p.returning ? PLAYER.returnSpeed : PLAYER.laneMoveSpeed;
  const goal = laneX(p.target);
  const prevX = p.x;
  const step = speed * dt;
  if (Math.abs(goal - p.x) <= step) {
    p.x = goal;
    p.lane = p.target;
    if (p.returning) {
      if (p.lane === 0) p.returning = false;
      else p.target = p.lane - Math.sign(p.lane);
    }
  } else {
    p.x += Math.sign(goal - p.x) * step;
    // actualiza el último carril alcanzado al cruzar centros intermedios
    const passed = Math.round((p.x - VIEW.width / 2) / laneWidth);
    if (Math.abs(laneX(passed) - p.x) < step) p.lane = passed;
  }
  const vx = (p.x - prevX) / dt;
  p.vx += (vx - p.vx) * Math.min(1, dt * 12); // suavizado para el alabeo

  // Impulso: sube, mantiene y vuelve suavemente a su altura
  let offset = 0;
  if (p.boost) {
    const e = g.t - p.boost.start;
    const rise = 0.45;
    if (e < rise) offset = -BOOST.distance * easeOut(e / rise);
    else if (e < BOOST.duration) offset = -BOOST.distance;
    else if (e < BOOST.duration + BOOST.returnTime) offset = -BOOST.distance * (1 - easeInOut((e - BOOST.duration) / BOOST.returnTime));
    else p.boost = null;
  }
  p.y = PLAYER.baseY + offset;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.hitGrace > 0) p.hitGrace -= dt;
  if (p.hurtFlash > 0) p.hurtFlash -= dt;
}

const easeOut = (x) => 1 - (1 - x) * (1 - x);
const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

function spawnEnemies(g) {
  if (g.t > g.stage.duration - 3) return;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const randomLane = () => Math.floor(Math.random() * (2 * PLAYER.lanesPerSide + 1)) - PLAYER.lanesPerSide;

  if (g.t >= g.nextSpawn) {
    g.nextSpawn = g.t + g.diff.spawnEvery * (0.7 + Math.random() * 0.6);
    const s = g.stage;
    const options = [];
    if (s.air?.length) options.push('air', 'air'); // las naves son las más frecuentes
    if (s.ground?.length) options.push('ground');
    if (s.water?.length) options.push('water');
    if (options.length) {
      const kind = pick(options);
      const sprite = pick(s[kind]);
      addTarget(g, kind, sprite, laneX(randomLane()), kind === 'air' ? 62 : 70);
    }
  }
  // Edificios del entorno: destructibles, no disparan
  if (g.stage.buildings?.length && g.t >= (g.nextBuilding ?? 2)) {
    g.nextBuilding = g.t + g.diff.buildingEvery * (0.7 + Math.random() * 0.6);
    addTarget(g, 'building', pick(g.stage.buildings), 50 + Math.random() * (VIEW.width - 100), 100 + Math.random() * 20);
  }
}

function addTarget(g, kind, sprite, x, size) {
  g.enemies.push({
    kind,
    sprite,
    x,
    y: -size,
    size,
    hp: ENEMY_HP.min + Math.floor(Math.random() * (ENEMY_HP.max - ENEMY_HP.min + 1)), // 2 o 3 disparos
    nextFire: g.t + 0.8 + Math.random() * g.diff.enemyFireEvery,
    flash: 0,
  });
}

function updateEnemies(g, dt) {
  const p = g.player;
  for (const e of g.enemies) {
    // Las naves bajan por sí mismas; tanques, barcos y edificios están anclados y bajan con el scroll
    e.y += (e.kind === 'air' ? g.diff.enemySpeed : g.diff.scrollSpeed) * dt;
    if (e.flash > 0) e.flash -= dt;
    if (TARGET_KINDS[e.kind].fires && g.t >= e.nextFire && e.y > 0 && e.y < p.y - 80) {
      e.nextFire = g.t + g.diff.enemyFireEvery;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const len = Math.hypot(dx, dy) || 1;
      const sp = 260;
      const aimed = e.kind !== 'air'; // los de tierra y agua apuntan al jugador
      g.enemyBullets.push({ x: e.x, y: e.y + 20, vx: aimed ? (dx / len) * sp : 0, vy: aimed ? (dy / len) * sp : sp });
    }
  }
  g.enemies = g.enemies.filter((e) => e.y < VIEW.playHeight + e.size && e.hp > 0);
  // Los cráteres quedan en el suelo y pasan con el scroll
  for (const c of g.craters) c.y += g.diff.scrollSpeed * dt;
  g.craters = g.craters.filter((c) => c.y < VIEW.playHeight + c.r);
}

function damageEnemy(g, e, dmg) {
  if (e.hp <= 0) return;
  e.hp -= dmg;
  e.flash = 0.08;
  if (e.hp <= 0) destroyTarget(g, e);
  else g.events.push('hit');
}

function destroyTarget(g, e) {
  const kind = TARGET_KINDS[e.kind];
  e.hp = 0;
  g.score += kind.score;
  g.fx.push({ x: e.x, y: e.y, t: 0, dur: 0.5, size: e.size * 1.2 });
  g.events.push('explosion');
  // Lo terrestre deja un cráter café-negro donde estaba
  if (kind.crater) g.craters.push({ x: e.x, y: e.y, r: e.size * 0.42, seed: Math.random() });
}

function updateProjectiles(g, dt) {
  for (const b of g.bullets) {
    b.y -= WEAPON.bulletSpeed * dt;
    for (const e of g.enemies) {
      if (e.hp > 0 && Math.abs(b.x - e.x) < e.size * 0.45 && Math.abs(b.y - e.y) < e.size * 0.45) {
        damageEnemy(g, e, WEAPON.bulletDamage);
        b.dead = true;
        break;
      }
    }
  }
  g.bullets = g.bullets.filter((b) => !b.dead && b.y > -20);

  for (const bomb of g.bombs) {
    bomb.y -= BOMB.speed * dt;
    if (bomb.y <= bomb.targetY) {
      bomb.dead = true;
      g.fx.push({ x: bomb.x, y: bomb.targetY, t: 0, dur: 0.7, size: BOMB.radius * 2, blast: true });
      g.events.push('bombBlast');
      for (const e of g.enemies) {
        if (e.hp > 0 && Math.hypot(e.x - bomb.x, e.y - bomb.targetY) < BOMB.radius) damageEnemy(g, e, BOMB.damage);
      }
      g.enemyBullets = g.enemyBullets.filter((b) => Math.hypot(b.x - bomb.x, b.y - bomb.targetY) > BOMB.radius);
    }
  }
  g.bombs = g.bombs.filter((b) => !b.dead);

  const p = g.player;
  for (const b of g.enemyBullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (p.invuln <= 0 && p.hitGrace <= 0 && Math.hypot(b.x - p.x, b.y - p.y) < PLAYER.hitRadius + 5) {
      b.dead = true;
      hurtPlayer(g);
    }
  }
  g.enemyBullets = g.enemyBullets.filter((b) => !b.dead && b.y < VIEW.playHeight + 20 && b.y > -20 && b.x > -20 && b.x < VIEW.width + 20);

  // Choque con enemigos aéreos (los tanques están en el suelo: se sobrevuelan)
  for (const e of g.enemies) {
    if (e.kind === 'air' && e.hp > 0 && p.invuln <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < PLAYER.hitRadius + e.size * 0.35) {
      e.hp = 0;
      g.fx.push({ x: e.x, y: e.y, t: 0, dur: 0.5, size: e.size * 1.2 });
      loseLife(g);
    }
  }
  for (const f of g.fx) f.t += dt;
  g.fx = g.fx.filter((f) => f.t < f.dur);
}

// Decorados del terreno (sin colisión), anclados al suelo
function updateDecor(g, dt) {
  g.decor ??= [];
  g.nextDecor ??= 0;
  if (g.t >= g.nextDecor) {
    g.nextDecor = g.t + 0.9 + Math.random() * 1.4;
    const trees = Math.random() < 0.55;
    g.decor.push({
      sprite: trees ? 'arboles' : 'matorral',
      x: 20 + Math.random() * (VIEW.width - 40),
      y: -80,
      size: trees ? 110 + Math.random() * 40 : 70 + Math.random() * 30,
    });
  }
  for (const d of g.decor) d.y += g.diff.scrollSpeed * dt;
  g.decor = g.decor.filter((d) => d.y < VIEW.playHeight + 100);
}

/** Un disparo enemigo: suma daño; al llegar a hitsPerLife se pierde una vida. */
function hurtPlayer(g) {
  const p = g.player;
  p.damage += 1;
  p.hitGrace = PLAYER.hitInvulnerable;
  p.hurtFlash = 0.15;
  if (p.damage >= PLAYER.hitsPerLife) loseLife(g);
  else g.events.push('playerHit');
}

/** Pierde una vida completa (3 disparos o choque directo con un enemigo aéreo). */
function loseLife(g) {
  g.lives -= 1;
  g.player.damage = 0; // la vida nueva empieza sin daño
  g.player.invuln = PLAYER.invulnerable;
  g.fx.push({ x: g.player.x, y: g.player.y, t: 0, dur: 0.6, size: 90 });
  g.events.push('lifeLost');
  if (g.lives <= 0) {
    g.status = 'lost';
    g.events.push('defeat');
  }
}

/** Avanza la simulación un paso fijo. */
export function step(g, dt = STEP) {
  if (g.status !== 'playing') return;
  g.t += dt;
  g.scroll += g.diff.scrollSpeed * dt;
  updatePlayer(g, dt);
  updateWeapon(g, dt);
  spawnEnemies(g);
  updateEnemies(g, dt);
  updateDecor(g, dt);
  updateProjectiles(g, dt);
  if (g.status === 'playing' && g.t >= g.stage.duration) {
    g.status = 'won';
    g.events.push('victory');
  }
}

/** Devuelve y vacía los eventos acumulados (para audio y HUD). */
export function drainEvents(g) {
  const ev = g.events;
  g.events = [];
  return ev;
}
