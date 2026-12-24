import { CANVAS_WIDTH, CANVAS_HEIGHT, ELEMENT_COLORS, ELEMENT_ORDER, DEFAULT_PLAYER_COLOR } from './config.js';
import { DEFAULT_BINDINGS, SPELL_MAP } from './spells/spell-registry.js';
import { ARC_CURVE_DEFAULT, normalizeArcCurve } from './spells/arc-elemental-ball.js';

function loadSavedBindings() {
  try {
    const raw = JSON.parse(localStorage.getItem('ea_spell_bindings') || '{}');
    return {
      lmb: SPELL_MAP.has(raw.lmb) ? raw.lmb : DEFAULT_BINDINGS.lmb,
      mmb: SPELL_MAP.has(raw.mmb) ? raw.mmb : DEFAULT_BINDINGS.mmb,
      rmb: SPELL_MAP.has(raw.rmb) ? raw.rmb : DEFAULT_BINDINGS.rmb
    };
  } catch {
    return { ...DEFAULT_BINDINGS };
  }
}

function loadSavedArcCurve() {
  const stored = localStorage.getItem('ea_arc_curve');
  if (stored === null || stored === '') return ARC_CURVE_DEFAULT;
  const parsed = Number(stored);
  return Number.isFinite(parsed) ? normalizeArcCurve(parsed) : ARC_CURVE_DEFAULT;
}

export const state = {
  myId: 'local',
  activeSceneId: 'arena',
  selectedElement: 'fire',
  playerName: localStorage.getItem('ea_player_name') || '',
  playerColor: localStorage.getItem('ea_player_color') || DEFAULT_PLAYER_COLOR,
  spellBindings: loadSavedBindings(),
  lastUsedSlot: 'lmb',
  elementFlash: null,
  menuOpen: true,
  chargeStartedAt: null,
  chargeBeamStartedAt: null,
  isAimingArc: false,
  arcCurve: loadSavedArcCurve(),
  isBeaming: false,
  isDraining: false,
  isReflecting: false,
  lastBeamTickAt: 0,
  hasAuthoritativePlayerState: false,
  isHost: false,
  hostConn: null,
  players: new Map(),
  projectiles: new Map(),
  aoes: new Map(),
  storms: new Map(),
  auras: new Map(),
  arcProjectiles: new Map(),
  bouncingOrbs: new Map(),
  returningProjectiles: new Map(),
  cones: new Map(),
  waves: new Map(),
  chargeBeams: new Map(),
  drains: new Map(),
  shields: new Map(),
  reflections: new Map(),
  pendingSwaps: new Map(),
  grapples: new Map(),
  walls: new Map(),
  grounds: new Map(),
  runes: new Map(),
  floatingDamage: new Map(),
  keys: new Set(),
  shotCounters: new Map(),
  bossHitCount: 0,
  mouse: { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 },
  camera: { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 }
};

export function isPetrified(player, now = performance.now()) {
  return player.petrifiedUntil > now;
}

export function currentChargeRatio(now = performance.now()) {
  if (state.chargeStartedAt === null) return 0;
  const progress = Math.min(1, (now - state.chargeStartedAt) / 400);
  return 1 - (1 - progress) ** 2;
}

export function getPlayerElements(player) {
  const combined = new Set(
    (player.comboElements || []).filter((el) => Object.hasOwn(ELEMENT_COLORS, el))
  );
  const activeElement = player.id === state.myId ? state.selectedElement : player.chargeElement;
  if (Object.hasOwn(ELEMENT_COLORS, activeElement)) combined.add(activeElement);
  return ELEMENT_ORDER.filter((el) => combined.has(el));
}

export function clearPlayerCharge(player) {
  player.isCharging = false;
  player.chargeRatio = 0;
  player.comboElements = [];
}
