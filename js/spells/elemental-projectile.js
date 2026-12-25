import {
  ELEMENT_COLORS, ARC_SPEED, ARC_MIN_FLIGHT_SEC, ARC_MAX_FLIGHT_SEC,
  ARC_MAX_RANGE, ARC_IMPACT_RADIUS, ARC_COOLDOWN_MS, PROJECTILE_RADIUS,
  PLAYER_HIT_RADIUS, BURST_COUNT, BURST_SPREAD_RAD
} from '../config.js';
import { state } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';
import { destroyIceWallAt } from './zones-and-terrain.js';
import { computeSpellCost, spendPower, drawSpellCostTag } from '../elemental-power.js';

export const ARC_CURVE_MIN = 0.0;
export const ARC_CURVE_MAX = 1.0;
export const ARC_CURVE_DEFAULT = 0.0;

export const ARC_MODES = [-0.5, -1.0, 0, 0.5, 1.0, 'zigzag', 'wave'];
const MODE_LABELS = {
  '-0.5': '-Half Radius',
  '-1': '-Full Radius',
  '0': 'Straight Line',
  '0.5': '+Half Radius',
  '1': '+Full Radius',
  zigzag: 'Zig-Zag',
  wave: 'Wave'
};

const PROXIMITY_COPY_RADIUS = 68;
const SOLO_SPEED_MULTIPLIER = 1 / 3;

const lastCastAt = new Map();
let nextArcId = 1;

export function normalizeArcCurve(value) {
  if (value === 'zigzag' || value === 'wave') return value;
  if (!Number.isFinite(value)) return 0;
  let closest = 0;
  let bestDiff = Infinity;
  for (const m of [-0.5, -1.0, 0, 0.5, 1.0]) {
    const diff = Math.abs(value - m);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = m;
    }
  }
  return closest;
}

export function stepArcCurve(current, deltaY) {
  const norm = normalizeArcCurve(current);
  const idx = ARC_MODES.indexOf(norm);
  const dir = deltaY > 0 ? 1 : -1;
  const nextIdx = ((idx === -1 ? 2 : idx) + dir + ARC_MODES.length) % ARC_MODES.length;
  return ARC_MODES[nextIdx];
}

export function clampArcTarget(startX, startY, targetX, targetY) {
  const dx = targetX - startX;
  const dy = targetY - startY;
  const dist = Math.hypot(dx, dy);
  if (dist <= ARC_MAX_RANGE || dist === 0) return { x: targetX, y: targetY };
  const scale = ARC_MAX_RANGE / dist;
  return { x: startX + dx * scale, y: startY + dy * scale };
}

export function evaluateCircularArcPoint(startX, startY, targetX, targetY, curve, t) {
  const clampedT = Math.max(0, Math.min(1, t));
  const dx = targetX - startX;
  const dy = targetY - startY;
  const chord = Math.hypot(dx, dy);
  if (chord < 1) return { x: startX, y: startY };

  const normCurve = normalizeArcCurve(curve);
  const nx = -dy / chord;
  const ny = dx / chord;

  if (normCurve === 'zigzag') {
    const cycles = 3;
    const phase = clampedT * cycles;
    const tri = 1 - Math.abs(((phase % 1) * 2) - 1);
    const sign = Math.floor(phase) % 2 === 0 ? 1 : -1;
    const envelope = Math.sin(clampedT * Math.PI);
    const amp = Math.min(46, chord * 0.16) * envelope;
    const offset = sign * tri * amp;
    return {
      x: startX + dx * clampedT + nx * offset,
      y: startY + dy * clampedT + ny * offset
    };
  }

  if (normCurve === 'wave') {
    const waves = 2.5;
    const envelope = Math.sin(clampedT * Math.PI);
    const amp = Math.min(44, chord * 0.15) * envelope;
    const offset = Math.sin(clampedT * Math.PI * 2 * waves) * amp;
    return {
      x: startX + dx * clampedT + nx * offset,
      y: startY + dy * clampedT + ny * offset
    };
  }

  if (normCurve === 0) {
    return {
      x: startX + dx * clampedT,
      y: startY + dy * clampedT
    };
  }

  const sign = normCurve >= 0 ? 1 : -1;
  const absCurve = Math.abs(normCurve);

  const halfChord = chord * 0.5;
  const absH = absCurve * halfChord;
  const R = (halfChord * halfChord + absH * absH) / (2 * absH);

  const midX = (startX + targetX) * 0.5;
  const midY = (startY + targetY) * 0.5;

  const cx = midX - nx * sign * (R - absH);
  const cy = midY - ny * sign * (R - absH);

  const startAngle = Math.atan2(startY - cy, startX - cx);
  const totalSweep = -sign * (4 * Math.atan(absCurve));
  const angle = startAngle + totalSweep * clampedT;

  return {
    x: cx + Math.cos(angle) * R,
    y: cy + Math.sin(angle) * R
  };
}
function createArcEntity(ownerId, element, startX, startY, targetX, targetY, curve, isCopy = false, attachOffset = 0) {
  const normalizedCurve = normalizeArcCurve(curve);
  const chord = Math.hypot(targetX - startX, targetY - startY);
  const curveFactor = typeof normalizedCurve === 'number' ? Math.abs(normalizedCurve) : 0.45;
  const arcLength = chord * (1 + 0.57 * curveFactor);

  const speed = isCopy ? ARC_SPEED : ARC_SPEED * SOLO_SPEED_MULTIPLIER;
  const minSec = isCopy ? ARC_MIN_FLIGHT_SEC : ARC_MIN_FLIGHT_SEC * 3;
  const maxSec = isCopy ? ARC_MAX_FLIGHT_SEC : ARC_MAX_FLIGHT_SEC * 3;
  const duration = Math.max(minSec, Math.min(maxSec, arcLength / speed));

  const id = `arc-${ownerId}-${nextArcId++}`;
  const entity = {
    id,
    ownerId,
    element,
    startX,
    startY,
    targetX,
    targetY,
    curve: normalizedCurve,
    x: startX,
    y: startY,
    elapsed: 0,
    duration,
    boosted: isCopy,
    isCopy,
    attachOffset,
    reflectedBy: null,
    squadElements: [element],
    pairedWith: new Set(),
    trail: [{ x: startX, y: startY }]
  };
  state.arcProjectiles.set(id, entity);
  return entity;
}

export function spawnElementalProjectile(
  player,
  element,
  rawTargetX,
  rawTargetY,
  curve = ARC_CURVE_DEFAULT,
  now = performance.now(),
  burst = false
) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (now - (lastCastAt.get(player.id) || 0) < ARC_COOLDOWN_MS) return false;

  const clamped = clampArcTarget(player.x, player.y, rawTargetX, rawTargetY);
  const dist = Math.hypot(clamped.x - player.x, clamped.y - player.y);
  const cost = computeSpellCost('elemental-projectile', { dist, curve, burst });
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  lastCastAt.set(player.id, now);

  if (!burst) {
    createArcEntity(player.id, element, player.x, player.y, clamped.x, clamped.y, curve, false, 0);
    return true;
  }

  const dx = clamped.x - player.x;
  const dy = clamped.y - player.y;
  const baseAngle = Math.atan2(dy, dx);

  for (let i = 0; i < BURST_COUNT; i++) {
    const offsetAngle = (i - (BURST_COUNT - 1) / 2) * BURST_SPREAD_RAD;
    const tx = player.x + Math.cos(baseAngle + offsetAngle) * dist;
    const ty = player.y + Math.sin(baseAngle + offsetAngle) * dist;
    createArcEntity(player.id, element, player.x, player.y, tx, ty, curve, false, 0);
  }
  return true;
}

function checkProjectileCollisionAt(arc, checkX, checkY, hitRadius, now) {
  const scene = getActiveScene();

  if (checkX < -hitRadius || checkX > scene.width + hitRadius
    || checkY < -hitRadius || checkY > scene.height + hitRadius) {
    return true;
  }

  if (!state.hostConn && arc.element === 'fire') {
    if (destroyIceWallAt(checkX, checkY, hitRadius)) return true;
  }
  if (!state.hostConn && state.activeSceneId === 'pvp-arena') {
    if (hitPvpPropAt(checkX, checkY, hitRadius, arc.element, now)) return true;
  }
  if (scene.obstacles.some((obs) => Math.hypot(checkX - obs.x, checkY - obs.y) <= obs.radius + hitRadius)) {
    return true;
  }

  if (state.hostConn) return false;

  if (state.activeSceneId === 'pvp-arena') {
    const effectiveAttackerId = arc.reflectedBy || arc.ownerId;
    for (const p of state.players.values()) {
      if (p.id !== effectiveAttackerId && !(p.deadUntil > now)
        && Math.hypot(checkX - p.x, checkY - p.y) <= PLAYER_HIT_RADIUS + hitRadius) {
        damagePvpPlayer(p, effectiveAttackerId, arc.element, checkX, checkY, now, 1);
        return true;
      }
    }
  }

  const projLike = {
    id: arc.id,
    x: checkX,
    y: checkY,
    vx: arc.targetX - arc.startX,
    vy: arc.targetY - arc.startY,
    element: arc.element,
    radius: hitRadius
  };

  let closestTarget = null;
  let closestDist = Infinity;
  for (const t of scene.targets || []) {
    const dist = Math.hypot(checkX - t.x, checkY - t.y);
    if (dist <= (t.radius ?? 26) + hitRadius && dist < closestDist) {
      closestTarget = t;
      closestDist = dist;
    }
  }

  if (closestTarget) {
    scene.onProjectileHitTarget?.(closestTarget, projLike, now);
    const hitId = `${arc.id}:${++state.bossHitCount}`;
    state.floatingDamage.set(hitId, {
      id: hitId,
      element: arc.element,
      x: checkX,
      y: checkY,
      startTime: now,
      duration: 900
    });
    return true;
  }

  const boss = scene.boss;
  if (boss && Math.hypot(checkX - boss.x, checkY - boss.y) <= boss.radius + hitRadius) {
    const blocked = scene.onProjectileHitBoss?.(projLike, now);
    if (!blocked) {
      const hitId = `${arc.id}:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element: arc.element,
        x: checkX,
        y: checkY,
        startTime: now,
        duration: 900
      });
    }
    return true;
  }

  return false;
}
function boostArcSpeed(arc) {
  if (arc.boosted) return;
  arc.boosted = true;
  const t = Math.min(0.99, arc.elapsed / arc.duration);
  arc.duration *= SOLO_SPEED_MULTIPLIER;
  arc.elapsed = t * arc.duration;
}

function attachSquadCopiesToHost(sourceBall, sourceSquad, hostBall) {
  const dx = hostBall.targetX - hostBall.startX;
  const dy = hostBall.targetY - hostBall.startY;
  const len = Math.hypot(dx, dy) || 1;
  if (!Array.isArray(hostBall.squadElements)) hostBall.squadElements = [hostBall.element];

  for (const copyElement of sourceSquad) {
    const slotIndex = hostBall.squadElements.length;
    hostBall.squadElements.push(copyElement);

    const side = slotIndex % 2 === 1 ? 1 : -1;
    const ring = Math.ceil(slotIndex / 2);
    const offset = side * ring * 12;

    const perpX = (-dy / len) * offset;
    const perpY = (dx / len) * offset;

    const copy = createArcEntity(
      sourceBall.ownerId,
      copyElement,
      hostBall.startX + perpX,
      hostBall.startY + perpY,
      hostBall.targetX + perpX,
      hostBall.targetY + perpY,
      hostBall.curve,
      true,
      offset
    );

    const progress = Math.min(0.98, hostBall.elapsed / hostBall.duration);
    copy.duration = hostBall.duration;
    copy.elapsed = progress * copy.duration;
    const pos = evaluateCircularArcPoint(copy.startX, copy.startY, copy.targetX, copy.targetY, copy.curve, progress);
    copy.x = pos.x;
    copy.y = pos.y;
    copy.trail = [{ x: sourceBall.x, y: sourceBall.y }, { x: pos.x, y: pos.y }];
  }
}

function updateProximityCopies() {
  const primaries = Array.from(state.arcProjectiles.values()).filter((a) => !a.isCopy);

  for (let i = 0; i < primaries.length; i++) {
    const a = primaries[i];
    if (!a.pairedWith) a.pairedWith = new Set();
    if (!Array.isArray(a.squadElements)) a.squadElements = [a.element];

    for (let j = i + 1; j < primaries.length; j++) {
      const b = primaries[j];
      if (!b.pairedWith) b.pairedWith = new Set();
      if (!Array.isArray(b.squadElements)) b.squadElements = [b.element];
      if (a.pairedWith.has(b.id) || b.pairedWith.has(a.id)) continue;

      const hasDifferentElement = a.squadElements.some((el) => !b.squadElements.includes(el))
        || b.squadElements.some((el) => !a.squadElements.includes(el));
      if (!hasDifferentElement) continue;

      if (Math.hypot(a.x - b.x, a.y - b.y) <= PROXIMITY_COPY_RADIUS) {
        a.pairedWith.add(b.id);
        b.pairedWith.add(a.id);

        boostArcSpeed(a);
        boostArcSpeed(b);

        const squadASnapshot = [...a.squadElements];
        const squadBSnapshot = [...b.squadElements];

        attachSquadCopiesToHost(a, squadASnapshot, b);
        attachSquadCopiesToHost(b, squadBSnapshot, a);
      }
    }
  }
}

export function updateArcProjectiles(deltaSeconds, now) {
  updateProximityCopies();

  for (const [id, arc] of state.arcProjectiles) {
    arc.elapsed += deltaSeconds;
    const t = Math.min(1, arc.elapsed / arc.duration);
    const pos = evaluateCircularArcPoint(arc.startX, arc.startY, arc.targetX, arc.targetY, arc.curve, t);
    arc.x = pos.x;
    arc.y = pos.y;
    if (!Array.isArray(arc.trail)) arc.trail = [];
    arc.trail.push({ x: pos.x, y: pos.y });
    if (arc.trail.length > 16) arc.trail.shift();

    if (checkProjectileCollisionAt(arc, arc.x, arc.y, PROJECTILE_RADIUS, now)) {
      state.arcProjectiles.delete(id);
      continue;
    }

    if (t >= 1) {
      checkProjectileCollisionAt(arc, arc.targetX, arc.targetY, ARC_IMPACT_RADIUS, now);
      state.arcProjectiles.delete(id);
    }
  }
}

export function drawArcTrajectory(ctx, startX, startY, rawTargetX, rawTargetY, curve, isBurst = false, element = state.selectedElement) {
  const target = clampArcTarget(startX, startY, rawTargetX, rawTargetY);
  const normCurve = normalizeArcCurve(curve);
  const segments = 36;
  const dx = target.x - startX;
  const dy = target.y - startY;
  const dist = Math.hypot(dx, dy);
  const baseAngle = Math.atan2(dy, dx);
  const offsets = isBurst ? [-BURST_SPREAD_RAD, 0, BURST_SPREAD_RAD] : Array.of(0);

  ctx.save();
  for (const off of offsets) {
    const tx = startX + Math.cos(baseAngle + off) * dist;
    const ty = startY + Math.sin(baseAngle + off) * dist;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const pt = evaluateCircularArcPoint(startX, startY, tx, ty, normCurve, i / segments);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, ARC_IMPACT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const label = `${MODE_LABELS[String(normCurve)] || 'Straight Line'}${isBurst ? ' • 3x Burst' : ''}`;
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, target.x, target.y - ARC_IMPACT_RADIUS - 8);
  ctx.restore();

  const cost = computeSpellCost('elemental-projectile', { dist, curve: normCurve, burst: isBurst });
  drawSpellCostTag(ctx, target.x, target.y + ARC_IMPACT_RADIUS + 8, element, cost);
}

export function drawArcProjectiles(ctx) {
  for (const arc of state.arcProjectiles.values()) {
    const color = ELEMENT_COLORS[arc.element] || '#f8fafc';
    const trail = arc.trail || [];

    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i++) {
        const ratio = i / trail.length;
        ctx.save();
        ctx.globalAlpha = ratio * 0.55;
        ctx.strokeStyle = color;
        ctx.lineWidth = 10 * ratio;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(arc.x, arc.y, PROJECTILE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
