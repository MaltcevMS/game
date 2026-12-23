import {
  ELEMENT_COLORS, ARC_SPEED, ARC_MIN_FLIGHT_SEC, ARC_MAX_FLIGHT_SEC,
  ARC_MAX_RANGE, ARC_IMPACT_RADIUS, ARC_COOLDOWN_MS, PLAYER_HIT_RADIUS
} from '../config.js';
import { state } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

export const ARC_CURVE_MIN = 0.25;
export const ARC_CURVE_MAX = 1.35;
export const ARC_CURVE_DEFAULT = 0.85;

const lastCastAt = new Map();
let nextArcId = 1;

export function normalizeArcCurve(value) {
  const sign = value < 0 ? -1 : 1;
  const mag = Math.max(ARC_CURVE_MIN, Math.min(ARC_CURVE_MAX, Math.abs(value)));
  return sign * mag;
}

export function stepArcCurve(current, deltaY) {
  const dir = deltaY > 0 ? 1 : -1;
  const step = 0.14;
  let next = current + dir * step;
  if (Math.abs(next) < ARC_CURVE_MIN) {
    next = (current >= 0 ? -1 : 1) * ARC_CURVE_MIN;
  }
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
  const dx = targetX - startX;
  const dy = targetY - startY;
  const chord = Math.hypot(dx, dy);
  if (chord < 1) return { x: startX, y: startY };

  const midX = (startX + targetX) * 0.5;
  const midY = (startY + targetY) * 0.5;
  const nx = -dy / chord;
  const ny = dx / chord;

  // Sagitta h = curve * (chord / 2); curve = ±1 produces an exact semicircle
  const h = curve * (chord * 0.5);
  const absH = Math.abs(h);
  const halfChord = chord * 0.5;
  const R = (halfChord * halfChord + absH * absH) / (2 * absH);
  const sign = h >= 0 ? 1 : -1;

  const cx = midX - nx * sign * (R - absH);
  const cy = midY - ny * sign * (R - absH);

  const a0 = Math.atan2(startY - cy, startX - cx);
  const a1 = Math.atan2(targetY - cy, targetX - cx);
  let sweep = a1 - a0;
  if (sign > 0 && sweep <= 0) sweep += Math.PI * 2;
  if (sign < 0 && sweep >= 0) sweep -= Math.PI * 2;

  const angle = a0 + sweep * t;
  return { x: cx + Math.cos(angle) * R, y: cy + Math.sin(angle) * R };
}

export function spawnArcBall(player, element, rawTargetX, rawTargetY, curve = ARC_CURVE_DEFAULT, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (now - (lastCastAt.get(player.id) || 0) < ARC_COOLDOWN_MS) return false;
  lastCastAt.set(player.id, now);

  const clamped = clampArcTarget(player.x, player.y, rawTargetX, rawTargetY);
  const normalizedCurve = normalizeArcCurve(curve);
  const chord = Math.hypot(clamped.x - player.x, clamped.y - player.y);
  const arcLength = chord * (1 + 0.55 * Math.abs(normalizedCurve));
  const duration = Math.max(ARC_MIN_FLIGHT_SEC, Math.min(ARC_MAX_FLIGHT_SEC, arcLength / ARC_SPEED));

  const id = `arc-${player.id}-${nextArcId++}`;
  state.arcProjectiles.set(id, {
    id,
    ownerId: player.id,
    element,
    startX: player.x,
    startY: player.y,
    targetX: clamped.x,
    targetY: clamped.y,
    curve: normalizedCurve,
    x: player.x,
    y: player.y,
    elapsed: 0,
    duration,
    trail: [{ x: player.x, y: player.y }]
  });
  return true;
}

function triggerArcImpact(arc, now) {
  const scene = getActiveScene();
  if (scene.boss && Math.hypot(arc.targetX - scene.boss.x, arc.targetY - scene.boss.y) <= ARC_IMPACT_RADIUS + scene.boss.radius) {
    if (typeof scene.onBossHit === 'function') scene.onBossHit(arc.element, arc.targetX, arc.targetY, now);
    state.floatingDamage.set(`dmg-${arc.id}`, {
      id: `dmg-${arc.id}`, element: arc.element, x: arc.targetX, y: arc.targetY, startTime: now, duration: 900
    });
  }
  for (const target of state.players.values()) {
    if (target.id === arc.ownerId) continue;
    if (Math.hypot(arc.targetX - target.x, arc.targetY - target.y) <= ARC_IMPACT_RADIUS + PLAYER_HIT_RADIUS) {
      target.hitUntil = now + 180;
    }
  }
}

export function updateArcProjectiles(deltaSeconds, now) {
  for (const [id, arc] of state.arcProjectiles) {
    arc.elapsed += deltaSeconds;
    const t = Math.min(1, arc.elapsed / arc.duration);
    const pos = evaluateCircularArcPoint(arc.startX, arc.startY, arc.targetX, arc.targetY, arc.curve, t);
    arc.x = pos.x;
    arc.y = pos.y;
    if (!Array.isArray(arc.trail)) arc.trail = [];
    arc.trail.push({ x: pos.x, y: pos.y });
    if (arc.trail.length > 14) arc.trail.shift();

    if (t >= 1) {
      triggerArcImpact(arc, now);
      state.arcProjectiles.delete(id);
    }
  }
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
