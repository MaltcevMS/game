import { state } from './state.js';
import { applyWorldState } from './network/world-sync.js';
import {
  peer, send, createPeer, disposePeer, reconnectPeerSignaling, hasTurnCredentials
} from './network/peer-manager.js';
import {
  setupHostConnection, clearClientConnections, broadcastWorldState, changeScene
} from './network/host-session.js';
import {
  dom, setNetworkUiLocked, setStatus, setSceneExplorerCollapsed,
  renderSceneExplorer, setMenuOpen
} from './ui.js';

export { send, broadcastWorldState, changeScene };

let hostInitialized = false;

function resetSession() {
  disposePeer(() => {
    hostInitialized = false;
    clearClientConnections();
  });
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

export function startHosting(preferredRoomId) {
  if (typeof Peer === 'undefined') { setStatus('Could not load multiplayer.'); return; }
  const roomId = preferredRoomId || getTargetRoomId();
  resetSession();
  setNetworkUiLocked(true);
  setStatus(`Creating room "${roomId}"...`);
  const currentPeer = createPeer(roomId);

  currentPeer.on('open', async (id) => {
    state.isHost = true;
    if (hostInitialized) { setStatus(`Hosting "${id}" (${state.players.size} players)`); return; }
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
    setStatus(`Hosting "${id}"${copied ? ' (Code copied!)' : ''} • ${hasTurnCredentials() ? 'TURN relay enabled' : 'P2P only'}`);
    setMenuOpen(false);
    dom.canvas.focus();
  });

  currentPeer.on('connection', setupHostConnection);
  currentPeer.on('error', (error) => {
    if (!hostInitialized) {
      setStatus(error.type === 'unavailable-id' ? `Room "${roomId}" is unavailable.` : `Could not create room: ${error.type}`);
      setNetworkUiLocked(false);
      resetSession();
    } else {
      setStatus(`Signaling error: ${error.type}. Reconnecting...`);
      reconnectPeerSignaling();
    }
  });
}

export function startHostOrJoin() {
  if (typeof Peer === 'undefined') { setStatus('Could not load multiplayer.'); return; }
  const roomId = getTargetRoomId();
  resetSession();
  setNetworkUiLocked(true);
  setStatus(`Checking room "${roomId}"...`);
  state.hasAuthoritativePlayerState = false;
  const currentPeer = createPeer();
  let connectionStarted = false;

  currentPeer.on('open', () => {
    if (connectionStarted) return;
    connectionStarted = true;

    // Small delay ensures PeerServer WebSocket is ready to forward SDP offers
    setTimeout(() => {
      if (peer !== currentPeer || currentPeer.destroyed) return;
      const connection = currentPeer.connect(roomId, {
        reliable: true,
        serialization: 'json'
      });
      state.hostConn = connection;

      const connectTimeout = setTimeout(() => {
        if (!connection.open) {
          const missingTurn = !hasTurnCredentials();
          setStatus(missingTurn
            ? 'Direct P2P failed (NAT blocked or stale room). Enter TURN Login & Password or try a new Room Code.'
            : 'Connection timed out. Verify TURN credentials or try a new Room Code.');
          setNetworkUiLocked(false);
          resetSession();
          if (missingTurn && dom.turnUserInput) dom.turnUserInput.focus();
        }
      }, 10000);

      connection.on('open', () => {
        clearTimeout(connectTimeout);
        state.myId = currentPeer.id;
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

      connection.on('data', applyWorldState);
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
        if (error.type === 'peer-unavailable') { startHosting(roomId); return; }
        setStatus(`Could not connect: ${error.type}`);
        setNetworkUiLocked(false);
        resetSession();
      });
    }, 150);
  });

  currentPeer.on('error', (error) => {
    if (error.type === 'peer-unavailable') { startHosting(roomId); return; }
    setStatus(`Connection error: ${error.type}`);
    if (error.type === 'network' || error.type === 'socket-error') return;
    setNetworkUiLocked(false);
    resetSession();
  });
}
