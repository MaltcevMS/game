import { ELEMENT_COLORS, PLAYER_COLORS, PLAYER_SIZE, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified, getPlayerElements, clearPlayerCharge } from '../state.js';
import { getActiveScene, applyScene, resetPlayersForScene, resolveSceneObstacleCollisions } from '../scenes/scene-manager.js';
import { createPlayer } from '../physics.js';
import { updateElementCombinations, spawnVolley } from '../spells/elemental-ball.js';
import { ARC_CURVE_DEFAULT, normalizeArcCurve } from '../spells/elemental-projectile.js';
import { castSpellOnHost } from './spell-dispatch.js';
import { getWorldState } from './world-sync.js';
import { send } from './peer-manager.js';
import { setStatus, renderSceneExplorer, setElementSelectionLocked } from '../ui.js';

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
  if (typeof message.isBeaming === 'boolean') player.isBeaming = message.isBeaming;
  player.angle = message.angle;
  const scene = getActiveScene();
  player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, message.x));
  player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, message.y));
  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
}

function handleHostMessage(connection, message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'scene-request' && state.players.has(connection.peer)) {
    changeScene(message.sceneId);
    return;
  }
  if (message.type === 'state' && state.players.has(connection.peer)) {
    acceptPlayerState(connection.peer, message);
    return;
  }
  if (message.type === 'fire' && state.players.has(connection.peer)) {
    const player = state.players.get(connection.peer);
    if (!Object.hasOwn(ELEMENT_COLORS, message.element) || !Number.isFinite(message.charge)) return;
    if (isPetrified(player, performance.now())) return;
    player.chargeElement = message.element;
    player.isCharging = true;
    player.chargeRatio = Math.max(0, Math.min(1, message.charge));
    updateElementCombinations();
    const spawned = spawnVolley(player, getPlayerElements(player), message.angle, player.chargeRatio);
    clearPlayerCharge(player);
    if (spawned) broadcastWorldState();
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
    clientConns.delete(connection.peer);
    state.players.delete(connection.peer);
    setStatus(`Hosting (${state.players.size} players)`);
    broadcastWorldState();
  });
  connection.on('error', () => setStatus('A player connection encountered an error.'));
}
