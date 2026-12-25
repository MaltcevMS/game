import { AOE_RADIUS, AOE_DURATION_MS, AOE_COOLDOWN_MS, ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';
import { destroyIceWallAt } from './zones-and-terrain.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

export function canCastAoe(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastAoeAt ?? -Infinity) >= AOE_COOLDOWN_MS;
}

export function spawnAoe(
  player,
  element,
  x,
  y,
  now = performance.now(),
  radius = AOE_RADIUS,
  duration = 3000,
  persistent = true
) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!canCastAoe(player, now)) return false;

  const scene = getActiveScene();
  const clampedX = Math.max(0, Math.min(scene.width, x));
  const clampedY = Math.max(0, Math.min(scene.height, y));
  const dist = Math.hypot(clampedX - player.x, clampedY - player.y);
  const cost = computeSpellCost('elemental-aoe', { dist });
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  player.lastAoeAt = now;
  player.angle = Math.atan2(clampedY - player.y, clampedX - player.x);

  const castNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, castNumber);
  const id = `aoe:${player.id}:${castNumber}`;

  state.aoes.set(id, {
    id,
    ownerId: player.id,
    element,
    x: clampedX,
    y: clampedY,
    radius,
    startTime: now,
    duration,
    persistent,
    nextTickAt: now + 650,
    rootedEntities: new Set()
  });

  if (!state.hostConn) {
    applyZoneImpact(id, player.id, element, clampedX, clampedY, radius, now, true);
  }

  return true;
}

function applyZoneImpact(aoeId, ownerId, element, x, y, radius, now, initialHit, rootedSet = null) {
  const scene = getActiveScene();

  if (element === 'fire') {
    destroyIceWallAt(x, y, radius);
  }
  if (state.activeSceneId === 'pvp-arena') {
    hitPvpPropAt(x, y, radius, element, now);
  }

  for (const target of scene.targets || []) {
    if (Math.hypot(x - target.x, y - target.y) <= radius + target.radius) {
      if (initialHit || element === 'fire') {
        dealSpellDamage(aoeId, element, target.x, target.y, now, 1);
      }
      if (element === 'water') applyElementStatus(target, 'water', now, { slowMs: 1200 });
      if (element === 'earth' && rootedSet && !rootedSet.has(target)) {
        rootedSet.add(target);
        applyElementStatus(target, 'earth', now, { stunMs: 1000 });
      }
    }
  }

  const boss = scene.boss;
  if (boss && Math.hypot(x - boss.x, y - boss.y) <= radius + boss.radius) {
    if (initialHit || element === 'fire') {
      dealSpellDamage(aoeId, element, boss.x, boss.y, now, 1);
    }
    if (element === 'water') applyElementStatus(boss, 'water', now, { slowMs: 1200 });
  }

  for (const other of state.players.values()) {
    if (other.id === ownerId) continue;
    if (Math.hypot(x - other.x, y - other.y) <= radius + PLAYER_HIT_RADIUS) {
      if (state.activeSceneId === 'pvp-arena' && (initialHit || element === 'fire')) {
        damagePvpPlayer(other, ownerId, element, other.x, other.y, now, 1);
      }
      if (element === 'water') applyElementStatus(other, 'water', now, { slowMs: 1200 });
      if (element === 'earth' && rootedSet && !rootedSet.has(other.id)) {
        rootedSet.add(other.id);
        applyElementStatus(other, 'earth', now, { stunMs: 1000 });
      }
    }
  }
}

export function updateAoes(now) {
  for (const [id, aoe] of state.aoes) {
    if (now - aoe.startTime >= aoe.duration) {
      state.aoes.delete(id);
      continue;
    }
    if (aoe.persistent && !state.hostConn && now >= (aoe.nextTickAt || 0)) {
      aoe.nextTickAt = now + 750;
      applyZoneImpact(id, aoe.ownerId, aoe.element, aoe.x, aoe.y, aoe.radius, now, false, aoe.rootedEntities);
    }
  }
}

export function drawAoes(ctx, now) {
  for (const aoe of state.aoes.values()) {
    const progress = Math.max(0, Math.min(1, (now - aoe.startTime) / aoe.duration));
    const fade = aoe.persistent ? Math.min(1, (1 - progress) * 4) : (1 - progress);
    const currentRadius = aoe.persistent
      ? aoe.radius * Math.min(1, progress * 8 + 0.35)
      : aoe.radius * (0.25 + 0.75 * (1 - (1 - progress) ** 3));
    const color = ELEMENT_COLORS[aoe.element] || '#f8fafc';

    ctx.save();
    ctx.globalAlpha = (aoe.persistent ? 0.2 : 0.24) * fade;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(aoe.x, aoe.y, currentRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(aoe.x, aoe.y, currentRadius, 0, Math.PI * 2);
    ctx.stroke();

    if (aoe.persistent) {
      const pulseR = currentRadius * ((now % 900) / 900);
      ctx.globalAlpha = 0.45 * fade * (1 - (now % 900) / 900);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(aoe.x, aoe.y, pulseR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
