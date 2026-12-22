import { ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

function findDebuffTarget(cursorX, cursorY) {
  const scene = getActiveScene();
  const candidates = [
    ...(scene.targets || []),
    ...(scene.boss ? [scene.boss] : [])
  ];
  let best = null;
  let bestDist = 90;
  for (const c of candidates) {
    const d = Math.hypot(c.x - cursorX, c.y - cursorY);
    if (d <= c.radius + bestDist) {
      bestDist = d - c.radius;
      best = c;
    }
  }
  return best;
}

export function castHex(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastHexAt ?? -Infinity) < 1000) return false;
  const target = findDebuffTarget(targetX, targetY);
  if (!target) return false;

  player.lastHexAt = now;
  player.angle = Math.atan2(target.y - player.y, target.x - player.x);
  if (!target.statuses) target.statuses = {};
  target.statuses.hexElement = element;
  target.statuses.hexUntil = now + 5000;
  return true;
}

export function castBomb(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastBombAt ?? -Infinity) < 1400) return false;
  const target = findDebuffTarget(targetX, targetY);
  if (!target) return false;

  player.lastBombAt = now;
  player.angle = Math.atan2(target.y - player.y, target.x - player.x);
  if (!target.statuses) target.statuses = {};
  target.statuses.bomb = { element, stored: 0, until: now + 3000 };
  return true;
}
