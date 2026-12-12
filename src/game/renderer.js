// Dibuja el área jugable en Canvas 2D. Solo lee el estado de la simulación.

import { VIEW, PLAYER, ROLL_POSES } from '../config.js';
import { laneX } from './simulation.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let scale = 1;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    scale = canvas.width / VIEW.width;
  }

  function rollPose(vx) {
    const a = Math.abs(vx);
    const idx = a > 420 ? 2 : a > 90 ? 1 : 0;
    return ROLL_POSES[2 + Math.sign(vx) * idx];
  }

  // Versiones teñidas de rojo del avión según el daño (se calculan una vez por pose y nivel)
  const tintCache = new WeakMap();
  function tinted(img, alpha) {
    let byAlpha = tintCache.get(img);
    if (!byAlpha) tintCache.set(img, (byAlpha = new Map()));
    if (!byAlpha.has(alpha)) {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const t = c.getContext('2d');
      t.drawImage(img, 0, 0);
      t.globalCompositeOperation = 'source-atop'; // solo pinta donde hay avión
      t.fillStyle = `rgba(255, 25, 15, ${alpha})`;
      t.fillRect(0, 0, c.width, c.height);
      byAlpha.set(alpha, c);
    }
    return byAlpha.get(alpha);
  }

  function drawSprite(img, x, y, size) {
    if (!img) return;
    const ratio = img.width / img.height;
    const w = ratio >= 1 ? size : size * ratio;
    const h = ratio >= 1 ? size / ratio : size;
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  }

  function draw(g, images, { showLanes = false } = {}) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;

    // Fondo en baldosas con desplazamiento vertical
    const tile = images.tile;
    const ts = 270;
    const off = g.scroll % ts;
    for (let y = -ts + off; y < VIEW.playHeight; y += ts) {
      for (let x = 0; x < VIEW.width; x += ts) ctx.drawImage(tile, x, y, ts, ts);
    }
    // Cráteres de lo terrestre destruido (círculo café-negro irregular)
    for (const c of g.craters) drawCrater(c);
    // Decorados anclados al terreno (pasan con el scroll)
    for (const d of g.decor ?? []) drawSprite(images[d.sprite], d.x, d.y, d.size);

    if (showLanes) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.setLineDash([6, 10]);
      for (let l = -PLAYER.lanesPerSide; l <= PLAYER.lanesPerSide; l++) {
        ctx.beginPath();
        ctx.moveTo(laneX(l), 0);
        ctx.lineTo(laneX(l), VIEW.playHeight);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Objetivos en el suelo/agua (edificios, tanques, barcos) antes que los aviones
    for (const e of g.enemies) if (e.kind !== 'air') drawEnemy(e, images);

    // Disparos enemigos
    ctx.fillStyle = '#ff5a3c';
    for (const b of g.enemyBullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemigos aéreos (los sprites miran hacia arriba: se giran 180° para que vengan de frente)
    for (const e of g.enemies) if (e.kind === 'air') drawEnemy(e, images);

    // Disparos del jugador
    ctx.fillStyle = '#ffe680';
    for (const b of g.bullets) ctx.fillRect(b.x - 2.5, b.y - 12, 5, 18);

    // Bombas
    for (const b of g.bombs) {
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, 7, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(b.x - 2, b.y + 10, 4, 8);
    }

    // Jugador (parpadea mientras es invulnerable)
    const p = g.player;
    const blink = p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0;
    if (!blink && g.status !== 'lost') {
      if (p.boost) {
        ctx.fillStyle = 'rgba(120,200,255,0.35)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + PLAYER.size * 0.55, 10, 26, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Daño: 0 impactos = color original; 1 = algo rojo; 2 = muy rojo. Destello breve al recibir el disparo.
      const base = images[rollPose(p.vx)];
      const alpha = p.hurtFlash > 0 ? 0.75 : [0, 0.35, 0.6][p.damage] ?? 0.6;
      drawSprite(alpha > 0 ? tinted(base, alpha) : base, p.x, p.y, PLAYER.size);
    }

    // Explosiones
    for (const f of g.fx) {
      const k = f.t / f.dur;
      const r = (f.size / 2) * (0.4 + k * 0.8);
      const grd = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      grd.addColorStop(0, `rgba(255,255,220,${1 - k})`);
      grd.addColorStop(0.4, `rgba(255,170,40,${0.9 * (1 - k)})`);
      grd.addColorStop(1, 'rgba(200,40,0,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCrater(c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.seed * Math.PI * 2);
    ctx.scale(1, 0.82 + c.seed * 0.2); // ligeramente ovalado e irregular
    const grd = ctx.createRadialGradient(0, 0, c.r * 0.1, 0, 0, c.r);
    grd.addColorStop(0, 'rgba(18, 10, 5, 0.95)');
    grd.addColorStop(0.45, 'rgba(45, 26, 12, 0.85)');
    grd.addColorStop(0.75, 'rgba(92, 58, 28, 0.55)');
    grd.addColorStop(1, 'rgba(92, 58, 28, 0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawEnemy(e, images) {
    const img = images[e.sprite];
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.kind === 'air') ctx.rotate(Math.PI);
    if (e.flash > 0) ctx.filter = 'brightness(2.2)';
    drawSprite(img, 0, 0, e.size);
    ctx.restore();
  }

  return { resize, draw };
}
