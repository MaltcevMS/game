import { ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';
import { computeSpellCost, spendPower, drawSpellCostTag } from '../elemental-power.js';

const WALL_COOLDOWN_MS = 1200;
const WALL_DURATION_MS = 6000;
const PILLAR_RADIUS = 13;
const PILLAR_SPACING = 30;
const RING_COUNT = 8;
const RING_RADIUS = 56;
const ICE_SLOW_RADIUS = 95;

export const WALL_MODES = [3, 4, 5, 6, 'circle'];
export const WALL_MODE_DEFAULT = 3;

export function normalizeWallMode(mode) {
  return WALL_MODES.includes(mode) ? mode : WALL_MODE_DEFAULT;
}

export function stepWallMode(current, deltaY) {
  const norm = normalizeWallMode(current);
  const idx = WALL_MODES.indexOf(norm);
  const dir = deltaY > 0 ? 1 : -1;
  const nextIdx = (idx + dir + WALL_MODES.length) % WALL_MODES.length;
  return WALL_MODES[nextIdx];
}

export function computeWallPillarPoints(centerX, centerY, angle, mode = WALL_MODE_DEFAULT) {
  const norm = normalizeWallMode(mode);
  const points = [];

  if (norm === 'circle') {
    for (let i = 0; i < RING_COUNT; i++) {
      const a = angle + (Math.PI * 2 * i) / RING_COUNT;
      points.push({
        x: centerX + Math.cos(a) * RING_RADIUS,
        y: centerY + Math.sin(a) * RING_RADIUS
      });
    }
    return points;
  }

  const count = Number(norm) || 3;
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * PILLAR_SPACING;
    points.push({
      x: centerX + perpX * offset,
      y: centerY + perpY * offset
    });
  }
  return points;
}

export function spawnWall(player, element, x, y, now = performance.now(), angle = null, mode = WALL_MODE_DEFAULT) {
  if (!player || isPetrified(player, now) || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (now - (player.lastWallAt ?? -Infinity) < WALL_COOLDOWN_MS) return false;

  const dist = Math.hypot(x - player.x, y - player.y);
  const cost = computeSpellCost('elemental-wall', { dist, wallMode: mode });
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  player.lastWallAt = now;

  const scene = getActiveScene();
  const castAngle = Number.isFinite(angle) ? angle : Math.atan2(y - player.y, x - player.x);
  player.angle = castAngle;
  const passable = element === 'fire';
  const rawPoints = computeWallPillarPoints(x, y, castAngle, mode);

  rawPoints.forEach((pt, idx) => {
    const wx = Math.max(PILLAR_RADIUS, Math.min(scene.width - PILLAR_RADIUS, pt.x));
    const wy = Math.max(PILLAR_RADIUS, Math.min(scene.height - PILLAR_RADIUS, pt.y));
    const id = `wall:${player.id}:${now}:${idx}`;
    const wall = {
      id,
      ownerId: player.id,
      element,
      x: wx,
      y: wy,
      radius: PILLAR_RADIUS,
      passable,
      startTime: now,
      duration: WALL_DURATION_MS,
      nextTickAt: now + 350,
      obstacleRef: passable ? null : { x: wx, y: wy, radius: PILLAR_RADIUS, kind: 'wall', wallId: id }
    };
    if (wall.obstacleRef) scene.obstacles.push(wall.obstacleRef);
    state.walls.set(id, wall);
  });

  return true;
}

export function destroyIceWallAt(x, y, radius = 12) {
  const scene = getActiveScene();
  let destroyed = false;
  for (const [id, wall] of state.walls) {
    if (wall.element !== 'water') continue;
    if (Math.hypot(x - wall.x, y - wall.y) <= wall.radius + radius) {
      if (wall.obstacleRef) {
        const idx = scene.obstacles.indexOf(wall.obstacleRef);
        if (idx !== -1) scene.obstacles.splice(idx, 1);
      }
      state.walls.delete(id);
      destroyed = true;
    }
  }
  return destroyed;
}
export function updateZonesAndTerrain(now) {
  const scene = getActiveScene();

  for (const [id, wall] of state.walls) {
    if (now - wall.startTime >= wall.duration) {
      if (wall.obstacleRef) {
        const idx = scene.obstacles.indexOf(wall.obstacleRef);
        if (idx !== -1) scene.obstacles.splice(idx, 1);
      }
      state.walls.delete(id);
      continue;
    }

    if (state.hostConn || now < wall.nextTickAt) continue;
    wall.nextTickAt = now + 500;

    if (wall.element === 'fire') {
      if (state.activeSceneId === 'pvp-arena') {
        hitPvpPropAt(wall.x, wall.y, wall.radius + 8, 'fire', now);
      }
      for (const target of scene.targets || []) {
        if (Math.hypot(wall.x - target.x, wall.y - target.y) <= wall.radius + target.radius) {
          dealSpellDamage(id, 'fire', target.x, target.y, now, 1);
          applyElementStatus(target, 'fire', now, { burnMs: 2500 });
        }
      }
      if (scene.boss && Math.hypot(wall.x - scene.boss.x, wall.y - scene.boss.y) <= wall.radius + scene.boss.radius) {
        dealSpellDamage(id, 'fire', scene.boss.x, scene.boss.y, now, 1);
        applyElementStatus(scene.boss, 'fire', now, { burnMs: 2500 });
      }
      for (const other of state.players.values()) {
        if (other.id === wall.ownerId || other.deadUntil > now) continue;
        if (Math.hypot(wall.x - other.x, wall.y - other.y) <= wall.radius + PLAYER_HIT_RADIUS) {
          applyElementStatus(other, 'fire', now, { burnMs: 2500 });
          if (state.activeSceneId === 'pvp-arena') {
            damagePvpPlayer(other, wall.ownerId, 'fire', other.x, other.y, now, 1);
          }
        }
      }
    } else if (wall.element === 'water') {
      for (const target of scene.targets || []) {
        if (Math.hypot(wall.x - target.x, wall.y - target.y) <= ICE_SLOW_RADIUS + target.radius) {
          applyElementStatus(target, 'water', now, { slowMs: 900 });
        }
      }
      if (scene.boss && Math.hypot(wall.x - scene.boss.x, wall.y - scene.boss.y) <= ICE_SLOW_RADIUS + scene.boss.radius) {
        applyElementStatus(scene.boss, 'water', now, { slowMs: 900 });
      }
      for (const other of state.players.values()) {
        if (other.id === wall.ownerId || other.deadUntil > now) continue;
        if (Math.hypot(wall.x - other.x, wall.y - other.y) <= ICE_SLOW_RADIUS + PLAYER_HIT_RADIUS) {
          applyElementStatus(other, 'water', now, { slowMs: 900 });
        }
      }
    }
  }
}

export function drawWallPreview(ctx, casterX, casterY, targetX, targetY, element, mode = WALL_MODE_DEFAULT) {
  const dist = Math.hypot(targetX - casterX, targetY - casterY);
  const angle = Math.atan2(targetY - casterY, targetX - casterX);
  const points = computeWallPillarPoints(targetX, targetY, angle, mode);
  const color = ELEMENT_COLORS[element] || '#ef4444';
  const verticalSpan = mode === 'circle' ? RING_RADIUS : 22;

  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  for (const pt of points) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, PILLAR_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = mode === 'circle' ? 'Ring (8)' : `${mode} Pillars`;
  ctx.fillText(label, targetX, targetY - verticalSpan - 8);
  ctx.restore();

  const cost = computeSpellCost('elemental-wall', { dist, wallMode: mode });
  drawSpellCostTag(ctx, targetX, targetY + verticalSpan + 8, element, cost);
}

export function drawZonesAndTerrain(ctx, now) {
  for (const wall of state.walls.values()) {
    const color = ELEMENT_COLORS[wall.element] || '#ef4444';
    const remaining = Math.max(0, 1 - (now - wall.startTime) / wall.duration);
    ctx.save();
    ctx.globalAlpha = (wall.passable ? 0.78 : 0.95) * remaining;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(wall.x, wall.y, wall.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
