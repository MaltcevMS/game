import { PLAYER_HIT_RADIUS, SWAP_MAX_RANGE, SWAP_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';

const SWAP_DELAY_MS = 300;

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
  for (const target of scene.targets || []) candidates.push({ entity: target, radius: target.radius });
  if (scene.boss) candidates.push({ entity: scene.boss, radius: scene.boss.radius });

  let best = null;
  let bestClickDist = 64;
  for (const c of candidates) {
    if (Math.hypot(c.entity.x - caster.x, c.entity.y - caster.y) > SWAP_MAX_RANGE) continue;
    const clickDist = Math.hypot(c.entity.x - targetX, c.entity.y - targetY);
    if (c.radius + bestClickDist >= clickDist) {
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

  player.lastSwapAt = now;
  player.angle = Math.atan2(targetEntity.y - player.y, targetEntity.x - player.x);

  const id = `swap:${player.id}:${++state.bossHitCount}`;
  state.pendingSwaps.set(id, {
    id,
    ownerId: player.id,
    element,
    target: targetEntity,
    executeAt: now + SWAP_DELAY_MS
  });
  return true;
}

export function updatePendingSwaps(now) {
  for (const [id, swap] of state.pendingSwaps) {
    const caster = state.players.get(swap.ownerId);
    const target = swap.target;
    if (!caster || !target) {
      state.pendingSwaps.delete(id);
      continue;
    }
    if (now >= swap.executeAt) {
      state.pendingSwaps.delete(id);
      const oldPlayerX = caster.x;
      const oldPlayerY = caster.y;
      caster.x = target.x;
      caster.y = target.y;
      target.x = oldPlayerX;
      target.y = oldPlayerY;

      resolveSceneObstacleCollisions(caster, PLAYER_HIT_RADIUS);
      if (target.id) resolveSceneObstacleCollisions(target, PLAYER_HIT_RADIUS);
      if (caster.id === state.myId) {
        state.camera.x = caster.x;
        state.camera.y = caster.y;
      }

      const prevAoeAt = caster.lastAoeAt;
      caster.lastAoeAt = -Infinity;
      spawnAoe(caster, swap.element, oldPlayerX, oldPlayerY, now, 36, 280, false);
      caster.lastAoeAt = -Infinity;
      spawnAoe(caster, swap.element, caster.x, caster.y, now, 36, 280, false);
      caster.lastAoeAt = prevAoeAt;
    }
  }
}

export function drawPendingSwaps(ctx) {
  for (const swap of state.pendingSwaps.values()) {
    const caster = state.players.get(swap.ownerId);
    if (!caster || !swap.target) continue;
    ctx.save();
    ctx.strokeStyle = ELEMENT_COLORS[swap.element] || '#f8fafc';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(caster.x, caster.y);
    ctx.lineTo(swap.target.x, swap.target.y);
    ctx.stroke();
    ctx.restore();
  }
}
