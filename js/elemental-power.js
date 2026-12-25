import { ELEMENT_COLORS, ELEMENT_ORDER, BURST_COUNT } from './config.js';
import { state } from './state.js';

export const POWER_MAX = 60;
export const POWER_REGEN_PER_SEC = 5;
const PIXELS_PER_METER = 120;

const TRAJECTORY_COST_MULT = {
  '0': 1.0,
  '-0.5': 1.2,
  '0.5': 1.2,
  zigzag: 1.35,
  wave: 1.35,
  '-1': 1.5,
  '1': 1.5
};

export function createPowerPools() {
  return { fire: POWER_MAX, water: POWER_MAX, earth: POWER_MAX };
}

export function ensurePlayerPower(player) {
  if (!player) return createPowerPools();
  if (!player.power) player.power = createPowerPools();
  for (const el of ELEMENT_ORDER) {
    if (!Number.isFinite(player.power[el])) player.power[el] = POWER_MAX;
  }
  return player.power;
}

export function regeneratePlayerPower(player, deltaSeconds) {
  if (!player) return;
  const power = ensurePlayerPower(player);
  for (const el of ELEMENT_ORDER) {
    power[el] = Math.min(POWER_MAX, power[el] + POWER_REGEN_PER_SEC * deltaSeconds);
  }
}

export function canSpendPower(player, element, amount) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  const power = ensurePlayerPower(player);
  return power[element] + 1e-6 >= amount;
}

export function spendPower(player, element, amount) {
  if (!canSpendPower(player, element, amount)) return false;
  player.power[element] = Math.max(0, player.power[element] - amount);
  return true;
}

export function computeSpellCost(spellId, params = {}) {
  const dist = Math.max(0, Number(params.dist) || 0);
  const meters = Math.floor(dist / PIXELS_PER_METER);

  if (spellId === 'elemental-projectile') {
    const curveKey = String(params.curve ?? 0);
    const mult = TRAJECTORY_COST_MULT[curveKey] ?? 1.0;
    const count = params.burst ? BURST_COUNT : 1;
    const singleCost = Math.round((10 + meters) * mult);
    return singleCost * count;
  }

  if (spellId === 'elemental-wall') {
    const mode = params.wallMode ?? 3;
    const base = mode === 'circle' ? 22 : 10 + (Math.max(3, Number(mode) || 3) - 3) * 3;
    return base + meters;
  }

  if (spellId === 'elemental-aoe' || spellId === 'elemental-blink') {
    return 15 + meters;
  }

  if (spellId === 'elemental-shield') {
    const drainByShape = {
      third: 7,
      half: 10,
      line: 9,
      'front-back': 12,
      circle: 16
    };
    return drainByShape[params.shieldMode] ?? 8;
  }

  if (spellId === 'elemental-buff') {
    return 15;
  }

  if (spellId === 'elemental-beam') {
    return params.triple ? 24 : 8;
  }

  if (spellId === 'elemental-charge') {
    return 10;
  }

  return 10;
}

export function drawSpellCostTag(ctx, x, y, element, cost) {
  const localPlayer = state.players.get(state.myId);
  const available = localPlayer ? ensurePlayerPower(localPlayer)[element] : POWER_MAX;
  const affordable = available + 1e-6 >= cost;
  const elName = element.charAt(0).toUpperCase() + element.slice(1);

  ctx.save();
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  const text = `${cost} ${elName}`;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = affordable ? (ELEMENT_COLORS[element] || '#f8fafc') : '#f87171';
  ctx.fillText(text, x, y);
  ctx.restore();
}

let cachedWidget = null;

function ensurePowerWidget() {
  if (cachedWidget && document.body.contains(cachedWidget.container)) return cachedWidget;
  const hud = document.getElementById('bottomHud');
  if (!hud) return null;

  const container = document.createElement('div');
  container.id = 'elementalPowerColumns';
  container.className = 'elemental-power-columns';
  container.setAttribute('aria-label', 'Elemental power pools');

  const columns = {};
  for (const el of ELEMENT_ORDER) {
    const color = ELEMENT_COLORS[el];
    const col = document.createElement('div');
    col.className = 'power-column';
    col.style.borderColor = color;

    const fill = document.createElement('div');
    fill.className = 'power-column-fill';
    fill.style.backgroundColor = color;

    const label = document.createElement('span');
    label.className = 'power-column-label';
    label.textContent = String(POWER_MAX);

    col.appendChild(fill);
    col.appendChild(label);
    container.appendChild(col);
    columns[el] = { fill, label };
  }

  hud.appendChild(container);
  cachedWidget = { container, columns };
  return cachedWidget;
}

export function renderPowerPoolsUi() {
  const widget = ensurePowerWidget();
  const player = state.players.get(state.myId);
  if (!widget || !player) return;
  const power = ensurePlayerPower(player);

  for (const el of ELEMENT_ORDER) {
    const val = Math.max(0, Math.min(POWER_MAX, power[el]));
    const pct = (val / POWER_MAX) * 100;
    widget.columns[el].fill.style.height = `${pct}%`;
    widget.columns[el].label.textContent = String(Math.floor(val));
  }
}
