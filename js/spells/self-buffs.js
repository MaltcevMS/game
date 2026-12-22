import { ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';

export function castInfusion(player, element, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastInfusionAt ?? -Infinity) < 1200) return false;
  player.lastInfusionAt = now;
  player.infusion = { element, until: now + 6000 };
  return true;
}

export function castHaste(player, element, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastHasteAt ?? -Infinity) < 1400) return false;
  player.lastHasteAt = now;
  player.haste = { element, until: now + 4000 };
  return true;
}

export function updateReflections(now) {
  for (const player of state.players.values()) {
    const active = player.id === state.myId ? state.isReflecting : player.isReflecting;
    if (!active || isPetrified(player, now)) {
      state.reflections.delete(player.id);
      continue;
    }
    const element = player.id === state.myId ? state.selectedElement : player.reflectElement;
    const existing = state.reflections.get(player.id);
    const startTime = existing ? existing.startTime : now;
    if (now - startTime >= 2000) {
      if (player.id === state.myId) state.isReflecting = false;
      player.isReflecting = false;
      state.reflections.delete(player.id);
      continue;
    }
    state.reflections.set(player.id, { ownerId: player.id, element, startTime });

    // Reflect enemy projectiles of the selected element back toward cursor/facing
    for (const [projId, proj] of state.projectiles) {
      if (projId.startsWith(`${player.id}:`) || proj.element !== element) continue;
      if (Math.hypot(proj.x - player.x, proj.y - player.y) <= 44 + proj.radius) {
        const speed = Math.hypot(proj.vx, proj.vy) || 520;
        proj.vx = Math.cos(player.angle) * speed;
        proj.vy = Math.sin(player.angle) * speed;
        proj.life = 2.0;
        state.projectiles.delete(projId);
        state.projectiles.set(`${player.id}:ref:${++state.bossHitCount}`, proj);
      }
    }
  }
}

export function drawSelfBuffs(ctx, now) {
  for (const player of state.players.values()) {
    if (player.infusion?.until > now) {
      ctx.save();
      ctx.strokeStyle = ELEMENT_COLORS[player.infusion.element] || '#f8fafc';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(player.x - 27, player.y - 27, 54, 54);
      ctx.restore();
    }
    if (player.haste?.until > now) {
      ctx.save();
      ctx.strokeStyle = ELEMENT_COLORS[player.haste.element] || '#f8fafc';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const ref = state.reflections.get(player.id);
    if (ref) {
      ctx.save();
      ctx.strokeStyle = ELEMENT_COLORS[ref.element] || '#f8fafc';
      ctx.fillStyle = ELEMENT_COLORS[ref.element] || '#f8fafc';
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
  }
}
