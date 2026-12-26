import { ELEMENT_COLORS } from '../config.js';
import { LINE_HALF_WIDTH } from './druid-abilities.js';

function drawLeaf(ctx, x, y, len, wid, angle, fill, stroke = '#14532d') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.48, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.48, wid, 0, 0);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(len * 0.12, 0);
  ctx.lineTo(len * 0.82, 0);
  ctx.strokeStyle = 'rgba(20, 83, 45, 0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

function drawDruidSpiritBody(ctx, boss, cooldownRatio, now) {
  const r = boss.radius;
  const bx = Math.round(boss.x);
  const by = Math.round(boss.y);
  const hit = boss.hitUntil > now;
  const sway = Math.sin(now / 260) * 3.5;

  ctx.beginPath();
  ctx.arc(bx, by, r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cooldownRatio);
  ctx.strokeStyle = cooldownRatio >= 1 ? '#d9ed92' : 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(boss.facingAngle + Math.PI / 2);

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    ctx.beginPath();
    ctx.moveTo(r * 0.72, 4);
    ctx.quadraticCurveTo(r * 1.18, -8, r * 1.22, -28);
    ctx.lineTo(r * 1.12, -36);
    ctx.lineTo(r * 1.05, -30);
    ctx.lineTo(r * 0.96, -34);
    ctx.quadraticCurveTo(r * 0.94, -15, r * 0.65, -8);
    ctx.closePath();
    ctx.fillStyle = hit ? '#86efac' : '#7c4a2d';
    ctx.fill();
    ctx.strokeStyle = '#3b1f0e';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    drawLeaf(ctx, r * 0.92, -12, 14, 4.5, -0.65, '#4ade80');
    drawLeaf(ctx, r * 1.05, -16, 13, 4.2, -1.05, '#22c55e');
    drawLeaf(ctx, r * 1.12, -8, 12, 3.8, -0.25, '#84cc16');

    const pauldronRows = [
      { y: -10, color: '#22c55e' },
      { y: -2, color: '#65a30d' },
      { y: 6, color: '#ca8a04' }
    ];
    for (const row of pauldronRows) {
      for (let k = 0; k !== 3; k++) {
        drawLeaf(ctx, r * (0.68 + k * 0.14), row.y - k * 2, 16, 5.8, 0.95 + k * 0.15, hit ? '#bbf7d0' : row.color);
      }
    }
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, 4);
  ctx.quadraticCurveTo(-r * 1.02, r * 0.85, -r * 0.88 + sway, r * 1.48);
  ctx.quadraticCurveTo(-r * 0.45, r * 1.32 + sway * 0.5, 0 + sway * 0.6, r * 1.56);
  ctx.quadraticCurveTo(r * 0.45, r * 1.32 + sway * 0.5, r * 0.88 + sway, r * 1.48);
  ctx.quadraticCurveTo(r * 1.02, r * 0.85, r * 0.78, 4);
  ctx.closePath();

  const cloakGrad = ctx.createLinearGradient(0, 4, 0, r * 1.56);
  cloakGrad.addColorStop(0, '#065f46');
  cloakGrad.addColorStop(0.55, '#15803d');
  cloakGrad.addColorStop(1, '#166534');
  ctx.fillStyle = hit ? '#4ade80' : cloakGrad;
  ctx.fill();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-r * 0.74, 8);
  ctx.quadraticCurveTo(-r * 0.35, r * 0.62, 0, r * 0.48);
  ctx.quadraticCurveTo(r * 0.35, r * 0.62, r * 0.74, 8);
  ctx.quadraticCurveTo(r * 0.52, r * 0.88, 0, r * 0.82);
  ctx.quadraticCurveTo(-r * 0.52, r * 0.88, -r * 0.74, 8);
  ctx.closePath();
  ctx.fillStyle = '#047857';
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawLeaf(ctx, 0 + sway * 0.5, r * 1.44, 13, 4.5, -Math.PI / 2, '#facc15', '#854d0e');
  drawLeaf(ctx, -6 + sway * 0.5, r * 1.44, 11, 3.8, -Math.PI * 0.72, '#fde047', '#854d0e');
  drawLeaf(ctx, 6 + sway * 0.5, r * 1.44, 11, 3.8, -Math.PI * 0.28, '#fde047', '#854d0e');

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    ctx.beginPath();
    ctx.moveTo(r * 0.42, -r * 0.34);
    ctx.bezierCurveTo(r * 0.82, -r * 0.48, r * 1.18, -r * 0.08, r * 1.56, -r * 0.14);
    ctx.quadraticCurveTo(r * 1.66, -r * 0.24, r * 1.60, -r * 0.38);
    ctx.quadraticCurveTo(r * 1.52, -r * 0.26, r * 1.44, -r * 0.24);
    ctx.bezierCurveTo(r * 1.12, -r * 0.22, r * 0.78, -r * 0.62, r * 0.34, -r * 0.18);
    ctx.closePath();
    ctx.fillStyle = '#78350f';
    ctx.fill();
    ctx.strokeStyle = '#3b1f0e';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(r * 0.44, -r * 0.28);
    ctx.bezierCurveTo(r * 0.80, -r * 0.50, r * 1.15, -r * 0.15, r * 1.54, -r * 0.22);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.arc(r * 0.46, -r * 0.28, 4.8, 0, Math.PI * 2);
    ctx.fill();
    drawLeaf(ctx, r * 0.56, -r * 0.36, 12, 3.8, -0.45, '#4ade80');

    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, -2, r * 0.86, 0, Math.PI * 2);
  ctx.fillStyle = hit ? '#86efac' : '#166534';
  ctx.fill();
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const leafPalette = ['#15803d', '#16a34a', '#22c55e', '#4ade80', '#65a30d', '#84cc16'];
  const rows = [
    { y: -r * 0.28, count: 6, span: r * 0.56, len: 18, wid: 7.5 },
    { y: -r * 0.08, count: 7, span: r * 0.68, len: 20, wid: 8.0 },
    { y: r * 0.14, count: 8, span: r * 0.72, len: 20, wid: 8.0 },
    { y: r * 0.34, count: 7, span: r * 0.62, len: 19, wid: 7.5 },
    { y: r * 0.52, count: 5, span: r * 0.42, len: 17, wid: 7.0 }
  ];
  rows.forEach((row, ri) => {
    for (let i = 0; i !== row.count; i++) {
      const t = row.count === 1 ? 0 : (i / (row.count - 1)) * 2 - 1;
      const lx = t * row.span;
      const ly = row.y + Math.abs(t) * 5;
      const leafAngle = Math.PI / 2 - t * 0.42;
      const fill = hit ? '#bbf7d0' : leafPalette[(i + ri * 2) % leafPalette.length];
      drawLeaf(ctx, lx, ly, row.len, row.wid, leafAngle, fill);
    }
  });

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-2.5, -r * 0.48);
  ctx.lineTo(-4.5, -r * 0.70);
  ctx.quadraticCurveTo(0, -r * 0.76, 4.5, -r * 0.70);
  ctx.lineTo(2.5, -r * 0.48);
  ctx.closePath();
  ctx.fillStyle = hit ? '#bbf7d0' : '#15803d';
  ctx.fill();
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -r * 0.52);
  ctx.lineTo(0, -r * 0.70);
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 12, -r * 0.58);
    ctx.scale(side, 1);

    ctx.beginPath();
    ctx.moveTo(-7.5, 4.2);
    ctx.quadraticCurveTo(0, 8.8, 9.0, 6.2);
    ctx.quadraticCurveTo(0, 6.2, -7.5, 2.6);
    ctx.closePath();
    ctx.fillStyle = '#052e16';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-7.5, -0.4);
    ctx.quadraticCurveTo(0, 5.6, 7.5, 0.2);
    ctx.quadraticCurveTo(0, -5.2, -7.5, -0.4);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.arc(0, 0.5, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0.6, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = '#451a03';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-1.2, 1.8, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(-7.5, -0.4);
    ctx.quadraticCurveTo(0, 5.6, 7.5, 0.2);
    ctx.quadraticCurveTo(0, -5.2, -7.5, -0.4);
    ctx.closePath();
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i !== 10; i++) {
    const a = (Math.PI * 2 * i) / 10 + now / 1800;
    const dist = r * (0.98 + (i % 3) * 0.24) + Math.sin(now / 320 + i) * 4;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist - 4, i % 2 === 0 ? 2.2 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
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
  for (let s = 0; s !== spikes; s++) {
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
  ctx.fillText('BREAK NET (' + cg.hp + '/' + cg.maxHp + ') • ' + rem.toFixed(1) + 's', cg.x, cg.y - r - 23);
  ctx.restore();
}
export function drawDruidBoss(ctx, boss, now) {
  if (boss.shockwave) {
    const t = Math.min(1, (now - boss.shockwave.startTime) / boss.shockwave.chargeMs);
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.shockwave.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 197, 94, ' + (0.1 + t * 0.2) + ')';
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
      ctx.fillStyle = 'rgba(34, 197, 94, ' + (0.12 + p * 0.22) + ')';
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const pulse = 0.75 + Math.sin(now / 50) * 0.25;
      ctx.fillStyle = 'rgba(22, 163, 74, ' + (0.38 * pulse) + ')';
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
    ctx.strokeStyle = ln.fired ? '#ef4444' : 'rgba(250, 204, 21, ' + (0.25 + ratio * 0.6) + ')';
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
      ctx.fillText(String(w.hp), w.x, w.y);
    }
    ctx.fillStyle = '#fca5a5';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRISON BLAST IN ' + rem.toFixed(1) + 's', boss.x, boss.y - boss.radius - 46);
    ctx.restore();
  }
  if (boss.pendingThornCast) {
    const t = Math.min(1, (now - boss.pendingThornCast.startTime) / 300);
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.radius + 10 + t * 16, 0, Math.PI * 2);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 5]);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.restore();
  }

  const cdRatio = Math.min(1, (now - boss.lastLineTime) / (boss.upgrades.lineCooldownMs || 10000));
  drawDruidSpiritBody(ctx, boss, cdRatio, now);

  const hpBarW = 116;
  const hpBarH = 14;
  const barX = boss.x - hpBarW / 2;
  const barY = boss.y - boss.radius - 32;
  const hpRatio = Math.max(0, boss.hp / boss.maxHp);

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(barX, barY, hpBarW, hpBarH);
  ctx.fillStyle = hpRatio <= 0.3 ? '#ef4444' : '#22c55e';
  ctx.fillRect(barX, barY, hpBarW * hpRatio, hpBarH);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(barX, barY, hpBarW, hpBarH);

  const hpText = Math.ceil(boss.hp) + ' / ' + boss.maxHp + ' HP';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.lineWidth = 3;
  ctx.strokeText(hpText, boss.x, barY + hpBarH / 2 + 0.5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(hpText, boss.x, barY + hpBarH / 2 + 0.5);

  ctx.textBaseline = 'alphabetic';
  if (boss.pendingThornCast) {
    ctx.fillStyle = '#4ade80';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText('CASTING THORN', boss.x, boss.y + boss.radius + 26);
  } else if (boss.cage && boss.cage.hp > 0) {
    ctx.fillStyle = '#a3e635';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText('CHANNELING CAGE', boss.x, boss.y + boss.radius + 26);
  } else if (boss.immuneUntil > now) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('IMMUNE (2x FIRE)', boss.x, boss.y + boss.radius + 26);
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

  if (boss.cage && boss.cage.hp > 0) drawBrambleCageNet(ctx, boss, boss.cage, now);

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
