import { PLAYER_SIZE, PLAYER_HIT_RADIUS, BLINK_MAX_RANGE, BLINK_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

export function canCastBlink(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastBlinkAt ?? -Infinity) >= BLINK_COOLDOWN_MS;
}

export function castBlink(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
  if (!canCastBlink(player, now)) return false;

  const scene = getActiveScene();
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const dist = Math.hypot(dx, dy);
  const angle = dist > 0.001 ? Math.atan2(dy, dx) : player.angle;
  const stepDist = Math.min(dist, BLINK_MAX_RANGE);

  const cost = computeSpellCost('elemental-blink', { dist: stepDist });
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  const oldX = player.x;
  const oldY = player.y;

  player.lastBlinkAt = now;
  player.angle = angle;
  player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, oldX + Math.cos(angle) * stepDist));
  player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, oldY + Math.sin(angle) * stepDist));
  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);

  if (player.id === state.myId) {
    state.camera.x = player.x;
    state.camera.y = player.y;
  }

  const prevAoeAt = player.lastAoeAt;
  const wasDummy = player.isDummy;
  player.isDummy = true;
  player.lastAoeAt = -Infinity;
  spawnAoe(player, element, oldX, oldY, now, 34, 280);
  player.lastAoeAt = -Infinity;
  spawnAoe(player, element, player.x, player.y, now, 42, 320);
  player.lastAoeAt = prevAoeAt;
  player.isDummy = wasDummy;

  return true;
}
