import { ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';
import { damagePvpPlayer } from '../scenes/pvp-arena.js';

const WALL_COOLDOWN_MS = 1200;
const WALL_DURATION_MS = 6000;
const WALL_RADIUS = 38;
const ICE_SLOW_RADIUS = 115;

export function spawnWall(player, element, x, y, now = performance.now()) {
  if (!player || isPetrified(player, now) || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (now - (player.lastWallAt ?? -Infinity) < WALL_COOLDOWN_MS) return false;
  player.lastWallAt = now;

  const scene = getActiveScene();
  const wx = Math.max(WALL_RADIUS, Math.min(scene.width - WALL_RADIUS, x));
  const wy = Math.max(WALL_RADIUS, Math.min(scene.height - WALL_RADIUS, y));
  const id = `wall:${player.id}:${now}`;

  const passable = element === 'fire';
  const wall = {
    id,
    ownerId: player.id,
    element,
    x: wx,
    y: wy,
    radius: WALL_RADIUS,
    passable,
    startTime: now,
    duration: WALL_DURATION_MS,
    nextTickAt: now + 350,
    obstacleRef: passable ? null : { x: wx, y: wy, radius: WALL_RADIUS, kind: 'wall', wallId: id }
  };

  if (wall.obstacleRef) scene.obstacles.push(wall.obstacleRef);
  state.walls.set(id, wall);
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

export function spawnGround() { return false; }
export function spawnRune() { return false; }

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
      // Passable fire wall ignites enemies who step into it
      for (const target of scene.targets || []) {
        if (Math.hypot(wall.x - target.x, wall.y - target.y) <= wall.radius + target.radius) {
          dealSpellDamage(id, 'fire', target.x, target.y, now, 1);
          applyElementStatus(target, 'fire', now, { burnMs: 2500 });
        }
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
      // Solid ice wall slows non-friendly entities who come close
      for (const target of scene.targets || []) {
        if (Math.hypot(wall.x - target.x, wall.y - target.y) <= ICE_SLOW_RADIUS + target.radius) {
          applyElementStatus(target, 'water', now, { slowMs: 900 });
        }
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

export function drawZonesAndTerrain(ctx, now) {
  for (const wall of state.walls.values()) {
    const color = ELEMENT_COLORS[wall.element] || '#94a3b8';
    const remaining = Math.max(0, 1 - (now - wall.startTime) / wall.duration);
    ctx.save();

    if (wall.element === 'water') {
      ctx.globalAlpha = 0.12 * remaining;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(wall.x, wall.y, ICE_SLOW_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = (wall.passable ? 0.35 : 0.55) * remaining;
    ctx.fillStyle = color;
    ctx.strokeStyle = wall.element === 'water' ? '#e0f2fe' : '#f8fafc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wall.x, wall.y, wall.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
