import { ELEMENT_COLORS } from '../config.js';
import { LINE_HALF_WIDTH } from './druid-abilities.js';

function drawDruidCape(ctx, boss, now) {
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(boss.facingAngle);

  const r = boss.radius;
  const sway = Math.sin(now / 260) * 5;

  // Outer emerald cloak
  ctx.beginPath();
  ctx.moveTo(-4, -r + 4);
  ctx.quadraticCurveTo(-r * 0.95, -r * 1.15, -r * 1.48, -r * 0.72 + sway);
  ctx.quadraticCurveTo(-r * 1.62, sway * 0.6, -r * 1.48, r * 0.72 + sway);
  ctx.quadraticCurveTo(-r * 0.95, r * 1.15, -4, r - 4);
  ctx.closePath();

  const grad = ctx.createLinearGradient(-4, 0, -r * 1.55, 0);
  grad.addColorStop(0, '#064e3b');
  grad.addColorStop(0.6, '#047857');
  grad.addColorStop(1, '#10b981');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner cape fold lines
  ctx.strokeStyle = 'rgba(6, 78, 59, 0.65)';
  ctx.lineWidth = 2;
  for (const offset of [-0.28, 0.28]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, r * offset);
    ctx.quadraticCurveTo(-r * 1.05, r * offset * 1.4 + sway * 0.5, -r * 1.42, r * offset * 1.8 + sway);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDruidHorns(ctx, boss) {
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(boss.facingAngle);

  const r = boss.radius;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);

    // Tapered main sweeping horn silhouette
    ctx.beginPath();
    ctx.moveTo(-4, r - 10);
    ctx.bezierCurveTo(10, r + 14, -4, r + 32, -26, r + 26);
    ctx.bezierCurveTo(-12, r + 22, -2, r + 10, 8, r - 6);
    ctx.closePath();

    const hornGrad = ctx.createLinearGradient(2, r - 8, -24, r + 26);
    hornGrad.addColorStop(0, '#78350f');
    hornGrad.addColorStop(0.55, '#d97706');
    hornGrad.addColorStop(1, '#fef08a');
    ctx.fillStyle = hornGrad;
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Forward tapered antler tine
    ctx.beginPath();
    ctx.moveTo(2, r + 4);
    ctx.quadraticCurveTo(16, r + 10, 22, r + 21);
    ctx.quadraticCurveTo(11, r + 15, -1, r + 11);
    ctx.closePath();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Glowing nature rune leaf at the horn base
    ctx.beginPath();
    ctx.ellipse(3, r - 2, 5, 2.6, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#4ade80';
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

function drawDruidTwoEyeBody(ctx, boss, cooldownRatio) {
  // Cooldown ring
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cooldownRatio);
  ctx.strokeStyle = cooldownRatio >= 1 ? '#d9ed92' : '#adb5bd';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Main body
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius, 0, Math.PI * 2);
  ctx.fillStyle = boss.color;
  ctx.fill();
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Two symmetric glowing eyes
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(boss.facingAngle);
  const eyeX = boss.radius - 17;
  for (const eyeY of [-13, 13]) {
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, 8, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(eyeX + 3, eyeY, 3.8, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#eab308';
    ctx.fill();
  }
  ctx.restore();
}
function drawBrambleCageNet(ctx, boss, cg, now) {
  const rem = Math.max(0, (cg.durationMs - (now - cg.startTime)) / 1000);
  const r = cg.radius || 36;
  const hitFlash = cg.hitUntil > now;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(boss.x, boss.y);
  ctx.lineTo(cg.x, cg.y);
  ctx.strokeStyle = 'rgba(132, 204, 22, 0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(cg.x, cg.y, r, 0, Math.PI * 2);
  ctx.fillStyle = hitFlash ? 'rgba(254, 240, 138, 0.35)' : 'rgba(22, 101, 52, 0.32)';
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cg.x, cg.y, r, 0, Math.PI * 2);
  ctx.clip();

  const strands = 5;
  for (let i = -strands; i <= strands; i++) {
    const off = (i / strands) * r * 0.92;
    const wave = Math.sin(now / 180 + i) * 3;
    ctx.beginPath();
    ctx.moveTo(cg.x - r + off, cg.y - r);
    ctx.quadraticCurveTo(cg.x + off + wave, cg.y, cg.x + r + off, cg.y + r);
    ctx.strokeStyle = hitFlash ? '#fef08a' : '#854d0e';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = hitFlash ? '#ffffff' : '#a3e635';
    ctx.lineWidth = 1.6;
    ctx.stroke();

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
    ctx.fillText(`PRISON BLAST IN ${rem.toFixed(1)}s`, boss.x, boss.y - boss.radius - 42);
    ctx.restore();
  }

  drawDruidCape(ctx, boss, now);
  drawDruidHorns(ctx, boss);
  const drawTarget = boss.hitUntil > now ? { ...boss, color: '#86efac' } : boss;
  drawDruidTwoEyeBody(ctx, drawTarget, Math.min(1, (now - boss.lastLineTime) / (boss.upgrades.lineCooldownMs || 10000)));

  // Aligned HP bar + centered HP label
  const hpBarW = 116;
  const hpBarH = 14;
  const barX = boss.x - hpBarW / 2;
  const barY = boss.y - boss.radius - 28;
  const hpRatio = Math.max(0, boss.hp / boss.maxHp);

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(barX, barY, hpBarW, hpBarH);
  ctx.fillStyle = hpRatio <= 0.3 ? '#ef4444' : '#22c55e';
  ctx.fillRect(barX, barY, hpBarW * hpRatio, hpBarH);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(barX, barY, hpBarW, hpBarH);

  const hpText = `${Math.ceil(boss.hp)} / ${boss.maxHp} HP`;
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.lineWidth = 3;
  ctx.strokeText(hpText, boss.x, barY + hpBarH / 2 + 0.5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(hpText, boss.x, barY + hpBarH / 2 + 0.5);

  ctx.textBaseline = 'alphabetic';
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
