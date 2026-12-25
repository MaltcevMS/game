import {
  PLAYER_SIZE, PLAYER_HIT_RADIUS, PROJECTILE_RADIUS, BEAM_RADIUS, BEAM_TICK_MS,
  BEAM_WAVE_AMPLITUDE, BEAM_WAVE_WAVELENGTH, BEAM_WAVE_SPEED,
  ELEMENT_COLORS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { damagePvpPlayer, hitPvpPropAt } from '../scenes/pvp-arena.js';
import { destroyIceWallAt } from './zones-and-terrain.js';
import { findShieldRayHit } from './elemental-shield.js';

const BEAM_TRIPLE_SPREAD = 0.22;
const MAX_SHIELD_BOUNCES = 4;

export function updateLocalBeamState(now) {
  const player = state.players.get(state.myId);
  if (!player) return;
  player.beamElement = state.selectedElement;
  player.isBeaming = state.isBeaming && !isPetrified(player, now) && !(player.deadUntil > now);
  player.beamStraight = Boolean(state.beamStraight);
  player.beamTriple = player.isBeaming && (state.keys.has('ShiftLeft') || state.keys.has('ShiftRight'));
}

function rayCircleDistance(ox, oy, dx, dy, cx, cy, radius) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / 2;
  const t2 = (-b + sqrtDisc) / 2;
  if (t1 >= 0) return t1;
  if (t2 >= 0) return 0;
  return null;
}

function rayBoundsDistance(ox, oy, dx, dy, width, height) {
  let minT = Math.hypot(width, height) * 2;
  if (dx > 1e-6) minT = Math.min(minT, (width - ox) / dx);
  else if (dx < -1e-6) minT = Math.min(minT, -ox / dx);
  if (dy > 1e-6) minT = Math.min(minT, (height - oy) / dy);
  else if (dy < -1e-6) minT = Math.min(minT, -oy / dy);
  return Math.max(0, minT);
}

function traceBeamRay(ox, oy, dx, dy, scene, ownerId, now, sourceElements = [], allowArcSplit = true, ignoreShieldOwnerId = null) {
  let bestDist = rayBoundsDistance(ox, oy, dx, dy, scene.width, scene.height);
  let hitBoss = false;
  let hitTarget = null;
  let hitPlayer = null;
  let hitObstacle = false;
  let hitArc = null;
  let hitShield = null;

  const shieldHit = findShieldRayHit(ox, oy, dx, dy, ownerId, now, bestDist, ignoreShieldOwnerId, sourceElements);
  if (shieldHit && shieldHit.distance < bestDist) {
    bestDist = shieldHit.distance;
    hitShield = shieldHit.friendly ? shieldHit : null;
  }

  for (const obs of scene.obstacles) {
    const dist = rayCircleDistance(ox, oy, dx, dy, obs.x, obs.y, obs.radius + BEAM_RADIUS);
    if (dist !== null && dist < bestDist) {
      bestDist = dist;
      hitBoss = false; hitTarget = null; hitPlayer = null; hitObstacle = true; hitArc = null; hitShield = null;
    }
  }

  for (const target of scene.targets || []) {
    const dist = rayCircleDistance(ox, oy, dx, dy, target.x, target.y, target.radius + BEAM_RADIUS);
    if (dist !== null && dist < bestDist) {
      bestDist = dist;
      hitBoss = false; hitTarget = target; hitPlayer = null; hitObstacle = false; hitArc = null; hitShield = null;
    }
  }

  if (scene.boss) {
    const dist = rayCircleDistance(ox, oy, dx, dy, scene.boss.x, scene.boss.y, scene.boss.radius + BEAM_RADIUS);
    if (dist !== null && dist < bestDist) {
      bestDist = dist;
      hitBoss = true; hitTarget = null; hitPlayer = null; hitObstacle = false; hitArc = null; hitShield = null;
    }
  }

  if (state.activeSceneId === 'pvp-arena') {
    for (const p of state.players.values()) {
      if (p.id === ownerId || p.deadUntil > now) continue;
      const dist = rayCircleDistance(ox, oy, dx, dy, p.x, p.y, PLAYER_HIT_RADIUS + BEAM_RADIUS);
      if (dist !== null && dist < bestDist) {
        bestDist = dist;
        hitBoss = false; hitTarget = null; hitPlayer = p; hitObstacle = false; hitArc = null; hitShield = null;
      }
    }
  }

  if (allowArcSplit) {
    for (const arc of state.arcProjectiles.values()) {
      const canRefract = sourceElements.length > 1 || sourceElements.some((el) => el !== arc.element);
      if (!canRefract) continue;
      const dist = rayCircleDistance(ox, oy, dx, dy, arc.x, arc.y, PROJECTILE_RADIUS + BEAM_RADIUS + 4);
      if (dist !== null && dist < bestDist) {
        bestDist = dist;
        hitBoss = false; hitTarget = null; hitPlayer = null; hitObstacle = false; hitArc = arc; hitShield = null;
      }
    }
  }

  return {
    endX: ox + dx * bestDist,
    endY: oy + dy * bestDist,
    distance: bestDist,
    hitBoss, hitTarget, hitPlayer, hitObstacle, hitArc, hitShield
  };
}
function intersectSegments(ax, ay, bx, by, cx, cy, dx, dy) {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;

  const qpX = cx - ax;
  const qpY = cy - ay;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;

  if (t > 0.001 && t <= 1 && u > 0.001 && u <= 1) {
    return { x: ax + t * rX, y: ay + t * rY, t, u };
  }
  return null;
}

function emitBeamRayWithReflections(ox, oy, dx, dy, ownerId, elements, straight, scene, now, segments, junctions, splitArcIds, allowArcSplit = true) {
  let curX = ox;
  let curY = oy;
  let curDx = dx;
  let curDy = dy;
  let ignoreShieldId = null;

  for (let bounce = 0; bounce <= MAX_SHIELD_BOUNCES; bounce++) {
    const trace = traceBeamRay(curX, curY, curDx, curDy, scene, ownerId, now, elements, allowArcSplit, ignoreShieldId);
    const seg = {
      ownerId,
      startX: curX, startY: curY, endX: trace.endX, endY: trace.endY,
      dx: curDx, dy: curDy, elements: [...elements], straight,
      hitBoss: trace.hitBoss, hitTarget: trace.hitTarget, hitPlayer: trace.hitPlayer, hitObstacle: trace.hitObstacle,
      merged: false
    };
    segments.push(seg);

    if (trace.hitArc && !splitArcIds.has(trace.hitArc.id)) {
      splitArcIds.add(trace.hitArc.id);
      spawnSixWayArcBeams(seg, trace.hitArc, scene, now, segments, junctions, splitArcIds);
      break;
    }

    if (trace.hitShield) {
      curX = trace.hitShield.x;
      curY = trace.hitShield.y;
      curDx = trace.hitShield.reflectDx;
      curDy = trace.hitShield.reflectDy;
      ignoreShieldId = trace.hitShield.shieldOwnerId;
      continue;
    }

    break;
  }
}

function spawnSixWayArcBeams(seg, arc, scene, now, segments, junctions, splitArcIds) {
  const baseAngle = Math.atan2(seg.dy, seg.dx);
  const startRadius = PROJECTILE_RADIUS + 4;
  junctions.push({ x: arc.x, y: arc.y, elements: Array.from(new Set([...seg.elements, arc.element])) });

  for (let k = 0; k < 6; k++) {
    const angle = baseAngle + ((k + 0.5) * Math.PI * 2) / 6;
    const ndx = Math.cos(angle);
    const ndy = Math.sin(angle);
    const sx = arc.x + ndx * startRadius;
    const sy = arc.y + ndy * startRadius;
    emitBeamRayWithReflections(sx, sy, ndx, ndy, seg.ownerId, seg.elements, seg.straight, scene, now, segments, junctions, splitArcIds, false);
  }
}

function hasDifferentElement(elsA, elsB) {
  return elsA.some((el) => !elsB.includes(el)) || elsB.some((el) => !elsA.includes(el));
}

export function computeBeams(now = performance.now()) {
  const scene = getActiveScene();
  const segments = [];
  const junctions = [];
  const splitArcIds = new Set();

  for (const player of state.players.values()) {
    const active = player.id === state.myId ? state.isBeaming : player.isBeaming;
    if (!active || isPetrified(player, now) || player.deadUntil > now) continue;
    const element = player.id === state.myId ? state.selectedElement : player.beamElement;
    if (!Object.hasOwn(ELEMENT_COLORS, element)) continue;

    const straight = player.id === state.myId ? Boolean(state.beamStraight) : Boolean(player.beamStraight);
    const triple = player.id === state.myId
      ? (state.keys.has('ShiftLeft') || state.keys.has('ShiftRight'))
      : Boolean(player.beamTriple);
    const offsets = triple ? [-BEAM_TRIPLE_SPREAD, 0, BEAM_TRIPLE_SPREAD] : Array.of(0);

    for (const off of offsets) {
      const angle = player.angle + off;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const startX = player.x + dx * (PLAYER_SIZE / 2);
      const startY = player.y + dy * (PLAYER_SIZE / 2);
      emitBeamRayWithReflections(startX, startY, dx, dy, player.id, [element], straight, scene, now, segments, junctions, splitArcIds, true);
    }
  }

  let mergedFound = true;
  let guard = 0;
  while (mergedFound && guard < 12) {
    mergedFound = false;
    guard++;
    let closest = null;

    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const a = segments[i];
        const b = segments[j];
        if (a.merged || b.merged || !hasDifferentElement(a.elements, b.elements)) continue;
        const hit = intersectSegments(a.startX, a.startY, a.endX, a.endY, b.startX, b.startY, b.endX, b.endY);
        if (!hit) continue;
        const score = Math.min(hit.t, hit.u);
        if (!closest || score < closest.score) closest = { i, j, hit, score };
      }
    }

    if (closest) {
      const a = segments[closest.i];
      const b = segments[closest.j];
      const { x, y } = closest.hit;

      a.endX = x; a.endY = y; a.hitBoss = false; a.hitTarget = null; a.hitPlayer = null; a.hitObstacle = false; a.merged = true;
      b.endX = x; b.endY = y; b.hitBoss = false; b.hitTarget = null; b.hitPlayer = null; b.hitObstacle = false; b.merged = true;

      const combinedElements = Array.from(new Set([...a.elements, ...b.elements]));
      junctions.push({ x, y, elements: combinedElements });

      const sumX = a.dx + b.dx;
      const sumY = a.dy + b.dy;
      const sumLen = Math.hypot(sumX, sumY);
      if (sumLen > 0.05) {
        const ndx = sumX / sumLen;
        const ndy = sumY / sumLen;
        emitBeamRayWithReflections(x, y, ndx, ndy, a.ownerId, combinedElements, a.straight && b.straight, scene, now, segments, junctions, splitArcIds, true);
      }
      mergedFound = true;
    }
  }

  return { segments, junctions };
}

export function updateBeams(now) {
  if (state.hostConn) return;
  if (now - state.lastBeamTickAt < BEAM_TICK_MS) return;

  const { segments } = computeBeams(now);
  const hittingSegments = segments.filter((seg) => seg.hitBoss || seg.hitTarget || seg.hitPlayer || seg.hitObstacle);
  if (!hittingSegments.length) return;

  state.lastBeamTickAt = now;
  const scene = getActiveScene();

  for (const seg of hittingSegments) {
    seg.elements.forEach((element, idx) => {
      const offset = (idx - (seg.elements.length - 1) / 2) * 14;
      const hitX = seg.endX - seg.dy * offset;
      const hitY = seg.endY + seg.dx * offset;

      if (seg.hitObstacle) {
        if (element === 'fire') destroyIceWallAt(hitX, hitY, BEAM_RADIUS + 8);
        hitPvpPropAt(hitX, hitY, BEAM_RADIUS + 4, element, now);
        return;
      }
      if (seg.hitPlayer) {
        damagePvpPlayer(seg.hitPlayer, seg.ownerId, element, hitX, hitY, now, 1);
        return;
      }

      const res = seg.hitBoss
        ? scene.onProjectileHitBoss?.({ element, x: hitX, y: hitY }, now)
        : scene.onProjectileHitTarget?.(seg.hitTarget, { element, x: hitX, y: hitY }, now);
      const blocked = res === true || res?.blocked === true;
      const popups = typeof res?.dealt === 'number' ? res.dealt : 1;
      if (!blocked) {
        for (let p = 0; p < popups; p++) {
          const hitId = `beam:${++state.bossHitCount}:${idx}:${p}`;
          state.floatingDamage.set(hitId, {
            id: hitId,
            element,
            x: hitX + p * 12,
            y: hitY,
            startTime: now,
            duration: 900
          });
        }
      }
    });
  }
}

export function drawBeams(ctx, now) {
  const { segments, junctions } = computeBeams(now);
  const timePhase = (now / 1000) * BEAM_WAVE_SPEED;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const seg of segments) {
    const length = Math.hypot(seg.endX - seg.startX, seg.endY - seg.startY);
    if (length < 2) continue;

    const perpX = -seg.dy;
    const perpY = seg.dx;
    const steps = seg.straight ? 2 : Math.max(8, Math.ceil(length / 6));
    const isMerged = seg.elements.length > 1;
    const amplitude = seg.straight ? 0 : (isMerged ? BEAM_WAVE_AMPLITUDE * 1.35 : BEAM_WAVE_AMPLITUDE);

    seg.elements.forEach((element, idx) => {
      const phaseOffset = (Math.PI * 2 * idx) / seg.elements.length;
      const color = ELEMENT_COLORS[element];

      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const dist = (length * s) / steps;
        const envelope = Math.min(1, dist / 18, (length - dist) / 10);
        const wave = amplitude === 0 ? 0 : Math.sin((dist / BEAM_WAVE_WAVELENGTH) * Math.PI * 2 - timePhase + phaseOffset)
          * amplitude * Math.max(0, envelope);
        const px = seg.startX + seg.dx * dist + perpX * wave;
        const py = seg.startY + seg.dy * dist + perpY * wave;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }

      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = isMerged ? 11 : 9;
      ctx.stroke();

      ctx.globalAlpha = 0.95;
      ctx.lineWidth = isMerged ? 4.5 : 3.5;
      ctx.stroke();
    });

    if (seg.hitBoss || seg.hitTarget || seg.hitPlayer) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = seg.elements.length > 1 ? '#f8fafc' : ELEMENT_COLORS[seg.elements[0]];
      ctx.beginPath();
      ctx.arc(seg.endX, seg.endY, 6 + Math.sin(now / 40) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const junction of junctions) {
    const sparkCount = 8;
    const pulse = 10 + Math.sin(now / 35) * 3;
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + now / 180;
      const color = ELEMENT_COLORS[junction.elements[i % junction.elements.length]];
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(junction.x + Math.cos(angle) * 4, junction.y + Math.sin(angle) * 4);
      ctx.lineTo(junction.x + Math.cos(angle) * pulse, junction.y + Math.sin(angle) * pulse);
      ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(junction.x, junction.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
