import {
  SHIELD_RADIUS, SHIELD_HALF_ANGLE, SHIELD_DURATION_MS, SHIELD_COOLDOWN_MS, ELEMENT_COLORS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function canCastShield(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastShieldAt ?? -Infinity) >= SHIELD_COOLDOWN_MS;
}

export function spawnShield(player, element, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (!canCastShield(player, now)) return false;

  const cost = computeSpellCost('elemental-shield');
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  player.lastShieldAt = now;
  state.shields.set(player.id, {
    ownerId: player.id,
    element,
    startTime: now,
    duration: SHIELD_DURATION_MS
  });

  return true;
}

export function updateShields(now) {
  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner || now - shield.startTime >= shield.duration) {
      state.shields.delete(ownerId);
      continue;
    }

    // Block incoming projectiles hitting the directional arc
    for (const [projId, proj] of state.projectiles) {
      if (projId.startsWith(`${ownerId}:`)) continue;
      const dx = proj.x - owner.x;
      const dy = proj.y - owner.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dist - SHIELD_RADIUS) <= proj.radius + 8) {
        const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - owner.angle));
        if (diff <= SHIELD_HALF_ANGLE) {
          state.projectiles.delete(projId);
        }
      }
    }
  }
}

export function drawShields(ctx, now) {
  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner) continue;
    const remaining = Math.max(0, 1 - (now - shield.startTime) / shield.duration);
    const color = ELEMENT_COLORS[shield.element] || '#f8fafc';

    ctx.save();
    ctx.globalAlpha = 0.25 + 0.55 * remaining;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(owner.x, owner.y, SHIELD_RADIUS, owner.angle - SHIELD_HALF_ANGLE, owner.angle + SHIELD_HALF_ANGLE);
    ctx.stroke();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(owner.x, owner.y, SHIELD_RADIUS + 3, owner.angle - SHIELD_HALF_ANGLE * 0.85, owner.angle + SHIELD_HALF_ANGLE * 0.85);
    ctx.stroke();
    ctx.restore();
  }
}
