import { ELEMENT_ORDER, MOVE_SPEED } from '../config.js';
import { computeDruidUpgrades } from './druid-tree.js';
import {
  trackPlayerVelocities, selectTargetPlayer, spawnDamagingRoots,
  spawnThornLine, triggerPrisonUltimate, triggerCageUltimate,
  processDestructibleHits, updateEvasionMovement
} from './druid-abilities.js';
import { updateDruidActiveEffects } from './druid-effects.js';

const DRUID_MAX_HP = 500;
const THORN_CAST_WINDUP_MS = 300;

export function createDruidBoss(x, y) {
  const now = performance.now();
  return {
    id: 'druid-boss',
    x,
    y,
    homeX: x,
    homeY: y,
    radius: 46,
    color: '#15803d',
    facingAngle: Math.PI,
    hp: DRUID_MAX_HP,
    maxHp: DRUID_MAX_HP,
    hitUntil: 0,
    immuneUntil: 0,
    moveSpeed: MOVE_SPEED,
    playerControllerId: null,
    upgrades: computeDruidUpgrades([]),
    lastRootTime: now - 1000,
    lastLineTime: now - 5000,
    lastSeedTime: now - 6000,
    lastPrisonTime: now - 14000,
    lastShockwaveTime: now - 10000,
    lastCageTime: now - 10000,
    lastBulletHellTick: now,
    burstUntil: 0,
    burstTargetId: null,
    pendingThornCast: null,
    roots: [],
    lines: [],
    seeds: [],
    prison: null,
    shockwave: null,
    cage: null,
    bossProjectiles: [],
    consumedHitIds: new Set()
  };
}

export function resetDruidBoss(boss, x, y, now = performance.now()) {
  boss.x = x;
  boss.y = y;
  boss.homeX = x;
  boss.homeY = y;
  boss.hp = boss.maxHp;
  boss.hitUntil = 0;
  boss.immuneUntil = 0;
  boss.moveSpeed = MOVE_SPEED;
  boss.lastRootTime = now - 1000;
  boss.lastLineTime = now - 5000;
  boss.lastSeedTime = now - 6000;
  boss.lastPrisonTime = now - 14000;
  boss.lastShockwaveTime = now - 10000;
  boss.lastCageTime = now - 10000;
  boss.lastBulletHellTick = now;
  boss.burstUntil = 0;
  boss.burstTargetId = null;
  boss.pendingThornCast = null;
  boss.roots = [];
  boss.lines = [];
  boss.seeds = [];
  boss.prison = null;
  boss.shockwave = null;
  boss.cage = null;
  boss.bossProjectiles = [];
  boss.consumedHitIds.clear();
}

export function applyDruidTreeSelection(boss, selectedIds, now = performance.now()) {
  boss.upgrades = computeDruidUpgrades(selectedIds);
  resetDruidBoss(boss, boss.homeX, boss.homeY, now);
}

export function onDruidProjectileHit(boss, proj, now, amount = 1) {
  if (!boss || boss.hp <= 0) return true;
  const el = proj?.element;

  if (boss.upgrades.elementalBark) {
    if (el === 'water' || el === 'earth') {
      boss.immuneUntil = now + 220;
      return true;
    }
    if (el === 'fire') {
      const dmg = amount * 2;
      boss.hp = Math.max(0, boss.hp - dmg);
      boss.hitUntil = now + 160;
      return { blocked: false, dealt: dmg };
    }
  }

  boss.hp = Math.max(0, boss.hp - amount);
  boss.hitUntil = now + 140;
  return { blocked: false, dealt: amount };
}
function beginThornCastWindup(boss, target, players, singleTargetBurst, now) {
  boss.lastRootTime = now;
  boss.facingAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
  boss.pendingThornCast = {
    startTime: now,
    executeAt: now + THORN_CAST_WINDUP_MS,
    targetSnapshot: { id: target.id, x: target.x, y: target.y, estVx: target.estVx || 0, estVy: target.estVy || 0 },
    targetId: target.id || null,
    singleTargetBurst: Boolean(singleTargetBurst)
  };
}

export function triggerDruidPlayerSkill(boss, skillId, aimX, aimY, players, now = performance.now()) {
  if (!boss || boss.hp <= 0) return false;
  if ((boss.cage && boss.cage.hp > 0) || boss.pendingThornCast) return false;
  const upg = boss.upgrades;
  const cursorTarget = { x: aimX, y: aimY, estVx: 0, estVy: 0 };

  if (skillId === 'thorn') {
    if (now - boss.lastRootTime < upg.rootCooldownMs) return false;
    beginThornCastWindup(boss, cursorTarget, players, false, now);
    return true;
  }
  if (skillId === 'roots') {
    if (now - boss.lastLineTime < upg.lineCooldownMs) return false;
    boss.lastLineTime = now;
    spawnThornLine(boss, cursorTarget, now, players, false);
    return true;
  }
  if (skillId === 'seed') {
    if (!upg.hasSeedSpell || boss.hp >= boss.maxHp || now - boss.lastSeedTime < 12000) return false;
    boss.lastSeedTime = now;
    boss.seeds.push({ id: 'seed:' + now, startTime: now, durationMs: 2000 });
    return true;
  }
  if (skillId === 'shockwave') {
    if (!upg.hasUltShockwave || boss.shockwave || now - boss.lastShockwaveTime < 20000) return false;
    boss.lastShockwaveTime = now;
    boss.shockwave = { startTime: now, chargeMs: 1500, radius: 310 };
    return true;
  }
  if (skillId === 'cage') {
    if (!upg.hasUltCage || boss.cage || now - boss.lastCageTime < 20000) return false;
    let nearest = null;
    let bestDist = 140;
    for (const p of players.values()) {
      if (p.id === boss.playerControllerId || p.deadUntil > now) continue;
      const d = Math.hypot(p.x - aimX, p.y - aimY);
      if (d <= bestDist) { bestDist = d; nearest = p; }
    }
    if (!nearest) return false;
    boss.lastCageTime = now;
    triggerCageUltimate(boss, nearest, now);
    return true;
  }
  if (skillId === 'prison') {
    if (!upg.hasUltPrison || boss.prison || now - boss.lastPrisonTime < 24000) return false;
    boss.lastPrisonTime = now;
    triggerPrisonUltimate(boss, players, now);
    return true;
  }
  return false;
}

export function updateDruidBoss(boss, players, arenaBounds, dt, now) {
  trackPlayerVelocities(players, dt);

  for (const p of players.values()) {
    if (p.id === boss.playerControllerId) continue;
    if (p.deadUntil > 0 && now >= p.deadUntil) {
      p.x = 180;
      p.y = arenaBounds.height / 2;
      p.hp = 100;
      p.deadUntil = 0;
      p.petrifiedUntil = 0;
    }
  }

  if (boss.hp <= 0) return;
  const upg = boss.upgrades;
  const isControlled = Boolean(boss.playerControllerId && players.has(boss.playerControllerId));
  const target = isControlled ? null : selectTargetPlayer(boss, players, now);
  const isChannelingCage = Boolean(boss.cage && boss.cage.hp > 0);

  processDestructibleHits(boss, now);

  // Execute pending Thorn cast after the 0.3s stationary windup completes
  if (boss.pendingThornCast && now >= boss.pendingThornCast.executeAt) {
    const cast = boss.pendingThornCast;
    boss.pendingThornCast = null;
    const liveTarget = (cast.targetId && players.get(cast.targetId)) || cast.targetSnapshot;
    spawnDamagingRoots(boss, liveTarget, now, players, cast.singleTargetBurst);
  }

  const isCastingThorn = Boolean(boss.pendingThornCast);

  if (isChannelingCage) {
    boss.facingAngle = Math.atan2(boss.cage.y - boss.y, boss.cage.x - boss.x);
  } else if (!isControlled && !isCastingThorn) {
    updateEvasionMovement(boss, players, arenaBounds, dt, now);

    const lineRemainingMs = Math.max(0, upg.lineCooldownMs - (now - boss.lastLineTime));
    const rootReady = now - boss.lastRootTime >= upg.rootCooldownMs;
    const lineReady = lineRemainingMs === 0;
    const holdThornForCombo = rootReady && !lineReady && lineRemainingMs <= 1200;

    if (target && lineReady) {
      boss.lastLineTime = now;
      const isBurst = rootReady || Math.random() < 0.55;
      if (isBurst) {
        boss.burstTargetId = target.id;
        boss.burstUntil = now + 2600;
      }
      spawnThornLine(boss, target, now, players, isBurst);
    }

    if (target && rootReady && !holdThornForCombo) {
      const isBurst = now <= (boss.burstUntil || 0);
      const focusTarget = (isBurst && players.get(boss.burstTargetId)) || target;
      beginThornCastWindup(boss, focusTarget, players, isBurst, now);
    }

    if (upg.hasSeedSpell && boss.hp < boss.maxHp && now - boss.lastSeedTime >= 12000) {
      boss.lastSeedTime = now;
      boss.seeds.push({ id: 'seed:' + now, startTime: now, durationMs: 2000 });
    }
    if (upg.hasUltPrison && !boss.prison && target && now - boss.lastPrisonTime >= 24000) {
      boss.lastPrisonTime = now;
      triggerPrisonUltimate(boss, players, now);
    }
    if (upg.hasUltShockwave && !boss.shockwave && target && now - boss.lastShockwaveTime >= 20000) {
      boss.lastShockwaveTime = now;
      boss.shockwave = { startTime: now, chargeMs: 1500, radius: 310 };
    }
    if (upg.hasUltCage && !boss.cage && target && now - boss.lastCageTime >= 20000) {
      boss.lastCageTime = now;
      triggerCageUltimate(boss, target, now);
    }
  }

  if (!isChannelingCage && upg.hasUltBulletHell && boss.hp <= boss.maxHp * 0.3 && now - boss.lastBulletHellTick >= 1000) {
    boss.lastBulletHellTick = now;
    const baseAngle = Math.random() * Math.PI * 2;
    for (let i = 0; i !== 6; i++) {
      const a = baseAngle + (Math.PI * 2 * i) / 6;
      const el = ELEMENT_ORDER[Math.floor(Math.random() * ELEMENT_ORDER.length)];
      boss.bossProjectiles.push({
        id: 'dproj:' + now + ':' + i,
        element: el,
        x: boss.x + Math.cos(a) * (boss.radius + 8),
        y: boss.y + Math.sin(a) * (boss.radius + 8),
        vx: Math.cos(a) * 320,
        vy: Math.sin(a) * 320,
        radius: 8
      });
    }
  }

  updateDruidActiveEffects(boss, players, arenaBounds, dt, now);
}
