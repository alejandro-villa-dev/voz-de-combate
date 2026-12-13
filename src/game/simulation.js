// Simulación de la campaña con paso fijo. No dibuja ni toca el DOM ni el audio:
// recibe órdenes (left/right/fire/bomb/boost) y expone estado + eventos para render, HUD y audio.
//
// Relojes:
//  - g.t     tiempo de juego total (el del HUD). Solo corre durante las misiones, no en transiciones.
//  - g.mt    reloj interno de la misión (3 min). Controla cuándo entra el jefe (2:50).
//  - g.clock reloj de mecánicas (movimiento, armas); corre siempre que el juego no esté en pausa.
//
// Fases de cada misión: intro → play → boss → clear → (siguiente misión | victoria final).

import {
  VIEW, PLAYER, WEAPON, BOMB, BOOST, DIFFICULTY, ENEMY_HP, TARGET_KINDS, LIVES, MAX_LIVES,
  MISSIONS, BOSS, TRANSITION, ITEMS, finalScore,
} from '../config.js';

export const STEP = 1 / 120; // paso fijo de simulación (s)

const laneWidth = (VIEW.width - 2 * PLAYER.laneMargin) / (2 * PLAYER.lanesPerSide);
export const laneX = (lane) => VIEW.width / 2 + lane * laneWidth;
const clampLane = (l) => Math.max(-PLAYER.lanesPerSide, Math.min(PLAYER.lanesPerSide, l));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randomLane = () => Math.floor(Math.random() * (2 * PLAYER.lanesPerSide + 1)) - PLAYER.lanesPerSide;

/**
 * @param {object} o
 * @param {'normal'} [o.difficulty] única dificultad (la versión 1.2 quitó «Difícil»)
 * @param {object[]} [o.missions] lista de misiones (por defecto la campaña 1-1 … 3-2)
 * @param {object} [o.stage] una sola misión (pruebas)
 * @param {boolean} [o.skipIntro] empezar directamente jugando (pruebas)
 */
export function createGame({ difficulty = 'normal', missions, stage, skipIntro = false } = {}) {
  const diff = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
  const list = missions ?? (stage ? [stage] : MISSIONS);
  const g = {
    difficulty,
    diff,
    missions: list,
    missionIndex: 0,
    mission: list[0],
    phase: skipIntro ? 'play' : 'intro',
    phaseT: 0,
    t: 0,
    mt: 0,
    clock: 0,
    score: 0, // puntos por enemigos destruidos (lo que muestra el HUD)
    kills: 0,
    itemPoints: 0, // 200 por ítem recogido; se suman al final, fuera de la fórmula
    itemsTaken: 0,
    checkpoint: null, // última puntuación tomada (al pasar misión/mundo, al ganar o al perder)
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
    bombsLeft: BOMB.start,
    doubleLevel: 0, // 0 = disparo central · 1 = por ambas alas · 2 = alas + balas azules rápidas
    extraShots: 0, // disparos extra por ráfaga (doble disparo azul y los siguientes)
    items: [],
    itemQueue: itemSchedule(list[0]),
    bullets: [],
    enemyBullets: [],
    enemies: [], // naves, tanques, barcos y edificios
    boss: null,
    craters: [], // marcas en el suelo de lo terrestre destruido
    decor: [],
    bombs: [],
    fx: [],
    nextSpawn: 1.2,
    nextBuilding: 2,
    nextDecor: 0,
  };
  g.events.push(skipIntro ? 'missionStart' : 'missionIntro');
  return g;
}

/** Score final (el que se guarda): puntos × tiempo total × número de mundo alcanzado + puntos de ítems. */
export function computeFinalScore(g) {
  return finalScore({ killPoints: g.score, totalTime: g.t, world: g.mission.world ?? 1 }) + g.itemPoints;
}

/** Toma la puntuación en este momento (fin de misión, fin de mundo, victoria o derrota). */
function takeCheckpoint(g, reason) {
  g.checkpoint = {
    reason, // 'mission' | 'world' | 'won' | 'lost'
    missionId: g.mission.id,
    world: g.mission.world ?? 1,
    killPoints: g.score,
    itemPoints: g.itemPoints,
    time: g.t,
    kills: g.kills,
    score: computeFinalScore(g),
  };
  g.events.push('checkpoint');
}

/**
 * Momentos (reloj de misión) en que caen los ítems: ITEMS.perMission[tipo] de cada uno,
 * repartidos en franjas iguales antes del jefe y en orden alterno al azar.
 */
export function itemSchedule(mission) {
  const end = (mission?.bossAt ?? 170) - 10;
  const start = 12;
  const kinds = [];
  for (const [kind, n] of Object.entries(ITEMS.perMission)) for (let i = 0; i < n; i++) kinds.push(kind);
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  const slot = (end - start) / kinds.length;
  return kinds.map((kind, i) => ({ kind, at: start + slot * (i + 0.2 + Math.random() * 0.6) }));
}

/** Aplica una orden reconocida. */
export function command(g, cmd) {
  if (g.status !== 'playing') return;
  const p = g.player;
  if (cmd === 'left' || cmd === 'right') {
    const dir = cmd === 'left' ? -1 : 1;
    p.target = clampLane((p.returning ? p.lane : p.target) + dir);
    p.returning = false;
    p.lastMoveCmd = g.clock; // cada orden reinicia la espera, incluso en el extremo
  } else if (cmd === 'fire') {
    fire(g);
  } else if (cmd === 'bomb') {
    if (g.clock < g.bombReadyAt) return;
    if (g.bombsLeft <= 0) {
      g.events.push('locked'); // sin bombas: solo suena el aviso
      return;
    }
    g.bombsLeft -= 1;
    g.bombReadyAt = g.clock + BOMB.cooldown;
    const line = VIEW.playHeight * 0.5;
    const targetY = p.y > line ? line : Math.max(0, p.y - VIEW.playHeight * 0.5);
    g.bombs.push({ x: p.x, y: p.y - 20, targetY });
    g.events.push('bombLaunch');
  } else if (cmd === 'boost') {
    if (p.boost) return;
    p.boost = { start: g.clock };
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
  if (w.shotsLeft === 0 && w.queue === 1) startBurst(g, g.clock);
}

function startBurst(g, at) {
  const w = g.weapon;
  const shots = WEAPON.shotsPerBurst + g.extraShots;
  w.burstStart = at;
  w.shotsLeft = shots;
  w.burstEnd = at + shots * (WEAPON.burstDuration / WEAPON.shotsPerBurst); // mismo ritmo: la ráfaga dura más
  w.nextShot = at;
}

function updateWeapon(g, dt) {
  const w = g.weapon;
  const p = g.player;
  while (w.shotsLeft > 0 && g.clock >= w.nextShot) {
    if (g.doubleLevel === 0) {
      g.bullets.push({ x: p.x, y: p.y - 30, speed: WEAPON.bulletSpeed, blue: false });
    } else {
      // Disparo doble: sale de ambas alas, no del centro
      const blue = g.doubleLevel >= 2;
      const speed = WEAPON.bulletSpeed * (blue ? ITEMS.blueSpeedMul : 1);
      for (const s of [-1, 1]) g.bullets.push({ x: p.x + s * ITEMS.wingOffset, y: p.y - 18, speed, blue });
    }
    g.events.push('shot');
    w.shotsLeft -= 1;
    w.nextShot += WEAPON.burstDuration / WEAPON.shotsPerBurst;
  }
  if (w.queue > 0 && w.shotsLeft === 0 && g.clock >= w.burstEnd) {
    w.queue -= 1;
    if (w.queue > 0) startBurst(g, w.burstEnd);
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
  if (!p.returning && g.clock - p.lastMoveCmd >= PLAYER.returnDelay && (p.lane !== 0 || p.target !== 0)) {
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
    const e = g.clock - p.boost.start;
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

// ---------- Enemigos y objetivos ----------
function spawnEnemies(g) {
  if (g.phase !== 'play') return; // con el jefe en pantalla ya no entran enemigos normales
  const m = g.mission;
  if (g.mt >= g.nextSpawn) {
    g.nextSpawn = g.mt + (g.diff.spawnEvery / (m.intensity ?? 1)) * (0.7 + Math.random() * 0.6);
    const options = [];
    if (m.air?.length) options.push('air', 'air'); // las naves son las más frecuentes
    if (m.ground?.length) options.push('ground');
    if (m.water?.length) options.push('water', 'water');
    if (options.length) {
      const kind = pick(options);
      const sprite = pick(m[kind]);
      const size = sprite === 'jefe-escarabajo' ? 84 : sprite === 'acorazado' ? 96 : kind === 'air' ? 62 : 72;
      addTarget(g, kind, sprite, laneX(randomLane()), size);
    }
  }
  // Edificios del entorno: destructibles, no disparan
  if (m.buildings?.length && g.mt >= g.nextBuilding) {
    g.nextBuilding = g.mt + g.diff.buildingEvery * (0.7 + Math.random() * 0.6);
    addTarget(g, 'building', pick(m.buildings), 50 + Math.random() * (VIEW.width - 100), 100 + Math.random() * 20);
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
    nextFire: g.clock + 0.8 + Math.random() * g.diff.enemyFireEvery,
    flash: 0,
  });
}

function aimedBullet(g, x, y, speed = 260, spread = 0) {
  const p = g.player;
  const a = Math.atan2(p.y - y, p.x - x) + spread;
  g.enemyBullets.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed });
}

function updateEnemies(g, dt) {
  const p = g.player;
  for (const e of g.enemies) {
    // Las naves bajan por sí mismas; tanques, barcos y edificios están anclados y bajan con el scroll
    e.y += (e.kind === 'air' ? g.diff.enemySpeed : g.diff.scrollSpeed) * dt;
    if (e.flash > 0) e.flash -= dt;
    if (g.phase !== 'clear' && TARGET_KINDS[e.kind].fires && g.clock >= e.nextFire && e.y > 0 && e.y < p.y - 80) {
      e.nextFire = g.clock + g.diff.enemyFireEvery;
      if (e.kind === 'air') g.enemyBullets.push({ x: e.x, y: e.y + 20, vx: 0, vy: 260 });
      else aimedBullet(g, e.x, e.y + 20); // los de tierra y agua apuntan al jugador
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
  g.kills += 1;
  g.fx.push({ x: e.x, y: e.y, t: 0, dur: 0.5, size: e.size * 1.2 });
  g.events.push('explosion');
  // Lo terrestre deja un cráter café-negro donde estaba
  if (kind.crater) g.craters.push({ x: e.x, y: e.y, r: e.size * 0.42, seed: Math.random() });
}

// ---------- Jefe ----------
function spawnBoss(g) {
  const b = g.mission.boss;
  g.boss = {
    ...b,
    x: VIEW.width / 2,
    y: -b.size * 0.6,
    hp: BOSS.hpMin + Math.floor(Math.random() * (BOSS.hpMax - BOSS.hpMin + 1)), // 20–25 ataques
    maxHp: 0,
    born: g.clock,
    nextFire: g.clock + BOSS.enterTime + 0.5,
    nextVolley: g.clock + BOSS.enterTime + 1.8,
    flash: 0,
  };
  g.boss.maxHp = g.boss.hp;
  g.phase = 'boss';
  g.events.push('bossIncoming');
}

function updateBoss(g, dt) {
  const b = g.boss;
  if (!b || b.hp <= 0) return;
  const e = g.clock - b.born;
  if (e < BOSS.enterTime) {
    b.y = -b.size * 0.6 + (BOSS.y + b.size * 0.6) * easeOut(e / BOSS.enterTime);
  } else {
    b.y = BOSS.y + Math.sin(e * 1.3) * 10;
    const amp = Math.max(0, VIEW.width / 2 - b.size / 2 - 10);
    b.x = VIEW.width / 2 + Math.sin((e - BOSS.enterTime) * 0.55) * amp;
  }
  if (b.flash > 0) b.flash -= dt;
  const speedMul = 1;
  if (g.clock >= b.nextFire) {
    b.nextFire = g.clock + BOSS.fireEvery / speedMul;
    for (const s of [-0.22, 0, 0.22]) aimedBullet(g, b.x, b.y + b.size * 0.25, 240 * speedMul, s);
  }
  if (g.clock >= b.nextVolley) {
    b.nextVolley = g.clock + BOSS.volleyEvery / speedMul;
    for (let i = -2; i <= 2; i++) g.enemyBullets.push({ x: b.x + i * b.size * 0.18, y: b.y + b.size * 0.2, vx: 0, vy: 210 * speedMul });
  }
}

function hitsBoss(b, x, y) {
  return b && b.hp > 0 && g_bossReady(b) && Math.abs(x - b.x) < b.size * 0.42 && Math.abs(y - b.y) < b.size * 0.26;
}
const g_bossReady = (b) => b.y > 0; // solo recibe daño cuando ya está en pantalla

function damageBoss(g, dmg) {
  const b = g.boss;
  b.hp = Math.max(0, b.hp - dmg);
  b.flash = 0.08;
  if (b.hp > 0) {
    g.events.push('hit');
    return;
  }
  g.score += BOSS.score;
  g.kills += 1;
  for (let i = 0; i < 6; i++) {
    g.fx.push({ x: b.x + (Math.random() - 0.5) * b.size * 0.7, y: b.y + (Math.random() - 0.5) * b.size * 0.4, t: -i * 0.12, dur: 0.8, size: b.size * 0.6 });
  }
  if (b.kind === 'ground') g.craters.push({ x: b.x, y: b.y, r: b.size * 0.35, seed: Math.random() });
  g.enemyBullets = [];
  g.items = [];
  g.events.push('bombBlast', 'bossDefeated');
  g.phase = 'clear';
  g.phaseT = 0;
  const next = g.missions[g.missionIndex + 1];
  if (next) takeCheckpoint(g, next.world !== g.mission.world ? 'world' : 'mission');
}

// ---------- Ítems ----------
function updateItems(g, dt) {
  if (g.phase === 'play' && g.itemQueue.length && g.mt >= g.itemQueue[0].at) {
    const { kind } = g.itemQueue.shift();
    g.items.push({ kind, x: laneX(Math.round(randomLane() * 0.75)), y: -ITEMS.size, born: g.clock });
  }
  const p = g.player;
  for (const it of g.items) {
    it.y += ITEMS.speed * dt;
    if (g.status === 'playing' && Math.hypot(it.x - p.x, it.y - p.y) < ITEMS.pickRadius) {
      it.taken = true;
      pickItem(g, it.kind);
    }
  }
  g.items = g.items.filter((it) => !it.taken && it.y < VIEW.playHeight + ITEMS.size);
}

function pickItem(g, kind) {
  g.itemPoints += ITEMS.points;
  g.itemsTaken += 1;
  if (kind === 'bombas') g.bombsLeft = Math.min(BOMB.max, g.bombsLeft + 1);
  else if (kind === 'doble') {
    if (g.doubleLevel < 2) {
      g.doubleLevel += 1;
      if (g.doubleLevel === 2) g.extraShots = ITEMS.blueExtraShots; // azul: +2 disparos por ráfaga
    } else g.extraShots = Math.min(ITEMS.maxExtraShots, g.extraShots + 1); // cada doble más: +1
  }
  else if (kind === 'vida') {
    g.lives = Math.min(MAX_LIVES, g.lives + 1);
    g.events.push('lifeUp');
  }
  g.fx.push({ x: g.player.x, y: g.player.y - 10, t: 0, dur: 0.6, size: 80, pickup: kind });
  g.events.push('itemPickup');
}

// ---------- Proyectiles y colisiones ----------
function updateProjectiles(g, dt) {
  for (const b of g.bullets) {
    b.y -= (b.speed ?? WEAPON.bulletSpeed) * dt;
    if (hitsBoss(g.boss, b.x, b.y)) {
      damageBoss(g, WEAPON.bulletDamage);
      b.dead = true;
      continue;
    }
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
    // La bomba explota al llegar a su destino o al tocar al jefe
    const touchesBoss = hitsBoss(g.boss, bomb.x, bomb.y);
    if (bomb.y <= bomb.targetY || touchesBoss) {
      bomb.dead = true;
      const by = touchesBoss ? bomb.y : bomb.targetY;
      g.fx.push({ x: bomb.x, y: by, t: 0, dur: 0.7, size: BOMB.radius * 2, blast: true });
      g.events.push('bombBlast');
      for (const e of g.enemies) {
        if (e.hp > 0 && Math.hypot(e.x - bomb.x, e.y - by) < BOMB.radius) damageEnemy(g, e, BOMB.damage);
      }
      const b = g.boss;
      if (b && b.hp > 0 && g_bossReady(b) && (touchesBoss || Math.hypot(b.x - bomb.x, b.y - by) < BOMB.radius + b.size * 0.3)) {
        damageBoss(g, BOSS.bombDamage);
      }
      g.enemyBullets = g.enemyBullets.filter((eb) => Math.hypot(eb.x - bomb.x, eb.y - by) > BOMB.radius);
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

  // Choque con enemigos aéreos (los de tierra y agua se sobrevuelan)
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

// Decorados (sin colisión): en el suelo pasan con el scroll; las nubes van algo más rápido
function updateDecor(g, dt) {
  const m = g.mission;
  if (g.clock >= g.nextDecor) {
    g.nextDecor = g.clock + 0.9 + Math.random() * 1.4;
    if (m.decor?.length) {
      const sprite = pick(m.decor);
      const big = sprite === 'arboles' || sprite === 'asteroides';
      g.decor.push({ sprite, x: 20 + Math.random() * (VIEW.width - 40), y: -90, size: big ? 110 + Math.random() * 40 : 70 + Math.random() * 30, layer: 'ground' });
    }
    if (m.clouds && Math.random() < 0.35) {
      g.decor.push({ sprite: 'nubes', x: Math.random() * VIEW.width, y: -150, size: 220 + Math.random() * 80, layer: 'sky' });
    }
  }
  for (const d of g.decor) d.y += g.diff.scrollSpeed * (d.layer === 'sky' ? 1.6 : 1) * dt;
  g.decor = g.decor.filter((d) => d.y < VIEW.playHeight + d.size);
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
    takeCheckpoint(g, 'lost');
    g.events.push('defeat');
  }
}

/** Pasa a la siguiente misión, o termina la campaña tras la 3-2. */
function nextMission(g) {
  if (g.missionIndex >= g.missions.length - 1) {
    g.status = 'won';
    takeCheckpoint(g, 'won');
    g.events.push('victory');
    return;
  }
  g.missionIndex += 1;
  g.mission = g.missions[g.missionIndex];
  g.mt = 0;
  g.phase = 'intro';
  g.phaseT = 0;
  g.boss = null;
  g.enemies = [];
  g.enemyBullets = [];
  g.bullets = [];
  g.bombs = [];
  g.craters = [];
  g.decor = [];
  g.items = [];
  g.itemQueue = itemSchedule(g.mission);
  g.nextSpawn = 1.2;
  g.nextBuilding = 2;
  g.events.push('missionIntro');
}

/** Avanza la simulación un paso fijo. */
export function step(g, dt = STEP) {
  if (g.status !== 'playing') return;
  g.clock += dt;
  g.scroll += g.diff.scrollSpeed * dt;
  g.phaseT += dt;

  if (g.phase === 'intro' && g.phaseT >= TRANSITION.intro) {
    g.phase = 'play';
    g.phaseT = 0;
    g.events.push('missionStart');
  }
  if (g.phase === 'play' || g.phase === 'boss') {
    g.t += dt; // tiempo de juego total (HUD)
    g.mt += dt; // reloj interno de la misión
    if (g.phase === 'play' && g.mt >= (g.mission.bossAt ?? Infinity) && g.mission.boss) spawnBoss(g);
  }

  updatePlayer(g, dt);
  updateWeapon(g, dt);
  spawnEnemies(g);
  updateEnemies(g, dt);
  updateBoss(g, dt);
  updateDecor(g, dt);
  updateItems(g, dt);
  updateProjectiles(g, dt);

  if (g.status === 'playing' && g.phase === 'clear' && g.phaseT >= TRANSITION.clear) nextMission(g);
}

/** Devuelve y vacía los eventos acumulados (para audio y HUD). */
export function drainEvents(g) {
  const ev = g.events;
  g.events = [];
  return ev;
}
