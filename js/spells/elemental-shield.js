import {
  SHIELD_RADIUS, SHIELD_HALF_ANGLE, SHIELD_DURATION_MS, SHIELD_COOLDOWN_MS,
  ELEMENT_COLORS, PROJECTILE_RADIUS, PLAYER_SIZE, PLAYER_HIT_RADIUS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { resolveBridgeRiverWalkBarrier } from '../scenes/pvp-arena.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

const SHIELD_KNOCKBACK_SPEED = 1350;
const SHIELD_CLASH_MULTIPLIER = 3;
const SHIELD_PUSH_COOLDOWN_MS = 260;

export function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function isFriendlyOwner(ownerId, shieldOwnerId) {
  if (!ownerId || !shieldOwnerId) return false;
  if (ownerId === shieldOwnerId) return true;
  if (state.activeSceneId === 'pvp-arena') return false;
  return state.players.has(ownerId);
}

function isPointInShieldArc(px, py, owner, margin = 0) {
  const dx = px - owner.x;
  const dy = py - owner.y;
  const dist = Math.hypot(dx, dy);
  if (dist > SHIELD_RADIUS + margin) return false;
  if (dist < 4) return true;
  const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - owner.angle));
  return !(diff > SHIELD_HALF_ANGLE + 0.18);
}

function applyKnockbackImpulse(entity, fromX, fromY, fallbackAngle, speed, now) {
  if ((entity.lastShieldPushedAt ?? -Infinity) + SHIELD_PUSH_COOLDOWN_MS > now) return;
  entity.lastShieldPushedAt = now;

  const dx = entity.x - fromX;
  const dy = entity.y - fromY;
  const len = Math.hypot(dx, dy);
  const nx = len > 4 ? dx / len : Math.cos(fallbackAngle);
  const ny = len > 4 ? dy / len : Math.sin(fallbackAngle);

  entity.knockbackVx = nx * speed;
  entity.knockbackVy = ny * speed;
  entity.pushedUntil = now + 320;
}

export function stepEntityKnockback(entity, deltaSeconds, isPlayer = false) {
  const vx = entity?.knockbackVx || 0;
  const vy = entity?.knockbackVy || 0;
  if (Math.hypot(vx, vy) < 10) {
    if (entity) {
      entity.knockbackVx = 0;
      entity.knockbackVy = 0;
    }
    return;
  }

  const scene = getActiveScene();
  const prevX = entity.x;
  const prevY = entity.y;
  const pad = isPlayer ? PLAYER_SIZE / 2 : (entity.radius ?? 24);

  entity.x = Math.max(pad, Math.min(scene.width - pad, entity.x + vx * deltaSeconds));
  entity.y = Math.max(pad, Math.min(scene.height - pad, entity.y + vy * deltaSeconds));

  if (isPlayer) {
    resolveBridgeRiverWalkBarrier(prevX, prevY, entity);
    resolveSceneObstacleCollisions(entity, PLAYER_HIT_RADIUS);
    entity.x = Math.max(pad, Math.min(scene.width - pad, entity.x));
    entity.y = Math.max(pad, Math.min(scene.height - pad, entity.y));
  }

  const decay = Math.exp(-8.5 * deltaSeconds);
  entity.knockbackVx = vx * decay;
  entity.knockbackVy = vy * decay;
}
export function findShieldRayHit(ox, oy, dx, dy, beamOwnerId, now, maxDist, ignoreShieldOwnerId = null, sourceElements = []) {
  let best = null;

  for (const [shieldOwnerId, shield] of state.shields) {
    if (shieldOwnerId === ignoreShieldOwnerId) continue;
    const owner = state.players.get(shieldOwnerId);
    if (!owner || owner.deadUntil > now || now - shield.startTime >= shield.duration) continue;
    if (shieldOwnerId === beamOwnerId && Math.hypot(ox - owner.x, oy - owner.y) < SHIELD_RADIUS) continue;

    const fx = ox - owner.x;
    const fy = oy - owner.y;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - SHIELD_RADIUS * SHIELD_RADIUS;
    const disc = b * b - 4 * c;
    if (disc < 0) continue;

    const sqrtDisc = Math.sqrt(disc);
    const candidates = [(-b - sqrtDisc) / 2, (-b + sqrtDisc) / 2];

    for (const t of candidates) {
      if (t <= 1 || t >= (best ? best.distance : maxDist)) continue;
      const hx = ox + dx * t;
      const hy = oy + dy * t;
      const hitAngle = Math.atan2(hy - owner.y, hx - owner.x);
      if (!(Math.abs(normalizeAngle(hitAngle - owner.angle)) > SHIELD_HALF_ANGLE)) {
        const nx = Math.cos(hitAngle);
        const ny = Math.sin(hitAngle);
        const dot = dx * nx + dy * ny;
        if (dot < 0) {
          const sameElement = sourceElements.includes(shield.element);
          best = {
            distance: t,
            x: hx,
            y: hy,
            shieldOwnerId,
            friendly: isFriendlyOwner(beamOwnerId, shieldOwnerId) && sameElement,
            reflectDx: dx - 2 * dot * nx,
            reflectDy: dy - 2 * dot * ny
          };
        }
      }
    }
  }

  return best;
}

function reflectArcOffShield(arc, owner) {
  const remainingDist = Math.max(120, Math.hypot(arc.targetX - arc.x, arc.targetY - arc.y));
  const hitAngle = Math.atan2(arc.y - owner.y, arc.x - owner.x);
  const nx = Math.cos(hitAngle);
  const ny = Math.sin(hitAngle);
  const inDx = Math.cos(Math.atan2(arc.targetY - arc.startY, arc.targetX - arc.startX));
  const inDy = Math.sin(Math.atan2(arc.targetY - arc.startY, arc.targetX - arc.startX));
  const dot = inDx * nx + inDy * ny;
  const rdx = dot < 0 ? inDx - 2 * dot * nx : Math.cos(owner.angle);
  const rdy = dot < 0 ? inDy - 2 * dot * ny : Math.sin(owner.angle);

  arc.startX = arc.x;
  arc.startY = arc.y;
  arc.targetX = arc.x + rdx * remainingDist;
  arc.targetY = arc.y + rdy * remainingDist;
  arc.elapsed = 0;
  arc.reflectedBy = owner.id;
  arc.lastReflectedAt = performance.now();
  arc.trail = [{ x: arc.x, y: arc.y }];
}

export function canCastShield(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastShieldAt ?? -Infinity) >= SHIELD_COOLDOWN_MS;
}

export function spawnShield(player, element, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (!canCastShield(player, now)) return false;

  const cost = computeSpellCost('elemental-shield');
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  player.lastShieldAt = now;
  state.shields.set(player.id, {
    ownerId: player.id,
    element,
    startTime: now,
    duration: SHIELD_DURATION_MS
  });

  return true;
}

export function updateShields(now, deltaSeconds = 0.016) {
  const scene = getActiveScene();

  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner || owner.deadUntil > now || now - shield.startTime >= shield.duration) {
      state.shields.delete(ownerId);
      continue;
    }

    for (const [arcId, arc] of state.arcProjectiles) {
      if (arc.reflectedBy === ownerId && now - (arc.lastReflectedAt || 0) < 180) continue;
      if (isPointInShieldArc(arc.x, arc.y, owner, PROJECTILE_RADIUS + 10)) {
        if (isFriendlyOwner(arc.ownerId, ownerId) && arc.element === shield.element) {
          reflectArcOffShield(arc, owner);
        } else {
          state.arcProjectiles.delete(arcId);
        }
      }
    }

    for (const [projId, proj] of state.projectiles) {
      const projOwnerId = proj.ownerId || projId.split(':')[0];
      if (isPointInShieldArc(proj.x, proj.y, owner, (proj.radius ?? PROJECTILE_RADIUS) + 10)) {
        if (isFriendlyOwner(projOwnerId, ownerId) && proj.element === shield.element) {
          const speed = Math.hypot(proj.vx || 0, proj.vy || 0) || 460;
          proj.vx = Math.cos(owner.angle) * speed;
          proj.vy = Math.sin(owner.angle) * speed;
        } else {
          state.projectiles.delete(projId);
        }
      }
    }

    if (!state.hostConn) {
      for (const other of state.players.values()) {
        if (other.id === ownerId || other.deadUntil > now) continue;
        if (!isPointInShieldArc(other.x, other.y, owner, PLAYER_HIT_RADIUS + 12)) continue;

        const otherShield = state.shields.get(other.id);
        const otherActive = otherShield && (now - otherShield.startTime < otherShield.duration);
        const shieldsMeet = otherActive && isPointInShieldArc(owner.x, owner.y, other, PLAYER_HIT_RADIUS + 16);
        const speed = shieldsMeet ? SHIELD_KNOCKBACK_SPEED * SHIELD_CLASH_MULTIPLIER : SHIELD_KNOCKBACK_SPEED;

        applyKnockbackImpulse(other, owner.x, owner.y, owner.angle, speed, now);
        if (shieldsMeet) {
          applyKnockbackImpulse(owner, other.x, other.y, other.angle, speed, now);
        }
      }

      for (const target of scene.targets || []) {
        if (target.static) continue;
        if (isPointInShieldArc(target.x, target.y, owner, (target.radius ?? 24) + 12)) {
          applyKnockbackImpulse(target, owner.x, owner.y, owner.angle, SHIELD_KNOCKBACK_SPEED, now);
        }
      }
    }
  }

  for (const target of scene.targets || []) {
    if (!target.static) stepEntityKnockback(target, deltaSeconds, false);
  }
}

export function drawShields(ctx, now) {
  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner || owner.deadUntil > now) continue;
    const remaining = Math.max(0, 1 - (now - shield.startTime) / shield.duration);
    const color = ELEMENT_COLORS[shield.element] || '#f8fafc';

    ctx.save();
    ctx.globalAlpha = 0.25 + 0.55 * remaining;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(owner.x, owner.y, SHIELD_RADIUS, owner.angle - SHIELD_HALF_ANGLE, owner.angle + SHIELD_HALF_ANGLE);
    ctx.stroke();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(owner.x, owner.y, SHIELD_RADIUS + 3, owner.angle - SHIELD_HALF_ANGLE * 0.85, owner.angle + SHIELD_HALF_ANGLE * 0.85);
    ctx.stroke();
    ctx.restore();
  }
}
