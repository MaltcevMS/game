import { PLAYER_SIZE, ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { computeSpellCost, spendPower } from '../elemental-power.js';

const BUFF_COOLDOWN_MS = 2500;
const BUFF_DURATION_MS = 4000;

export function castElementalBuff(player, element, now = performance.now()) {
  if (!player || isPetrified(player, now) || !Object.hasOwn(ELEMENT_COLORS, element)) return false;
  if (now - (player.lastBuffAt ?? -Infinity) < BUFF_COOLDOWN_MS) return false;
  const cost = computeSpellCost('elemental-buff');
  if (!player.isDummy && !spendPower(player, element, cost)) return false;

  player.lastBuffAt = now;
  player.activeBuff = {
    element,
    until: now + BUFF_DURATION_MS
  };
  return true;
}

export function getActiveBuffElement(player, now = performance.now()) {
  if (!player?.activeBuff || player.activeBuff.until <= now) return null;
  return player.activeBuff.element;
}

export function updateReflections() {}

export function drawSelfBuffs(ctx, now) {
  for (const player of state.players.values()) {
    const buffEl = getActiveBuffElement(player, now);
    if (!buffEl) continue;
    const color = ELEMENT_COLORS[buffEl] || '#f8fafc';
    const pulse = PLAYER_SIZE * 0.72 + Math.sin(now / 120) * 3;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(player.x, player.y, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
