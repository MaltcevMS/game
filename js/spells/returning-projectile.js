import {
  PLAYER_SIZE, PROJECTILE_RADIUS, RETURN_MAX_RANGE,
  RETURN_SPEED, RETURN_PAUSE_SEC, RETURN_COOLDOWN_MS, ELEMENT_COLORS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

export function canCastReturning(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastReturnAt ?? -Infinity) >= RETURN_COOLDOWN_MS;
}

export function spawnReturningProjectile(player, element, angle, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || !Number.isFinite(angle)) return false;
  if (!canCastReturning(player, now)) return false;

  player.lastReturnAt = now;
  player.angle = angle;

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const startX = player.x + dirX * (PLAYER_SIZE / 2 + PROJECTILE_RADIUS);
  const startY = player.y + dirY * (PLAYER_SIZE / 2 + PROJECTILE_RADIUS);
  const shotNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, shotNumber);
  const id = `ret:${player.id}:${shotNumber}`;

  state.returningProjectiles.set(id, {
    id,
    ownerId: player.id,
    element,
    x: startX,
    y: startY,
    angle,
    phase: 'outward',
    traveled: 0,
    pauseRemaining: RETURN_PAUSE_SEC,
    radius: PROJECTILE_RADIUS + 2,
    hitKeysOut: new Set(),
    hitKeysBack: new Set()
  });

  return true;
}

function checkReturningHits(ret, now) {
  if (state.hostConn) return;
  const scene = getActiveScene();
  const hitSet = ret.phase === 'returning' ? ret.hitKeysBack : ret.hitKeysOut;

  for (const target of scene.targets || []) {
    const key = `target:${target.x}:${target.y}`;
    if (!hitSet.has(key) && Math.hypot(ret.x - target.x, ret.y - target.y) <= target.radius + ret.radius) {
      hitSet.add(key);
      scene.onProjectileHitTarget?.(target, ret, now);
      const hitId = `${ret.id}:${ret.phase}:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element: ret.element,
        x: ret.x,
        y: ret.y,
        startTime: now,
        duration: 900
      });
    }
  }

  const boss = scene.boss;
  if (boss && !hitSet.has('boss') && Math.hypot(ret.x - boss.x, ret.y - boss.y) <= boss.radius + ret.radius) {
    hitSet.add('boss');
    const blocked = scene.onProjectileHitBoss?.(ret, now);
    if (!blocked) {
      const hitId = `${ret.id}:${ret.phase}:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element: ret.element,
        x: ret.x,
        y: ret.y,
        startTime: now,
        duration: 900
      });
    }
  }
}

export function updateReturningProjectiles(deltaSeconds, now) {
  const scene = getActiveScene();

  for (const [id, ret] of state.returningProjectiles) {
    if (ret.phase === 'outward') {
      const step = RETURN_SPEED * deltaSeconds;
      ret.x += Math.cos(ret.angle) * step;
      ret.y += Math.sin(ret.angle) * step;
      ret.traveled += step;

      const hitWall = ret.x < ret.radius || ret.x > scene.width - ret.radius
        || ret.y < ret.radius || ret.y > scene.height - ret.radius
        || scene.obstacles.some((obs) => Math.hypot(ret.x - obs.x, ret.y - obs.y) <= obs.radius + ret.radius);

      checkReturningHits(ret, now);

      if (hitWall || ret.traveled >= RETURN_MAX_RANGE) {
        ret.phase = 'pause';
      }
    } else if (ret.phase === 'pause') {
      ret.pauseRemaining -= deltaSeconds;
      checkReturningHits(ret, now);
      if (ret.pauseRemaining <= 0) {
        ret.phase = 'returning';
      }
    } else if (ret.phase === 'returning') {
      const owner = state.players.get(ret.ownerId);
      if (!owner) {
        state.returningProjectiles.delete(id);
        continue;
      }
      const dx = owner.x - ret.x;
      const dy = owner.y - ret.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= PLAYER_SIZE * 0.65) {
        state.returningProjectiles.delete(id);
        continue;
      }
      ret.angle = Math.atan2(dy, dx);
      const step = Math.min(dist, RETURN_SPEED * 1.15 * deltaSeconds);
      ret.x += (dx / dist) * step;
      ret.y += (dy / dist) * step;
      checkReturningHits(ret, now);
    }
  }
}

export function drawReturningProjectiles(ctx, now) {
  for (const ret of state.returningProjectiles.values()) {
    const color = ELEMENT_COLORS[ret.element] || '#f8fafc';
    const spin = (now / 1000) * Math.PI * 5;
    ctx.save();
    ctx.translate(ret.x, ret.y);
    ctx.rotate(spin);
    ctx.strokeStyle = color;
    ctx.fillStyle = '#f8fafc';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, ret.radius, -Math.PI * 0.65, Math.PI * 0.65);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
