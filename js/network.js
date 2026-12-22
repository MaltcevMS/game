import {
  PEER_SERVER_HOST, ELEMENT_COLORS, ELEMENT_ORDER,
  PLAYER_COLORS, DEFAULT_PLAYER_COLOR,
  PLAYER_SIZE, PLAYER_HIT_RADIUS, PROJECTILE_RADIUS, AOE_DURATION_MS
} from './config.js';
import { state, isPetrified, getPlayerElements, clearPlayerCharge } from './state.js';
import { getActiveScene, applyScene, resetPlayersForScene, resolveSceneObstacleCollisions } from './scenes/scene-manager.js';
import { createPlayer } from './physics.js';
import { updateElementCombinations, spawnVolley } from './spells/elemental-ball.js';
import { spawnAoe } from './spells/elemental-aoe.js';
import { spawnArcBall } from './spells/arc-elemental-ball.js';
import { spawnBurst } from './spells/elemental-burst.js';
import { spawnBouncingOrb } from './spells/bouncing-elemental-orb.js';
import { spawnReturningProjectile } from './spells/returning-projectile.js';
import { spawnNova } from './spells/elemental-nova.js';
import {
  dom, setNetworkUiLocked, setStatus, setSceneExplorerCollapsed,
  renderSceneExplorer, setMenuOpen, setElementSelectionLocked
} from './ui.js';

const clientConns = new Map();
let peer = null;
let hostInitialized = false;
let peerReconnectTimer = null;

function hasTurnCredentials() {
  return Boolean(dom.turnUserInput?.value.trim() && dom.turnPassInput?.value.trim());
}

function getIceServers() {
  const servers = [
    { urls: 'stun:stun.relay.metered.ca:80' }
  ];
  const username = dom.turnUserInput?.value.trim();
  const credential = dom.turnPassInput?.value.trim();
  if (username && credential) {
    servers.push(
      { urls: 'turn:global.relay.metered.ca:80', username, credential },
      { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username, credential },
      { urls: 'turn:global.relay.metered.ca:443', username, credential },
      { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username, credential }
    );
  }
  return servers;
}

export function send(connection, message) {
  if (connection && connection.open) connection.send(message);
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

export function getWorldState() {
  const now = performance.now();
  const scene = getActiveScene();
  return {
    type: 'world',
    sceneId: state.activeSceneId,
    players: Array.from(state.players.values(), (p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      x: p.x,
      y: p.y,
      angle: p.angle,
      hp: p.hp,
      petrifiedFor: Math.max(0, p.petrifiedUntil - now),
      hitFor: Math.max(0, p.hitUntil - now),
      chargeElement: p.chargeElement,
      isCharging: p.isCharging,
      chargeRatio: p.chargeRatio,
      comboElements: getPlayerElements(p),
      isBeaming: p.isBeaming,
      beamElement: p.beamElement
    })),
    projectiles: Array.from(state.projectiles.values(), (proj) => ({ ...proj })),
    aoes: Array.from(state.aoes.values(), (aoe) => ({
      id: aoe.id,
      ownerId: aoe.ownerId,
      element: aoe.element,
      x: aoe.x,
      y: aoe.y,
      radius: aoe.radius,
      age: Math.max(0, now - aoe.startTime),
      duration: aoe.duration
    })),
    arcProjectiles: Array.from(state.arcProjectiles.values(), (arc) => ({ ...arc })),
    bouncingOrbs: Array.from(state.bouncingOrbs.values(), (orb) => ({
      id: orb.id,
      ownerId: orb.ownerId,
      element: orb.element,
      x: orb.x,
      y: orb.y,
      vx: orb.vx,
      vy: orb.vy,
      radius: orb.radius,
      bouncesLeft: orb.bouncesLeft,
      life: orb.life
    })),
    returningProjectiles: Array.from(state.returningProjectiles.values(), (ret) => ({
      id: ret.id,
      ownerId: ret.ownerId,
      element: ret.element,
      x: ret.x,
      y: ret.y,
      angle: ret.angle,
      phase: ret.phase,
      traveled: ret.traveled,
      pauseRemaining: ret.pauseRemaining,
      radius: ret.radius
    })),
    bossHits: Array.from(state.floatingDamage.values(), (hit) => ({
      id: hit.id,
      element: hit.element,
      x: hit.x,
      y: hit.y,
      age: Math.max(0, now - hit.startTime)
    })),
    sceneState: scene.serialize(now)
  };
}

export function broadcastWorldState() {
  const world = getWorldState();
  for (const conn of clientConns.values()) send(conn, world);
}

function getTargetRoomId() {
  const sanitized = dom.joinInput.value.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const roomId = sanitized || 'Arena1';
  dom.joinInput.value = roomId;
  localStorage.setItem('ea_room_code', roomId);
  return roomId;
}

async function copyRoomCodeToClipboard(code) {
  try {
    await navigator.clipboard.writeText(code);
    return true;
  } catch {
    return false;
  }
}

function createPeer(id) {
  const options = {
    host: PEER_SERVER_HOST,
    port: 443,
    path: '/',
    secure: true,
    config: { iceServers: getIceServers() }
  };
  return id ? new Peer(id, options) : new Peer(options);
}
function reconnectPeerSignaling() {
  if (!peer || peer.destroyed || !peer.disconnected || peerReconnectTimer !== null) return;
  peerReconnectTimer = setTimeout(() => {
    peerReconnectTimer = null;
    if (!peer || peer.destroyed || !peer.disconnected) return;
    try {
      peer.reconnect();
    } catch (error) {
      setStatus(`Signaling reconnect failed: ${error.message}`);
      reconnectPeerSignaling();
    }
  }, 1000);
}

function watchPeerSignaling(currentPeer) {
  currentPeer.on('disconnected', () => {
    setStatus(state.isHost
      ? 'Room signaling lost; reconnecting so more players can join...'
      : 'Signaling lost; reconnecting...');
    reconnectPeerSignaling();
  });
  currentPeer.on('open', () => {
    if (peerReconnectTimer !== null) {
      clearTimeout(peerReconnectTimer);
      peerReconnectTimer = null;
    }
  });
}

function disposePeer() {
  if (peerReconnectTimer !== null) {
    clearTimeout(peerReconnectTimer);
    peerReconnectTimer = null;
  }
  const connection = state.hostConn;
  state.hostConn = null;
  if (connection) connection.close();
  if (peer && !peer.destroyed) peer.destroy();
  peer = null;
  hostInitialized = false;
  state.isHost = false;
}

function acceptPlayerState(playerId, message) {
  const player = state.players.get(playerId);
  if (!player || !Number.isFinite(message.x) || !Number.isFinite(message.y) || !Number.isFinite(message.angle)) return;
  if (typeof message.name === 'string') player.name = message.name.trim().slice(0, 16);
  if (PLAYER_COLORS.includes(message.color)) player.color = message.color;
  if (player.petrifiedUntil > performance.now()) {
    player.isBeaming = false;
    return;
  }
  if (Object.hasOwn(ELEMENT_COLORS, message.chargeElement)) player.chargeElement = message.chargeElement;
  if (typeof message.isCharging === 'boolean') player.isCharging = message.isCharging;
  if (Number.isFinite(message.chargeRatio)) player.chargeRatio = Math.max(0, Math.min(1, message.chargeRatio));
  if (!player.isCharging) player.chargeRatio = 0;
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
    const player = state.players.get(connection.peer);
    if (!Object.hasOwn(ELEMENT_COLORS, message.element)) return;
    let spawned = false;
    if (message.spellId === 'elemental-aoe') spawned = spawnAoe(player, message.element, message.x, message.y);
    else if (message.spellId === 'arc-elemental-ball') spawned = spawnArcBall(player, message.element, message.x, message.y);
    else if (message.spellId === 'elemental-burst') spawned = spawnBurst(player, message.element, message.angle);
    else if (message.spellId === 'bouncing-elemental-orb') spawned = spawnBouncingOrb(player, message.element, message.angle);
    else if (message.spellId === 'returning-projectile') spawned = spawnReturningProjectile(player, message.element, message.angle);
    else if (message.spellId === 'elemental-nova') spawned = spawnNova(player, message.element);
    if (spawned) broadcastWorldState();
    return;
  }
  if (message.type === 'ready') send(connection, getWorldState());
}

function setupHostConnection(connection) {
  connection.on('open', () => {
    if (clientConns.has(connection.peer)) {
      connection.close();
      return;
    }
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

export function startHosting(preferredRoomId) {
  if (typeof Peer === 'undefined') {
    setStatus('Could not load multiplayer. Check your internet connection.');
    return;
  }
  const roomId = preferredRoomId || getTargetRoomId();
  disposePeer();
  setNetworkUiLocked(true);
  setStatus(`Creating room "${roomId}"...`);
  peer = createPeer(roomId);
  hostInitialized = false;
  watchPeerSignaling(peer);

  peer.on('open', async (id) => {
    state.isHost = true;
    if (hostInitialized) {
      setStatus(`Hosting "${id}" (${state.players.size} players)`);
      return;
    }
    hostInitialized = true;
    setSceneExplorerCollapsed(false);
    const localPlayer = state.players.get(state.myId);
    state.players.clear();
    state.myId = id;
    localPlayer.id = id;
    localPlayer.name = state.playerName;
    localPlayer.color = state.playerColor;
    state.players.set(state.myId, localPlayer);
    state.hasAuthoritativePlayerState = true;
    renderSceneExplorer();

    const copied = await copyRoomCodeToClipboard(id);
    setStatus(
      `Hosting "${id}"${copied ? ' (Code copied!)' : ''} • ` +
      (hasTurnCredentials() ? 'TURN relay enabled' : 'P2P only')
    );
    setMenuOpen(false);
    dom.canvas.focus();
  });

  peer.on('connection', setupHostConnection);
  peer.on('error', (error) => {
    if (!hostInitialized) {
      setStatus(error.type === 'unavailable-id'
        ? `Room "${roomId}" is unavailable. Try another Join Code.`
        : `Could not create room: ${error.type}`);
      setNetworkUiLocked(false);
      disposePeer();
    } else {
      setStatus(`Signaling error: ${error.type}. Reconnecting...`);
      reconnectPeerSignaling();
    }
  });
}
function syncBossHits(hits, now) {
  if (!Array.isArray(hits)) return;
  const activeIds = new Set();
  for (const hit of hits) {
    if (!hit || typeof hit.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, hit.element)
      || ![hit.x, hit.y, hit.age].every(Number.isFinite)) continue;
    const age = Math.max(0, Math.min(900, hit.age));
    activeIds.add(hit.id);
    if (!state.floatingDamage.has(hit.id)) {
      state.floatingDamage.set(hit.id, {
        id: hit.id,
        element: hit.element,
        x: hit.x,
        y: hit.y,
        startTime: now - age,
        duration: 900
      });
    }
  }
  for (const id of state.floatingDamage.keys()) {
    if (!activeIds.has(id)) state.floatingDamage.delete(id);
  }
}

export function startHostOrJoin() {
  if (typeof Peer === 'undefined') {
    setStatus('Could not load multiplayer. Check your internet connection.');
    return;
  }
  const roomId = getTargetRoomId();
  disposePeer();
  setNetworkUiLocked(true);
  setStatus(`Checking room "${roomId}"...`);
  state.hasAuthoritativePlayerState = false;
  peer = createPeer();
  watchPeerSignaling(peer);
  let connectionStarted = false;

  peer.on('open', () => {
    if (connectionStarted) return;
    connectionStarted = true;
    const connection = peer.connect(roomId, { reliable: true });
    state.hostConn = connection;

    const connectTimeout = setTimeout(() => {
      if (!connection.open) {
        const missingTurn = !hasTurnCredentials();
        setStatus(missingTurn
          ? 'Direct P2P failed (NAT blocked). Enter TURN Login & Password and try again.'
          : 'Connection timed out. Verify TURN credentials and room code, then try again.');
        setNetworkUiLocked(false);
        disposePeer();
        if (missingTurn && dom.turnUserInput) dom.turnUserInput.focus();
      }
    }, 8000);

    connection.on('open', () => {
      clearTimeout(connectTimeout);
      state.myId = peer.id;
      const localPlayer = state.players.get('local');
      state.players.clear();
      localPlayer.id = state.myId;
      localPlayer.name = state.playerName;
      localPlayer.color = state.playerColor;
      state.players.set(state.myId, localPlayer);
      send(state.hostConn, { type: 'ready' });
      setStatus(`Joined room "${roomId}"`);
      setMenuOpen(false);
      dom.canvas.focus();
    });

    connection.on('data', (message) => {
      if (!message || message.type !== 'world' || !Array.isArray(message.players)) return;
      const sceneChanged = typeof message.sceneId === 'string'
        && message.sceneId !== state.activeSceneId && applyScene(message.sceneId);
      if (sceneChanged) {
        renderSceneExplorer();
        state.chargeStartedAt = null;
        state.isBeaming = false;
        setElementSelectionLocked(false);
      }
      const now = performance.now();
      for (const remote of message.players) {
        if (!remote || typeof remote.id !== 'string') continue;
        if (![remote.x, remote.y, remote.angle, remote.hp].every(Number.isFinite)) continue;
        const petrifiedFor = Number.isFinite(remote.petrifiedFor) ? Math.max(0, remote.petrifiedFor) : 0;
        const hitFor = Number.isFinite(remote.hitFor) ? Math.max(0, remote.hitFor) : 0;
        const comboElements = Array.isArray(remote.comboElements)
          ? ELEMENT_ORDER.filter((el) => remote.comboElements.includes(el))
          : [];

        if (remote.id === state.myId) {
          const local = state.players.get(state.myId);
          if (local) {
            if (!state.hasAuthoritativePlayerState || sceneChanged) {
              local.x = remote.x;
              local.y = remote.y;
              local.angle = remote.angle;
              state.hasAuthoritativePlayerState = true;
            }
            local.petrifiedUntil = now + petrifiedFor;
            local.hitUntil = now + hitFor;
            local.comboElements = comboElements;
            if (petrifiedFor > 50) {
              state.chargeStartedAt = null;
              state.isBeaming = false;
              local.isCharging = false;
              local.chargeRatio = 0;
              local.isBeaming = false;
              setElementSelectionLocked(false);
            }
          }
          continue;
        }

        state.players.set(remote.id, {
          id: remote.id,
          name: typeof remote.name === 'string' ? remote.name.trim().slice(0, 16) : '',
          color: PLAYER_COLORS.includes(remote.color) ? remote.color : DEFAULT_PLAYER_COLOR,
          x: remote.x,
          y: remote.y,
          angle: remote.angle,
          hp: remote.hp,
          petrifiedUntil: now + petrifiedFor,
          hitUntil: now + hitFor,
          chargeElement: Object.hasOwn(ELEMENT_COLORS, remote.chargeElement) ? remote.chargeElement : 'fire',
          isCharging: remote.isCharging === true,
          chargeRatio: Number.isFinite(remote.chargeRatio) ? Math.max(0, Math.min(1, remote.chargeRatio)) : 0,
          comboElements,
          isBeaming: remote.isBeaming === true,
          beamElement: Object.hasOwn(ELEMENT_COLORS, remote.beamElement) ? remote.beamElement : 'fire'
        });
      }

      for (const id of state.players.keys()) {
        if (id !== state.myId && !message.players.some((p) => p && p.id === id)) state.players.delete(id);
      }

      getActiveScene().sync(message.sceneState, now);
      syncBossHits(message.bossHits, now);

      if (Array.isArray(message.projectiles)) {
        state.projectiles.clear();
        for (const proj of message.projectiles) {
          if (!proj || typeof proj.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, proj.element)
            || ![proj.x, proj.y, proj.originX, proj.originY, proj.age, proj.vx, proj.vy,
              proj.life, proj.radius, proj.spiralPhase, proj.spiralRadius, proj.spin].every(Number.isFinite)
            || typeof proj.spiral !== 'boolean' || proj.radius !== PROJECTILE_RADIUS) continue;
          state.projectiles.set(proj.id, proj);
        }
      }

      if (Array.isArray(message.aoes)) {
        const activeAoeIds = new Set();
        for (const aoe of message.aoes) {
          if (!aoe || typeof aoe.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, aoe.element)
            || ![aoe.x, aoe.y, aoe.radius, aoe.age].every(Number.isFinite)) continue;
          activeAoeIds.add(aoe.id);
          if (!state.aoes.has(aoe.id)) {
            const age = Math.max(0, Math.min(AOE_DURATION_MS, aoe.age));
            state.aoes.set(aoe.id, {
              id: aoe.id,
              ownerId: typeof aoe.ownerId === 'string' ? aoe.ownerId : '',
              element: aoe.element,
              x: aoe.x,
              y: aoe.y,
              radius: aoe.radius,
              startTime: now - age,
              duration: Number.isFinite(aoe.duration) ? aoe.duration : AOE_DURATION_MS
            });
          }
        }
        for (const [id, existing] of state.aoes) {
          if (!activeAoeIds.has(id) && existing.ownerId !== state.myId) state.aoes.delete(id);
        }
      }

      if (Array.isArray(message.arcProjectiles)) {
        const activeArcIds = new Set();
        for (const arc of message.arcProjectiles) {
          if (!arc || typeof arc.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, arc.element)
            || ![arc.startX, arc.startY, arc.endX, arc.endY, arc.x, arc.y, arc.z,
              arc.peakHeight, arc.elapsed, arc.duration].every(Number.isFinite)) continue;
          activeArcIds.add(arc.id);
          if (!state.arcProjectiles.has(arc.id)) state.arcProjectiles.set(arc.id, { ...arc });
        }
        for (const [id, existing] of state.arcProjectiles) {
          if (!activeArcIds.has(id) && existing.ownerId !== state.myId) state.arcProjectiles.delete(id);
        }
      }

      if (Array.isArray(message.bouncingOrbs)) {
        state.bouncingOrbs.clear();
        for (const orb of message.bouncingOrbs) {
          if (!orb || typeof orb.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, orb.element)
            || ![orb.x, orb.y, orb.vx, orb.vy, orb.radius, orb.bouncesLeft, orb.life].every(Number.isFinite)) continue;
          state.bouncingOrbs.set(orb.id, { ...orb, lastHitEntity: null, lastHitCooldown: 0 });
        }
      }

      if (Array.isArray(message.returningProjectiles)) {
        state.returningProjectiles.clear();
        for (const ret of message.returningProjectiles) {
          if (!ret || typeof ret.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, ret.element)
            || ![ret.x, ret.y, ret.angle, ret.traveled, ret.pauseRemaining, ret.radius].every(Number.isFinite)) continue;
          state.returningProjectiles.set(ret.id, {
            ...ret,
            hitKeysOut: new Set(),
            hitKeysBack: new Set()
          });
        }
      }
    });

    connection.on('close', () => {
      clearTimeout(connectTimeout);
      if (state.hostConn !== connection) return;
      state.hostConn = null;
      setStatus('Disconnected from host.');
      setNetworkUiLocked(false);
    });

    connection.on('error', (error) => {
      clearTimeout(connectTimeout);
      if (state.hostConn !== connection) return;
      if (error.type === 'peer-unavailable') {
        startHosting(roomId);
        return;
      }
      setStatus(`Could not connect to that room: ${error.type}`);
      setNetworkUiLocked(false);
      disposePeer();
    });
  });

  peer.on('error', (error) => {
    if (error.type === 'peer-unavailable') {
      startHosting(roomId);
      return;
    }
    setStatus(`Connection error: ${error.type}`);
    if (error.type === 'network' || error.type === 'socket-error') return;
    setNetworkUiLocked(false);
    disposePeer();
  });
}
