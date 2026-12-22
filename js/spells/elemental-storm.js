import { ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';

const STORM_RADIUS = 115;
const STORM_DURATION_MS = 2400;
const STORM_INTERVAL_MS = 320;
const STORM_COOLDOWN_MS = 1200;

export function canCastStorm(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastStormAt ?? -Infinity) >= STORM_COOLDOWN_MS;
}

export function spawnStorm(player, element, x, y, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!canCastStorm(player, now)) return false;

  const scene = getActiveScene();
  const clampedX = Math.max(0, Math.min(scene.width, x));
  const clampedY = Math.max(0, Math.min(scene.height, y));

  player.lastStormAt = now;
  player.angle = Math.atan2(clampedY - player.y, clampedX - player.x);

  const castNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, castNumber);
  const id = `storm:${player.id}:${castNumber}`;

  state.storms.set(id, {
    id,
    ownerId: player.id,
    element,
    x: clampedX,
    y: clampedY,
    radius: STORM_RADIUS,
    startTime: now,
    duration: STORM_DURATION_MS,
    nextDropAt: now
  });

  return true;
}

export function updateStorms(now) {
  for (const [id, storm] of state.storms) {
    if (now - storm.startTime >= storm.duration) {
      state.storms.delete(id);
      continue;
    }
    if (now >= storm.nextDropAt) {
      storm.nextDropAt += STORM_INTERVAL_MS;
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (storm.radius * 0.8);
      const dropX = storm.x + Math.cos(angle) * dist;
      const dropY = storm.y + Math.sin(angle) * dist;
      const owner = state.players.get(storm.ownerId) || { id: storm.ownerId, petrifiedUntil: 0 };
      const prevAoeAt = owner.lastAoeAt;
      owner.lastAoeAt = -Infinity;
      spawnAoe(owner, storm.element, dropX, dropY, now, 34, 320, false);
      owner.lastAoeAt = prevAoeAt;
    }
  }
}

export function drawStorms(ctx, now) {
  for (const storm of state.storms.values()) {
    const remaining = Math.max(0, 1 - (now - storm.startTime) / storm.duration);
    const color = ELEMENT_COLORS[storm.element] || '#f8fafc';
    ctx.save();
    ctx.globalAlpha = 0.16 * Math.min(1, remaining * 3);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.65 * Math.min(1, remaining * 3);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
