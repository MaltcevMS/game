import { ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';

const DRAIN_MAX_RANGE = 320;
const DRAIN_TICK_MS = 450;

function findClosestDrainTarget(caster, cursorX, cursorY) {
  const scene = getActiveScene();
  const candidates = [
    ...(scene.targets || []),
    ...(scene.boss ? [scene.boss] : [])
  ];
  let best = null;
  let bestDist = 110;
  for (const c of candidates) {
    if (Math.hypot(c.x - caster.x, c.y - caster.y) > DRAIN_MAX_RANGE) continue;
    const d = Math.hypot(c.x - cursorX, c.y - cursorY);
    if (d <= c.radius + bestDist) {
      bestDist = d - c.radius;
      best = c;
    }
  }
  return best;
}

export function updateDrain(now) {
  for (const player of state.players.values()) {
    const active = player.id === state.myId ? state.isDraining : player.isDraining;
    if (!active || isPetrified(player, now)) {
      state.drains.delete(player.id);
      continue;
    }
    const element = player.id === state.myId ? state.selectedElement : player.drainElement;
    const cx = player.id === state.myId ? state.mouse.x : (player.drainX ?? player.x);
    const cy = player.id === state.myId ? state.mouse.y : (player.drainY ?? player.y);
    const target = findClosestDrainTarget(player, cx, cy);
    if (!target) {
      state.drains.delete(player.id);
      continue;
    }

    const existing = state.drains.get(player.id);
    const nextTickAt = existing ? existing.nextTickAt : now + 200;
    state.drains.set(player.id, {
      ownerId: player.id, element, target, nextTickAt
    });

    if (!state.hostConn && now >= nextTickAt) {
      state.drains.get(player.id).nextTickAt = now + DRAIN_TICK_MS;
      if (element === 'earth') {
        dealSpellDamage(`drain:${player.id}`, 'earth', target.x, target.y, now, 1);
        player.hp = Math.min(10, (player.hp || 10) + 1);
      } else if (element === 'fire') {
        dealSpellDamage(`drain:${player.id}`, 'fire', target.x, target.y, now, 1);
        applyElementStatus(target, 'fire', now, { burnMs: 1800 });
      } else if (element === 'water') {
        applyElementStatus(target, 'water', now, { slowMs: 1200 });
      }
    }
  }
}

export function drawDrains(ctx, now) {
  for (const [ownerId, drain] of state.drains) {
    const owner = state.players.get(ownerId);
    if (!owner || !drain.target) continue;
    const color = ELEMENT_COLORS[drain.element] || '#f8fafc';
    const pulse = 3 + Math.sin(now / 60) * 1.5;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = pulse;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -(now / 25);
    ctx.beginPath();
    ctx.moveTo(owner.x, owner.y);
    ctx.lineTo(drain.target.x, drain.target.y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(drain.target.x, drain.target.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
