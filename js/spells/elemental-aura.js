import { ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';

const AURA_RADIUS = 105;
const AURA_DURATION_MS = 5000;
const AURA_COOLDOWN_MS = 1200;

export function canCastAura(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastAuraAt ?? -Infinity) >= AURA_COOLDOWN_MS;
}

export function spawnAura(player, element, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (!canCastAura(player, now)) return false;

  player.lastAuraAt = now;
  state.auras.set(player.id, {
    ownerId: player.id,
    element,
    radius: AURA_RADIUS,
    startTime: now,
    duration: AURA_DURATION_MS,
    nextTickAt: now + 500,
    nextEarthStunAt: now + 200
  });
  return true;
}

export function updateAuras(now) {
  const scene = getActiveScene();

  for (const [ownerId, aura] of state.auras) {
    const owner = state.players.get(ownerId);
    if (!owner || now - aura.startTime >= aura.duration) {
      state.auras.delete(ownerId);
      continue;
    }

    if (!state.hostConn && now >= aura.nextTickAt) {
      aura.nextTickAt = now + 1000;
      const earthStunReady = aura.element === 'earth' && now >= aura.nextEarthStunAt;
      if (earthStunReady) aura.nextEarthStunAt = now + 2000;

      for (const target of scene.targets || []) {
        if (Math.hypot(owner.x - target.x, owner.y - target.y) <= aura.radius + target.radius) {
          if (aura.element === 'fire') dealSpellDamage(`aura:${ownerId}`, 'fire', target.x, target.y, now, 1);
          if (aura.element === 'water') applyElementStatus(target, 'water', now, { slowMs: 1200 });
          if (earthStunReady) applyElementStatus(target, 'earth', now, { stunMs: 100 });
        }
      }

      if (scene.boss && Math.hypot(owner.x - scene.boss.x, owner.y - scene.boss.y) <= aura.radius + scene.boss.radius) {
        if (aura.element === 'fire') dealSpellDamage(`aura:${ownerId}`, 'fire', scene.boss.x, scene.boss.y, now, 1);
        if (aura.element === 'water') applyElementStatus(scene.boss, 'water', now, { slowMs: 1200 });
      }

      for (const other of state.players.values()) {
        if (other.id === ownerId) continue;
        if (Math.hypot(owner.x - other.x, owner.y - other.y) <= aura.radius + PLAYER_HIT_RADIUS) {
          if (aura.element === 'water') applyElementStatus(other, 'water', now, { slowMs: 1200 });
          if (earthStunReady) applyElementStatus(other, 'earth', now, { stunMs: 100 });
        }
      }
    }
  }
}

export function drawAuras(ctx, now) {
  for (const [ownerId, aura] of state.auras) {
    const owner = state.players.get(ownerId);
    if (!owner) continue;
    const remaining = Math.max(0, 1 - (now - aura.startTime) / aura.duration);
    const color = ELEMENT_COLORS[aura.element] || '#f8fafc';
    const pulse = aura.radius + Math.sin(now / 140) * 4;

    ctx.save();
    ctx.globalAlpha = 0.14 * Math.min(1, remaining * 3);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(owner.x, owner.y, pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.7 * Math.min(1, remaining * 3);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -(now / 30);
    ctx.beginPath();
    ctx.arc(owner.x, owner.y, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
