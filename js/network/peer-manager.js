import { state } from '../state.js';
import { dom, setStatus, getConnectionMode } from '../ui.js';
import { buildPeerOptions } from './connection-config.js';

export let peer = null;
let peerReconnectTimer = null;

export function send(connection, message) {
  if (connection && connection.open) connection.send(message);
}

export async function detectConnectionType(connection) {
  const pc = connection?.peerConnection;
  if (!pc || typeof pc.getStats !== 'function') {
    return getConnectionMode() === 'turn' ? 'TURN server connection.' : 'Peer-to-peer connection.';
  }

  try {
    // Wait briefly so ICE finishes nominating the active candidate pair
    await new Promise((resolve) => setTimeout(resolve, 350));
    const stats = await pc.getStats();
    let selectedPair = null;

    stats.forEach((report) => {
      if (report.type === 'transport' && report.selectedCandidatePairId) {
        selectedPair = stats.get(report.selectedCandidatePairId);
      }
    });

    if (!selectedPair) {
      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && (report.selected || report.nominated) && report.state === 'succeeded') {
          selectedPair = report;
        }
      });
    }

    if (selectedPair) {
      const localCand = stats.get(selectedPair.localCandidateId);
      const remoteCand = stats.get(selectedPair.remoteCandidateId);
      const isRelay = localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay';
      return isRelay ? 'TURN server connection.' : 'Peer-to-peer connection.';
    }
  } catch {
    // Fallback to configured mode if stats are unavailable
  }

  return getConnectionMode() === 'turn' ? 'TURN server connection.' : 'Peer-to-peer connection.';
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
  const mode = getConnectionMode();
  const username = dom.turnUserInput?.value || '';
  const credential = dom.turnPassInput?.value || '';
  const options = buildPeerOptions(mode, username, credential);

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

window.addEventListener('beforeunload', () => {
  if (peer && !peer.destroyed) peer.destroy();
});
