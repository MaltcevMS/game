import {
  SHIELD_RADIUS, SHIELD_HALF_ANGLE, SHIELD_DURATION_MS, SHIELD_COOLDOWN_MS,
  ELEMENT_COLORS, PROJECTILE_RADIUS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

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

export function findShieldRayHit(ox, oy, dx, dy, beamOwnerId, now, maxDist, ignoreShieldOwnerId = null) {
  let best = null;

  for (const [shieldOwnerId, shield] of state.shields) {
    if (shieldOwnerId === ignoreShieldOwnerId) continue;
    if (shieldOwnerId === beamOwnerId && Math.hypot(ox - (state.players.get(shieldOwnerId)?.x ?? ox), oy - (state.players.get(shieldOwnerId)?.y ?? oy)) < SHIELD_RADIUS) {
      continue;
    }
    const owner = state.players.get(shieldOwnerId);
    if (!owner || owner.deadUntil > now || now - shield.startTime >= shield.duration) continue;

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
      if (Math.abs(normalizeAngle(hitAngle - owner.angle)) <= SHIELD_HALF_ANGLE) {
        const nx = Math.cos(hitAngle);
        const ny = Math.sin(hitAngle);
        // Only reflect/block beams hitting the front face of the shield arc
        if (dx * nx + dy * ny < 0) {
          const dot = dx * nx + dy * ny;
          best = {
            distance: t,
            x: hx,
            y: hy,
            shieldOwnerId,
            friendly: isFriendlyOwner(beamOwnerId, shieldOwnerId),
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

export function updateShields(now) {
  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner || owner.deadUntil > now || now - shield.startTime >= shield.duration) {
      state.shields.delete(ownerId);
      continue;
    }

    for (const [arcId, arc] of state.arcProjectiles) {
      if (arc.reflectedBy === ownerId && now - (arc.lastReflectedAt || 0) < 180) continue;
      const dx = arc.x - owner.x;
      const dy = arc.y - owner.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dist - SHIELD_RADIUS) <= PROJECTILE_RADIUS + 10) {
        const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - owner.angle));
        if (diff <= SHIELD_HALF_ANGLE) {
          if (isFriendlyOwner(arc.ownerId, ownerId)) {
            reflectArcOffShield(arc, owner);
          } else {
            state.arcProjectiles.delete(arcId);
          }
        }
      }
    }

    for (const [projId, proj] of state.projectiles) {
      const projOwnerId = proj.ownerId || projId.split(':')[0];
      const dx = proj.x - owner.x;
      const dy = proj.y - owner.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dist - SHIELD_RADIUS) <= (proj.radius ?? PROJECTILE_RADIUS) + 10) {
        const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - owner.angle));
        if (diff <= SHIELD_HALF_ANGLE) {
          if (isFriendlyOwner(projOwnerId, ownerId)) {
            const speed = Math.hypot(proj.vx || 0, proj.vy || 0) || 460;
            proj.vx = Math.cos(owner.angle) * speed;
            proj.vy = Math.sin(owner.angle) * speed;
          } else {
            state.projectiles.delete(projId);
          }
        }
      }
    }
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
