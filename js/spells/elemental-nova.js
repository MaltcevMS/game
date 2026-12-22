import { NOVA_RADIUS, NOVA_DURATION_MS, NOVA_COOLDOWN_MS, ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';
import { applyElementStatus } from './status-effects.js';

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

  const created = spawnAoe(player, element, player.x, player.y, now, NOVA_RADIUS, NOVA_DURATION_MS, false);
  player.lastAoeAt = prevAoeAt;
  if (!created) return false;

  if (!state.hostConn) {
    const scene = getActiveScene();
    for (const target of scene.targets || []) {
      if (Math.hypot(player.x - target.x, player.y - target.y) <= NOVA_RADIUS + target.radius) {
        applyElementStatus(target, element, now, { stunMs: 500, slowMs: 2400, burnMs: 2400 });
      }
    }
    if (scene.boss && Math.hypot(player.x - scene.boss.x, player.y - scene.boss.y) <= NOVA_RADIUS + scene.boss.radius) {
      applyElementStatus(scene.boss, element, now, { stunMs: 0, slowMs: 2400, burnMs: 2400 });
    }
    for (const other of state.players.values()) {
      if (other.id !== player.id && Math.hypot(player.x - other.x, player.y - other.y) <= NOVA_RADIUS + PLAYER_HIT_RADIUS) {
        applyElementStatus(other, element, now, { stunMs: 500, slowMs: 2400, burnMs: 2400 });
      }
    }
  }

  return true;
}
