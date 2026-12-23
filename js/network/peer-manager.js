import { PEER_SERVER_HOST } from '../config.js';
import { state } from '../state.js';
import { dom, setStatus } from '../ui.js';

export let peer = null;
let peerReconnectTimer = null;

export function hasTurnCredentials() {
  return Boolean(dom.turnUserInput?.value.trim() && dom.turnPassInput?.value.trim());
}

export function getIceServers() {
  const servers = [{ urls: 'stun:stun.relay.metered.ca:80' }];
  const username = dom.turnUserInput?.value.trim();
  const credential = dom.turnPassInput?.value.trim();
  if (username && credential) {
    servers.push(
      { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username, credential },
      { urls: 'turn:global.relay.metered.ca:443', username, credential },
      { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username, credential },
      { urls: 'turn:global.relay.metered.ca:80', username, credential }
    );
  }
  return servers;
}

export function send(connection, message) {
  if (connection && connection.open) connection.send(message);
}

export function reconnectPeerSignaling() {
  if (!peer || peer.destroyed || !peer.disconnected || peerReconnectTimer !== null) return;
  peerReconnectTimer = setTimeout(() => {
    peerReconnectTimer = null;
    if (!peer || peer.destroyed || !peer.disconnected) return;
    try {
      peer.reconnect();
    } catch {
      reconnectPeerSignaling();
    }
  }, 2000);
}

export function watchPeerSignaling(currentPeer) {
  currentPeer.on('disconnected', () => {
    const isJoining = !state.isHost && state.hostConn && !state.hostConn.open;
    if (!isJoining) {
      setStatus(state.isHost
        ? 'Signaling reconnecting...'
        : 'Signaling lost; reconnecting...');
    }
    reconnectPeerSignaling();
  });
  currentPeer.on('open', () => {
    if (peerReconnectTimer !== null) {
      clearTimeout(peerReconnectTimer);
      peerReconnectTimer = null;
    }
    if (state.isHost) {
      setStatus(`Hosting "${currentPeer.id}" (${state.players.size} players)`);
    }
  });
}

export function createPeer(id) {
  const options = {
    host: PEER_SERVER_HOST,
    port: 443,
    path: '/',
    secure: true,
    pingInterval: 3000,
    config: {
      iceServers: getIceServers(),
      iceCandidatePoolSize: 2
    }
  };
  peer = id ? new Peer(id, options) : new Peer(options);
  watchPeerSignaling(peer);
  return peer;
}

export function disposePeer(onReset) {
  if (peerReconnectTimer !== null) {
    clearTimeout(peerReconnectTimer);
    peerReconnectTimer = null;
  }
  const connection = state.hostConn;
  state.hostConn = null;
  if (connection) connection.close();
  if (peer && !peer.destroyed) peer.destroy();
  peer = null;
  state.isHost = false;
  if (onReset) onReset();
}
