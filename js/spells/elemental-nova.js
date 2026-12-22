import { NOVA_RADIUS, NOVA_DURATION_MS, NOVA_COOLDOWN_MS, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { spawnAoe } from './elemental-aoe.js';

export function canCastNova(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastNovaAt ?? -Infinity) >= NOVA_COOLDOWN_MS;
}

export function spawnNova(player, element, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (!canCastNova(player, now)) return false;

  player.lastNovaAt = now;
  const prevAoeAt = player.lastAoeAt;
  player.lastAoeAt = -Infinity;

  const created = spawnAoe(player, element, player.x, player.y, now);
  player.lastAoeAt = prevAoeAt;
  if (!created) return false;

  const latestAoe = Array.from(state.aoes.values()).pop();
  if (latestAoe) {
    latestAoe.radius = NOVA_RADIUS;
    latestAoe.duration = NOVA_DURATION_MS;
  }

  return true;
}
