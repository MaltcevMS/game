import { PLAYER_HIT_RADIUS, PLAYER_SIZE } from '../config.js';
import { state } from '../state.js';
import { arenaScene } from './arena-scene.js';
import { gorgonaScene } from './gorgona-scene.js';
import { radialStrikeScene } from './vortex-scene.js';
import { dummyRoomScene } from './dummy-room.js';
import { pvpArenaScene } from './pvp-arena.js';

export const SCENES = Object.freeze([gorgonaScene, radialStrikeScene, arenaScene, dummyRoomScene, pvpArenaScene]);
const SCENE_MAP = new Map(SCENES.map((scene) => [scene.id, scene]));

export function syncSceneUrl(sceneId) {
  const url = new URL(window.location.href);
  url.searchParams.set('scene', sceneId);
  window.history.replaceState(null, '', url);
}

export function getInitialSceneId() {
  const requested = new URLSearchParams(window.location.search).get('scene');
  return requested && SCENE_MAP.has(requested) ? requested : 'arena';
}

export function getActiveScene() {
  return SCENE_MAP.get(state.activeSceneId) || arenaScene;
}

export function resolveSceneObstacleCollisions(entity, entityRadius = PLAYER_HIT_RADIUS) {
  for (const obs of getActiveScene().obstacles) {
    const dx = entity.x - obs.x;
    const dy = entity.y - obs.y;
    const dist = Math.hypot(dx, dy);
    const minDist = entityRadius + obs.radius;
    if (minDist > dist) {
      if (dist > 0) {
        entity.x = obs.x + (dx / dist) * minDist;
        entity.y = obs.y + (dy / dist) * minDist;
      } else {
        entity.x = obs.x + minDist;
      }
    }
  }
}

export function applyScene(sceneId) {
  if (!SCENE_MAP.has(sceneId)) return false;
  state.activeSceneId = sceneId;
  syncSceneUrl(sceneId);
  return true;
}

export function resetPlayersForScene(onResetUi) {
  const now = performance.now();
  const scene = getActiveScene();
  state.chargeStartedAt = null;
  if (onResetUi) onResetUi();
  state.projectiles.clear();
  state.aoes.clear();
  state.arcProjectiles.clear();
  state.bouncingOrbs.clear();
  state.returningProjectiles.clear();
  state.cones.clear();
  state.waves.clear();
  state.shields.clear();
  state.floatingDamage.clear();
  scene.onEnter(now);

  const orderedPlayers = Array.from(state.players.values());
  const bossRadius = scene.boss?.radius ?? 45;
  orderedPlayers.forEach((player, index) => {
    if (typeof scene.getSpawnPoint === 'function') {
      const pt = scene.getSpawnPoint(index);
      player.x = pt.x;
      player.y = pt.y;
    } else {
      const angle = (Math.PI * 2 * index) / Math.max(orderedPlayers.length, 1);
      const distance = bossRadius + PLAYER_HIT_RADIUS + PLAYER_SIZE;
      player.x = scene.width / 2 + Math.cos(angle) * distance;
      player.y = scene.height / 2 + Math.sin(angle) * distance;
    }
    resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
    player.hp = 10;
    player.deadUntil = 0;
    player.petrifiedUntil = 0;
    player.hitUntil = 0;
    player.comboElements = [];
    player.isCharging = false;
    player.chargeRatio = 0;
  });

  const localPlayer = state.players.get(state.myId);
  if (localPlayer) {
    state.camera.x = localPlayer.x;
    state.camera.y = localPlayer.y;
  }
}
