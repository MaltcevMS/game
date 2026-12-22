import { PLAYER_HIT_RADIUS, SWAP_MAX_RANGE, SWAP_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';

export function canCastSwap(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastSwapAt ?? -Infinity) >= SWAP_COOLDOWN_MS;
}

function findSwapCandidate(caster, targetX, targetY) {
  const scene = getActiveScene();
  const candidates = [];

  for (const other of state.players.values()) {
    if (other.id !== caster.id) candidates.push({ entity: other, radius: PLAYER_HIT_RADIUS });
  }
  for (const target of scene.targets || []) {
    candidates.push({ entity: target, radius: target.radius });
  }
  if (scene.boss) {
    candidates.push({ entity: scene.boss, radius: scene.boss.radius });
  }

  let best = null;
  let bestClickDist = 56;
  for (const c of candidates) {
    if (Math.hypot(c.entity.x - caster.x, c.entity.y - caster.y) > SWAP_MAX_RANGE) continue;
    const clickDist = Math.hypot(c.entity.x - targetX, c.entity.y - targetY);
    if (clickDist <= c.radius + bestClickDist) {
      bestClickDist = clickDist - c.radius;
      best = c.entity;
    }
  }
  return best;
}

export function castSwap(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
  if (!canCastSwap(player, now)) return false;

  const targetEntity = findSwapCandidate(player, targetX, targetY);
  if (!targetEntity) return false;

  const oldPlayerX = player.x;
  const oldPlayerY = player.y;
  const oldTargetX = targetEntity.x;
  const oldTargetY = targetEntity.y;

  player.lastSwapAt = now;
  player.angle = Math.atan2(oldTargetY - oldPlayerY, oldTargetX - oldPlayerX);

  player.x = oldTargetX;
  player.y = oldTargetY;
  targetEntity.x = oldPlayerX;
  targetEntity.y = oldPlayerY;

  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
  if (targetEntity.id) resolveSceneObstacleCollisions(targetEntity, PLAYER_HIT_RADIUS);

  if (player.id === state.myId) {
    state.camera.x = player.x;
    state.camera.y = player.y;
  }

  const prevAoeAt = player.lastAoeAt;
  player.lastAoeAt = -Infinity;
  spawnAoe(player, element, oldPlayerX, oldPlayerY, now, 38, 300);
  player.lastAoeAt = -Infinity;
  spawnAoe(player, element, player.x, player.y, now, 38, 300);
  player.lastAoeAt = prevAoeAt;

  return true;
}
