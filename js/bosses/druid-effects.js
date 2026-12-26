import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { LINE_HALF_WIDTH, pointToSegmentDist } from './druid-abilities.js';

function damagePlayer(player, amount, now, stunMs = 0) {
  if (!player || player.deadUntil > now) return;
  player.hp = Math.max(0, (player.hp ?? 10) - amount);
  player.hitUntil = Math.max(player.hitUntil || 0, now + 240);
  if (stunMs > 0) {
    player.petrifiedUntil = Math.max(player.petrifiedUntil || 0, now + stunMs);
    player.isCharging = false;
    player.chargeRatio = 0;
  }
  if (player.hp <= 0) {
    player.deadUntil = now + 2000;
    player.isBeaming = false;
  }
}

export function updateDruidActiveEffects(boss, players, bounds, dt, now) {
  const isBossController = (p) => p && p.id === boss.controllerId;

  // Damaging Roots (1 dmg each 0.5s for 1.5s)
  for (let i = boss.roots.length - 1; i >= 0; i--) {
    const r = boss.roots[i];
    if (now >= r.expiresAt) { boss.roots.splice(i, 1); continue; }
    if (now >= r.nextTickAt) {
      r.nextTickAt += 500;
      for (const p of players.values()) {
        if (isBossController(p)) continue;
        if (Math.hypot(p.x - r.x, p.y - r.y) <= r.radius + PLAYER_HIT_RADIUS) damagePlayer(p, 1, now);
      }
    }
  }

  // Narrow Thorn Line (2 dmg + 1.2s stun at 1.0s)
  for (let i = boss.lines.length - 1; i >= 0; i--) {
    const ln = boss.lines[i];
    if (!ln.fired && now - ln.startTime >= ln.delayMs) {
      ln.fired = true;
      for (const p of players.values()) {
        if (isBossController(p)) continue;
        if (pointToSegmentDist(p.x, p.y, ln.x1, ln.y1, ln.x2, ln.y2) <= LINE_HALF_WIDTH + PLAYER_HIT_RADIUS) {
          damagePlayer(p, 2, now, 1200);
        }
      }
    }
    if (now >= ln.expiresAt) boss.lines.splice(i, 1);
  }

  // Healing Seeds (+10 HP after 2.0s)
  for (let i = boss.seeds.length - 1; i >= 0; i--) {
    const s = boss.seeds[i];
    if (now - s.startTime >= s.durationMs) {
      boss.hp = Math.min(boss.maxHp, boss.hp + 10);
      boss.seeds.splice(i, 1);
    }
  }

  // Shockwave Ultimate (1.5s charge -> push + 2s stun)
  if (boss.shockwave && now - boss.shockwave.startTime >= boss.shockwave.chargeMs) {
    const sw = boss.shockwave;
    boss.shockwave = null;
    for (const p of players.values()) {
      if (isBossController(p)) continue;
      const dx = p.x - boss.x;
      const dy = p.y - boss.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= sw.radius + PLAYER_HIT_RADIUS) {
        const nx = dist > 0.1 ? dx / dist : 1;
        const ny = dist > 0.1 ? dy / dist : 0;
        p.knockbackVx = nx * 1450;
        p.knockbackVy = ny * 1450;
        p.pushedUntil = now + 420;
        damagePlayer(p, 1, now, 2000);
      }
    }
  }

  // Stone Wall Prison Ultimate (5s timer -> 50 deadly dmg inside)
  if (boss.prison) {
    const pr = boss.prison;
    for (const p of players.values()) {
      if (p.deadUntil > now || isBossController(p)) continue;
      for (const w of pr.walls) {
        if (w.hp <= 0) continue;
        const dx = p.x - w.x;
        const dy = p.y - w.y;
        const dist = Math.hypot(dx, dy);
        const minDist = w.radius + PLAYER_HIT_RADIUS;
        if (dist < minDist) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;
          p.x = w.x + nx * minDist;
          p.y = w.y + ny * minDist;
        }
      }
    }
    if (now - pr.startTime >= pr.durationMs) {
      for (const p of players.values()) {
        if (!isBossController(p) && Math.hypot(p.x - boss.x, p.y - boss.y) <= pr.radius) damagePlayer(p, 50, now);
      }
      boss.prison = null;
    }
  }

  // Bramble Cage Ultimate (4s lock -> 50 deadly dmg if not broken in 7 hits)
  if (boss.cage) {
    const cg = boss.cage;
    const captive = players.get(cg.targetId);
    if (!captive || captive.deadUntil > now || isBossController(captive)) {
      boss.cage = null;
    } else {
      captive.x = cg.x;
      captive.y = cg.y;
      captive.petrifiedUntil = Math.max(captive.petrifiedUntil || 0, now + 150);
      captive.isBeaming = false;
      captive.isAimingArc = false;
      if (captive.id === state.myId) {
        state.isBeaming = false;
        state.isAimingArc = false;
        state.isAimingWall = false;
        state.isChargingCircle = false;
        state.isShielding = false;
      }
      if (now - cg.startTime >= cg.durationMs) {
        damagePlayer(captive, 50, now);
        boss.cage = null;
      }
    }
  }

  // Bullet Hell Projectiles
  for (let i = boss.bossProjectiles.length - 1; i >= 0; i--) {
    const bp = boss.bossProjectiles[i];
    bp.x += bp.vx * dt;
    bp.y += bp.vy * dt;
    if (bp.x < 0 || bp.x > bounds.width || bp.y < 0 || bp.y > bounds.height) {
      boss.bossProjectiles.splice(i, 1);
      continue;
    }
    const hitP = Array.from(players.values()).find(
      (p) => !isBossController(p) && !(p.deadUntil > now) && Math.hypot(p.x - bp.x, p.y - bp.y) <= PLAYER_HIT_RADIUS + bp.radius
    );
    if (hitP) {
      if (!state.shields.has(hitP.id)) damagePlayer(hitP, 1, now);
      boss.bossProjectiles.splice(i, 1);
    }
  }
}
