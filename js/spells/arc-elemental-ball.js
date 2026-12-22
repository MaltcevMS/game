import {
  PLAYER_SIZE, PROJECTILE_RADIUS, ARC_SPEED,
  ARC_MIN_FLIGHT_SEC, ARC_MAX_FLIGHT_SEC, ARC_MAX_RANGE,
  ARC_PEAK_HEIGHT, ARC_IMPACT_RADIUS, ARC_COOLDOWN_MS, ELEMENT_COLORS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';

export function canCastArcBall(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastArcAt ?? -Infinity) >= ARC_COOLDOWN_MS;
}

export function spawnArcBall(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
  if (!canCastArcBall(player, now)) return false;

  const scene = getActiveScene();
  const rawDx = targetX - player.x;
  const rawDy = targetY - player.y;
  const rawDist = Math.hypot(rawDx, rawDy);
  const angle = rawDist > 0.001 ? Math.atan2(rawDy, rawDx) : player.angle;
  const clampedDist = Math.min(rawDist, ARC_MAX_RANGE);

  const endX = Math.max(0, Math.min(scene.width, player.x + Math.cos(angle) * clampedDist));
  const endY = Math.max(0, Math.min(scene.height, player.y + Math.sin(angle) * clampedDist));

  const startX = player.x + Math.cos(angle) * (PLAYER_SIZE / 2);
  const startY = player.y + Math.sin(angle) * (PLAYER_SIZE / 2);
  const flightDist = Math.hypot(endX - startX, endY - startY);
  const duration = Math.max(ARC_MIN_FLIGHT_SEC, Math.min(ARC_MAX_FLIGHT_SEC, flightDist / ARC_SPEED));
  const peakHeight = ARC_PEAK_HEIGHT * (0.45 + 0.55 * (clampedDist / ARC_MAX_RANGE));

  player.lastArcAt = now;
  player.angle = angle;

  const castNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, castNumber);
  const id = `arc:${player.id}:${castNumber}`;

  state.arcProjectiles.set(id, {
    id,
    ownerId: player.id,
    element,
    startX,
    startY,
    endX,
    endY,
    x: startX,
    y: startY,
    z: 0,
    peakHeight,
    elapsed: 0,
    duration
  });

  return true;
}

export function updateArcProjectiles(deltaSeconds, now) {
  for (const [id, arc] of state.arcProjectiles) {
    arc.elapsed += deltaSeconds;
    const t = Math.max(0, Math.min(1, arc.elapsed / arc.duration));

    arc.x = arc.startX + (arc.endX - arc.startX) * t;
    arc.y = arc.startY + (arc.endY - arc.startY) * t;
    arc.z = 4 * arc.peakHeight * t * (1 - t);

    if (t >= 1) {
      state.arcProjectiles.delete(id);
      if (!state.hostConn) {
        const owner = state.players.get(arc.ownerId) || { id: arc.ownerId, petrifiedUntil: 0 };
        owner.lastAoeAt = -Infinity;
        spawnAoe(owner, arc.element, arc.endX, arc.endY, now);
        const latestAoe = Array.from(state.aoes.values()).pop();
        if (latestAoe) latestAoe.radius = ARC_IMPACT_RADIUS;
      }
    }
  }
}

export function drawArcProjectiles(ctx) {
  for (const arc of state.arcProjectiles.values()) {
    const color = ELEMENT_COLORS[arc.element] || '#f8fafc';
    const heightRatio = arc.peakHeight > 0 ? arc.z / arc.peakHeight : 0;
    const scale = 1 + heightRatio * 0.45;
    const radius = PROJECTILE_RADIUS * scale;

    ctx.save();

    // Target landing reticle ring
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(arc.endX, arc.endY, ARC_IMPACT_RADIUS * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ground shadow directly below the airborne projectile
    ctx.globalAlpha = 0.35 * (1 - heightRatio * 0.4);
    ctx.fillStyle = '#05070c';
    ctx.beginPath();
    ctx.ellipse(arc.x, arc.y, radius * 0.9, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Elevated glowing orb at (x, y - z)
    const drawY = arc.y - arc.z;
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(arc.x, drawY, radius * 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(arc.x, drawY, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(arc.x, drawY, radius * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
