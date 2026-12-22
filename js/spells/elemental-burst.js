import { BURST_COUNT, BURST_SPREAD_RAD, BURST_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { spawnProjectile } from './elemental-ball.js';

export function canCastBurst(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastBurstAt ?? -Infinity) >= BURST_COOLDOWN_MS;
}

export function spawnBurst(player, element, angle, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || !Number.isFinite(angle)) return false;
  if (!canCastBurst(player, now)) return false;

  player.lastBurstAt = now;
  player.angle = angle;

  let spawned = true;
  for (let i = 0; i < BURST_COUNT; i++) {
    const offset = (i - (BURST_COUNT - 1) / 2) * BURST_SPREAD_RAD;
    spawned = spawnProjectile(player, element, angle + offset, 0.35) && spawned;
  }
  return spawned;
}
