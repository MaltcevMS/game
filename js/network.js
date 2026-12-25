import { state } from './state.js';
import { applyWorldState } from './network/world-sync.js';
import { ensurePeerJsLoaded } from './network/connection-config.js';
import {
  send, createPeer, disposePeer, reconnectPeerSignaling, detectConnectionType
} from './network/peer-manager.js';
import {
  setupHostConnection, clearClientConnections, broadcastWorldState, changeScene
} from './network/host-session.js';
import {
  dom, setNetworkUiLocked, setStatus, setSceneExplorerCollapsed,
  renderSceneExplorer, setMenuOpen, getConnectionMode
} from './ui.js';

export { send, broadcastWorldState, changeScene };

let hostInitialized = false;

function resetSession() {
  disposePeer(() => {
    hostInitialized = false;
    clearClientConnections();
  });
}

function hasValidTurnCredentials() {
  if (getConnectionMode() !== 'turn') return true;
  const user = dom.turnUserInput?.value.trim() || '';
  const pass = dom.turnPassInput?.value.trim() || '';
  if (!user || !pass) {
    setStatus('Please enter TURN Login and Password for TURN Relay mode.');
    return false;
  }
  return true;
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

export async function startHosting(preferredRoomId) {
  if (!hasValidTurnCredentials()) return;
  if (!(await ensurePeerJsLoaded())) {
    setStatus('Could not load multiplayer. Check your internet connection.');
    return;
  }
  const roomId = preferredRoomId || getTargetRoomId();
  resetSession();
  setNetworkUiLocked(true);
  setStatus(`Creating room "${roomId}"...`);
  const currentPeer = createPeer(roomId);

  currentPeer.on('open', async (id) => {
    state.isHost = true;
    const modeNote = getConnectionMode() === 'turn' ? 'TURN server connection.' : 'Peer-to-peer connection.';
    if (hostInitialized) {
      setStatus(`Hosting "${id}" (${state.players.size} players). ${modeNote}`);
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
    setStatus(`Hosting "${id}"${copied ? ' (Code copied!)' : ''}. ${modeNote}`);
    setMenuOpen(false);
    dom.canvas.focus();
  });

  currentPeer.on('connection', setupHostConnection);
  currentPeer.on('error', (error) => {
    if (!hostInitialized) {
      setStatus(error.type === 'unavailable-id'
        ? `Room "${roomId}" is already open. Wait 2 seconds and click Host or Join again.`
        : `Could not create room: ${error.type}`);
      setNetworkUiLocked(false);
      resetSession();
    } else {
      setStatus(`Signaling error: ${error.type}. Reconnecting...`);
      reconnectPeerSignaling();
    }
  });
}
export async function startHostOrJoin() {
  if (!hasValidTurnCredentials()) return;
  if (!(await ensurePeerJsLoaded())) {
    setStatus('Could not load multiplayer. Check your internet connection.');
    return;
  }
  const roomId = getTargetRoomId();
  resetSession();
  setNetworkUiLocked(true);
  setStatus(`Connecting to "${roomId}"...`);
  state.hasAuthoritativePlayerState = false;

  const currentPeer = createPeer();
  let connectionStarted = false;
  let switchedToHost = false;
  let joinTimeout = null;

  const switchToHost = () => {
    if (switchedToHost) return;
    switchedToHost = true;
    if (joinTimeout) clearTimeout(joinTimeout);
    startHosting(roomId);
  };

  currentPeer.on('open', () => {
    if (connectionStarted || switchedToHost) return;
    connectionStarted = true;
    const connection = currentPeer.connect(roomId, { reliable: true });
    state.hostConn = connection;

    joinTimeout = setTimeout(() => {
      if (!connection.open && !switchedToHost) switchToHost();
    }, 5000);

    connection.on('open', async () => {
      if (joinTimeout) clearTimeout(joinTimeout);
      state.myId = currentPeer.id;
      const localPlayer = state.players.get('local') || state.players.values().next().value;
      state.players.clear();
      localPlayer.id = state.myId;
      localPlayer.name = state.playerName;
      localPlayer.color = state.playerColor;
      state.players.set(state.myId, localPlayer);
      send(state.hostConn, { type: 'ready' });
      setStatus(`Joined room "${roomId}". Checking connection type...`);
      setMenuOpen(false);
      dom.canvas.focus();

      const connLabel = await detectConnectionType(connection);
      if (state.hostConn === connection && connection.open) {
        setStatus(`Joined room "${roomId}". ${connLabel}`);
      }
    });

    connection.on('data', applyWorldState);

    connection.on('close', () => {
      if (joinTimeout) clearTimeout(joinTimeout);
      if (state.hostConn !== connection || switchedToHost) return;
      state.hostConn = null;
      setStatus('Disconnected from host.');
      setNetworkUiLocked(false);
    });

    connection.on('error', (error) => {
      if (state.hostConn !== connection || switchedToHost) return;
      if (error.type === 'peer-unavailable') {
        switchToHost();
        return;
      }
      if (joinTimeout) clearTimeout(joinTimeout);
      setStatus(`Could not connect: ${error.type}`);
      setNetworkUiLocked(false);
      resetSession();
    });
  });

  currentPeer.on('error', (error) => {
    if (error.type === 'peer-unavailable') {
      switchToHost();
      return;
    }
    if (switchedToHost) return;
    if (joinTimeout) clearTimeout(joinTimeout);
    setStatus(`Connection error: ${error.type}`);
    if (error.type === 'network' || error.type === 'socket-error') return;
    setNetworkUiLocked(false);
    resetSession();
  });
}
