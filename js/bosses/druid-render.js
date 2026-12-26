import { ELEMENT_COLORS } from '../config.js';
import { drawBossBody } from './base-boss.js';
import { LINE_HALF_WIDTH } from './druid-abilities.js';

function drawDruidHorns(ctx, boss) {
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(boss.facingAngle);

  const r = boss.radius;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    ctx.beginPath();
    ctx.moveTo(4, r - 8);
    ctx.bezierCurveTo(10, r + 14, -8, r + 26, -24, r + 22);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(4, r + 6);
    ctx.quadraticCurveTo(18, r + 12, 22, r + 20);
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-24, r + 22, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fef08a';
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

function drawBrambleCageNet(ctx, boss, cg, now) {
  const rem = Math.max(0, (cg.durationMs - (now - cg.startTime)) / 1000);
  const r = cg.radius || 36;
  const hitFlash = cg.hitUntil > now;

  ctx.save();

  // Channeling root tether from Druid to Cage
  ctx.beginPath();
  ctx.moveTo(boss.x, boss.y);
  ctx.lineTo(cg.x, cg.y);
  ctx.strokeStyle = 'rgba(132, 204, 22, 0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Translucent root dome fill
  ctx.beginPath();
  ctx.arc(cg.x, cg.y, r, 0, Math.PI * 2);
  ctx.fillStyle = hitFlash ? 'rgba(254, 240, 138, 0.35)' : 'rgba(22, 101, 52, 0.32)';
  ctx.fill();

  // Clipped woven root-like net inside the cage circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cg.x, cg.y, r, 0, Math.PI * 2);
  ctx.clip();

  const strands = 5;
  for (let i = -strands; i <= strands; i++) {
    const off = (i / strands) * r * 0.92;
    const wave = Math.sin(now / 180 + i) * 3;

    // Diagonal root strand A
    ctx.beginPath();
    ctx.moveTo(cg.x - r + off, cg.y - r);
    ctx.quadraticCurveTo(cg.x + off + wave, cg.y, cg.x + r + off, cg.y + r);
    ctx.strokeStyle = hitFlash ? '#fef08a' : '#854d0e';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = hitFlash ? '#ffffff' : '#a3e635';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Cross-woven root strand B
    ctx.beginPath();
    ctx.moveTo(cg.x + r + off, cg.y - r);
    ctx.quadraticCurveTo(cg.x + off - wave, cg.y, cg.x - r + off, cg.y + r);
    ctx.strokeStyle = hitFlash ? '#fef08a' : '#713f12';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = hitFlash ? '#ffffff' : '#84cc16';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();

  // Outer thorny root ring & barbs
  ctx.beginPath();
  ctx.arc(cg.x, cg.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = hitFlash ? '#ffffff' : '#65a30d';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  const spikes = 10;
  for (let s = 0; s < spikes; s++) {
    const a = (Math.PI * 2 * s) / spikes + now / 1200;
    ctx.beginPath();
    ctx.moveTo(cg.x + Math.cos(a - 0.14) * r, cg.y + Math.sin(a - 0.14) * r);
    ctx.lineTo(cg.x + Math.cos(a) * (r + 8), cg.y + Math.sin(a) * (r + 8));
    ctx.lineTo(cg.x + Math.cos(a + 0.14) * r, cg.y + Math.sin(a + 0.14) * r);
    ctx.fillStyle = hitFlash ? '#fef08a' : '#a3e635';
    ctx.fill();
  }

  // Destructible HP bar & label
  const barW = 68;
  const hpRatio = Math.max(0, cg.hp / cg.maxHp);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cg.x - barW / 2, cg.y - r - 18, barW, 7);
  ctx.fillStyle = '#a3e635';
  ctx.fillRect(cg.x - barW / 2, cg.y - r - 18, barW * hpRatio, 7);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1;
  ctx.strokeRect(cg.x - barW / 2, cg.y - r - 18, barW, 7);

  ctx.fillStyle = '#fef08a';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`BREAK NET (${cg.hp}/${cg.maxHp}) • ${rem.toFixed(1)}s`, cg.x, cg.y - r - 23);

  ctx.restore();
}
export function drawDruidBoss(ctx, boss, now) {
  if (boss.shockwave) {
    const t = Math.min(1, (now - boss.shockwave.startTime) / boss.shockwave.chargeMs);
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.shockwave.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(34, 197, 94, ${0.1 + t * 0.2})`;
    ctx.fill();
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.shockwave.radius * t, 0, Math.PI * 2);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  for (const r of boss.roots) {
    const elapsed = now - r.startTime;
    const isActive = elapsed >= r.delayMs;
    ctx.save();
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    if (!isActive) {
      const p = Math.min(1, elapsed / r.delayMs);
      ctx.fillStyle = `rgba(34, 197, 94, ${0.12 + p * 0.22})`;
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const pulse = 0.75 + Math.sin(now / 50) * 0.25;
      ctx.fillStyle = `rgba(22, 163, 74, ${0.38 * pulse})`;
      ctx.fill();
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const ln of boss.lines) {
    const ratio = Math.min(1, (now - ln.startTime) / ln.delayMs);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ln.x1, ln.y1);
    ctx.lineTo(ln.x2, ln.y2);
    ctx.strokeStyle = ln.fired ? '#ef4444' : `rgba(250, 204, 21, ${0.25 + ratio * 0.6})`;
    ctx.lineWidth = ln.fired ? LINE_HALF_WIDTH * 2 : LINE_HALF_WIDTH * 2 * (0.35 + 0.65 * ratio);
    ctx.stroke();
    ctx.restore();
  }

  if (boss.prison) {
    const pr = boss.prison;
    const rem = Math.max(0, (pr.durationMs - (now - pr.startTime)) / 1000);
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, pr.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
    ctx.fill();
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const w of pr.walls) {
      if (w.hp <= 0) continue;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.fillStyle = w.hitUntil > now ? '#f8fafc' : (w.isWeak ? '#eab308' : '#475569');
      ctx.fill();
      ctx.strokeStyle = w.isWeak ? '#fef08a' : '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${w.hp}`, w.x, w.y);
    }
    ctx.fillStyle = '#fca5a5';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`PRISON BLAST IN ${rem.toFixed(1)}s`, boss.x, boss.y - boss.radius - 34);
    ctx.restore();
  }

  drawDruidHorns(ctx, boss);
  const drawTarget = boss.hitUntil > now ? { ...boss, color: '#86efac' } : boss;
  drawBossBody(ctx, drawTarget, '#fef08a', Math.min(1, (now - boss.lastLineTime) / (boss.upgrades.lineCooldownMs || 10000)));

  const hpBarW = 110;
  const hpRatio = Math.max(0, boss.hp / boss.maxHp);
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(boss.x - hpBarW / 2, boss.y - boss.radius - 24, hpBarW, 10);
  ctx.fillStyle = hpRatio <= 0.3 ? '#ef4444' : '#22c55e';
  ctx.fillRect(boss.x - hpBarW / 2, boss.y - boss.radius - 24, hpBarW * hpRatio, 10);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(boss.x - hpBarW / 2, boss.y - boss.radius - 24, hpBarW, 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.ceil(boss.hp)} / ${boss.maxHp} HP`, boss.x, boss.y - boss.radius - 28);

  if (boss.cage && boss.cage.hp > 0) {
    ctx.fillStyle = '#a3e635';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText('CHANNELING CAGE', boss.x, boss.y + boss.radius + 16);
  } else if (boss.immuneUntil > now) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('IMMUNE (2x FIRE)', boss.x, boss.y + boss.radius + 18);
  }

  boss.seeds.forEach((_, idx) => {
    const a = now / 220 + idx * 2;
    ctx.beginPath();
    ctx.arc(boss.x + Math.cos(a) * (boss.radius + 14), boss.y + Math.sin(a) * (boss.radius + 14), 8, 0, Math.PI * 2);
    ctx.fillStyle = '#4ade80';
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  ctx.restore();

  if (boss.cage && boss.cage.hp > 0) {
    drawBrambleCageNet(ctx, boss, boss.cage, now);
  }

  for (const bp of boss.bossProjectiles) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, bp.radius, 0, Math.PI * 2);
    ctx.fillStyle = ELEMENT_COLORS[bp.element] || '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}
