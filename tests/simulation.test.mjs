import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, command, laneX, drainEvents, STEP } from '../src/game/simulation.js';
import { PLAYER } from '../src/config.js';

// Tramo sin enemigos para aislar las mecánicas
const stage = { id: 't', duration: 999 };
function game() {
  const g = createGame({ difficulty: 'normal', stage, skipIntro: true });
  g.nextSpawn = Infinity;
  g.nextBuilding = Infinity;
  g.itemQueue = []; // sin ítems salvo en sus pruebas
  return g;
}
const run = (g, secs) => {
  for (let i = 0; i < Math.round(secs / STEP); i++) step(g, STEP);
};

test('empieza con 5 vidas, score 0, tiempo 0 y carril 0', () => {
  const g = game();
  assert.equal(g.lives, 5);
  assert.equal(g.score, 0);
  assert.equal(g.t, 0);
  assert.equal(g.player.lane, 0);
});

test('izquierda/derecha mueven un carril y se acumulan hasta el extremo', () => {
  const g = game();
  command(g, 'right');
  command(g, 'right');
  run(g, 0.5);
  assert.equal(g.player.lane, 2);
  assert.equal(g.player.x, laneX(2));
  for (let i = 0; i < 10; i++) command(g, 'left');
  run(g, 1.2);
  assert.equal(g.player.lane, -PLAYER.lanesPerSide);
});

test('vuelve al centro tras 1.5 s sin órdenes, pasando por los carriles intermedios', () => {
  const g = game();
  command(g, 'right');
  command(g, 'right');
  command(g, 'right');
  run(g, 1.4);
  assert.equal(g.player.lane, 3, 'aún no vuelve');
  run(g, 0.3);
  assert.ok(g.player.returning, 'empezó el retorno');
  const seen = new Set();
  for (let i = 0; i < 4 / STEP; i++) {
    step(g, STEP);
    seen.add(g.player.lane);
  }
  assert.equal(g.player.lane, 0);
  assert.ok(seen.has(2) && seen.has(1), 'pasó por 2 y 1');
});

test('una orden interrumpe el retorno desde el último carril alcanzado', () => {
  const g = game();
  command(g, 'right');
  command(g, 'right');
  command(g, 'right');
  run(g, 1.5 + 0.35); // retorno en curso: alcanzó 2 y va hacia 1
  const reached = g.player.lane;
  command(g, 'right');
  assert.equal(g.player.target, reached + 1);
  assert.equal(g.player.returning, false);
});

test('tres «pium» = 18 disparos en 3 s; el cuarto se bloquea', () => {
  const g = game();
  command(g, 'fire');
  command(g, 'fire');
  command(g, 'fire');
  assert.equal(g.weapon.locked, true);
  drainEvents(g);
  command(g, 'fire');
  assert.deepEqual(drainEvents(g), ['locked']);
  let shots = 0;
  for (let i = 0; i < 3 / STEP; i++) {
    step(g, STEP);
    shots += drainEvents(g).filter((e) => e === 'shot').length;
  }
  assert.equal(shots, 18);
});

test('recarga continua de 2 s y desbloqueo al completarse', () => {
  const g = game();
  command(g, 'fire');
  command(g, 'fire');
  command(g, 'fire');
  run(g, 3.05); // terminan las ráfagas
  assert.equal(g.weapon.locked, true);
  run(g, 1.0);
  assert.ok(g.weapon.meter > 1 && g.weapon.meter < 2.2, `medidor a medias: ${g.weapon.meter}`);
  command(g, 'fire'); // bloqueado durante la recarga
  assert.equal(g.weapon.ammo, 0);
  run(g, 1.05);
  assert.equal(g.weapon.locked, false);
  assert.equal(g.weapon.ammo, 3);
});

test('moverse durante la ráfaga; «pium» no reinicia la espera de retorno', () => {
  const g = game();
  command(g, 'right');
  command(g, 'fire');
  run(g, 0.5);
  command(g, 'left');
  command(g, 'left');
  run(g, 0.4);
  assert.equal(g.player.lane, -1);
  const lastMove = g.player.lastMoveCmd;
  command(g, 'fire');
  assert.equal(g.player.lastMoveCmd, lastMove);
});

test('la bomba sube en línea recta hasta el 50 % del área jugable', () => {
  const g = game();
  command(g, 'right');
  run(g, 0.3);
  command(g, 'bomb');
  const b = g.bombs[0];
  const x0 = b.x;
  assert.equal(b.targetY, 444);
  run(g, 0.3);
  assert.equal(g.bombs[0]?.x ?? x0, x0);
});

test('el impulso sube el avión y vuelve a su altura', () => {
  const g = game();
  command(g, 'boost');
  run(g, 1.0);
  assert.ok(g.player.y < PLAYER.baseY - 200);
  command(g, 'left'); // movimiento durante el impulso
  run(g, 3.0);
  assert.equal(g.player.y, PLAYER.baseY);
  assert.equal(g.player.boost, null);
});

test('cada vida aguanta 3 disparos: el 3.º quita una vida y reinicia el daño', () => {
  const g = game();
  const shoot = () => {
    g.enemyBullets.push({ x: g.player.x, y: g.player.y, vx: 0, vy: 0 });
    run(g, 0.5); // más que la gracia entre impactos
  };
  shoot();
  assert.equal(g.player.damage, 1);
  assert.equal(g.lives, 5);
  shoot();
  assert.equal(g.player.damage, 2);
  assert.equal(g.lives, 5);
  shoot();
  assert.equal(g.lives, 4);
  assert.equal(g.player.damage, 0);
});

test('dos balas a la vez cuentan como un solo impacto', () => {
  const g = game();
  g.enemyBullets.push({ x: g.player.x, y: g.player.y, vx: 0, vy: 0 }, { x: g.player.x, y: g.player.y, vx: 0, vy: 0 });
  step(g, STEP);
  assert.equal(g.player.damage, 1);
});

test('enemigos mueren con 2–3 disparos y dan los puntos de su tipo', async () => {
  const { SCORE } = await import('../src/config.js');
  for (const [kind, pts] of Object.entries({ air: SCORE.air, ground: SCORE.ground, water: SCORE.water, building: SCORE.building })) {
    const g = game();
    g.nextBuilding = Infinity;
    const e = { kind, sprite: "x", x: 270, y: 200, size: 60, hp: 3, nextFire: Infinity, flash: 0 };
    g.enemies.push(e);
    let shots = 0;
    while (e.hp > 0 && shots < 10) {
      g.bullets.push({ x: 270, y: 210 });
      step(g, STEP);
      shots++;
    }
    assert.equal(shots, 3, `${kind}: 3 disparos`);
    assert.equal(g.score, pts, `${kind}: ${pts} puntos`);
    const crater = kind === 'ground' || kind === 'building';
    assert.equal(g.craters.length, crater ? 1 : 0, `${kind}: cráter=${crater}`);
  }
  assert.deepEqual([SCORE.air, SCORE.ground, SCORE.water, SCORE.building], [100, 50, 70, 30]);
});



// ---------- Campaña ----------
import { MISSIONS, BOSS, BOSS_AT, MISSION_DURATION, finalScore } from '../src/config.js';
import { computeFinalScore } from '../src/game/simulation.js';

const killBoss = (g) => {
  while (g.boss && g.boss.hp > 0) {
    g.bullets.push({ x: g.boss.x, y: g.boss.y + 5 });
    step(g, STEP);
  }
};

test('campaña: 6 misiones en orden, 3 minutos cada una, jefe a los 2:50', () => {
  assert.deepEqual(MISSIONS.map((m) => m.id), ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2']);
  assert.deepEqual(MISSIONS.map((m) => m.name), ['Tierra', 'Tierra', 'Mar', 'Mar', 'Espacio', 'Espacio']);
  assert.equal(MISSION_DURATION, 180);
  assert.equal(BOSS_AT, 170);
  for (const m of MISSIONS) assert.ok(m.boss, `${m.id} tiene jefe`);
});

test('a los 2:50 entra el jefe (con aviso para cambiar la música) y aguanta 20–25 ataques', () => {
  const g = createGame({ missions: MISSIONS, skipIntro: true });
  g.nextSpawn = Infinity;
  g.nextBuilding = Infinity;
  run(g, 169.9);
  assert.equal(g.boss, null);
  drainEvents(g);
  run(g, 0.2);
  assert.ok(g.boss, 'entró el jefe');
  assert.ok(drainEvents(g).includes('bossIncoming'));
  assert.ok(g.boss.hp >= BOSS.hpMin && g.boss.hp <= BOSS.hpMax);
  run(g, BOSS.enterTime + 0.5);
  const hp = g.boss.hp;
  let hits = 0;
  g.lives = 99;
  while (g.boss.hp > 0 && hits < 40) {
    g.bullets.push({ x: g.boss.x, y: g.boss.y + 5 });
    step(g, STEP);
    hits++;
  }
  assert.equal(hits, hp, 'un ataque por disparo');
  assert.equal(g.phase, 'clear');
});

test('matar al jefe pasa a la siguiente misión; el tiempo no corre en las transiciones', () => {
  const g = createGame({ missions: MISSIONS, skipIntro: true });
  g.lives = 99;
  g.mt = BOSS_AT;
  run(g, BOSS.enterTime + 0.5);
  killBoss(g);
  const tAfterBoss = g.t;
  run(g, 3.1); // misión cumplida → intro de la 1-2
  assert.equal(g.mission.id, '1-2');
  assert.equal(g.phase, 'intro');
  assert.equal(g.mt, 0);
  assert.equal(g.t, tAfterBoss, 'el reloj total no avanzó en la transición');
  run(g, 2.6);
  assert.equal(g.phase, 'play');
});

test('tras la 3-2 la campaña termina con victoria', () => {
  const g = createGame({ missions: MISSIONS.slice(-1), skipIntro: true });
  g.lives = 99;
  g.mt = BOSS_AT;
  run(g, BOSS.enterTime + 0.5);
  killBoss(g);
  run(g, 3.1);
  assert.equal(g.status, 'won');
  assert.equal(g.mission.id, '3-2');
});

test('score final = puntos por enemigos × tiempo total (s) × número de mundo', () => {
  assert.equal(finalScore({ killPoints: 1000, totalTime: 600.7, world: 3 }), 1000 * 600 * 3);
  const g = createGame({ missions: MISSIONS.slice(2), skipIntro: true }); // empieza en 2-1
  g.score = 500;
  g.t = 100;
  assert.equal(computeFinalScore(g), 500 * 100 * 2);
});

// ---------- Ítems ----------
import { ITEMS, BOMB } from '../src/config.js';
import { itemSchedule } from '../src/game/simulation.js';

const dropItem = (g, kind) => g.items.push({ kind, x: g.player.x, y: g.player.y - 5, born: g.clock });

test('cada misión programa 5 bombas, 4 dobles disparos y 2 vidas antes del jefe', () => {
  for (const m of MISSIONS) {
    const q = itemSchedule(m);
    assert.equal(q.filter((i) => i.kind === 'bombas').length, 5, m.id);
    assert.equal(q.filter((i) => i.kind === 'doble').length, 4, m.id);
    assert.equal(q.filter((i) => i.kind === 'vida').length, 2, m.id);
    assert.ok(q.every((i) => i.at > 0 && i.at < m.bossAt), m.id);
    assert.deepEqual(q.map((i) => i.at), [...q.map((i) => i.at)].sort((a, b) => a - b));
  }
});

test('vida extra: +1 vida (+200 pts) hasta un máximo de 9', () => {
  const g = game();
  dropItem(g, 'vida');
  run(g, STEP);
  assert.equal(g.lives, 6);
  assert.equal(g.itemPoints, ITEMS.points);
  for (let i = 0; i < 6; i++) {
    dropItem(g, 'vida');
    run(g, STEP);
  }
  assert.equal(g.lives, 9);
});

test('los ítems caen en la misión y se recogen al tocarlos (+200 cada uno, fuera de la fórmula)', () => {
  const g = game();
  g.itemQueue = [{ kind: 'bombas', at: 0.1 }];
  run(g, 0.2);
  assert.equal(g.items.length, 1);
  dropItem(g, 'doble');
  run(g, STEP);
  assert.equal(g.itemPoints, ITEMS.points);
  g.score = 100;
  g.t = 10;
  assert.equal(computeFinalScore(g), 100 * 10 * 1 + ITEMS.points);
});

test('bombas: empieza con 3, se gastan, sin bombas no sale ninguna y el ítem suma una (máx. 3)', () => {
  const g = game();
  assert.equal(g.bombsLeft, BOMB.start);
  for (let i = 0; i < 3; i++) {
    command(g, 'bomb');
    run(g, BOMB.cooldown + 0.1);
  }
  assert.equal(g.bombsLeft, 0);
  const before = g.bombs.length;
  command(g, 'bomb');
  assert.equal(g.bombs.length, before, 'sin bombas no se lanza');
  dropItem(g, 'bombas');
  run(g, STEP);
  assert.equal(g.bombsLeft, 1);
  for (let i = 0; i < 4; i++) {
    dropItem(g, 'bombas');
    run(g, STEP);
  }
  assert.equal(g.bombsLeft, BOMB.max);
});

test('disparo doble: 1.º por ambas alas, 2.º azul y más rápido, 3.º no cambia nada', () => {
  const g = game();
  command(g, 'fire');
  run(g, STEP);
  assert.equal(g.bullets[0].x, g.player.x, 'sin ítem dispara del centro');
  run(g, 3.5);
  dropItem(g, 'doble');
  run(g, STEP);
  g.bullets = [];
  command(g, 'fire');
  run(g, STEP);
  assert.equal(g.bullets.length, 2);
  assert.ok(g.bullets.every((b) => Math.abs(b.x - g.player.x) === ITEMS.wingOffset && !b.blue), 'por ambas alas');
  const normalSpeed = g.bullets[0].speed;
  dropItem(g, 'doble');
  run(g, 1.1);
  g.bullets = [];
  command(g, 'fire');
  run(g, STEP);
  assert.ok(g.bullets.length === 2 && g.bullets.every((b) => b.blue && b.speed > normalSpeed), 'azules y más rápidas');
  assert.equal(g.extraShots, 2, 'azul: +2 disparos por ráfaga');
  dropItem(g, 'doble');
  run(g, STEP);
  assert.equal(g.doubleLevel, 2);
  assert.equal(g.extraShots, 3, 'cada doble más: +1 disparo');
  assert.equal(g.itemPoints, 3 * ITEMS.points);
});

test('disparo doble: la ráfaga azul tiene 6 + extra disparos al mismo ritmo, con tope', () => {
  const g = game();
  g.lives = 99;
  // Disparos de una ráfaga completa (cuenta los eventos «shot», no las balas: el doble saca 2 por disparo)
  const shotsOf = () => {
    run(g, 3); // recarga completa
    g.events.length = 0;
    command(g, 'fire');
    run(g, 3); // sin más órdenes: la ráfaga termina
    return g.events.filter((e) => e === 'shot').length;
  };
  assert.equal(shotsOf(), 6);
  for (let i = 0; i < 2; i++) {
    dropItem(g, 'doble');
    run(g, STEP);
  }
  assert.equal(shotsOf(), 8, 'azul: 6 + 2');
  dropItem(g, 'doble');
  run(g, STEP);
  assert.equal(shotsOf(), 9, 'otro doble: +1');
  for (let i = 0; i < 10; i++) {
    dropItem(g, 'doble');
    run(g, STEP);
  }
  assert.equal(g.extraShots, ITEMS.maxExtraShots);
  assert.equal(shotsOf(), 6 + ITEMS.maxExtraShots, 'con tope');
});

test('la puntuación se toma al pasar misión/mundo, al ganar y al perder las 3 vidas', () => {
  const g = createGame({ missions: MISSIONS.slice(1, 3), skipIntro: true }); // 1-2 → 2-1
  g.lives = 99;
  g.score = 300;
  g.mt = BOSS_AT;
  run(g, BOSS.enterTime + 0.5);
  killBoss(g);
  assert.equal(g.checkpoint.reason, 'world');
  assert.equal(g.checkpoint.score, computeFinalScore(g));
  const l = game();
  l.lives = 1;
  l.player.damage = PLAYER.hitsPerLife - 1;
  l.enemyBullets.push({ x: l.player.x, y: l.player.y, vx: 0, vy: 0 });
  run(l, STEP);
  assert.equal(l.status, 'lost');
  assert.equal(l.checkpoint.reason, 'lost');
});
