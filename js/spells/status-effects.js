import { ELEMENT_COLORS } from '../config.js';
import { state } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

function ensureStatuses(entity) {
  if (!entity.statuses) entity.statuses = {};
  return entity.statuses;
}

export function dealSpellDamage(sourceId, element, x, y, now = performance.now(), amount = 1) {
  if (state.hostConn) return;
  const scene = getActiveScene();

  const applyHit = (entity, onHitFn) => {
    const s = ensureStatuses(entity);
    let total = amount;
    if (s.hexUntil > now && s.hexElement === element) total += 1;
    if (s.bomb && s.bomb.until > now && s.bomb.element === element) {
      s.bomb.stored += total * 0.3;
    }
    Array.from({ length: total }).forEach((_, idx) => {
      const res = onHitFn();
      const blocked = res === true || res?.blocked === true;
      const popups = typeof res?.dealt === 'number' ? Math.max(1, res.dealt) : 1;
      if (!blocked) {
        for (let p = 0; p !== popups; p++) {
          const hitId = `${sourceId}:${idx}:${p}:${++state.bossHitCount}`;
          state.floatingDamage.set(hitId, {
            id: hitId,
            element,
            x: entity.x + (idx + p - (total + popups - 2) / 2) * 14,
            y: entity.y,
            startTime: now,
            duration: 900
          });
        }
      }
    });
  };

  for (const target of scene.targets || []) {
    if (Math.hypot(x - target.x, y - target.y) <= target.radius + 18) {
      applyHit(target, () => scene.onProjectileHitTarget?.(target, { element, x: target.x, y: target.y }, now));
    }
  }

  const boss = scene.boss;
  if (boss && Math.hypot(x - boss.x, y - boss.y) <= boss.radius + 18) {
    applyHit(boss, () => scene.onProjectileHitBoss?.({ element, x: boss.x, y: boss.y }, now));
  }
}

export function applyElementStatus(entity, element, now = performance.now(), opts = {}) {
  if (!entity) return;
  const s = ensureStatuses(entity);
  if (element === 'fire') {
    const burnMs = opts.burnMs ?? 2400;
    if (burnMs > 0) {
      s.burn = { until: Math.max(s.burn?.until || 0, now + burnMs), nextTick: now + 700, tickMs: 700 };
    }
  } else if (element === 'water') {
    const slowMs = opts.slowMs ?? 2000;
    if (slowMs > 0) s.slowUntil = Math.max(s.slowUntil || 0, now + slowMs);
  } else if (element === 'earth') {
    const stunMs = opts.stunMs ?? 500;
    if (stunMs > 0) entity.petrifiedUntil = Math.max(entity.petrifiedUntil || 0, now + stunMs);
  }
}

export function updateStatuses(now) {
  if (state.hostConn) return;
  const scene = getActiveScene();
  const entities = [
    ...state.players.values(),
    ...(scene.targets || []),
    ...(scene.boss ? [scene.boss] : [])
  ];

  for (const ent of entities) {
    const s = ent.statuses;
    if (!s) continue;
    if (s.burn && s.burn.until > now && now >= s.burn.nextTick) {
      s.burn.nextTick += s.burn.tickMs;
      dealSpellDamage('burn', 'fire', ent.x, ent.y, now, 1);
    }
    if (s.bomb && now >= s.bomb.until) {
      const bomb = s.bomb;
      s.bomb = null;
      const bonus = Math.max(1, Math.round(bomb.stored));
      dealSpellDamage('bomb', bomb.element, ent.x, ent.y, now, bonus);
    }
  }
}

export function drawStatusOverlays(ctx, now) {
  const scene = getActiveScene();
  const entities = [...(scene.targets || []), ...(scene.boss ? [scene.boss] : [])];

  for (const ent of entities) {
    const s = ent.statuses;
    if (!s) continue;
    const r = (ent.radius || 24) + 6;
    ctx.save();
    if (s.burn?.until > now) {
      ctx.strokeStyle = ELEMENT_COLORS.fire;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if ((s.slowUntil || 0) > now) {
      ctx.strokeStyle = ELEMENT_COLORS.water;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ent.x, ent.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    if ((s.hexUntil || 0) > now) {
      ctx.strokeStyle = ELEMENT_COLORS[s.hexElement] || '#f8fafc';
      ctx.lineWidth = 2;
      ctx.strokeRect(ent.x - r, ent.y - r, r * 2, r * 2);
    }
    if (s.bomb && s.bomb.until > now) {
      ctx.fillStyle = ELEMENT_COLORS[s.bomb.element] || '#f8fafc';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${((s.bomb.until - now) / 1000).toFixed(1)}s`, ent.x, ent.y - r - 6);
    }
    ctx.restore();
  }
}
