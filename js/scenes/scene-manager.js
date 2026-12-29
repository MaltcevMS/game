import { CANVAS_WIDTH, CANVAS_HEIGHT, PLAYER_SIZE, PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { arenaScene } from './arena-scene.js';
import { dummyRoomScene } from './dummy-room.js';
import { gorgonaScene } from './gorgona-scene.js';
import { radialStrikeScene } from './vortex-scene.js';
import { druidScene } from './druid-scene.js';
import { pvpArenaScene } from './pvp-arena.js';
import { beaconRoomScene } from './beacon-room.js';
import { escortRelicScene } from './escort-relic-room.js';
import { nemesisArenaScene } from './nemesis-arena.js';
import { threePedestalsScene } from './three-pedestals-room.js';
import { twinNavesScene } from './twin-naves-room.js';
import { pressurePlatesScene } from './pressure-plates-room.js';
import { conductorBossScene } from './conductor-boss-room.js';
import { greedyWellScene } from './greedy-well-room.js';
import { galleryScene } from './gallery-room.js';
import { fuseScene } from './fuse-room.js';
import { treasureRoomScene } from './treasure-room.js';

arenaScene.name = 'Lobby';

export const SCENES = [
  arenaScene,
  gorgonaScene,
  radialStrikeScene,
  druidScene,
  dummyRoomScene,
  pvpArenaScene,
  beaconRoomScene,
  escortRelicScene,
  nemesisArenaScene,
  threePedestalsScene,
  twinNavesScene,
  pressurePlatesScene,
  conductorBossScene,
  greedyWellScene,
  galleryScene,
  fuseScene,
  treasureRoomScene
];

const SCENE_MAP = new Map(SCENES.map((scene) => [scene.id, scene]));
let currentScene = arenaScene;

export function getActiveScene() {
  return currentScene;
}

export function getInitialSceneId() {
  const param = new URLSearchParams(window.location.search).get('scene');
  return SCENE_MAP.has(param) ? param : arenaScene.id;
}

export function resolveSceneObstacleCollisions(entity, hitRadius) {
  for (const obs of currentScene.obstacles || []) {
    const dx = entity.x - obs.x;
    const dy = entity.y - obs.y;
    const dist = Math.hypot(dx, dy);
    const minDist = hitRadius + obs.radius;
    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : 1;
      const ny = dist > 0.001 ? dy / dist : 0;
      entity.x = obs.x + nx * minDist;
      entity.y = obs.y + ny * minDist;
    }
  }
}

export function applyScene(sceneId) {
  const next = SCENE_MAP.get(sceneId);
  if (!next) return false;
  currentScene = next;
  state.activeSceneId = next.id;
  if (typeof next.onEnter === 'function') next.onEnter(performance.now());

  const url = new URL(window.location.href);
  if (next.id === arenaScene.id) url.searchParams.delete('scene');
  else url.searchParams.set('scene', next.id);
  window.history.replaceState({}, '', url);
  return true;
}

export function resetPlayersForScene(onResetLocalState) {
  state.projectiles.clear();
  state.aoes.clear();
  state.arcProjectiles.clear();
  state.chargeWaves.clear();
  state.shields.clear();
  state.walls.clear();
  state.floatingDamage.clear();
  state.chargeStartedAt = null;
  state.isBeaming = false;
  state.hasAuthoritativePlayerState = false;
  if (onResetLocalState) onResetLocalState();

  let index = 0;
  for (const player of state.players.values()) {
    const spawn = typeof currentScene.getSpawnPoint === 'function'
      ? currentScene.getSpawnPoint(index)
      : {
        x: Math.min(currentScene.width - PLAYER_SIZE, 140 + (index % 4) * 55),
        y: Math.min(currentScene.height - PLAYER_SIZE, currentScene.height / 2 + (index - 1) * 55)
      };
    player.x = spawn.x;
    player.y = spawn.y;
    player.hp = currentScene.id === 'nemesis-arena' ? 100 : 10;
    player.maxHp = currentScene.id === 'nemesis-arena' ? 100 : 10;
    player.deadUntil = 0;
    player.petrifiedUntil = 0;
    player.hitUntil = 0;
    player.knockbackVx = 0;
    player.knockbackVy = 0;
    player.pushedUntil = 0;
    player.isCharging = false;
    player.chargeRatio = 0;
    player.comboElements = [];
    player.isBeaming = false;
    player.activeCharge = null;
    player.activeBuff = null;
    resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
    index++;
  }

  const local = state.players.get(state.myId);
  if (local) {
    state.camera.x = currentScene.useCamera ? local.x : CANVAS_WIDTH / 2;
    state.camera.y = currentScene.useCamera ? local.y : CANVAS_HEIGHT / 2;
  }
}
