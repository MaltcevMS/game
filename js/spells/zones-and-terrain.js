import { ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { spawnAoe } from './elemental-aoe.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';

export function spawnWall(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastWallAt ?? -Infinity) < 1200) return false;

  player.lastWallAt = now;
  const angle = Math.atan2(targetY - player.y, targetX - player.x);
  player.angle = angle;
  const cx = player.x + Math.cos(angle) * Math.min(220, Math.max(70, Math.hypot(targetX - player.x, targetY - player.y)));
  const cy = player.y + Math.sin(angle) * Math.min(220, Math.max(70, Math.hypot(targetX - player.x, targetY - player.y)));
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);

  for (const offset of [-34, 0, 34]) {
    const id = `wall:${player.id}:${++state.bossHitCount}`;
    state.walls.set(id, {
      id,
      ownerId: player.id,
      element,
      x: cx + perpX * offset,
      y: cy + perpY * offset,
      radius: 18,
      hp: 3,
      startTime: now,
      duration: 5000
    });
  }
  return true;
}

export function spawnGround(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastGroundAt ?? -Infinity) < 1100) return false;

  player.lastGroundAt = now;
  const angle = Math.atan2(targetY - player.y, targetX - player.x);
  player.angle = angle;
  const id = `ground:${player.id}:${++state.bossHitCount}`;

  state.grounds.set(id, {
    id,
    ownerId: player.id,
    element,
    x1: player.x + Math.cos(angle) * 36,
    y1: player.y + Math.sin(angle) * 36,
    x2: player.x + Math.cos(angle) * 240,
    y2: player.y + Math.sin(angle) * 240,
    width: 34,
    startTime: now,
    duration: 4000,
    nextTickAt: now + 300
  });
  return true;
}

export function spawnRune(player, element, targetX, targetY, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  if (now - (player.lastRuneAt ?? -Infinity) < 1100) return false;

  player.lastRuneAt = now;
  const scene = getActiveScene();
  const rx = Math.max(20, Math.min(scene.width - 20, targetX));
  const ry = Math.max(20, Math.min(scene.height - 20, targetY));
  const id = `rune:${player.id}:${++state.bossHitCount}`;

  state.runes.set(id, {
    id,
    ownerId: player.id,
    element,
    x: rx,
    y: ry,
    radius: 30,
    armAt: now + 1000,
    expiresAt: now + 15000
  });
  return true;
}

export function updateZonesAndTerrain(now) {
  const scene = getActiveScene();

  // 1. Walls block projectiles & push players out
  for (const [id, wall] of state.walls) {
    if (now - wall.startTime >= wall.duration || wall.hp <= 0) {
      state.walls.delete(id);
      continue;
    }
    for (const [projId, proj] of state.projectiles) {
      if (Math.hypot(proj.x - wall.x, proj.y - wall.y) <= wall.radius + proj.radius) {
        state.projectiles.delete(projId);
        wall.hp -= 1;
      }
    }
    for (const p of state.players.values()) {
      const dx = p.x - wall.x;
      const dy = p.y - wall.y;
      const dist = Math.hypot(dx, dy);
      const minD = PLAYER_HIT_RADIUS + wall.radius;
      if (dist < minD) {
        p.x = wall.x + (dx / (dist || 1)) * minD;
        p.y = wall.y + (dy / (dist || 1)) * minD;
      }
    }
  }

  // 2. Ground hazard strips
  for (const [id, g] of state.grounds) {
    if (now - g.startTime >= g.duration) {
      state.grounds.delete(id);
      continue;
    }
    if (!state.hostConn && now >= g.nextTickAt) {
      g.nextTickAt = now + 750;
      const dx = g.x2 - g.x1;
      const dy = g.y2 - g.y1;
      const lenSq = dx * dx + dy * dy || 1;
      const isOnStrip = (ex, ey, er) => {
        const t = Math.max(0, Math.min(1, ((ex - g.x1) * dx + (ey - g.y1) * dy) / lenSq));
        return Math.hypot(ex - (g.x1 + t * dx), ey - (g.y1 + t * dy)) <= g.width / 2 + er;
      };
      for (const target of scene.targets || []) {
        if (isOnStrip(target.x, target.y, target.radius)) {
          dealSpellDamage(id, g.element, target.x, target.y, now, 1);
          applyElementStatus(target, g.element, now, { burnMs: 1600, slowMs: 1200, stunMs: 250 });
        }
      }
      if (scene.boss && isOnStrip(scene.boss.x, scene.boss.y, scene.boss.radius)) {
        dealSpellDamage(id, g.element, scene.boss.x, scene.boss.y, now, 1);
      }
    }
  }

  // 3. Armed Runes detonate on contact
  for (const [id, rune] of state.runes) {
    if (now >= rune.expiresAt) {
      state.runes.delete(id);
      continue;
    }
    if (now < rune.armAt || state.hostConn) continue;
    const triggeredByTarget = (scene.targets || []).some((t) => Math.hypot(t.x - rune.x, t.y - rune.y) <= rune.radius + t.radius);
    const triggeredByBoss = scene.boss && Math.hypot(scene.boss.x - rune.x, scene.boss.y - rune.y) <= rune.radius + scene.boss.radius;
    const triggeredByPlayer = Array.from(state.players.values()).some(
      (p) => p.id !== rune.ownerId && Math.hypot(p.x - rune.x, p.y - rune.y) <= rune.radius + PLAYER_HIT_RADIUS
    );
    if (triggeredByTarget || triggeredByBoss || triggeredByPlayer) {
      state.runes.delete(id);
      const owner = state.players.get(rune.ownerId) || { id: rune.ownerId, petrifiedUntil: 0 };
      const prevAoeAt = owner.lastAoeAt;
      owner.lastAoeAt = -Infinity;
      spawnAoe(owner, rune.element, rune.x, rune.y, now, 78, 450, false);
      owner.lastAoeAt = prevAoeAt;
    }
  }
}

export function drawZonesAndTerrain(ctx, now) {
  for (const g of state.grounds.values()) {
    const alpha = Math.min(1, (g.duration - (now - g.startTime)) / 600);
    ctx.save();
    ctx.globalAlpha = 0.28 * alpha;
    ctx.strokeStyle = ELEMENT_COLORS[g.element] || '#f8fafc';
    ctx.lineWidth = g.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g.x1, g.y1);
    ctx.lineTo(g.x2, g.y2);
    ctx.stroke();
    ctx.restore();
  }

  for (const rune of state.runes.values()) {
    const armed = now >= rune.armAt;
    ctx.save();
    ctx.globalAlpha = armed ? 0.25 : 0.75;
    ctx.strokeStyle = ELEMENT_COLORS[rune.element] || '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rune.x, rune.y, rune.radius * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const wall of state.walls.values()) {
    ctx.save();
    ctx.fillStyle = ELEMENT_COLORS[wall.element] || '#94a3b8';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wall.x, wall.y, wall.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
