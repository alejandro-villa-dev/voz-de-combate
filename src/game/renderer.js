// Dibuja el área jugable en Canvas 2D. Solo lee el estado de la simulación.

import { VIEW, PLAYER, ROLL_POSES, ITEMS } from '../config.js';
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

  function draw(g, images, { showLanes = true, playerScale = 1 } = {}) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;

    // Fondo del mundo: baldosas (tierra, agua) o campo de estrellas (espacio)
    const bg = g.mission.background;
    if (bg.type === 'stars' || !images[bg.tile]) drawStars(g.scroll);
    else drawTiles(images[bg.tile], g.scroll);
    // Cráteres de lo terrestre destruido (círculo café-negro irregular)
    for (const c of g.craters) drawCrater(c);
    // Decorados anclados al terreno (pasan con el scroll)
    for (const d of g.decor) if (d.layer !== 'sky') drawSprite(images[d.sprite], d.x, d.y, d.size);

    // Guías de carril: ayudan a ver dónde está el avión y cuánto se movió con cada orden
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
    if (g.boss && g.boss.kind !== 'air') drawBoss(g.boss, images);

    // Disparos enemigos
    ctx.fillStyle = '#ff5a3c';
    for (const b of g.enemyBullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemigos aéreos (los sprites miran hacia arriba: se giran 180° para que vengan de frente)
    for (const e of g.enemies) if (e.kind === 'air') drawEnemy(e, images);
    if (g.boss && g.boss.kind === 'air') drawBoss(g.boss, images);

    // Ítems: flotan con un leve vaivén y un halo que late
    for (const it of g.items) {
      const k = g.clock - it.born;
      const y = it.y + Math.sin(k * 4) * 4;
      ctx.fillStyle = it.kind === 'doble' ? 'rgba(80,220,255,0.28)' : it.kind === 'vida' ? 'rgba(80,255,130,0.3)' : 'rgba(255,170,40,0.28)';
      ctx.beginPath();
      ctx.arc(it.x, y, ITEMS.size * (0.62 + 0.08 * Math.sin(k * 6)), 0, Math.PI * 2);
      ctx.fill();
      drawSprite(images[`item-${it.kind}`], it.x, y, ITEMS.size);
    }

    // Disparos del jugador (amarillos; azules y más largos con el disparo doble mejorado)
    for (const b of g.bullets) {
      if (b.blue) {
        ctx.fillStyle = 'rgba(60,160,255,0.45)';
        ctx.fillRect(b.x - 4, b.y - 16, 8, 26);
        ctx.fillStyle = '#9fe0ff';
        ctx.fillRect(b.x - 2, b.y - 14, 4, 22);
      } else {
        ctx.fillStyle = '#ffe680';
        ctx.fillRect(b.x - 2.5, b.y - 12, 5, 18);
      }
    }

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
      drawSprite(alpha > 0 ? tinted(base, alpha) : base, p.x, p.y, PLAYER.size * playerScale);
    }

    // Nubes por encima de todo (mundo Mar), semitransparentes
    ctx.globalAlpha = 0.55;
    for (const d of g.decor) if (d.layer === 'sky') drawSprite(images[d.sprite], d.x, d.y, d.size);
    ctx.globalAlpha = 1;

    // Explosiones
    for (const f of g.fx) {
      if (f.t < 0) continue; // explosión encadenada que aún no empieza
      const k = f.t / f.dur;
      if (f.pickup) {
        // Ítem recogido: anillo que se expande y «+200»
        ctx.strokeStyle = f.pickup === 'doble' ? `rgba(120,230,255,${1 - k})` : f.pickup === 'vida' ? `rgba(90,255,140,${1 - k})` : `rgba(255,190,60,${1 - k})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 20 + k * 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = 'italic 900 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(255,230,120,${1 - k})`;
        ctx.fillText(`+${ITEMS.points}`, f.x, f.y - 40 - k * 30);
        continue;
      }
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

    if (g.boss && g.boss.hp > 0) drawBossBar(g.boss);
    drawBanner(g);
  }

  // Baldosas espejadas (una sí, una no): los bordes siempre coinciden y no se ven uniones.
  function drawTiles(img, scroll) {
    const ts = 270;
    const firstRow = Math.floor(scroll / ts);
    const off = scroll - firstRow * ts;
    for (let k = 0; k * ts - ts + off < VIEW.playHeight; k++) {
      const y = Math.floor(k * ts - ts + off);
      const row = k - firstRow; // índice estable de la fila mientras se desplaza
      for (let i = 0; i * ts < VIEW.width; i++) {
        const fx = i % 2 === 1;
        const fy = Math.abs(row) % 2 === 1;
        ctx.save();
        ctx.translate(i * ts + (fx ? ts : 0), y + (fy ? ts : 0));
        ctx.scale(fx ? -1 : 1, fy ? -1 : 1);
        ctx.drawImage(img, 0, 0, ts + 1, ts + 1); // +1 px de solape evita rendijas
        ctx.restore();
      }
    }
  }

  // Campo de estrellas con paralaje (sin imágenes: cero bytes de descarga)
  const stars = Array.from({ length: 140 }, () => ({
    x: Math.random() * VIEW.width,
    y: Math.random() * VIEW.playHeight,
    z: 0.2 + Math.random() * 0.8,
  }));
  function drawStars(scroll) {
    const grd = ctx.createLinearGradient(0, 0, 0, VIEW.playHeight);
    grd.addColorStop(0, '#07051a');
    grd.addColorStop(0.5, '#120a2e');
    grd.addColorStop(1, '#05030f');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, VIEW.width, VIEW.playHeight);
    for (const s of stars) {
      const y = (s.y + scroll * s.z * 1.5) % VIEW.playHeight;
      ctx.fillStyle = `rgba(255,255,255,${0.35 + s.z * 0.6})`;
      const r = s.z * 1.8;
      ctx.fillRect(s.x, y, r, r);
    }
  }

  function drawBoss(b, images) {
    ctx.save();
    ctx.translate(b.x, b.y);
    if (b.flash > 0) ctx.filter = 'brightness(2)';
    if (b.hp <= 0) ctx.globalAlpha = 0; // destruido: solo quedan las explosiones
    drawSprite(images[b.sprite], 0, 0, b.size);
    ctx.restore();
  }

  function drawBossBar(b) {
    // Debajo del indicador de misión y del botón de pausa
    const w = VIEW.width - 120;
    const x = 60;
    const y = 84;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - 4, y - 4, w + 8, 18);
    ctx.fillStyle = '#3a0d0d';
    ctx.fillRect(x, y, w, 10);
    ctx.fillStyle = b.flash > 0 ? '#fff' : '#ff3b2f';
    ctx.fillRect(x, y, (w * b.hp) / b.maxHp, 10);
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(b.name.toUpperCase(), VIEW.width / 2, y - 8);
  }

  // Carteles: inicio de misión, alerta de jefe y misión cumplida
  function drawBanner(g) {
    let title = '';
    let sub = '';
    if (g.phase === 'intro') {
      title = `MISIÓN ${g.mission.id}`;
      sub = `Mundo ${g.mission.world}: ${g.mission.name}`;
    } else if (g.phase === 'boss' && g.boss && g.clock - g.boss.born < 2.5) {
      if (Math.floor((g.clock - g.boss.born) * 4) % 2 === 1) return; // parpadeo
      title = '¡ALERTA!';
      sub = 'Se acerca el jefe';
    } else if (g.phase === 'clear') {
      title = '¡MISIÓN CUMPLIDA!';
      const last = g.missionIndex >= g.missions.length - 1;
      sub = last ? 'Campaña completada' : `Siguiente: misión ${g.missions[g.missionIndex + 1].id}`;
      if (g.checkpoint) sub = `Puntuación ${g.checkpoint.score.toLocaleString('es-MX')} · ${sub}`;
    } else return;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, VIEW.playHeight * 0.36, VIEW.width, 120);
    ctx.font = 'italic 900 48px system-ui, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#2a0d05';
    ctx.strokeText(title, VIEW.width / 2, VIEW.playHeight * 0.36 + 60);
    ctx.fillStyle = title === '¡ALERTA!' ? '#ff5a3c' : '#ffd34d';
    ctx.fillText(title, VIEW.width / 2, VIEW.playHeight * 0.36 + 60);
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = '#f5f1e3';
    ctx.fillText(sub, VIEW.width / 2, VIEW.playHeight * 0.36 + 96);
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
