import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, command, laneX, drainEvents, STEP } from '../src/game/simulation.js';
import { PLAYER } from '../src/config.js';

// Tramo sin enemigos para aislar las mecánicas
const stage = { id: 't', duration: 999 };
function game() {
  const g = createGame({ difficulty: 'normal', stage });
  g.nextSpawn = Infinity;
  g.nextBuilding = Infinity;
  return g;
}
const run = (g, secs) => {
  for (let i = 0; i < Math.round(secs / STEP); i++) step(g, STEP);
};

test('empieza con 3 vidas, score 0, tiempo 0 y carril 0', () => {
  const g = game();
  assert.equal(g.lives, 3);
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
  assert.equal(g.lives, 3);
  shoot();
  assert.equal(g.player.damage, 2);
  assert.equal(g.lives, 3);
  shoot();
  assert.equal(g.lives, 2);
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

test('cada misión dura 3 minutos', async () => {
  const { MISSION_DURATION, TEST_STAGE } = await import('../src/config.js');
  assert.equal(MISSION_DURATION, 180);
  assert.equal(TEST_STAGE.duration, 180);
});
