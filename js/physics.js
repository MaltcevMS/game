import { PLAYER_SIZE, PLAYER_HIT_RADIUS, MOVE_SPEED, DEFAULT_PLAYER_COLOR } from './config.js';
import { state, isPetrified } from './state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from './scenes/scene-manager.js';
import { resolveBridgeRiverWalkBarrier } from './scenes/pvp-arena.js';
import { getActiveBuffElement } from './spells/self-buffs.js';
import { getChargeSpeedMultiplier } from './spells/elemental-charge.js';
import { stepEntityKnockback } from './spells/elemental-shield.js';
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
    hp: 100,
    power: createPowerPools(),
    knockbackVx: 0,
    knockbackVy: 0,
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
    if (p.id !== state.myId) stepEntityKnockback(p, deltaSeconds, true);
  }

  if (state.playAsBoss && state.activeSceneId === 'druid') {
    const scene = getActiveScene();
    const boss = scene.boss;
    const local = state.players.get(state.myId);
    if (boss && boss.hp > 0) {
      const locked = Boolean((boss.cage && boss.cage.hp > 0) || boss.pendingThornCast);
      if (!locked && !state.menuOpen) {
        const horizontal = Number(state.keys.has('KeyD') || state.keys.has('ArrowRight'))
          - Number(state.keys.has('KeyA') || state.keys.has('ArrowLeft'));
        const vertical = Number(state.keys.has('KeyS') || state.keys.has('ArrowDown'))
          - Number(state.keys.has('KeyW') || state.keys.has('ArrowUp'));
        const length = Math.hypot(horizontal, vertical);
        if (length > 0) {
          boss.x += (horizontal / length) * (boss.moveSpeed || MOVE_SPEED) * deltaSeconds;
          boss.y += (vertical / length) * (boss.moveSpeed || MOVE_SPEED) * deltaSeconds;
          boss.x = Math.max(boss.radius, Math.min(scene.width - boss.radius, boss.x));
          boss.y = Math.max(boss.radius, Math.min(scene.height - boss.radius, boss.y));
        }
        boss.facingAngle = Math.atan2(state.mouse.y - boss.y, state.mouse.x - boss.x);
      }
      if (local) { local.x = -9999; local.y = -9999; }
      state.camera.x = boss.x;
      state.camera.y = boss.y;
    }
    return;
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
  stepEntityKnockback(player, deltaSeconds, true);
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
