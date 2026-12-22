import { CONE_RANGE, CONE_HALF_ANGLE, CONE_DURATION_MS, CONE_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function canCastCone(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastConeAt ?? -Infinity) >= CONE_COOLDOWN_MS;
}

export function spawnCone(player, element, angle, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || !Number.isFinite(angle)) return false;
  if (!canCastCone(player, now)) return false;

  player.lastConeAt = now;
  player.angle = angle;

  const castNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, castNumber);
  const id = `cone:${player.id}:${castNumber}`;

  state.cones.set(id, {
    id,
    ownerId: player.id,
    element,
    x: player.x,
    y: player.y,
    angle,
    range: CONE_RANGE,
    halfAngle: CONE_HALF_ANGLE,
    startTime: now,
    duration: CONE_DURATION_MS
  });

  if (!state.hostConn) {
    const scene = getActiveScene();
    const isInsideCone = (tx, ty, tr) => {
      const dx = tx - player.x;
      const dy = ty - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > CONE_RANGE + tr) return false;
      const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - angle));
      return diff <= CONE_HALF_ANGLE + 0.15;
    };

    for (const target of scene.targets || []) {
      if (isInsideCone(target.x, target.y, target.radius)) {
        scene.onProjectileHitTarget?.(target, { element, x: target.x, y: target.y }, now);
        const hitId = `${id}:target:${++state.bossHitCount}`;
        state.floatingDamage.set(hitId, {
          id: hitId, element, x: target.x, y: target.y, startTime: now, duration: 900
        });
      }
    }

    const boss = scene.boss;
    if (boss && isInsideCone(boss.x, boss.y, boss.radius)) {
      const blocked = scene.onProjectileHitBoss?.({ element, x: boss.x, y: boss.y }, now);
      if (!blocked) {
        const hitId = `${id}:boss:${++state.bossHitCount}`;
        state.floatingDamage.set(hitId, {
          id: hitId, element, x: boss.x, y: boss.y, startTime: now, duration: 900
        });
      }
    }
  }

  return true;
}

export function updateCones(now) {
  for (const [id, cone] of state.cones) {
    if (now - cone.startTime >= cone.duration) state.cones.delete(id);
  }
}

export function drawCones(ctx, now) {
  for (const cone of state.cones.values()) {
    const progress = Math.max(0, Math.min(1, (now - cone.startTime) / cone.duration));
    const r = cone.range * (0.3 + 0.7 * (1 - (1 - progress) ** 2));
    const alpha = 1 - progress;
    const color = ELEMENT_COLORS[cone.element] || '#f8fafc';

    ctx.save();
    ctx.globalAlpha = 0.28 * alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cone.x, cone.y);
    ctx.arc(cone.x, cone.y, r, cone.angle - cone.halfAngle, cone.angle + cone.halfAngle);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.9 * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cone.x, cone.y, r, cone.angle - cone.halfAngle, cone.angle + cone.halfAngle);
    ctx.stroke();
    ctx.restore();
  }
}
