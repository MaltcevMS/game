import {
  ELEMENT_COLORS, ARC_SPEED, ARC_MIN_FLIGHT_SEC, ARC_MAX_FLIGHT_SEC,
  ARC_MAX_RANGE, ARC_IMPACT_RADIUS, ARC_COOLDOWN_MS
} from '../config.js';
import { state } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

export const ARC_CURVE_MIN = 0.10;
export const ARC_CURVE_MAX = 1.0;
export const ARC_CURVE_DEFAULT = 0.65;

const MERGE_TRIGGER_RADIUS = 58;
const MERGE_DURATION_SEC = 0.09;

const lastCastAt = new Map();
let nextArcId = 1;

export function normalizeArcCurve(value) {
  const sign = value < 0 ? -1 : 1;
  const mag = Math.max(ARC_CURVE_MIN, Math.min(ARC_CURVE_MAX, Math.abs(value)));
  return sign * mag;
}

export function stepArcCurve(current, deltaY) {
  const dir = deltaY > 0 ? 1 : -1;
  const step = 0.12;
  const raw = current + dir * step;

  if (current > 0 && raw < ARC_CURVE_MIN) return -ARC_CURVE_MIN;
  if (current < 0 && raw > -ARC_CURVE_MIN) return ARC_CURVE_MIN;

  return Math.max(-ARC_CURVE_MAX, Math.min(ARC_CURVE_MAX, raw));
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
  const dx = targetX - startX;
  const dy = targetY - startY;
  const chord = Math.hypot(dx, dy);
  if (chord < 1) return { x: startX, y: startY };

  const clampedT = Math.max(0, Math.min(1, t));
  const normCurve = normalizeArcCurve(curve);
  const sign = normCurve >= 0 ? 1 : -1;
  const absCurve = Math.abs(normCurve);

  // Sagitta h = absCurve * (chord / 2); absCurve = 1.0 is an exact semicircle
  const halfChord = chord * 0.5;
  const absH = absCurve * halfChord;
  const R = (halfChord * halfChord + absH * absH) / (2 * absH);

  const midX = (startX + targetX) * 0.5;
  const midY = (startY + targetY) * 0.5;
  const nx = -dy / chord;
  const ny = dx / chord;

  // Circle center is offset opposite the bulge side (+sign * nx)
  const cx = midX - nx * sign * (R - absH);
  const cy = midY - ny * sign * (R - absH);

  // Anchor directly at startAngle (player position) so t=0 is always (startX, startY)
  const startAngle = Math.atan2(startY - cy, startX - cx);
  const totalSweep = -sign * (4 * Math.atan(absCurve));
  const angle = startAngle + totalSweep * clampedT;

  return {
    x: cx + Math.cos(angle) * R,
    y: cy + Math.sin(angle) * R
  };
}

function createArcEntity(ownerId, element, startX, startY, targetX, targetY, curve, canSplit = true) {
  const normalizedCurve = normalizeArcCurve(curve);
  const chord = Math.hypot(targetX - startX, targetY - startY);
  const arcLength = chord * (1 + 0.57 * Math.abs(normalizedCurve));
  const duration = Math.max(ARC_MIN_FLIGHT_SEC, Math.min(ARC_MAX_FLIGHT_SEC, arcLength / ARC_SPEED));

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
    canSplit,
    mergeState: null,
    trail: [{ x: startX, y: startY }]
  };
  state.arcProjectiles.set(id, entity);
  return entity;
}

export function spawnArcBall(player, element, rawTargetX, rawTargetY, curve = ARC_CURVE_DEFAULT, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (now - (lastCastAt.get(player.id) || 0) < ARC_COOLDOWN_MS) return false;
  lastCastAt.set(player.id, now);

  const clamped = clampArcTarget(player.x, player.y, rawTargetX, rawTargetY);
  createArcEntity(player.id, element, player.x, player.y, clamped.x, clamped.y, curve, true);
  return true;
}
function triggerArcImpact(arc, now) {
  const scene = getActiveScene();

  // Damage boss (no friendly fire to players)
  if (scene.boss && Math.hypot(arc.targetX - scene.boss.x, arc.targetY - scene.boss.y) <= ARC_IMPACT_RADIUS + scene.boss.radius) {
    if (typeof scene.onBossHit === 'function') scene.onBossHit(arc.element, arc.targetX, arc.targetY, now);
    else if (typeof scene.damageBoss === 'function') scene.damageBoss(1, arc.element, arc.targetX, arc.targetY, now);
    else if (typeof scene.boss.hp === 'number') scene.boss.hp = Math.max(0, scene.boss.hp - 1);

    state.floatingDamage.set(`dmg-${arc.id}`, {
      id: `dmg-${arc.id}`, element: arc.element, x: arc.targetX, y: arc.targetY, startTime: now, duration: 900
    });
  }

  // Damage training dummies in Dummy Room (supports Array or Map)
  const dummyList = Array.isArray(scene.dummies)
    ? scene.dummies
    : scene.dummies instanceof Map ? Array.from(scene.dummies.values()) : [];

  for (const dummy of dummyList) {
    const dummyRadius = dummy.radius ?? 26;
    if (Math.hypot(arc.targetX - dummy.x, arc.targetY - dummy.y) <= ARC_IMPACT_RADIUS + dummyRadius) {
      if (typeof scene.onDummyHit === 'function') scene.onDummyHit(dummy, arc.element, now);
      else {
        dummy.damage = (dummy.damage || 0) + 1;
        dummy.totalDamage = (dummy.totalDamage || 0) + 1;
        dummy.hitCount = (dummy.hitCount || 0) + 1;
        dummy.hitUntil = now + 180;
      }
      state.floatingDamage.set(`dmg-${arc.id}-${dummy.id || dummy.x}`, {
        id: `dmg-${arc.id}-${dummy.id || dummy.x}`, element: arc.element, x: dummy.x, y: dummy.y, startTime: now, duration: 900
      });
    }
  }
}

function spawnSplitWaveFromMerge(a, b, mergeX, mergeY) {
  const avgTargetX = (a.targetX + b.targetX) * 0.5;
  const avgTargetY = (a.targetY + b.targetY) * 0.5;
  const baseAngle = Math.atan2(avgTargetY - mergeY, avgTargetX - mergeX);
  const forwardDist = Math.max(170, Math.hypot(avgTargetX - mergeX, avgTargetY - mergeY));
  const mag = Math.max(0.75, Math.min(ARC_CURVE_MAX, (Math.abs(a.curve) + Math.abs(b.curve)) * 0.5));

  // Left pair: both elements arc outward to the left (-mag) on nested parallel curves
  const leftAngle = baseAngle - 0.36;
  const leftX1 = mergeX + Math.cos(leftAngle - 0.06) * forwardDist;
  const leftY1 = mergeY + Math.sin(leftAngle - 0.06) * forwardDist;
  const leftX2 = mergeX + Math.cos(leftAngle + 0.06) * (forwardDist * 0.92);
  const leftY2 = mergeY + Math.sin(leftAngle + 0.06) * (forwardDist * 0.92);

  // Right pair: copies of both elements arc outward to the right (+mag) on nested parallel curves
  const rightAngle = baseAngle + 0.36;
  const rightX1 = mergeX + Math.cos(rightAngle + 0.06) * forwardDist;
  const rightY1 = mergeY + Math.sin(rightAngle + 0.06) * forwardDist;
  const rightX2 = mergeX + Math.cos(rightAngle - 0.06) * (forwardDist * 0.92);
  const rightY2 = mergeY + Math.sin(rightAngle - 0.06) * (forwardDist * 0.92);

  createArcEntity(a.ownerId, a.element, mergeX, mergeY, leftX1, leftY1, -mag, false);
  createArcEntity(b.ownerId, b.element, mergeX, mergeY, leftX2, leftY2, -Math.max(ARC_CURVE_MIN, mag - 0.12), false);

  createArcEntity(a.ownerId, a.element, mergeX, mergeY, rightX1, rightY1, mag, false);
  createArcEntity(b.ownerId, b.element, mergeX, mergeY, rightX2, rightY2, Math.max(ARC_CURVE_MIN, mag - 0.12), false);
}

function updateProximityMerges(deltaSeconds) {
  const active = Array.from(state.arcProjectiles.values());

  // 1. Detect close pairs of different elements and initiate pull-to-center merge
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    if (!a.canSplit || a.mergeState) continue;

    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      if (!b.canSplit || b.mergeState || a.element === b.element) continue;

      if (Math.hypot(a.x - b.x, a.y - b.y) <= MERGE_TRIGGER_RADIUS) {
        const mergeX = (a.x + b.x) * 0.5;
        const mergeY = (a.y + b.y) * 0.5;
        a.mergeState = { partnerId: b.id, isPrimary: true, fromX: a.x, fromY: a.y, mergeX, mergeY, elapsed: 0 };
        b.mergeState = { partnerId: a.id, isPrimary: false, fromX: b.x, fromY: b.y, mergeX, mergeY, elapsed: 0 };
        break;
      }
    }
  }

  // 2. Advance active merges and split into 4 orbs once they meet in the center
  for (const [id, arc] of state.arcProjectiles) {
    if (!arc.mergeState) continue;
    const ms = arc.mergeState;
    ms.elapsed += deltaSeconds;
    const t = Math.min(1, ms.elapsed / MERGE_DURATION_SEC);
    arc.x = ms.fromX + (ms.mergeX - ms.fromX) * t;
    arc.y = ms.fromY + (ms.mergeY - ms.fromY) * t;
    arc.trail.push({ x: arc.x, y: arc.y });
    if (arc.trail.length > 16) arc.trail.shift();

    if (t >= 1) {
      const partner = state.arcProjectiles.get(ms.partnerId);
      state.arcProjectiles.delete(id);
      if (partner) state.arcProjectiles.delete(partner.id);
      if (ms.isPrimary && partner) {
        spawnSplitWaveFromMerge(arc, partner, ms.mergeX, ms.mergeY);
      }
    }
  }
}

export function updateArcProjectiles(deltaSeconds, now) {
  for (const [id, arc] of state.arcProjectiles) {
    if (arc.mergeState) continue;
    arc.elapsed += deltaSeconds;
    const t = Math.min(1, arc.elapsed / arc.duration);
    const pos = evaluateCircularArcPoint(arc.startX, arc.startY, arc.targetX, arc.targetY, arc.curve, t);
    arc.x = pos.x;
    arc.y = pos.y;
    if (!Array.isArray(arc.trail)) arc.trail = [];
    arc.trail.push({ x: pos.x, y: pos.y });
    if (arc.trail.length > 16) arc.trail.shift();

    if (t >= 1) {
      triggerArcImpact(arc, now);
      state.arcProjectiles.delete(id);
    }
  }

  updateProximityMerges(deltaSeconds);
}

export function drawArcTrajectory(ctx, startX, startY, rawTargetX, rawTargetY, curve) {
  const target = clampArcTarget(startX, startY, rawTargetX, rawTargetY);
  const normCurve = normalizeArcCurve(curve);
  const segments = 28;

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  for (let i = 0; i <= segments; i++) {
    const pt = evaluateCircularArcPoint(startX, startY, target.x, target.y, normCurve, i / segments);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(target.x, target.y, ARC_IMPACT_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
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
    ctx.arc(arc.x, arc.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
