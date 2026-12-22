export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 540;

export const PLAYER_SIZE = 44;
export const PLAYER_HIT_RADIUS = PLAYER_SIZE / Math.SQRT2;
export const MOVE_SPEED = 240;

export const PROJECTILE_RADIUS = 8;
export const MAX_CHARGE_RADIUS = PLAYER_SIZE * 3;
export const PROJECTILE_SPEED = 520;
export const PROJECTILE_LIFETIME = 2.5;
export const MAX_CHARGE_MS = 400;

export const BEAM_RADIUS = 6;
export const BEAM_TICK_MS = 250;
export const BEAM_WAVE_AMPLITUDE = 7;
export const BEAM_WAVE_WAVELENGTH = 48;
export const BEAM_WAVE_SPEED = 14;

export const AOE_RADIUS = 72;
export const AOE_DURATION_MS = 450;
export const AOE_COOLDOWN_MS = 600;

export const ARC_SPEED = 460;
export const ARC_MIN_FLIGHT_SEC = 0.35;
export const ARC_MAX_FLIGHT_SEC = 1.15;
export const ARC_MAX_RANGE = 520;
export const ARC_PEAK_HEIGHT = 115;
export const ARC_IMPACT_RADIUS = 56;
export const ARC_COOLDOWN_MS = 500;

export const NETWORK_UPDATE_MS = 50;
export const WORLD_UPDATE_MS = 100;

export const ELEMENT_COLORS = Object.freeze({
  fire: '#ef4444',
  water: '#3b82f6',
  earth: '#22c55e'
});
export const ELEMENT_ORDER = Object.keys(ELEMENT_COLORS);

export const MOVEMENT_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'
]);

export const PLAYER_COLORS = [
  '#22c55e', // Emerald
  '#38bdf8', // Sky
  '#f97316', // Orange
  '#a855f7', // Purple
  '#eab308', // Yellow
  '#ec4899', // Pink
  '#14b8a6', // Teal
  '#f43f5e'  // Rose
];
export const DEFAULT_PLAYER_COLOR = PLAYER_COLORS[0];

export const PEER_SERVER_HOST = new URLSearchParams(window.location.search).get('peerServer')
  || 'maltcevms-elemental-arena-peer.onrender.com';
