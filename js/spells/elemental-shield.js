import {
  SHIELD_RADIUS, SHIELD_DURATION_MS, ELEMENT_COLORS, PROJECTILE_RADIUS, PLAYER_SIZE, PLAYER_HIT_RADIUS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { resolveBridgeRiverWalkBarrier } from '../scenes/pvp-arena.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

const SHIELD_KNOCKBACK_SPEED = 1350;
const SHIELD_CLASH_MULTIPLIER = 3;
const SHIELD_PUSH_COOLDOWN_MS = 260;

export const SHIELD_MODES = ['third', 'half', 'circle', 'line', 'front-back'];
export const SHIELD_MODE_DEFAULT = 'third';

const SHIELD_MODE_LABELS = {
  third: '1/3 Circle',
  half: '1/2 Circle',
  circle: 'Full Circle',
  line: 'Straight Line',
  'front-back': 'Front + Back'
};

export function normalizeShieldMode(mode) {
  return SHIELD_MODES.includes(mode) ? mode : SHIELD_MODE_DEFAULT;
}

export function stepShieldMode(current, deltaY) {
  const norm = normalizeShieldMode(current);
  const idx = SHIELD_MODES.indexOf(norm);
  const dir = deltaY > 0 ? 1 : -1;
  return SHIELD_MODES[(idx + dir + SHIELD_MODES.length) % SHIELD_MODES.length];
}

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

function getShieldLineSegments(owner, mode) {
  const fx = Math.cos(owner.angle);
  const fy = Math.sin(owner.angle);
  const px = -fy;
  const py = fx;

  if (mode === 'line') {
    const dist = SHIELD_RADIUS * 0.92;
    const halfLen = SHIELD_RADIUS * 1.15;
    const cx = owner.x + fx * dist;
    const cy = owner.y + fy * dist;
    return [{
      ax: cx - px * halfLen, ay: cy - py * halfLen,
      bx: cx + px * halfLen, by: cy + py * halfLen,
      nx: fx, ny: fy
    }];
  }

  if (mode === 'front-back') {
    const dist = SHIELD_RADIUS * 0.9;
    const halfLen = SHIELD_RADIUS * 0.72;
    const fcx = owner.x + fx * dist;
    const fcy = owner.y + fy * dist;
    const bcx = owner.x - fx * dist;
    const bcy = owner.y - fy * dist;
    return [
      { ax: fcx - px * halfLen, ay: fcy - py * halfLen, bx: fcx + px * halfLen, by: fcy + py * halfLen, nx: fx, ny: fy },
      { ax: bcx - px * halfLen, ay: bcy - py * halfLen, bx: bcx + px * halfLen, by: bcy + py * halfLen, nx: -fx, ny: -fy }
    ];
  }

  return [];
}

function pointToSegmentInfo(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), cx, cy };
}
function getArcHalfAngleForMode(mode) {
  if (mode === 'circle') return Math.PI;
  if (mode === 'half') return Math.PI / 2;
  return Math.PI / 3;
}

function getShieldContact(px, py, owner, mode, margin = 0) {
  const norm = normalizeShieldMode(mode);
  if (norm === 'line' || norm === 'front-back') {
    for (const seg of getShieldLineSegments(owner, norm)) {
      const info = pointToSegmentInfo(px, py, seg.ax, seg.ay, seg.bx, seg.by);
      if (!(info.dist > margin + 10)) {
        return { hit: true, nx: seg.nx, ny: seg.ny };
      }
    }
    return { hit: false, nx: 0, ny: 0 };
  }

  const dx = px - owner.x;
  const dy = py - owner.y;
  const dist = Math.hypot(dx, dy);
  if (dist > SHIELD_RADIUS + margin) return { hit: false, nx: 0, ny: 0 };
  const halfAngle = getArcHalfAngleForMode(norm);
  if (norm !== 'circle') {
    if (dist < 4) return { hit: true, nx: Math.cos(owner.angle), ny: Math.sin(owner.angle) };
    const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - owner.angle));
    if (diff > halfAngle + 0.14) return { hit: false, nx: 0, ny: 0 };
  }
  const nx = dist > 0.01 ? dx / dist : Math.cos(owner.angle);
  const ny = dist > 0.01 ? dy / dist : Math.sin(owner.angle);
  return { hit: true, nx, ny };
}

function applyKnockbackImpulse(entity, nx, ny, speed, now) {
  if ((entity.lastShieldPushedAt ?? -Infinity) + SHIELD_PUSH_COOLDOWN_MS > now) return;
  entity.lastShieldPushedAt = now;
  entity.knockbackVx = nx * speed;
  entity.knockbackVy = ny * speed;
  entity.pushedUntil = now + 320;
}

export function stepEntityKnockback(entity, deltaSeconds, isPlayer = false) {
  const vx = entity?.knockbackVx || 0;
  const vy = entity?.knockbackVy || 0;
  if (!(Math.hypot(vx, vy) >= 10)) {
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

function raySegmentHit(ox, oy, dx, dy, ax, ay, bx, by) {
  const sx = bx - ax;
  const sy = by - ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = ax - ox;
  const qpy = ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;
  if (t > 1 && u >= 0 && !(u > 1)) return t;
  return null;
}

export function findShieldRayHit(ox, oy, dx, dy, beamOwnerId, now, maxDist, ignoreShieldOwnerId = null, sourceElements = []) {
  let best = null;

  for (const [shieldOwnerId, shield] of state.shields) {
    if (shieldOwnerId === ignoreShieldOwnerId) continue;
    const owner = state.players.get(shieldOwnerId);
    if (!owner || owner.deadUntil > now) continue;
    const mode = normalizeShieldMode(shield.mode);
    const sameElement = sourceElements.includes(shield.element);

    if (mode === 'line' || mode === 'front-back') {
      for (const seg of getShieldLineSegments(owner, mode)) {
        const t = raySegmentHit(ox, oy, dx, dy, seg.ax, seg.ay, seg.bx, seg.by);
        if (t === null || !(t < (best ? best.distance : maxDist))) continue;
        const dot = dx * seg.nx + dy * seg.ny;
        if (dot < 0) {
          best = {
            distance: t,
            x: ox + dx * t,
            y: oy + dy * t,
            shieldOwnerId,
            friendly: isFriendlyOwner(beamOwnerId, shieldOwnerId) && sameElement,
            reflectDx: dx - 2 * dot * seg.nx,
            reflectDy: dy - 2 * dot * seg.ny
          };
        }
      }
      continue;
    }

    if (shieldOwnerId === beamOwnerId && Math.hypot(ox - owner.x, oy - owner.y) < SHIELD_RADIUS) continue;
    const fx = ox - owner.x;
    const fy = oy - owner.y;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - SHIELD_RADIUS * SHIELD_RADIUS;
    const disc = b * b - 4 * c;
    if (disc < 0) continue;

    const sqrtDisc = Math.sqrt(disc);
    const halfAngle = getArcHalfAngleForMode(mode);
    for (const t of [(-b - sqrtDisc) / 2, (-b + sqrtDisc) / 2]) {
      if (!(t > 1) || !(t < (best ? best.distance : maxDist))) continue;
      const hx = ox + dx * t;
      const hy = oy + dy * t;
      const hitAngle = Math.atan2(hy - owner.y, hx - owner.x);
      if (mode === 'circle' || !(Math.abs(normalizeAngle(hitAngle - owner.angle)) > halfAngle)) {
        const nx = Math.cos(hitAngle);
        const ny = Math.sin(hitAngle);
        const dot = dx * nx + dy * ny;
        if (dot < 0) {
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
function reflectArcOffNormal(arc, owner, nx, ny) {
  const remainingDist = Math.max(120, Math.hypot(arc.targetX - arc.x, arc.targetY - arc.y));
  const inAngle = Math.atan2(arc.targetY - arc.startY, arc.targetX - arc.startX);
  const inDx = Math.cos(inAngle);
  const inDy = Math.sin(inAngle);
  const dot = inDx * nx + inDy * ny;
  const rdx = dot < 0 ? inDx - 2 * dot * nx : nx;
  const rdy = dot < 0 ? inDy - 2 * dot * ny : ny;

  arc.startX = arc.x;
  arc.startY = arc.y;
  arc.targetX = arc.x + rdx * remainingDist;
  arc.targetY = arc.y + rdy * remainingDist;
  arc.elapsed = 0;
  arc.reflectedBy = owner.id;
  arc.lastReflectedAt = performance.now();
  arc.trail = [{ x: arc.x, y: arc.y }];
}

export function startShieldHold(player, element, mode = SHIELD_MODE_DEFAULT, now = performance.now()) {
  if (!player || isPetrified(player, now) || player.deadUntil > now) return false;
  if (!Object.hasOwn(ELEMENT_COLORS, element)) return false;
  const normMode = normalizeShieldMode(mode);
  if (!player.isDummy && !spendPower(player, element, 2)) return false;

  state.shields.set(player.id, {
    ownerId: player.id,
    element,
    mode: normMode,
    startTime: now
  });
  return true;
}

export function spawnShield(player, element, now = performance.now()) {
  if (!startShieldHold(player, element, SHIELD_MODE_DEFAULT, now)) return false;
  const shield = state.shields.get(player.id);
  if (shield) shield.expiresAt = now + SHIELD_DURATION_MS;
  return true;
}

export function stopShieldHold(player) {
  if (!player) return false;
  const had = state.shields.delete(player.id);
  if (player.id === state.myId) state.isShielding = false;
  return had;
}

export function setShieldModeForPlayer(player, mode) {
  if (!player) return;
  const shield = state.shields.get(player.id);
  if (shield) shield.mode = normalizeShieldMode(mode);
}

export function updateShields(now, deltaSeconds = 0.016) {
  const scene = getActiveScene();

  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner || owner.deadUntil > now || isPetrified(owner, now) || (shield.expiresAt && now >= shield.expiresAt)) {
      state.shields.delete(ownerId);
      if (ownerId === state.myId) state.isShielding = false;
      continue;
    }

    const mode = normalizeShieldMode(shield.mode);
    if (!state.hostConn && !owner.isDummy) {
      const drain = computeSpellCost('elemental-shield', { shieldMode: mode }) * deltaSeconds;
      if (!spendPower(owner, shield.element, drain)) {
        state.shields.delete(ownerId);
        if (ownerId === state.myId) state.isShielding = false;
        continue;
      }
    }

    for (const [arcId, arc] of state.arcProjectiles) {
      if (arc.reflectedBy === ownerId && now - (arc.lastReflectedAt || 0) < 180) continue;
      const hit = getShieldContact(arc.x, arc.y, owner, mode, PROJECTILE_RADIUS + 8);
      if (hit.hit) {
        if (isFriendlyOwner(arc.ownerId, ownerId) && arc.element === shield.element) {
          reflectArcOffNormal(arc, owner, hit.nx, hit.ny);
        } else {
          state.arcProjectiles.delete(arcId);
        }
      }
    }

    for (const [projId, proj] of state.projectiles) {
      const projOwnerId = proj.ownerId || projId.split(':')[0];
      const hit = getShieldContact(proj.x, proj.y, owner, mode, (proj.radius ?? PROJECTILE_RADIUS) + 8);
      if (hit.hit) {
        if (isFriendlyOwner(projOwnerId, ownerId) && proj.element === shield.element) {
          const speed = Math.hypot(proj.vx || 0, proj.vy || 0) || 460;
          proj.vx = hit.nx * speed;
          proj.vy = hit.ny * speed;
        } else {
          state.projectiles.delete(projId);
        }
      }
    }

    if (!state.hostConn) {
      for (const other of state.players.values()) {
        if (other.id === ownerId || other.deadUntil > now) continue;
        const hit = getShieldContact(other.x, other.y, owner, mode, PLAYER_HIT_RADIUS + 10);
        if (!hit.hit) continue;

        const otherShield = state.shields.get(other.id);
        const reverseHit = otherShield
          ? getShieldContact(owner.x, owner.y, other, otherShield.mode, PLAYER_HIT_RADIUS + 14)
          : { hit: false, nx: -hit.nx, ny: -hit.ny };
        const shieldsMeet = reverseHit.hit;
        const speed = shieldsMeet ? SHIELD_KNOCKBACK_SPEED * SHIELD_CLASH_MULTIPLIER : SHIELD_KNOCKBACK_SPEED;

        applyKnockbackImpulse(other, hit.nx, hit.ny, speed, now);
        if (shieldsMeet) {
          applyKnockbackImpulse(owner, reverseHit.nx, reverseHit.ny, speed, now);
        }
      }

      for (const target of scene.targets || []) {
        if (target.static) continue;
        const hit = getShieldContact(target.x, target.y, owner, mode, (target.radius ?? 24) + 10);
        if (hit.hit) {
          applyKnockbackImpulse(target, hit.nx, hit.ny, SHIELD_KNOCKBACK_SPEED, now);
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
    const mode = normalizeShieldMode(shield.mode);
    const color = ELEMENT_COLORS[shield.element] || '#f8fafc';
    const pulse = 0.8 + Math.sin(now / 90) * 0.12;

    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';

    if (mode === 'line' || mode === 'front-back') {
      const segs = getShieldLineSegments(owner, mode);
      for (const s of segs) {
        ctx.beginPath();
        ctx.moveTo(s.ax, s.ay);
        ctx.lineTo(s.bx, s.by);
        ctx.stroke();
      }
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      for (const s of segs) {
        ctx.beginPath();
        ctx.moveTo(s.ax + s.nx * 3, s.ay + s.ny * 3);
        ctx.lineTo(s.bx + s.nx * 3, s.by + s.ny * 3);
        ctx.stroke();
      }
    } else {
      const halfAngle = getArcHalfAngleForMode(mode);
      ctx.beginPath();
      ctx.arc(owner.x, owner.y, SHIELD_RADIUS, owner.angle - halfAngle, owner.angle + halfAngle);
      ctx.stroke();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(owner.x, owner.y, SHIELD_RADIUS + 3, owner.angle - halfAngle * 0.9, owner.angle + halfAngle * 0.9);
      ctx.stroke();
    }

    if (owner.id === state.myId) {
      ctx.globalAlpha = 0.92;
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(SHIELD_MODE_LABELS[mode] || '1/3 Circle', owner.x, owner.y + PLAYER_SIZE / 2 + 18);
    }

    ctx.restore();
  }
}
