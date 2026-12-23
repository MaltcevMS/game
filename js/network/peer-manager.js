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

export function reconnectPeerSignaling() {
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

export function watchPeerSignaling(currentPeer) {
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

export function createPeer(id) {
  const options = {
    host: PEER_SERVER_HOST,
    port: 443,
    path: '/',
    secure: true,
    debug: 2, // Logs exact WebSocket & WebRTC ICE state in browser DevTools console
    pingInterval: 5000, // Keeps Render WebSocket alive so it doesn't drop idle peers
    config: {
      iceServers: getIceServers(),
      iceCandidatePoolSize: 4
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
