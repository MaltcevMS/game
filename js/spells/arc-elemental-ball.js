import {
  ELEMENT_COLORS, ARC_SPEED, ARC_MIN_FLIGHT_SEC, ARC_MAX_FLIGHT_SEC,
  ARC_MAX_RANGE, ARC_IMPACT_RADIUS, ARC_COOLDOWN_MS, PROJECTILE_RADIUS, PLAYER_HIT_RADIUS
} from '../config.js';
import { state } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';

export const ARC_CURVE_MIN = 0.0;
export const ARC_CURVE_MAX = 1.0;
export const ARC_CURVE_DEFAULT = 0.0;

const MERGE_TRIGGER_RADIUS = 58;
const MERGE_DURATION_SEC = 0.09;
const SOLO_SPEED_MULTIPLIER = 1 / 3;

const lastCastAt = new Map();
let nextArcId = 1;

export function normalizeArcCurve(value) {
  if (!Number.isFinite(value)) return ARC_CURVE_DEFAULT;
  if (Math.abs(value) < 0.02) return 0;
  const sign = value < 0 ? -1 : 1;
  const mag = Math.min(ARC_CURVE_MAX, Math.abs(value));
  return sign * mag;
}

export function stepArcCurve(current, deltaY) {
  const dir = deltaY > 0 ? 1 : -1;
  const step = 0.15;
  const next = Math.round((current + dir * step) * 100) / 100;
  if (Math.abs(next) < 0.05) return 0;
  return Math.max(-ARC_CURVE_MAX, Math.min(ARC_CURVE_MAX, next));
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
  if (Math.abs(normCurve) < 0.01) {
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
  const nx = -dy / chord;
  const ny = dx / chord;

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

function createArcEntity(ownerId, element, startX, startY, targetX, targetY, curve, isCombined = false) {
  const normalizedCurve = normalizeArcCurve(curve);
  const chord = Math.hypot(targetX - startX, targetY - startY);
  const arcLength = chord * (1 + 0.57 * Math.abs(normalizedCurve));

  const speed = isCombined ? ARC_SPEED : ARC_SPEED * SOLO_SPEED_MULTIPLIER;
  const minSec = isCombined ? ARC_MIN_FLIGHT_SEC : ARC_MIN_FLIGHT_SEC * 3;
  const maxSec = isCombined ? ARC_MAX_FLIGHT_SEC : ARC_MAX_FLIGHT_SEC * 3;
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
    canSplit: !isCombined,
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
  createArcEntity(player.id, element, player.x, player.y, clamped.x, clamped.y, curve, false);
  return true;
}
function triggerArcImpact(arc, now) {
  if (state.hostConn) return;
  const scene = getActiveScene();
  const hitRadius = ARC_IMPACT_RADIUS;

  if (state.activeSceneId === 'pvp-arena') {
    hitPvpPropAt(arc.targetX, arc.targetY, hitRadius, arc.element, now);
    for (const p of state.players.values()) {
      if (p.id !== arc.ownerId && !(p.deadUntil > now)
        && Math.hypot(arc.targetX - p.x, arc.targetY - p.y) <= PLAYER_HIT_RADIUS + hitRadius) {
        damagePvpPlayer(p, arc.ownerId, arc.element, arc.targetX, arc.targetY, now, 1);
        return;
      }
    }
  }

  const projLike = {
    id: arc.id,
    x: arc.targetX,
    y: arc.targetY,
    vx: arc.targetX - arc.startX,
    vy: arc.targetY - arc.startY,
    element: arc.element,
    radius: hitRadius
  };

  let closestTarget = null;
  let closestDist = Infinity;
  for (const t of scene.targets || []) {
    const dist = Math.hypot(arc.targetX - t.x, arc.targetY - t.y);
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
      x: arc.targetX,
      y: arc.targetY,
      startTime: now,
      duration: 900
    });
    return;
  }

  const boss = scene.boss;
  if (boss && Math.hypot(arc.targetX - boss.x, arc.targetY - boss.y) <= boss.radius + hitRadius) {
    const blocked = scene.onProjectileHitBoss?.(projLike, now);
    if (!blocked) {
      const hitId = `${arc.id}:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element: arc.element,
        x: arc.targetX,
        y: arc.targetY,
        startTime: now,
        duration: 900
      });
    }
  }
}

function getArcHeading(arc) {
  const trail = arc.trail || [];
  if (trail.length >= 2) {
    const prev = trail[Math.max(0, trail.length - 3)];
    const last = trail[trail.length - 1];
    const dist = Math.hypot(last.x - prev.x, last.y - prev.y);
    if (dist > 0.5) return { x: (last.x - prev.x) / dist, y: (last.y - prev.y) / dist };
  }
  const dx = arc.targetX - arc.startX;
  const dy = arc.targetY - arc.startY;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function spawnSplitWaveFromMerge(a, b, mergeX, mergeY) {
  const dirA = getArcHeading(a);
  const dirB = getArcHeading(b);
  const sumX = dirA.x + dirB.x;
  const sumY = dirA.y + dirB.y;
  const forwardAngle = Math.hypot(sumX, sumY) > 0.05
    ? Math.atan2(sumY, sumX)
    : Math.atan2(dirA.y, dirA.x) + Math.PI / 2;

  const distA = Math.hypot(a.targetX - mergeX, a.targetY - mergeY);
  const distB = Math.hypot(b.targetX - mergeX, b.targetY - mergeY);
  const travelDist = Math.max(210, Math.min(ARC_MAX_RANGE, (distA + distB) * 0.65));

  const magA = Math.abs(a.curve) < 0.05 ? 0 : Math.max(0.45, Math.abs(a.curve));
  const magB = Math.abs(b.curve) < 0.05 ? 0 : Math.max(0.45, Math.abs(b.curve));
  const spread = (magA === 0 && magB === 0) ? 0.78 : 0.90;

  const leftAngle = forwardAngle - spread;
  const rightAngle = forwardAngle + spread;
  const sideOffset = 8;

  // Pair 1 (side-by-side a.element + b.element) flying opposite left, preserving each ball's straight/curved profile
  const lPerpX = -Math.sin(leftAngle) * sideOffset;
  const lPerpY = Math.cos(leftAngle) * sideOffset;
  const leftX = mergeX + Math.cos(leftAngle) * travelDist;
  const leftY = mergeY + Math.sin(leftAngle) * travelDist;
  createArcEntity(a.ownerId, a.element, mergeX + lPerpX, mergeY + lPerpY, leftX + lPerpX, leftY + lPerpY, -magA, true);
  createArcEntity(b.ownerId, b.element, mergeX - lPerpX, mergeY - lPerpY, leftX - lPerpX, leftY - lPerpY, -magB, true);

  // Pair 2 (side-by-side a.element + b.element) flying opposite right, preserving each ball's straight/curved profile
  const rPerpX = -Math.sin(rightAngle) * sideOffset;
  const rPerpY = Math.cos(rightAngle) * sideOffset;
  const rightX = mergeX + Math.cos(rightAngle) * travelDist;
  const rightY = mergeY + Math.sin(rightAngle) * travelDist;
  createArcEntity(a.ownerId, a.element, mergeX + rPerpX, mergeY + rPerpY, rightX + rPerpX, rightY + rPerpY, magA, true);
  createArcEntity(b.ownerId, b.element, mergeX - rPerpX, mergeY - rPerpY, rightX - rPerpX, rightY - rPerpY, magB, true);
}

function updateProximityMerges(deltaSeconds) {
  const active = Array.from(state.arcProjectiles.values());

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
  ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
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
    ctx.arc(arc.x, arc.y, PROJECTILE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
