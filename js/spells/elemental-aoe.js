import { AOE_RADIUS, AOE_DURATION_MS, AOE_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

export function canCastAoe(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastAoeAt ?? -Infinity) >= AOE_COOLDOWN_MS;
}

export function spawnAoe(player, element, x, y, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!canCastAoe(player, now)) return false;

  const scene = getActiveScene();
  const clampedX = Math.max(0, Math.min(scene.width, x));
  const clampedY = Math.max(0, Math.min(scene.height, y));

  player.lastAoeAt = now;
  player.angle = Math.atan2(clampedY - player.y, clampedX - player.x);

  const castNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, castNumber);
  const id = `aoe:${player.id}:${castNumber}`;

  state.aoes.set(id, {
    id,
    ownerId: player.id,
    element,
    x: clampedX,
    y: clampedY,
    radius: AOE_RADIUS,
    startTime: now,
    duration: AOE_DURATION_MS
  });

  if (!state.hostConn) {
    resolveAoeHits(id, element, clampedX, clampedY, AOE_RADIUS, now);
  }

  return true;
}

function resolveAoeHits(aoeId, element, x, y, radius, now) {
  const scene = getActiveScene();

  for (const target of scene.targets || []) {
    if (Math.hypot(x - target.x, y - target.y) <= radius + target.radius) {
      scene.onProjectileHitTarget?.(target, { element, x: target.x, y: target.y }, now);
      const hitId = `${aoeId}:target:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element,
        x: target.x,
        y: target.y,
        startTime: now,
        duration: 900
      });
    }
  }

  const boss = scene.boss;
  if (boss && Math.hypot(x - boss.x, y - boss.y) <= radius + boss.radius) {
    const blocked = scene.onProjectileHitBoss?.({ element, x: boss.x, y: boss.y }, now);
    if (!blocked) {
      const hitId = `${aoeId}:boss:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element,
        x: boss.x,
        y: boss.y,
        startTime: now,
        duration: 900
      });
    }
  }
}

export function updateAoes(now) {
  for (const [id, aoe] of state.aoes) {
    if (now - aoe.startTime >= aoe.duration) {
      state.aoes.delete(id);
    }
  }
}

export function drawAoes(ctx, now) {
  for (const aoe of state.aoes.values()) {
    const progress = Math.max(0, Math.min(1, (now - aoe.startTime) / aoe.duration));
    const easeOut = 1 - (1 - progress) ** 3;
    const currentRadius = aoe.radius * (0.25 + 0.75 * easeOut);
    const alpha = 1 - progress;
    const color = ELEMENT_COLORS[aoe.element] || '#f8fafc';

    ctx.save();
    // Outer expanding blast fill
    ctx.globalAlpha = 0.24 * alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(aoe.x, aoe.y, currentRadius, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outer shockwave ring
    ctx.globalAlpha = 0.9 * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5 * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.arc(aoe.x, aoe.y, currentRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright core pulse
    ctx.globalAlpha = 0.75 * alpha;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(aoe.x, aoe.y, currentRadius * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    // Radial sparks
    const sparkCount = 8;
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + aoe.startTime * 0.002;
      const innerR = currentRadius * 0.45;
      const outerR = currentRadius * 0.92;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(aoe.x + Math.cos(angle) * innerR, aoe.y + Math.sin(angle) * innerR);
      ctx.lineTo(aoe.x + Math.cos(angle) * outerR, aoe.y + Math.sin(angle) * outerR);
      ctx.stroke();
    }

    ctx.restore();
  }
}
