import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import {
  angleDiff, getBossEyePosition, getBossLaserLength,
  getClippedBeamLength, applyLaserHits, findClosestPlayer,
  drawLaserBeam, drawBossBody
} from './base-boss.js';

export const SWEEP_LASER_LENGTH = 400;

export function createGorgonaBoss(x, y, arenaDiagonal, useFixedSweepStart = true) {
  const now = performance.now();
  return {
    x,
    y,
    radius: 45,
    color: '#e63946',
    facingAngle: Math.PI,
    petrifyCooldown: 10000,
    lastPetrifyTime: now - 10000,
    petrifyCastDuration: 1000,
    petrifyFlashDuration: 350,
    coneRange: 300,
    coneHalfAngle: Math.PI / 6,
    stunDuration: 3000,
    sweepStartAngle: -Math.PI / 2,
    useFixedSweepStart,
    sweepChargeDuration: 250,
    sweepLength: SWEEP_LASER_LENGTH,
    sweepDuration: 4000,
    sweepAngularSpeed: (Math.PI * 2) / 4,
    sweepBeamWidth: 16,
    snipeTrackDuration: 2000,
    snipeFireDuration: 450,
    snipeBeamWidth: 22,
    snipeMaxLength: arenaDiagonal,
    betweenAttacksDelay: 600,
    nextDecisionTime: now,
    activeAttack: null
  };
}

export function resetGorgonaBoss(boss, x, y, arenaDiagonal, now = performance.now()) {
  boss.x = x;
  boss.y = y;
  boss.snipeMaxLength = arenaDiagonal;
  boss.activeAttack = null;
  boss.lastPetrifyTime = now;
  boss.nextDecisionTime = now + boss.betweenAttacksDelay;
}

function isPlayerInCone(boss, player, coneAngle) {
  const dx = player.x - boss.x;
  const dy = player.y - boss.y;
  const distance = Math.hypot(dx, dy);
  if (distance > boss.coneRange + PLAYER_HIT_RADIUS) return false;
  const angleToPlayer = Math.atan2(dy, dx);
  const angularPadding = distance > 0 ? Math.asin(Math.min(1, PLAYER_HIT_RADIUS / distance)) : Math.PI;
  return boss.coneHalfAngle + angularPadding >= Math.abs(angleDiff(angleToPlayer, coneAngle));
}

function startAttack(boss, players, now) {
  const target = findClosestPlayer(players, boss.x, boss.y);
  if (!target) return;

  if (now - boss.lastPetrifyTime >= boss.petrifyCooldown) {
    const angle = Math.atan2(target.y - boss.y, target.x - boss.x);
    boss.lastPetrifyTime = now;
    boss.facingAngle = angle;
    boss.activeAttack = { type: 'petrify', startTime: now, angle, applied: false };
    return;
  }

  const inSweep = Array.from(players.values()).some(
    (p) => Math.hypot(p.x - boss.x, p.y - boss.y) <= boss.sweepLength + PLAYER_HIT_RADIUS
  );
  if (inSweep) {
    const startAngle = boss.useFixedSweepStart ? boss.sweepStartAngle : boss.facingAngle;
    boss.facingAngle = startAngle;
    boss.activeAttack = { type: 'sweepLaser', startTime: now, startAngle };
    return;
  }

  boss.activeAttack = {
    type: 'snipeLaser',
    startTime: now,
    targetId: target.id,
    lockedAngle: Math.atan2(target.y - boss.y, target.x - boss.x),
    lockedPoint: { x: target.x, y: target.y },
    fired: false
  };
}

export function updateGorgonaBoss(boss, players, obstacles, now, onLocalPetrified) {
  if (!boss.activeAttack) {
    const target = findClosestPlayer(players, boss.x, boss.y);
    if (target) boss.facingAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
    if (now >= boss.nextDecisionTime) startAttack(boss, players, now);
    return;
  }

  const attack = boss.activeAttack;
  const elapsed = now - attack.startTime;

  if (attack.type === 'petrify') {
    boss.facingAngle = attack.angle;
    if (!attack.applied && elapsed >= boss.petrifyCastDuration) {
      for (const player of players.values()) {
        if (isPlayerInCone(boss, player, attack.angle)) {
          player.petrifiedUntil = Math.max(player.petrifiedUntil, now + boss.stunDuration);
          player.isCharging = false;
          player.chargeRatio = 0;
          if (player.id === state.myId && onLocalPetrified) onLocalPetrified();
        }
      }
      attack.applied = true;
    }
    if (elapsed >= boss.petrifyCastDuration + boss.petrifyFlashDuration) {
      boss.activeAttack = null;
      boss.nextDecisionTime = now + boss.betweenAttacksDelay;
    }
    return;
  }

  if (attack.type === 'sweepLaser') {
    if (boss.sweepChargeDuration > elapsed) {
      boss.facingAngle = attack.startAngle;
      return;
    }
    const activeElapsed = elapsed - boss.sweepChargeDuration;
    boss.facingAngle = attack.startAngle + (activeElapsed / 1000) * boss.sweepAngularSpeed;
    const eye = getBossEyePosition(boss);
    applyLaserHits(players, eye.x, eye.y, boss.facingAngle, getBossLaserLength(boss, boss.sweepLength), boss.sweepBeamWidth, now);
    if (activeElapsed >= boss.sweepDuration) {
      boss.activeAttack = null;
      boss.nextDecisionTime = now + boss.betweenAttacksDelay;
    }
    return;
  }

  const trackEnd = boss.snipeTrackDuration;
  const fireEnd = trackEnd + boss.snipeFireDuration;
  if (elapsed < trackEnd) {
    const target = players.get(attack.targetId) || findClosestPlayer(players, boss.x, boss.y);
    if (target) {
      attack.lockedPoint = { x: target.x, y: target.y };
      attack.lockedAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
      boss.facingAngle = attack.lockedAngle;
    }
  } else {
    if (!attack.fired) {
      attack.fired = true;
      attack.lockedAngle = Math.atan2(attack.lockedPoint.y - boss.y, attack.lockedPoint.x - boss.x);
    }
    boss.facingAngle = attack.lockedAngle;
    const eye = getBossEyePosition(boss);
    const beamLen = getClippedBeamLength(eye.x, eye.y, attack.lockedAngle, getBossLaserLength(boss, boss.snipeMaxLength), obstacles);
    applyLaserHits(players, eye.x, eye.y, attack.lockedAngle, beamLen, boss.snipeBeamWidth, now);
  }
  if (elapsed >= fireEnd) {
    boss.activeAttack = null;
    boss.nextDecisionTime = now + boss.betweenAttacksDelay;
  }
}
export function drawGorgonaBoss(ctx, boss, obstacles, now) {
  ctx.save();
  ctx.beginPath();
  ctx.setLineDash([6, 6]);
  ctx.arc(boss.x, boss.y, boss.sweepLength, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const attack = boss.activeAttack;
  if (attack) {
    const elapsed = now - attack.startTime;
    if (attack.type === 'petrify') {
      const startAngle = attack.angle - boss.coneHalfAngle;
      const endAngle = attack.angle + boss.coneHalfAngle;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.arc(boss.x, boss.y, boss.coneRange, startAngle, endAngle);
      ctx.closePath();
      if (!attack.applied) {
        const progress = Math.min(elapsed / boss.petrifyCastDuration, 1);
        ctx.fillStyle = `rgba(180, 190, 175, ${0.12 + progress * 0.25})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(210, 220, 200, 0.8)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(boss.x, boss.y);
        ctx.arc(boss.x, boss.y, boss.coneRange * progress, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = 'rgba(195, 205, 185, 0.25)';
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(220, 225, 215, 0.65)';
        ctx.fill();
      }
      ctx.restore();
    } else {
      const eye = getBossEyePosition(boss);
      if (attack.type === 'sweepLaser') {
        const endX = boss.x + Math.cos(boss.facingAngle) * boss.sweepLength;
        const endY = boss.y + Math.sin(boss.facingAngle) * boss.sweepLength;
        if (elapsed < boss.sweepChargeDuration) {
          const progress = elapsed / boss.sweepChargeDuration;
          ctx.save();
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(eye.x, eye.y);
          ctx.lineTo(endX, endY);
          ctx.strokeStyle = `rgba(255, 80, 60, ${0.4 + progress * 0.55})`;
          ctx.lineWidth = 2 + progress * 4;
          ctx.stroke();
          ctx.restore();
        } else {
          drawLaserBeam(ctx, eye.x, eye.y, boss.facingAngle, getBossLaserLength(boss, boss.sweepLength), '#ff4d4d', boss.sweepBeamWidth, 'rgba(255, 80, 60, 0.35)');
        }
      } else if (attack.type === 'snipeLaser') {
        if (elapsed < boss.snipeTrackDuration) {
          const distToPlayer = Math.hypot(attack.lockedPoint.x - eye.x, attack.lockedPoint.y - eye.y);
          const guideLen = getClippedBeamLength(eye.x, eye.y, attack.lockedAngle, distToPlayer, obstacles);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(eye.x, eye.y);
          ctx.lineTo(eye.x + Math.cos(attack.lockedAngle) * guideLen, eye.y + Math.sin(attack.lockedAngle) * guideLen);
          ctx.strokeStyle = 'rgba(255, 183, 3, 0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        } else {
          const beamLen = getClippedBeamLength(eye.x, eye.y, attack.lockedAngle, getBossLaserLength(boss, boss.snipeMaxLength), obstacles);
          drawLaserBeam(ctx, eye.x, eye.y, attack.lockedAngle, beamLen, '#ff6b00', boss.snipeBeamWidth, 'rgba(255, 140, 0, 0.4)');
        }
      }
    }
  }

  const pupilColor = attack?.type === 'petrify' ? '#d9ed92'
    : attack?.type === 'sweepLaser' ? '#ff2a2a'
    : attack?.type === 'snipeLaser' ? '#ff8800'
    : '#1b1b20';
  const cooldownRatio = Math.min((now - boss.lastPetrifyTime) / boss.petrifyCooldown, 1);
  drawBossBody(ctx, boss, pupilColor, cooldownRatio);
}

export function serializeGorgonaBoss(boss, now = performance.now()) {
  const activeAttack = boss.activeAttack && {
    type: boss.activeAttack.type,
    elapsed: Math.max(0, now - boss.activeAttack.startTime)
  };
  if (activeAttack?.type === 'petrify') {
    activeAttack.angle = boss.activeAttack.angle;
    activeAttack.applied = boss.activeAttack.applied;
  } else if (activeAttack?.type === 'snipeLaser') {
    activeAttack.targetId = boss.activeAttack.targetId;
    activeAttack.lockedAngle = boss.activeAttack.lockedAngle;
    activeAttack.lockedPoint = boss.activeAttack.lockedPoint;
    activeAttack.fired = boss.activeAttack.fired;
  } else if (activeAttack?.type === 'sweepLaser') {
    activeAttack.startAngle = boss.activeAttack.startAngle;
  }
  return {
    facingAngle: boss.facingAngle,
    cooldownRemaining: Math.max(0, boss.lastPetrifyTime + boss.petrifyCooldown - now),
    activeAttack
  };
}

export function syncGorgonaBoss(boss, data, now = performance.now()) {
  if (!data || !Number.isFinite(data.cooldownRemaining)) return;
  const cooldownRemaining = Math.max(0, Math.min(boss.petrifyCooldown, data.cooldownRemaining));
  boss.lastPetrifyTime = now - (boss.petrifyCooldown - cooldownRemaining);
  if (Number.isFinite(data.facingAngle)) boss.facingAngle = data.facingAngle;

  const attack = data.activeAttack;
  if (!attack) {
    boss.activeAttack = null;
    return;
  }
  if (!['petrify', 'sweepLaser', 'snipeLaser'].includes(attack.type) || !Number.isFinite(attack.elapsed)) return;
  const synced = { type: attack.type, startTime: now - Math.max(0, attack.elapsed) };
  if (attack.type === 'petrify') {
    if (!Number.isFinite(attack.angle) || typeof attack.applied !== 'boolean') return;
    synced.angle = attack.angle;
    synced.applied = attack.applied;
  } else if (attack.type === 'sweepLaser') {
    if (!Number.isFinite(attack.startAngle)) return;
    synced.startAngle = attack.startAngle;
  } else if (attack.type === 'snipeLaser') {
    if (!Number.isFinite(attack.lockedAngle) || !attack.lockedPoint
      || !Number.isFinite(attack.lockedPoint.x) || !Number.isFinite(attack.lockedPoint.y)) return;
    synced.targetId = typeof attack.targetId === 'string' ? attack.targetId : '';
    synced.lockedAngle = attack.lockedAngle;
    synced.lockedPoint = { x: attack.lockedPoint.x, y: attack.lockedPoint.y };
    synced.fired = attack.fired === true;
  }
  boss.activeAttack = synced;
}
