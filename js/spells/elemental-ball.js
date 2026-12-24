import {
  PLAYER_SIZE, PLAYER_HIT_RADIUS, PROJECTILE_RADIUS, MAX_CHARGE_RADIUS,
  PROJECTILE_SPEED, PROJECTILE_LIFETIME, ELEMENT_COLORS, ELEMENT_ORDER
} from '../config.js';
import { state, currentChargeRatio, getPlayerElements } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';

export function updateLocalChargeState(now) {
  const player = state.players.get(state.myId);
  if (!player) return;
  player.chargeElement = state.selectedElement;
  player.isCharging = state.chargeStartedAt !== null;
  player.chargeRatio = currentChargeRatio(now);
}

export function updateElementCombinations() {
  const chargedPlayers = Array.from(state.players.values()).filter(
    (p) => p.isCharging && p.chargeRatio >= 1 && Object.hasOwn(ELEMENT_COLORS, p.chargeElement)
  );
  const neighbors = new Map(chargedPlayers.map((p) => [p.id, []]));

  for (let i = 0; i < chargedPlayers.length; i++) {
    for (let j = i + 1; j < chargedPlayers.length; j++) {
      const first = chargedPlayers[i];
      const second = chargedPlayers[j];
      if (first.chargeElement === second.chargeElement
        || Math.hypot(first.x - second.x, first.y - second.y) > MAX_CHARGE_RADIUS * 2) continue;
      neighbors.get(first.id).push(second);
      neighbors.get(second.id).push(first);
    }
  }

  const visited = new Set();
  for (const player of chargedPlayers) {
    if (visited.has(player.id) || neighbors.get(player.id).length === 0) continue;
    const group = [];
    const pending = [player];
    const elements = new Set();
    while (pending.length) {
      const member = pending.pop();
      if (visited.has(member.id)) continue;
      visited.add(member.id);
      group.push(member);
      for (const el of getPlayerElements(member)) elements.add(el);
      for (const neighbor of neighbors.get(member.id)) pending.push(neighbor);
    }
    if (elements.size < 2) continue;
    const combined = ELEMENT_ORDER.filter((el) => elements.has(el));
    for (const member of group) member.comboElements = combined;
  }
}

export function spawnProjectile(player, element, angle, chargeRatio, volleyIndex = 0, volleySize = 1) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(angle) || !Number.isFinite(chargeRatio)) return false;
  chargeRatio = Math.max(0, Math.min(1, chargeRatio));
  player.angle = angle;
  const shotNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, shotNumber);

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const distance = PLAYER_SIZE / 2 + PROJECTILE_RADIUS;
  const id = `${player.id}:${shotNumber}`;
  const originX = player.x + dirX * distance;
  const originY = player.y + dirY * distance;

  state.projectiles.set(id, {
    id,
    ownerId: player.id,
    x: originX,
    y: originY,
    originX,
    originY,
    age: 0,
    spiralPhase: (Math.PI * 2 * volleyIndex) / volleySize,
    spiralRadius: volleySize > 1 ? PLAYER_SIZE * 0.9 : 0,
    spiral: volleySize > 1,
    spin: volleySize > 1 ? Math.PI * 2 : 0,
    vx: dirX * PROJECTILE_SPEED * (1 + chargeRatio),
    vy: dirY * PROJECTILE_SPEED * (1 + chargeRatio),
    life: PROJECTILE_LIFETIME,
    element,
    radius: PROJECTILE_RADIUS
  });
  return true;
}

export function spawnVolley(player, elements, angle, chargeRatio) {
  const volleyElements = ELEMENT_ORDER.filter((el) => elements.includes(el));
  if (!volleyElements.length) return false;
  let spawned = true;
  volleyElements.forEach((el, idx) => {
    spawned = spawnProjectile(player, el, angle, chargeRatio, idx, volleyElements.length) && spawned;
  });
  return spawned;
}
export function updateProjectiles(deltaSeconds, now) {
  const scene = getActiveScene();
  const boss = scene.boss;

  for (const [id, proj] of state.projectiles) {
    if (proj.spiral) {
      proj.age += deltaSeconds;
      const growth = Math.min(proj.age / 0.8, 1);
      const phase = proj.spiralPhase + proj.spin * proj.age;
      const orbitRadius = proj.spiralRadius * growth;
      proj.x = proj.originX + proj.vx * proj.age + Math.cos(phase) * orbitRadius;
      proj.y = proj.originY + proj.vy * proj.age + Math.sin(phase) * orbitRadius;
    } else {
      proj.x += proj.vx * deltaSeconds;
      proj.y += proj.vy * deltaSeconds;
    }

    if (!state.hostConn && hitPvpPropAt(proj.x, proj.y, proj.radius, proj.element, now)) {
      state.projectiles.delete(id);
      continue;
    }

    if (scene.obstacles.some((obs) => Math.hypot(proj.x - obs.x, proj.y - obs.y) <= obs.radius + proj.radius)) {
      state.projectiles.delete(id);
      continue;
    }

    if (!state.hostConn && state.activeSceneId === 'pvp-arena') {
      const hitPlayer = Array.from(state.players.values()).find(
        (p) => p.id !== proj.ownerId && !(p.deadUntil > now) && Math.hypot(proj.x - p.x, proj.y - p.y) <= PLAYER_HIT_RADIUS + proj.radius
      );
      if (hitPlayer) {
        damagePvpPlayer(hitPlayer, proj.ownerId, proj.element, proj.x, proj.y, now, 1);
        state.projectiles.delete(id);
        continue;
      }
    }

    const hitTarget = !state.hostConn && (scene.targets || []).find(
      (t) => Math.hypot(proj.x - t.x, proj.y - t.y) <= t.radius + proj.radius
    );
    if (hitTarget) {
      scene.onProjectileHitTarget?.(hitTarget, proj, now);
      const hitId = `${proj.id}:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element: proj.element,
        x: proj.x,
        y: proj.y,
        startTime: now,
        duration: 900
      });
      state.projectiles.delete(id);
      continue;
    }

    if (!state.hostConn && boss && Math.hypot(proj.x - boss.x, proj.y - boss.y) <= boss.radius + proj.radius) {
      const blocked = scene.onProjectileHitBoss?.(proj, now);
      if (!blocked) {
        const hitId = `${proj.id}:${++state.bossHitCount}`;
        state.floatingDamage.set(hitId, {
          id: hitId,
          element: proj.element,
          x: proj.x,
          y: proj.y,
          startTime: now,
          duration: 900
        });
      }
      state.projectiles.delete(id);
      continue;
    }

    proj.life -= deltaSeconds;
    if (proj.life <= 0 || proj.x < -PROJECTILE_RADIUS || proj.x > scene.width + PROJECTILE_RADIUS
      || proj.y < -PROJECTILE_RADIUS || proj.y > scene.height + PROJECTILE_RADIUS) {
      state.projectiles.delete(id);
    }
  }
}

export function drawChargeArea(ctx, player, chargeRatio) {
  const elements = getPlayerElements(player);
  const radius = PROJECTILE_RADIUS + (MAX_CHARGE_RADIUS - PROJECTILE_RADIUS) * chargeRatio;
  const sliceSize = (Math.PI * 2) / elements.length;

  ctx.save();
  for (let i = 0; i < elements.length; i++) {
    const startAngle = -Math.PI / 2 + sliceSize * i;
    const endAngle = startAngle + sliceSize;
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = ELEMENT_COLORS[elements[i]];
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.arc(player.x, player.y, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fill();

    if (elements.length > 1) {
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = ELEMENT_COLORS[elements[i]];
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = elements.length > 1 ? '#f8fafc' : ELEMENT_COLORS[elements[0]];
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(player.x, player.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawProjectiles(ctx) {
  for (const proj of state.projectiles.values()) {
    ctx.fillStyle = ELEMENT_COLORS[proj.element];
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}
