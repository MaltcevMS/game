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

const MERGE_TRIGGER_RADIUS = 64;
const MERGE_DURATION_SEC = 0.09;
const SOLO_SPEED_MULTIPLIER = 1 / 3;

const lastCastAt = new Map();
let nextArcId = 1;

export function normalizeArcCurve(value) {
  if (!Number.isFinite(value)) return 0;
  if (Math.abs(value) < 0.04) return 0;
  const sign = value < 0 ? -1 : 1;
  const mag = Math.min(ARC_CURVE_MAX, Math.round(Math.abs(value) * 100) / 100);
  return sign * mag;
}

export function stepArcCurve(current, deltaY) {
  const dir = deltaY > 0 ? 1 : -1;
  const step = 0.15;
  const cur = normalizeArcCurve(current);

  if ((cur > 0 && dir < 0 && cur <= step + 0.01) || (cur < 0 && dir > 0 && cur >= -step - 0.01)) {
    return 0;
  }

  const next = Math.round((cur + dir * step) * 100) / 100;
  return normalizeArcCurve(Math.max(-ARC_CURVE_MAX, Math.min(ARC_CURVE_MAX, next)));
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

function spawnMultipliedPairAlongPath(arc, mergeX, mergeY) {
  const dx = arc.targetX - mergeX;
  const dy = arc.targetY - mergeY;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;

  const sideOffset = 9;
  const perpX = (-dy / len) * sideOffset;
  const perpY = (dx / len) * sideOffset;

  createArcEntity(arc.ownerId, arc.element, mergeX + perpX, mergeY + perpY, arc.targetX + perpX, arc.targetY + perpY, arc.curve, true);
  createArcEntity(arc.ownerId, arc.element, mergeX - perpX, mergeY - perpY, arc.targetX - perpX, arc.targetY - perpY, arc.curve, true);
}

function updateProximityMerges(deltaSeconds) {
  const candidates = Array.from(state.arcProjectiles.values()).filter((a) => a.canSplit && !a.mergeState);
  const visited = new Set();

  for (const seed of candidates) {
    if (visited.has(seed.id)) continue;
    const cluster = [];
    const queue = [seed];
    visited.add(seed.id);

    while (queue.length > 0) {
      const cur = queue.shift();
      cluster.push(cur);
      for (const other of candidates) {
        if (visited.has(other.id)) continue;
        if (Math.hypot(cur.x - other.x, cur.y - other.y) <= MERGE_TRIGGER_RADIUS) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    if (cluster.length < 2) continue;
    const distinctElements = new Set(cluster.map((c) => c.element));
    if (distinctElements.size < 2) continue;

    const mergeX = cluster.reduce((sum, c) => sum + c.x, 0) / cluster.length;
    const mergeY = cluster.reduce((sum, c) => sum + c.y, 0) / cluster.length;
    const memberIds = cluster.map((c) => c.id);

    cluster.forEach((member, idx) => {
      member.mergeState = {
        memberIds,
        isPrimary: idx === 0,
        fromX: member.x,
        fromY: member.y,
        mergeX,
        mergeY,
        elapsed: 0
      };
    });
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
      if (ms.isPrimary) {
        for (const memberId of ms.memberIds) {
          const member = state.arcProjectiles.get(memberId);
          if (member) spawnMultipliedPairAlongPath(member, ms.mergeX, ms.mergeY);
        }
      }
      for (const memberId of ms.memberIds) {
        state.arcProjectiles.delete(memberId);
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
