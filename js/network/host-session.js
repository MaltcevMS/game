import { ELEMENT_COLORS, PLAYER_COLORS, PLAYER_SIZE, PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { getActiveScene, applyScene, resetPlayersForScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { resolveBridgeRiverWalkBarrier } from '../scenes/pvp-arena.js';
import { createPlayer } from '../physics.js';
import { ARC_CURVE_DEFAULT, normalizeArcCurve } from '../spells/elemental-projectile.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';
import { druidBoss } from '../scenes/druid-scene.js';
import { applyDruidTreeSelection, triggerDruidPlayerSkill } from '../bosses/druid.js';
import { selectNemesisBoon } from '../scenes/nemesis-arena.js';
import { castSpellOnHost } from './spell-dispatch.js';
import { getWorldState } from './world-sync.js';
import { send } from './peer-manager.js';
import { setStatus, renderSceneExplorer, setElementSelectionLocked } from '../ui.js';
import { resolveDruidWallCollisions } from '../bosses/druid-abilities.js';

const clientConns = new Map();

export function clearClientConnections() {
  clientConns.clear();
}

export function broadcastWorldState() {
  const world = getWorldState();
  for (const conn of clientConns.values()) send(conn, world);
}

export function changeScene(sceneId) {
  if (sceneId === state.activeSceneId) return;
  if (state.hostConn) {
    if (state.hostConn.open) send(state.hostConn, { type: 'scene-request', sceneId });
    else setStatus('Cannot change scene while disconnected from the host.');
    return;
  }
  if (!applyScene(sceneId)) return;
  renderSceneExplorer();
  resetPlayersForScene(() => setElementSelectionLocked(false));
  if (state.isHost) broadcastWorldState();
}

function acceptPlayerState(playerId, message) {
  const player = state.players.get(playerId);
  if (!player || !Number.isFinite(message.x) || !Number.isFinite(message.y) || !Number.isFinite(message.angle)) return;
  if (typeof message.name === 'string') player.name = message.name.trim().slice(0, 16);
  if (PLAYER_COLORS.includes(message.color)) player.color = message.color;
  const now = performance.now();
  const dt = player.lastNetStateAt ? Math.min(0.2, Math.max(0, (now - player.lastNetStateAt) / 1000)) : 0;
  player.lastNetStateAt = now;

  if (druidBoss.playerControllerId === playerId && state.activeSceneId === 'druid') {
    const pad = druidBoss.radius + 24;
    const scene = getActiveScene();
    druidBoss.x = Math.max(pad, Math.min(scene.width - pad, message.x));
    druidBoss.y = Math.max(pad, Math.min(scene.height - pad, message.y));
    resolveDruidWallCollisions(druidBoss, now);
    druidBoss.facingAngle = message.angle;
    player.x = -9999;
    player.y = -9999;
    return;
  }

  if (player.petrifiedUntil > now || player.deadUntil > now) {
    player.isBeaming = false;
    player.isAimingArc = false;
    return;
  }
  if (Object.hasOwn(ELEMENT_COLORS, message.chargeElement)) player.chargeElement = message.chargeElement;
  if (typeof message.isCharging === 'boolean') player.isCharging = message.isCharging;
  if (Number.isFinite(message.chargeRatio)) player.chargeRatio = Math.max(0, Math.min(1, message.chargeRatio));
  if (!player.isCharging) player.chargeRatio = 0;

  player.isAimingArc = message.isAimingArc === true;
  if (Number.isFinite(message.arcTargetX)) player.arcTargetX = message.arcTargetX;
  if (Number.isFinite(message.arcTargetY)) player.arcTargetY = message.arcTargetY;
  player.arcCurve = (message.arcCurve !== undefined && message.arcCurve !== null)
    ? normalizeArcCurve(message.arcCurve)
    : ARC_CURVE_DEFAULT;

  if (Object.hasOwn(ELEMENT_COLORS, message.beamElement)) player.beamElement = message.beamElement;
  player.beamStraight = message.beamStraight === true;
  player.beamTriple = message.beamTriple === true;
  if (message.isBeaming === true) {
    const drain = computeSpellCost('elemental-beam', { triple: player.beamTriple }) * dt;
    player.isBeaming = spendPower(player, player.beamElement, drain);
  } else {
    player.isBeaming = false;
  }

  player.angle = message.angle;

  if (!(player.pushedUntil > now)) {
    const scene = getActiveScene();
    const prevX = player.x;
    const prevY = player.y;
    player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, message.x));
    player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, message.y));
    resolveBridgeRiverWalkBarrier(prevX, prevY, player);
    resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
  }
}

function handleHostMessage(connection, message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'scene-request' && state.players.has(connection.peer)) {
    changeScene(message.sceneId);
    return;
  }
  if (message.type === 'nemesis-boon' && state.players.has(connection.peer)) {
    if (selectNemesisBoon(message.boonId)) broadcastWorldState();
    return;
  }
  if (message.type === 'druid-tree' && state.players.has(connection.peer) && Array.isArray(message.selectedIds)) {
    applyDruidTreeSelection(druidBoss, message.selectedIds);
    broadcastWorldState();
    return;
  }
  if (message.type === 'druid-play' && state.players.has(connection.peer)) {
    if (message.active) {
      if (state.activeSceneId !== 'druid') changeScene('druid');
      druidBoss.playerControllerId = connection.peer;
    } else if (druidBoss.playerControllerId === connection.peer) {
      druidBoss.playerControllerId = null;
    }
    broadcastWorldState();
    return;
  }
  if (message.type === 'druid-skill' && druidBoss.playerControllerId === connection.peer) {
    if (triggerDruidPlayerSkill(druidBoss, message.skillId, message.x, message.y, state.players)) {
      broadcastWorldState();
    }
    return;
  }
  if (message.type === 'state' && state.players.has(connection.peer)) {
    acceptPlayerState(connection.peer, message);
    return;
  }
  if (message.type === 'cast-spell' && state.players.has(connection.peer)) {
    if (castSpellOnHost(state.players.get(connection.peer), message)) broadcastWorldState();
    return;
  }
  if (message.type === 'ready') send(connection, getWorldState());
}

export function setupHostConnection(connection) {
  connection.on('open', () => {
    if (clientConns.has(connection.peer)) { connection.close(); return; }
    clientConns.set(connection.peer, connection);
    state.players.set(connection.peer, createPlayer(connection.peer));
    setStatus(`Hosting (${state.players.size} players)`);
    broadcastWorldState();
  });
  connection.on('data', (msg) => handleHostMessage(connection, msg));
  connection.on('close', () => {
    if (druidBoss.playerControllerId === connection.peer) druidBoss.playerControllerId = null;
    clientConns.delete(connection.peer);
    state.players.delete(connection.peer);
    setStatus(`Hosting (${state.players.size} players)`);
    broadcastWorldState();
  });
  connection.on('error', () => setStatus('A player connection encountered an error.'));
}
