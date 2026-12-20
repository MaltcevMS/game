import { PLAYER_HIT_RADIUS, MOVE_SPEED, ELEMENT_COLORS } from '../config.js';
import { getClippedBeamLength, findClosestPlayer } from './base-boss.js';

const PILLAR_COUNT = 6;
const PILLAR_RADIUS = 34;
const PILLAR_RING_DIST = 260;

export function createRadialStrikeBoss(x, y, arenaRadius) {
  const now = performance.now();
  return {
    x,
    y,
    homeX: x,
    homeY: y,
    radius: 45,
    color: '#e63946',
    facingAngle: Math.PI,
    moveSpeed: 155,
    meleeCooldown: 900,
    lastMeleeTime: now - 900,
    slashAngle: 0,
    slashDuration: 260,

    // Reactive Elemental Shield (1s cooldown)
    shieldElement: null,
    shieldUntil: 0,
    shieldCooldown: 1000,
    lastShieldTime: now - 1000,
    shieldDetectRange: 130,

    // Fire Spin Aura Ability (10s cooldown, 1s charge, 5s duration)
    spinCooldown: 10000,
    lastSpinTime: now - 5000,
    spinChargeDuration: 1000,
    spinDuration: 5000,
    spinMoveSpeed: MOVE_SPEED * 0.8, // 20% slower than players
    spinAuraRadius: 110,
    spinTickMs: 400,
    spinTickDamage: 4,
    spinTargetId: null,
    lastSpinTickTime: 0,

    // Radial Strike Super (20s cooldown)
    superCooldown: 20000,
    lastSuperTime: now,
    dashSpeed: 750,
    chargeDuration: 3000,
    yellowPillarPersist: 1000,
    blastRadius: arenaRadius,
    superDamage: 20,
    phase: 'chase', // 'chase' | 'spinCharge' | 'spinActive' | 'dash' | 'charge' | 'aftermath'
    phaseStartTime: now,
    pillars: []
  };
}

export function resetRadialStrikeBoss(boss, x, y, arenaRadius, now = performance.now()) {
  boss.x = x;
  boss.y = y;
  boss.homeX = x;
  boss.homeY = y;
  boss.blastRadius = arenaRadius;
  boss.shieldElement = null;
  boss.shieldUntil = 0;
  boss.lastShieldTime = now - boss.shieldCooldown;
  boss.lastSpinTime = now - 5000;
  boss.spinTargetId = null;
  boss.lastSuperTime = now;
  boss.phase = 'chase';
  boss.phaseStartTime = now;
  boss.pillars = [];
}

function spawnPillars(boss) {
  const yellowIndices = new Set();
  while (yellowIndices.size < 2) {
    yellowIndices.add(Math.floor(Math.random() * PILLAR_COUNT));
  }
  const baseAngle = Math.random() * Math.PI * 2;
  boss.pillars = Array.from({ length: PILLAR_COUNT }, (_, i) => {
    const angle = baseAngle + (Math.PI * 2 * i) / PILLAR_COUNT;
    return {
      x: boss.homeX + Math.cos(angle) * PILLAR_RING_DIST,
      y: boss.homeY + Math.sin(angle) * PILLAR_RING_DIST,
      radius: PILLAR_RADIUS,
      isYellow: yellowIndices.has(i)
    };
  });
}

function isPlayerBehindYellowPillar(boss, player) {
  const dx = player.x - boss.x;
  const dy = player.y - boss.y;
  const distToPlayer = Math.hypot(dx, dy);
  if (distToPlayer <= 0) return false;
  const angle = Math.atan2(dy, dx);
  const yellowPillars = boss.pillars.filter((p) => p.isYellow);
  const clippedDist = getClippedBeamLength(boss.x, boss.y, angle, distToPlayer, yellowPillars);
  return clippedDist < distToPlayer - PLAYER_HIT_RADIUS * 0.5;
}

function updateReactiveShield(boss, projectiles, now) {
  if (boss.shieldUntil <= now) boss.shieldElement = null;
  if (now - boss.lastShieldTime < boss.shieldCooldown) return;

  for (const proj of projectiles.values()) {
    const dx = boss.x - proj.x;
    const dy = boss.y - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist > boss.radius + proj.radius + boss.shieldDetectRange) continue;

    const dot = dx * proj.vx + dy * proj.vy;
    if (dot > 0) {
      boss.shieldElement = proj.element;
      boss.shieldUntil = now + 750;
      boss.lastShieldTime = now;
      break;
    }
  }
}

export function onRadialStrikeProjectileHit(boss, proj, now) {
  if (boss.shieldUntil <= now && now - boss.lastShieldTime >= boss.shieldCooldown) {
    boss.shieldElement = proj.element;
    boss.shieldUntil = now + 750;
    boss.lastShieldTime = now;
  }
  return boss.shieldUntil > now && boss.shieldElement === proj.element;
}
export function updateRadialStrikeBoss(boss, players, projectiles, resolveObstacles, dt, now) {
  updateReactiveShield(boss, projectiles, now);

  if (boss.phase === 'chase') {
    if (now - boss.lastSuperTime >= boss.superCooldown && players.size > 0) {
      boss.phase = 'dash';
      boss.phaseStartTime = now;
      return;
    }

    if (now - boss.lastSpinTime >= boss.spinCooldown && players.size > 0) {
      const target = findClosestPlayer(players, boss.x, boss.y);
      if (target) {
        boss.spinTargetId = target.id;
        boss.phase = 'spinCharge';
        boss.phaseStartTime = now;
        return;
      }
    }

    const target = findClosestPlayer(players, boss.x, boss.y);
    if (!target) return;

    const dx = target.x - boss.x;
    const dy = target.y - boss.y;
    const dist = Math.hypot(dx, dy);
    boss.facingAngle = Math.atan2(dy, dx);

    const stopDist = boss.radius + PLAYER_HIT_RADIUS - 4;
    if (dist > stopDist) {
      boss.x += (dx / dist) * boss.moveSpeed * dt;
      boss.y += (dy / dist) * boss.moveSpeed * dt;
      resolveObstacles(boss, boss.radius);
    }

    if (dist <= boss.radius + PLAYER_HIT_RADIUS + 14 && now - boss.lastMeleeTime >= boss.meleeCooldown) {
      boss.lastMeleeTime = now;
      boss.slashAngle = boss.facingAngle;
      target.hp = Math.max(0, target.hp - 1);
      target.hitUntil = Math.max(target.hitUntil, now + 260);
    }
    return;
  }

  if (boss.phase === 'spinCharge') {
    const target = players.get(boss.spinTargetId) || findClosestPlayer(players, boss.x, boss.y);
    if (target) {
      boss.spinTargetId = target.id;
      boss.facingAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
    }
    if (now - boss.phaseStartTime >= boss.spinChargeDuration) {
      boss.phase = 'spinActive';
      boss.phaseStartTime = now;
      boss.lastSpinTickTime = now - boss.spinTickMs;
    }
    return;
  }

  if (boss.phase === 'spinActive') {
    const elapsed = now - boss.phaseStartTime;
    if (elapsed >= boss.spinDuration) {
      boss.lastSpinTime = now;
      boss.spinTargetId = null;
      boss.phase = 'chase';
      boss.phaseStartTime = now;
      return;
    }

    // Rotate rapidly while chasing the selected player at 80% player speed
    boss.facingAngle += Math.PI * 5 * dt;
    const target = players.get(boss.spinTargetId) || findClosestPlayer(players, boss.x, boss.y);
    if (target) {
      boss.spinTargetId = target.id;
      const dx = target.x - boss.x;
      const dy = target.y - boss.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        boss.x += (dx / dist) * boss.spinMoveSpeed * dt;
        boss.y += (dy / dist) * boss.spinMoveSpeed * dt;
        resolveObstacles(boss, boss.radius);
      }
    }

    // Damage all players touching the red fire aura
    if (now - boss.lastSpinTickTime >= boss.spinTickMs) {
      boss.lastSpinTickTime = now;
      for (const player of players.values()) {
        if (Math.hypot(player.x - boss.x, player.y - boss.y) <= boss.spinAuraRadius + PLAYER_HIT_RADIUS) {
          player.hp = Math.max(0, player.hp - boss.spinTickDamage);
          player.hitUntil = Math.max(player.hitUntil, now + 220);
        }
      }
    }
    return;
  }

  if (boss.phase === 'dash') {
    const dx = boss.homeX - boss.x;
    const dy = boss.homeY - boss.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= boss.dashSpeed * dt || dist < 4) {
      boss.x = boss.homeX;
      boss.y = boss.homeY;
      spawnPillars(boss);
      boss.phase = 'charge';
      boss.phaseStartTime = now;
    } else {
      boss.facingAngle = Math.atan2(dy, dx);
      boss.x += (dx / dist) * boss.dashSpeed * dt;
      boss.y += (dy / dist) * boss.dashSpeed * dt;
    }
    return;
  }

  if (boss.phase === 'charge') {
    const target = findClosestPlayer(players, boss.x, boss.y);
    if (target) boss.facingAngle = Math.atan2(target.y - boss.y, target.x - boss.x);

    if (now - boss.phaseStartTime >= boss.chargeDuration) {
      boss.pillars = boss.pillars.filter((p) => p.isYellow);

      for (const player of players.values()) {
        if (!isPlayerBehindYellowPillar(boss, player)) {
          player.hp = Math.max(0, player.hp - boss.superDamage);
          player.hitUntil = Math.max(player.hitUntil, now + 450);
        }
      }

      boss.phase = 'aftermath';
      boss.phaseStartTime = now;
    }
    return;
  }

  if (boss.phase === 'aftermath') {
    if (now - boss.phaseStartTime >= boss.yellowPillarPersist) {
      boss.pillars = [];
      boss.lastSuperTime = now;
      boss.phase = 'chase';
      boss.phaseStartTime = now;
    }
  }
}

function drawMeleeSlash(ctx, boss, now) {
  const slashElapsed = now - boss.lastMeleeTime;
  if (slashElapsed < 0 || slashElapsed > boss.slashDuration) return;

  const progress = slashElapsed / boss.slashDuration;
  const sweepStart = boss.slashAngle - Math.PI * 0.65;
  const sweepEnd = sweepStart + Math.PI * 1.3 * Math.min(1, progress * 1.35);
  const slashRadius = boss.radius + 36;

  ctx.save();
  ctx.globalAlpha = 1 - progress;
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, slashRadius, sweepStart, sweepEnd);
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
  ctx.lineWidth = 22 * (1 - progress * 0.4);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(boss.x, boss.y, slashRadius + 4, sweepStart + 0.15, sweepEnd);
  ctx.strokeStyle = '#fff1f2';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawSpinAura(ctx, boss, now) {
  if (boss.phase === 'spinCharge') {
    const progress = Math.min(1, (now - boss.phaseStartTime) / boss.spinChargeDuration);
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.spinAuraRadius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${0.08 + progress * 0.14})`;
    ctx.fill();
    ctx.setLineDash([10, 6]);
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.radius + (boss.spinAuraRadius - boss.radius) * progress, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  } else if (boss.phase === 'spinActive') {
    const pulse = 0.85 + Math.sin(now / 55) * 0.15;
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.spinAuraRadius * pulse, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.26)';
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Swirling flame arcs inside the aura
    for (let i = 0; i < 4; i++) {
      const start = boss.facingAngle + (Math.PI * 0.5 * i);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.spinAuraRadius * 0.78, start, start + 0.85);
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawRadialStrikeBoss(ctx, boss, now) {
  // 1. Radial Strike Charge Telegraph & Blast Flash
  if (boss.phase === 'charge') {
    const progress = Math.min(1, (now - boss.phaseStartTime) / boss.chargeDuration);
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.blastRadius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(230, 57, 70, ${0.08 + progress * 0.18})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.blastRadius * progress, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(230, 57, 70, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 107, 107, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  } else if (boss.phase === 'aftermath') {
    const fade = Math.max(0, 1 - (now - boss.phaseStartTime) / 350);
    if (fade > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.blastRadius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 214, 10, ${fade * 0.45})`;
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Fire Spin Aura & Melee Slash
  drawSpinAura(ctx, boss, now);
  drawMeleeSlash(ctx, boss, now);

  // 3. Pillars (2 Yellow, 4 Standard)
  for (const p of boss.pillars) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = p.isYellow ? '#eab308' : '#3a3f4b';
    ctx.fill();
    ctx.strokeStyle = p.isYellow ? '#fef08a' : '#7f8694';
    ctx.lineWidth = p.isYellow ? 4 : 3;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Gray Super Cooldown Ring Around Boss
  const superRatio = ['dash', 'charge', 'aftermath'].includes(boss.phase)
    ? 1
    : Math.min(1, (now - boss.lastSuperTime) / boss.superCooldown);
  ctx.save();
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius + 10, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * superRatio);
  ctx.strokeStyle = superRatio >= 1 ? '#e2e8f0' : '#94a3b8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // 5. Red Round Body with Two Eyes
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius, 0, Math.PI * 2);
  ctx.fillStyle = boss.color;
  ctx.fill();

  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(boss.facingAngle);
  const eyeX = boss.radius - 17;
  for (const eyeY of [-13, 13]) {
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, 8, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f8f9fa';
    ctx.fill();
    ctx.strokeStyle = '#1b1b20';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(eyeX + 3, eyeY, 3.8, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = boss.phase === 'charge' ? '#facc15' : boss.phase.startsWith('spin') ? '#fb923c' : '#1b1b20';
    ctx.fill();
  }
  ctx.restore();

  // 6. Reactive Elemental Shield
  if (boss.shieldUntil > now && boss.shieldElement) {
    const color = ELEMENT_COLORS[boss.shieldElement];
    ctx.save();
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, boss.radius + 18, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}

export function serializeRadialStrikeBoss(boss, now = performance.now()) {
  return {
    x: boss.x,
    y: boss.y,
    facingAngle: boss.facingAngle,
    phase: boss.phase,
    phaseElapsed: Math.max(0, now - boss.phaseStartTime),
    superCooldownRemaining: Math.max(0, boss.lastSuperTime + boss.superCooldown - now),
    spinCooldownRemaining: Math.max(0, boss.lastSpinTime + boss.spinCooldown - now),
    meleeElapsed: Math.max(0, now - boss.lastMeleeTime),
    slashAngle: boss.slashAngle,
    shieldElement: boss.shieldUntil > now ? boss.shieldElement : null,
    shieldRemaining: Math.max(0, boss.shieldUntil - now),
    pillars: boss.pillars.map((p) => ({ ...p }))
  };
}

export function syncRadialStrikeBoss(boss, data, now = performance.now()) {
  if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
  boss.x = data.x;
  boss.y = data.y;
  if (Number.isFinite(data.facingAngle)) boss.facingAngle = data.facingAngle;

  if (['chase', 'spinCharge', 'spinActive', 'dash', 'charge', 'aftermath'].includes(data.phase)) {
    boss.phase = data.phase;
    boss.phaseStartTime = now - Math.max(0, data.phaseElapsed || 0);
  }
  if (Number.isFinite(data.superCooldownRemaining)) {
    boss.lastSuperTime = now - (boss.superCooldown - Math.max(0, data.superCooldownRemaining));
  }
  if (Number.isFinite(data.spinCooldownRemaining)) {
    boss.lastSpinTime = now - (boss.spinCooldown - Math.max(0, data.spinCooldownRemaining));
  }
  if (Number.isFinite(data.meleeElapsed) && data.meleeElapsed < boss.slashDuration) {
    boss.lastMeleeTime = now - data.meleeElapsed;
    if (Number.isFinite(data.slashAngle)) boss.slashAngle = data.slashAngle;
  }
  if (data.shieldElement && Object.hasOwn(ELEMENT_COLORS, data.shieldElement) && data.shieldRemaining > 0) {
    boss.shieldElement = data.shieldElement;
    boss.shieldUntil = now + data.shieldRemaining;
  } else {
    boss.shieldElement = null;
    boss.shieldUntil = 0;
  }
  if (Array.isArray(data.pillars)) {
    boss.pillars = data.pillars.filter(
      (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.radius)
    ).map((p) => ({ x: p.x, y: p.y, radius: p.radius, isYellow: Boolean(p.isYellow) }));
  }
}
