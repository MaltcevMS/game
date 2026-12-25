import {
  ELEMENT_COLORS, PLAYER_SIZE, PLAYER_HIT_RADIUS,
  PROJECTILE_RADIUS, BEAM_RADIUS, ARC_SPEED
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { computeBeams } from './elemental-beam.js';
import { dealSpellDamage, applyElementStatus } from './status-effects.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';
import { destroyIceWallAt } from './zones-and-terrain.js';

const CHARGE_MIN_RADIUS = PLAYER_SIZE * 0.75;
const CHARGE_MAX_RADIUS = 118;
const CHARGE_GROW_SEC = 2.0;
const BASE_CHARGE_RATE = 50; // 50%/s -> 100% in 2s
const WAVE_MIN_RADIUS = 95;
const WAVE_FULL_RADIUS = 270;
const WAVE_EXTRA_EL_RADIUS = 55;

let nextWaveId = 1;

function pointToSegmentDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function getChargeSpeedMultiplier(player) {
  const charge = player?.activeCharge;
  if (!charge) return 1;
  const count = Math.max(1, Object.values(charge.charges).filter((pct) => pct > 0).length);
  return 0.7 ** count;
}

export function startElementalCharge(player, element, now = performance.now()) {
  if (!player || isPetrified(player, now) || player.deadUntil > now) return false;
  if (!Object.hasOwn(ELEMENT_COLORS, element)) return false;

  player.activeCharge = {
    ownerId: player.id,
    primaryElement: element,
    startTime: now,
    elapsed: 0,
    radius: CHARGE_MIN_RADIUS,
    speedMult: 1,
    charges: { [element]: 0 }
  };
  return true;
}

function absorbNearbySpells(player, charge, deltaSeconds, now) {
  const primary = charge.primaryElement;
  const r = charge.radius;

  for (const [id, arc] of state.arcProjectiles) {
    if (Math.hypot(arc.x - player.x, arc.y - player.y) <= r + PROJECTILE_RADIUS) {
      if (arc.element === primary) {
        charge.speedMult = Math.min(3.5, charge.speedMult + 0.45);
        charge.charges[primary] = Math.min(100, (charge.charges[primary] || 0) + 10);
      } else {
        charge.charges[arc.element] = Math.min(100, (charge.charges[arc.element] || 0) + 20);
      }
      state.arcProjectiles.delete(id);
    }
  }

  for (const aoe of state.aoes.values()) {
    if (Math.hypot(aoe.x - player.x, aoe.y - player.y) <= r + aoe.radius) {
      if (aoe.element === primary) {
        charge.speedMult = Math.min(3.5, charge.speedMult + 0.6 * deltaSeconds);
      } else {
        charge.charges[aoe.element] = Math.min(100, (charge.charges[aoe.element] || 0) + 20 * deltaSeconds);
      }
    }
  }

  for (const wall of state.walls.values()) {
    if (Math.hypot(wall.x - player.x, wall.y - player.y) <= r + wall.radius + 8) {
      if (wall.element === primary) {
        charge.speedMult = Math.min(3.5, charge.speedMult + 0.6 * deltaSeconds);
      } else {
        charge.charges[wall.element] = Math.min(100, (charge.charges[wall.element] || 0) + 20 * deltaSeconds);
      }
    }
  }

  const { segments } = computeBeams(now);
  const beamHitsByEl = new Set();
  for (const seg of segments) {
    if (seg.ownerId === player.id) continue;
    const dist = pointToSegmentDist(player.x, player.y, seg.startX, seg.startY, seg.endX, seg.endY);
    if (dist <= r + BEAM_RADIUS + 4) {
      for (const el of seg.elements) beamHitsByEl.add(el);
    }
  }
  for (const el of beamHitsByEl) {
    if (el === primary) {
      charge.speedMult = Math.min(3.5, charge.speedMult + 0.8 * deltaSeconds);
    } else {
      charge.charges[el] = Math.min(100, (charge.charges[el] || 0) + 20 * deltaSeconds);
    }
  }
}

export function releaseElementalCharge(player, now = performance.now()) {
  const charge = player?.activeCharge;
  if (!charge) return false;
  player.activeCharge = null;
  if (player.id === state.myId) state.isChargingCircle = false;

  if (isPetrified(player, now) || player.deadUntil > now) return false;

  const primary = charge.primaryElement;
  const primaryPct = Math.max(0, Math.min(100, charge.charges[primary] || 0));
  const entries = Object.entries(charge.charges)
    .filter(([el, pct]) => el === primary || pct > 0)
    .sort((a, b) => (a[0] === primary ? -1 : b[0] === primary ? 1 : b[1] - a[1]));

  const primaryRatio = primaryPct / 100;
  let extraChargeSum = 0;
  for (const [el, pct] of entries) {
    if (el !== primary) extraChargeSum += Math.max(0, Math.min(100, pct)) / 100;
  }

  // 0% primary = 0.5x ARC_SPEED; 100% primary = 1.0x ARC_SPEED; each extra element adds +0.5x * (pct/100)
  const waveSpeed = ARC_SPEED * (0.5 + 0.5 * primaryRatio + 0.5 * extraChargeSum);
  const startRadius = PLAYER_SIZE * 0.6;
  const maxRadius = WAVE_MIN_RADIUS
    + (WAVE_FULL_RADIUS - WAVE_MIN_RADIUS) * primaryRatio
    + WAVE_EXTRA_EL_RADIUS * extraChargeSum;
  const duration = Math.max(220, ((maxRadius - startRadius) / Math.max(60, waveSpeed)) * 1000);

  const hasFullElement = entries.some(([, pct]) => pct >= 98);
  const damage = hasFullElement ? (entries.length > 1 ? 3 : 2) : (primaryRatio < 0.2 ? 0.5 : 1);

  entries.forEach(([element, pct], idx) => {
    const id = `cwave:${player.id}:${nextWaveId++}`;
    state.chargeWaves.set(id, {
      id,
      ownerId: player.id,
      element,
      pct,
      x: player.x,
      y: player.y,
      startTime: now + idx * 85,
      duration,
      startRadius,
      maxRadius,
      damage,
      hitIds: new Set()
    });
  });

  return true;
}

function applyChargeWaveHits(wave, currentRadius, now) {
  if (state.hostConn) return;
  const scene = getActiveScene();

  if (wave.element === 'fire') destroyIceWallAt(wave.x, wave.y, currentRadius);
  if (state.activeSceneId === 'pvp-arena') {
    hitPvpPropAt(wave.x, wave.y, currentRadius, wave.element, now);
  }

  for (const target of scene.targets || []) {
    if (wave.hitIds.has(target)) continue;
    if (Math.hypot(target.x - wave.x, target.y - wave.y) <= currentRadius + target.radius) {
      wave.hitIds.add(target);
      dealSpellDamage(wave.id, wave.element, target.x, target.y, now, wave.damage);
      if (wave.element === 'fire') applyElementStatus(target, 'fire', now, { burnMs: 2500 });
      if (wave.element === 'water') applyElementStatus(target, 'water', now, { slowMs: 2000 });
      if (wave.element === 'earth') applyElementStatus(target, 'earth', now, { stunMs: 650 });
    }
  }

  const boss = scene.boss;
  if (boss && !wave.hitIds.has('boss') && Math.hypot(boss.x - wave.x, boss.y - wave.y) <= currentRadius + boss.radius) {
    wave.hitIds.add('boss');
    dealSpellDamage(wave.id, wave.element, boss.x, boss.y, now, wave.damage);
  }

  for (const other of state.players.values()) {
    if (other.id === wave.ownerId || other.deadUntil > now || wave.hitIds.has(other.id)) continue;
    if (Math.hypot(other.x - wave.x, other.y - wave.y) <= currentRadius + PLAYER_HIT_RADIUS) {
      wave.hitIds.add(other.id);
      if (state.activeSceneId === 'pvp-arena') {
        damagePvpPlayer(other, wave.ownerId, wave.element, other.x, other.y, now, wave.damage);
      }
      if (wave.element === 'fire') applyElementStatus(other, 'fire', now, { burnMs: 2500 });
      if (wave.element === 'water') applyElementStatus(other, 'water', now, { slowMs: 2000 });
      if (wave.element === 'earth') applyElementStatus(other, 'earth', now, { stunMs: 650 });
    }
  }
}

export function updateElementalCharge(deltaSeconds, now) {
  for (const player of state.players.values()) {
    const charge = player.activeCharge;
    if (!charge) continue;
    if (isPetrified(player, now) || player.deadUntil > now) {
      player.activeCharge = null;
      if (player.id === state.myId) state.isChargingCircle = false;
      continue;
    }

    charge.elapsed += deltaSeconds;
    const growT = Math.min(1, charge.elapsed / CHARGE_GROW_SEC);
    charge.radius = CHARGE_MIN_RADIUS + (CHARGE_MAX_RADIUS - CHARGE_MIN_RADIUS) * growT;

    const primary = charge.primaryElement;
    charge.charges[primary] = Math.min(
      100,
      (charge.charges[primary] || 0) + BASE_CHARGE_RATE * charge.speedMult * deltaSeconds
    );

    if (!state.hostConn) {
      absorbNearbySpells(player, charge, deltaSeconds, now);
    }
  }

  for (const [id, wave] of state.chargeWaves) {
    if (now < wave.startTime) continue;
    const progress = (now - wave.startTime) / wave.duration;
    if (progress >= 1) {
      state.chargeWaves.delete(id);
      continue;
    }
    const currentRadius = wave.startRadius + (wave.maxRadius - wave.startRadius) * progress;
    applyChargeWaveHits(wave, currentRadius, now);
  }
}

export function drawElementalCharge(ctx, now) {
  for (const player of state.players.values()) {
    const charge = player.activeCharge;
    if (!charge) continue;

    const pulse = 1 + Math.sin(now / 85) * 0.035;
    const r = charge.radius * pulse;
    const primaryColor = ELEMENT_COLORS[charge.primaryElement] || '#ef4444';

    const entries = Object.entries(charge.charges)
      .filter(([el, pct]) => el === charge.primaryElement || pct > 0)
      .sort((a, b) => (a[0] === charge.primaryElement ? -1 : b[0] === charge.primaryElement ? 1 : b[1] - a[1]));

    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = primaryColor;
    ctx.beginPath();
    ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
    ctx.stroke();

    const count = Math.max(1, entries.length);
    const slotAngle = (Math.PI * 2) / count;
    let cursorAngle = -Math.PI / 2;

    for (const [el, pct] of entries) {
      const color = ELEMENT_COLORS[el] || '#f8fafc';
      const wedgeAngle = slotAngle * Math.max(0.02, Math.min(1, pct / 100));

      ctx.globalAlpha = el === charge.primaryElement ? 0.26 : 0.44;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.arc(player.x, player.y, r, cursorAngle, cursorAngle + wedgeAngle);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(player.x, player.y, r, cursorAngle, cursorAngle + wedgeAngle);
      ctx.stroke();

      const midAngle = cursorAngle + wedgeAngle / 2;
      const labelDist = el === charge.primaryElement && count > 1 ? r * 0.48 : r * 0.64;
      const lx = player.x + Math.cos(midAngle) * labelDist;
      const ly = player.y + Math.sin(midAngle) * labelDist;

      ctx.globalAlpha = 1;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.strokeText(`${Math.round(pct)}%`, lx, ly);
      ctx.fillStyle = color;
      ctx.fillText(`${Math.round(pct)}%`, lx, ly);

      cursorAngle += wedgeAngle;
    }

    ctx.restore();
  }

  for (const wave of state.chargeWaves.values()) {
    if (now < wave.startTime) continue;
    const progress = Math.max(0, Math.min(1, (now - wave.startTime) / wave.duration));
    const r = wave.startRadius + (wave.maxRadius - wave.startRadius) * progress;
    const fade = 1 - progress;
    const color = ELEMENT_COLORS[wave.element] || '#f8fafc';

    ctx.save();
    ctx.globalAlpha = 0.22 * fade;
    ctx.strokeStyle = color;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.92 * fade;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

