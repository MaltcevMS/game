export const PEER_SERVER_HOST = new URLSearchParams(window.location.search).get('peerServer')
  || 'maltcevms-elemental-arena-peer.onrender.com';

export const SIGNALING_CONFIG = {
  host: PEER_SERVER_HOST,
  port: 443,
  path: '/',
  secure: true
};

const PEERJS_SOURCES = [
  './js/vendor/peerjs.min.js',
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://jsdelivr.net'
];

let peerLoadPromise = null;

export function ensurePeerJsLoaded() {
  if (typeof window.Peer !== 'undefined') return Promise.resolve(true);
  if (peerLoadPromise) return peerLoadPromise;

  peerLoadPromise = (async () => {
    for (const src of PEERJS_SOURCES) {
      const ok = await new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => resolve(typeof window.Peer !== 'undefined');
        script.onerror = () => resolve(false);
        document.head.appendChild(script);
      });
      if (ok) return true;
    }
    peerLoadPromise = null;
    return false;
  })();

  return peerLoadPromise;
}

export function buildPeerOptions(mode = 'p2p', turnUser = '', turnPass = '') {
  const options = {
    host: SIGNALING_CONFIG.host,
    port: SIGNALING_CONFIG.port,
    path: SIGNALING_CONFIG.path,
    secure: SIGNALING_CONFIG.secure
  };

  if (mode === 'turn') {
    const username = String(turnUser || '').trim();
    const credential = String(turnPass || '').trim();
    if (!username || !credential) {
      throw new Error('Enter TURN Login and Password before connecting in TURN Relay mode.');
    }
    options.config = {
      iceTransportPolicy: 'relay',
      iceServers: [
        { urls: 'stun:stun.relay.metered.ca:80' },
        { urls: 'turn:global.relay.metered.ca:80', username, credential },
        { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username, credential },
        { urls: 'turn:global.relay.metered.ca:443', username, credential },
        { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username, credential }
      ]
    };
  }

  return options;
}
