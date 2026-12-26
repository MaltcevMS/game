import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { computeDruidUpgrades } from './druid-tree.js';

export function serializeDruidBoss(boss, now = performance.now()) {
  return {
    controllerId: boss.playerControllerId || boss.controllerId || null,
    x: boss.x,
    y: boss.y,
    facingAngle: boss.facingAngle,
    hp: boss.hp,
    immuneFor: Math.max(0, (boss.immuneUntil || 0) - now),
    castingThornFor: boss.pendingThornCast ? Math.max(0, boss.pendingThornCast.executeAt - now) : 0,
    rootCdRem: Math.max(0, boss.upgrades.rootCooldownMs - (now - boss.lastRootTime)),
    lineCdRem: Math.max(0, boss.upgrades.lineCooldownMs - (now - boss.lastLineTime)),
    seedCdRem: Math.max(0, 12000 - (now - boss.lastSeedTime)),
    shockCdRem: Math.max(0, 20000 - (now - boss.lastShockwaveTime)),
    cageCdRem: Math.max(0, 20000 - (now - boss.lastCageTime)),
    prisonCdRem: Math.max(0, 24000 - (now - boss.lastPrisonTime)),
    bulletCdRem: Math.max(0, 12000 - (now - boss.lastBulletHellTick)),
    selectedIds: boss.upgrades.selectedIds,
    roots: boss.roots.map((r) => ({
      id: r.id, x: r.x, y: r.y, radius: r.radius,
      elapsed: now - r.startTime, delayMs: r.delayMs, remMs: r.expiresAt - now
    })),
    lines: boss.lines.map((l) => ({
      id: l.id, x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2,
      elapsed: now - l.startTime, delayMs: l.delayMs, fired: l.fired, remMs: l.expiresAt - now
    })),
    seeds: boss.seeds.map((s) => ({ id: s.id, elapsed: now - s.startTime, durationMs: s.durationMs })),
    prison: boss.prison ? {
      elapsed: now - boss.prison.startTime,
      durationMs: boss.prison.durationMs,
      radius: boss.prison.radius,
      walls: boss.prison.walls.map((w) => ({ ...w }))
    } : null,
    shockwave: boss.shockwave ? {
      elapsed: now - boss.shockwave.startTime,
      chargeMs: boss.shockwave.chargeMs,
      radius: boss.shockwave.radius
    } : null,
    cage: boss.cage && boss.cage.hp > 0 ? { ...boss.cage, elapsed: now - boss.cage.startTime } : null,
    bossProjectiles: boss.bossProjectiles.map((p) => ({ ...p }))
  };
}
export function syncDruidBoss(boss, data, now = performance.now()) {
  if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
  boss.controllerId = typeof data.controllerId === 'string' ? data.controllerId : null;
  if (boss.controllerId !== state.myId) {
    boss.x = data.x;
    boss.y = data.y;
    if (Number.isFinite(data.facingAngle)) boss.facingAngle = data.facingAngle;
  }
  if (Number.isFinite(data.hp)) boss.hp = data.hp;
  boss.immuneUntil = data.immuneFor > 0 ? now + data.immuneFor : 0;
  boss.pendingThornCast = data.castingThornFor > 0
    ? { startTime: now - (300 - data.castingThornFor), executeAt: now + data.castingThornFor }
    : null;
  if (Array.isArray(data.selectedIds)) boss.upgrades = computeDruidUpgrades(data.selectedIds);

  if (Number.isFinite(data.rootCdRem)) boss.lastRootTime = now - (boss.upgrades.rootCooldownMs - data.rootCdRem);
  if (Number.isFinite(data.lineCdRem)) boss.lastLineTime = now - (boss.upgrades.lineCooldownMs - data.lineCdRem);
  if (Number.isFinite(data.seedCdRem)) boss.lastSeedTime = now - (12000 - data.seedCdRem);
  if (Number.isFinite(data.shockCdRem)) boss.lastShockwaveTime = now - (20000 - data.shockCdRem);
  if (Number.isFinite(data.cageCdRem)) boss.lastCageTime = now - (20000 - data.cageCdRem);
  if (Number.isFinite(data.prisonCdRem)) boss.lastPrisonTime = now - (24000 - data.prisonCdRem);
  if (Number.isFinite(data.bulletCdRem)) boss.lastBulletHellTick = now - (12000 - data.bulletCdRem);

  if (Array.isArray(data.roots)) {
    boss.roots = data.roots.map((r) => ({ ...r, startTime: now - (r.elapsed || 0), expiresAt: now + (r.remMs || 0) }));
  }
  if (Array.isArray(data.lines)) {
    boss.lines = data.lines.map((l) => ({ ...l, startTime: now - (l.elapsed || 0), expiresAt: now + (l.remMs || 0) }));
  }
  if (Array.isArray(data.seeds)) {
    boss.seeds = data.seeds.map((s) => ({ ...s, startTime: now - (s.elapsed || 0) }));
  }
  boss.prison = data.prison ? { ...data.prison, startTime: now - (data.prison.elapsed || 0) } : null;
  boss.shockwave = data.shockwave ? { ...data.shockwave, startTime: now - (data.shockwave.elapsed || 0) } : null;
  boss.cage = data.cage && data.cage.hp > 0 ? { ...data.cage, startTime: now - (data.cage.elapsed || 0) } : null;
  if (Array.isArray(data.bossProjectiles)) boss.bossProjectiles = data.bossProjectiles.map((p) => ({ ...p }));

  stepDruidClientVisuals(boss, 0, now);
}

export function stepDruidClientVisuals(boss, dt, now) {
  if (dt > 0) {
    for (const bp of boss.bossProjectiles) {
      bp.x += (bp.vx || 0) * dt;
      bp.y += (bp.vy || 0) * dt;
    }
  }

  const local = state.players.get(state.myId);
  if (!local || boss.controllerId === state.myId) return;

  if (boss.prison) {
    for (const w of boss.prison.walls || []) {
      if (!(w.hp > 0)) continue;
      const dx = local.x - w.x;
      const dy = local.y - w.y;
      const dist = Math.hypot(dx, dy);
      const minDist = w.radius + PLAYER_HIT_RADIUS;
      if (dist < minDist) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const ny = dist > 0.01 ? dy / dist : 0;
        local.x = w.x + nx * minDist;
        local.y = w.y + ny * minDist;
      }
    }
  }

  if (boss.cage && boss.cage.targetId === state.myId && boss.cage.hp > 0) {
    local._cagedByDruid = true;
    local.x = boss.cage.x;
    local.y = boss.cage.y;
    local.petrifiedUntil = Math.max(local.petrifiedUntil || 0, now + 200);
    state.isBeaming = false;
    state.isAimingArc = false;
    state.isAimingWall = false;
    state.isChargingCircle = false;
    state.isShielding = false;
  } else if (local._cagedByDruid) {
    local._cagedByDruid = false;
    local.petrifiedUntil = 0;
  }
}
