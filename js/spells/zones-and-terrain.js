export function updateZonesAndTerrain(now) {
  const scene = getActiveScene();

  for (const [id, wall] of state.walls) {
    if (now - wall.startTime >= wall.duration) {
      if (wall.obstacleRef) {
        const idx = scene.obstacles.indexOf(wall.obstacleRef);
        if (idx !== -1) scene.obstacles.splice(idx, 1);
      }
      state.walls.delete(id);
      continue;
    }

    if (state.hostConn || now < wall.nextTickAt) continue;
    wall.nextTickAt = now + 500;

    if (wall.element === 'fire') {
      if (state.activeSceneId === 'pvp-arena') {
        hitPvpPropAt(wall.x, wall.y, wall.radius + 8, 'fire', now);
      }
      for (const target of scene.targets || []) {
        if (Math.hypot(wall.x - target.x, wall.y - target.y) <= wall.radius + target.radius) {
          dealSpellDamage(id, 'fire', target.x, target.y, now, 1);
          applyElementStatus(target, 'fire', now, { burnMs: 2500 });
        }
      }
      for (const other of state.players.values()) {
        if (other.id === wall.ownerId || other.deadUntil > now) continue;
        if (Math.hypot(wall.x - other.x, wall.y - other.y) <= wall.radius + PLAYER_HIT_RADIUS) {
          applyElementStatus(other, 'fire', now, { burnMs: 2500 });
          if (state.activeSceneId === 'pvp-arena') {
            damagePvpPlayer(other, wall.ownerId, 'fire', other.x, other.y, now, 1);
          }
        }
      }
    } else if (wall.element === 'water') {
      for (const target of scene.targets || []) {
        if (Math.hypot(wall.x - target.x, wall.y - target.y) <= ICE_SLOW_RADIUS + target.radius) {
          applyElementStatus(target, 'water', now, { slowMs: 900 });
        }
      }
      for (const other of state.players.values()) {
        if (other.id === wall.ownerId || other.deadUntil > now) continue;
        if (Math.hypot(wall.x - other.x, wall.y - other.y) <= ICE_SLOW_RADIUS + PLAYER_HIT_RADIUS) {
          applyElementStatus(other, 'water', now, { slowMs: 900 });
        }
      }
    }
  }
}

export function drawWallPreview(ctx, casterX, casterY, targetX, targetY, element, mode = WALL_MODE_DEFAULT) {
  const dist = Math.hypot(targetX - casterX, targetY - casterY);
  const angle = Math.atan2(targetY - casterY, targetX - casterX);
  const points = computeWallPillarPoints(targetX, targetY, angle, mode);
  const color = ELEMENT_COLORS[element] || '#ef4444';
  const verticalSpan = mode === 'circle' ? RING_RADIUS : 22;

  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  for (const pt of points) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, PILLAR_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = mode === 'circle' ? 'Ring (8)' : `${mode} Pillars`;
  ctx.fillText(label, targetX, targetY - verticalSpan - 8);
  ctx.restore();

  const cost = computeSpellCost('elemental-wall', { dist, wallMode: mode });
  drawSpellCostTag(ctx, targetX, targetY + verticalSpan + 8, element, cost);
}

export function drawZonesAndTerrain(ctx, now) {
  for (const wall of state.walls.values()) {
    const color = ELEMENT_COLORS[wall.element] || '#ef4444';
    const remaining = Math.max(0, 1 - (now - wall.startTime) / wall.duration);
    ctx.save();
    ctx.globalAlpha = (wall.passable ? 0.78 : 0.95) * remaining;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(wall.x, wall.y, wall.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
import { PLAYER_SIZE, PLAYER_HIT_RADIUS, MOVE_SPEED, DEFAULT_PLAYER_COLOR } from './config.js';
import { state, isPetrified } from './state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from './scenes/scene-manager.js';
import { resolveBridgeRiverWalkBarrier } from './scenes/pvp-arena.js';
import { getActiveBuffElement } from './spells/self-buffs.js';
import { getChargeSpeedMultiplier } from './spells/elemental-charge.js';
import { createPowerPools, regeneratePlayerPower } from './elemental-power.js';

export { updateLocalBeamState, computeBeams, updateBeams } from './spells/elemental-beam.js';

export function createPlayer(id) {
  const scene = getActiveScene();
  const bossRadius = scene.boss?.radius ?? 45;
  const angle = Math.random() * Math.PI * 2;
  const distance = bossRadius + PLAYER_HIT_RADIUS + 20 + Math.random() * 60;
  const spawn = typeof scene.getSpawnPoint === 'function'
    ? scene.getSpawnPoint(state.players.size)
    : { x: scene.width / 2 + Math.cos(angle) * distance, y: scene.height / 2 + Math.sin(angle) * distance };

  const player = {
    id,
    name: id === state.myId ? state.playerName : '',
    color: id === state.myId ? state.playerColor : DEFAULT_PLAYER_COLOR,
    x: spawn.x,
    y: spawn.y,
    angle: 0,
    hp: 10,
    power: createPowerPools(),
    deadUntil: 0,
    petrifiedUntil: 0,
    hitUntil: 0,
    chargeElement: 'fire',
    isCharging: false,
    chargeRatio: 0,
    comboElements: [],
    isBeaming: false,
    beamElement: 'fire'
  };
  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
  return player;
}

export function updatePlayer(deltaSeconds, now) {
  for (const p of state.players.values()) {
    regeneratePlayerPower(p, deltaSeconds);
  }

  const player = state.players.get(state.myId);
  if (!player) return;
  const scene = getActiveScene();

  if (isPetrified(player, now) || (player.deadUntil > now)) {
    state.isBeaming = false;
    player.isBeaming = false;
    state.camera.x = player.x;
    state.camera.y = player.y;
    return;
  }

  player.angle = Math.atan2(state.mouse.y - player.y, state.mouse.x - player.x);
  const horizontal = Number(state.keys.has('KeyD') || state.keys.has('ArrowRight'))
    - Number(state.keys.has('KeyA') || state.keys.has('ArrowLeft'));
  const vertical = Number(state.keys.has('KeyS') || state.keys.has('ArrowDown'))
    - Number(state.keys.has('KeyW') || state.keys.has('ArrowUp'));
  const length = Math.hypot(horizontal, vertical) || 1;
  const sceneMult = typeof scene.getSpeedMultiplier === 'function' ? scene.getSpeedMultiplier(player) : 1;
  const buffMult = getActiveBuffElement(player, now) === 'water' ? 1.35 : 1;
  const chargeMult = getChargeSpeedMultiplier(player);
  const speed = MOVE_SPEED * sceneMult * buffMult * chargeMult;

  const prevX = player.x;
  const prevY = player.y;

  player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, player.x + (horizontal / length) * speed * deltaSeconds));
  player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, player.y + (vertical / length) * speed * deltaSeconds));
  resolveBridgeRiverWalkBarrier(prevX, prevY, player);
  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
  player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, player.x));
  player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, player.y));

  state.camera.x = player.x;
  state.camera.y = player.y;
  player.angle = Math.atan2(state.mouse.y - player.y, state.mouse.x - player.x);
}

export function updateFloatingDamage(now) {
  for (const [id, hit] of state.floatingDamage) {
    if (now - hit.startTime >= hit.duration) state.floatingDamage.delete(id);
  }
}
