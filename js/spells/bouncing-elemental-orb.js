import {
  PLAYER_SIZE, PROJECTILE_RADIUS, BOUNCE_MAX_HITS,
  BOUNCE_SPEED, BOUNCE_LIFETIME, BOUNCE_COOLDOWN_MS, ELEMENT_COLORS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

export function canCastBouncingOrb(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastBounceAt ?? -Infinity) >= BOUNCE_COOLDOWN_MS;
}

export function spawnBouncingOrb(player, element, angle, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || !Number.isFinite(angle)) return false;
  if (!canCastBouncingOrb(player, now)) return false;

  player.lastBounceAt = now;
  player.angle = angle;

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const distance = PLAYER_SIZE / 2 + PROJECTILE_RADIUS + 2;
  const shotNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, shotNumber);
  const id = `bounce:${player.id}:${shotNumber}`;

  state.bouncingOrbs.set(id, {
    id,
    ownerId: player.id,
    element,
    x: player.x + dirX * distance,
    y: player.y + dirY * distance,
    vx: dirX * BOUNCE_SPEED,
    vy: dirY * BOUNCE_SPEED,
    radius: PROJECTILE_RADIUS + 1,
    bouncesLeft: BOUNCE_MAX_HITS,
    life: BOUNCE_LIFETIME,
    lastHitEntity: null,
    lastHitCooldown: 0
  });

  return true;
}

function reflectOffCircle(orb, cx, cy, minRadius) {
  const dx = orb.x - cx;
  const dy = orb.y - cy;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;
  orb.x = cx + nx * (minRadius + 1);
  orb.y = cy + ny * (minRadius + 1);
  const dot = orb.vx * nx + orb.vy * ny;
  if (dot < 0) {
    orb.vx -= 2 * dot * nx;
    orb.vy -= 2 * dot * ny;
  }
}

export function updateBouncingOrbs(deltaSeconds, now) {
  const scene = getActiveScene();

  for (const [id, orb] of state.bouncingOrbs) {
    orb.x += orb.vx * deltaSeconds;
    orb.y += orb.vy * deltaSeconds;
    orb.life -= deltaSeconds;
    if (orb.lastHitCooldown > 0) orb.lastHitCooldown = Math.max(0, orb.lastHitCooldown - deltaSeconds);

    let bounced = false;

    // Arena walls
    if (orb.x - orb.radius < 0) {
      orb.x = orb.radius;
      orb.vx = Math.abs(orb.vx);
      bounced = true;
    } else if (orb.x + orb.radius > scene.width) {
      orb.x = scene.width - orb.radius;
      orb.vx = -Math.abs(orb.vx);
      bounced = true;
    }
    if (orb.y - orb.radius < 0) {
      orb.y = orb.radius;
      orb.vy = Math.abs(orb.vy);
      bounced = true;
    } else if (orb.y + orb.radius > scene.height) {
      orb.y = scene.height - orb.radius;
      orb.vy = -Math.abs(orb.vy);
      bounced = true;
    }

    // Scene obstacles
    for (const obs of scene.obstacles) {
      const minDist = obs.radius + orb.radius;
      if (Math.hypot(orb.x - obs.x, orb.y - obs.y) <= minDist) {
        reflectOffCircle(orb, obs.x, obs.y, minDist);
        bounced = true;
      }
    }

    // Targets
    for (const target of scene.targets || []) {
      const minDist = target.radius + orb.radius;
      if (Math.hypot(orb.x - target.x, orb.y - target.y) <= minDist) {
        reflectOffCircle(orb, target.x, target.y, minDist);
        bounced = true;
        if (!state.hostConn && (orb.lastHitEntity !== target || orb.lastHitCooldown <= 0)) {
          orb.lastHitEntity = target;
          orb.lastHitCooldown = 0.12;
          scene.onProjectileHitTarget?.(target, orb, now);
          const hitId = `${orb.id}:${++state.bossHitCount}`;
          state.floatingDamage.set(hitId, {
            id: hitId,
            element: orb.element,
            x: orb.x,
            y: orb.y,
            startTime: now,
            duration: 900
          });
        }
      }
    }

    // Boss
    const boss = scene.boss;
    if (boss && Math.hypot(orb.x - boss.x, orb.y - boss.y) <= boss.radius + orb.radius) {
      reflectOffCircle(orb, boss.x, boss.y, boss.radius + orb.radius);
      bounced = true;
      if (!state.hostConn && (orb.lastHitEntity !== boss || orb.lastHitCooldown <= 0)) {
        orb.lastHitEntity = boss;
        orb.lastHitCooldown = 0.12;
        const blocked = scene.onProjectileHitBoss?.(orb, now);
        if (!blocked) {
          const hitId = `${orb.id}:${++state.bossHitCount}`;
          state.floatingDamage.set(hitId, {
            id: hitId,
            element: orb.element,
            x: orb.x,
            y: orb.y,
            startTime: now,
            duration: 900
          });
        }
      }
    }

    if (bounced) orb.bouncesLeft -= 1;
    if (orb.bouncesLeft < 0 || orb.life <= 0) {
      state.bouncingOrbs.delete(id);
    }
  }
}

export function drawBouncingOrbs(ctx) {
  for (const orb of state.bouncingOrbs.values()) {
    const color = ELEMENT_COLORS[orb.element] || '#f8fafc';
    ctx.save();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
