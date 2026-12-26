import { PROJECTILE_RADIUS, BEAM_RADIUS, MOVE_SPEED } from '../config.js';
import { state } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { computeBeams } from '../spells/elemental-beam.js';
import { findClosestPlayer } from './base-boss.js';

export const ROOT_RADIUS = 44;
export const LINE_HALF_WIDTH = 20;

export function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function removePlayerWall(id, wall, scene) {
  if (wall.obstacleRef && scene?.obstacles) {
    const idx = scene.obstacles.indexOf(wall.obstacleRef);
    if (idx !== -1) scene.obstacles.splice(idx, 1);
  }
  state.walls.delete(id);
}

export function resolveDruidWallCollisions(boss, now = performance.now()) {
  if (!boss) return;
  const scene = getActiveScene();
  let smashedOne = false;

  for (const [id, wall] of state.walls) {
    if (wall.passable) continue;
    const dx = boss.x - wall.x;
    const dy = boss.y - wall.y;
    const dist = Math.hypot(dx, dy);
    const minDist = boss.radius + wall.radius;
    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : 1;
      const ny = dist > 0.001 ? dy / dist : 0;
      boss.x = wall.x + nx * minDist;
      boss.y = wall.y + ny * minDist;

      if (!smashedOne && now - (boss.lastWallSmashAt ?? -Infinity) >= 450) {
        boss.lastWallSmashAt = now;
        smashedOne = true;
        removePlayerWall(id, wall, scene);
      }
    }
  }
}

export function destroyPlayerWallsByDruidSpells(boss, now = performance.now()) {
  if (!boss || state.walls.size === 0) return;
  const scene = getActiveScene();

  for (const [id, wall] of state.walls) {
    if (wall.passable) continue;
    let hit = false;

    for (const r of boss.roots) {
      if (now - r.startTime >= r.delayMs && Math.hypot(wall.x - r.x, wall.y - r.y) <= r.radius + wall.radius) {
        hit = true;
        break;
      }
    }
    if (!hit) {
      for (const ln of boss.lines) {
        if (ln.fired && pointToSegmentDist(wall.x, wall.y, ln.x1, ln.y1, ln.x2, ln.y2) <= LINE_HALF_WIDTH + wall.radius) {
          hit = true;
          break;
        }
      }
    }
    if (!hit && boss.shockwave && now - boss.shockwave.startTime >= boss.shockwave.chargeMs) {
      if (Math.hypot(wall.x - boss.x, wall.y - boss.y) <= boss.shockwave.radius + wall.radius) {
        hit = true;
      }
    }

    if (hit) removePlayerWall(id, wall, scene);
  }
}

export function trackPlayerVelocities(players, dt) {
  if (!(dt > 0.0001)) return;
  for (const p of players.values()) {
    if (Number.isFinite(p._prevTrackX) && Number.isFinite(p._prevTrackY)) {
      const rawVx = (p.x - p._prevTrackX) / dt;
      const rawVy = (p.y - p._prevTrackY) / dt;
      p.estVx = (p.estVx || 0) * 0.55 + rawVx * 0.45;
      p.estVy = (p.estVy || 0) * 0.55 + rawVy * 0.45;
    }
    p._prevTrackX = p.x;
    p._prevTrackY = p.y;
  }
}
function estimatePlayerVelocity(player) {
  if (player.id === state.myId) {
    const hx = Number(state.keys.has('KeyD') || state.keys.has('ArrowRight'))
      - Number(state.keys.has('KeyA') || state.keys.has('ArrowLeft'));
    const vy = Number(state.keys.has('KeyS') || state.keys.has('ArrowDown'))
      - Number(state.keys.has('KeyW') || state.keys.has('ArrowUp'));
    const len = Math.hypot(hx, vy);
    if (len > 0) return { vx: (hx / len) * MOVE_SPEED, vy: (vy / len) * MOVE_SPEED };
  }
  return { vx: player.estVx || 0, vy: player.estVy || 0 };
}

export function selectTargetPlayer(boss, players, now) {
  const alive = Array.from(players.values()).filter((p) => !(p.deadUntil > now));
  if (!alive.length) return null;
  if (boss.upgrades.targetWeakest) {
    return alive.reduce((weak, p) => ((p.hp ?? 10) < (weak.hp ?? 10) ? p : weak), alive[0]);
  }
  return findClosestPlayer(new Map(alive.map((p) => [p.id, p])), boss.x, boss.y);
}

export function spawnDamagingRoots(boss, target, now, players = null, singleTargetBurst = false) {
  const upg = boss.upgrades;
  const delaySec = upg.rootDelayMs / 1000;
  const minSpacing = ROOT_RADIUS * 2 + 6;
  const placed = [];

  const getPredictedPos = (p) => {
    const vel = upg.predictRoots && p.id ? estimatePlayerVelocity(p) : { vx: 0, vy: 0 };
    return { x: p.x + vel.vx * delaySec, y: p.y + vel.vy * delaySec };
  };

  // 1. Primary target position
  const primaryPos = getPredictedPos(target);
  placed.push(primaryPos);

  // 2. Unless bursting one target, spread extra Thorns across other living players first
  if (!singleTargetBurst && players) {
    const otherPlayers = Array.from(players.values()).filter(
      (p) => p.id !== target.id && !(p.deadUntil > now) && p.x > -1000
    );
    for (const other of otherPlayers) {
      if (placed.length >= upg.rootCount) break;
      const pos = getPredictedPos(other);
      if (placed.every((pt) => Math.hypot(pos.x - pt.x, pos.y - pt.y) >= minSpacing * 0.85)) {
        placed.push(pos);
      }
    }
  }

  // 3. Surround the primary target evenly with all remaining Thorns (tighter ring during a burst)
  const remaining = upg.rootCount - placed.length;
  if (remaining > 0) {
    const baseAngle = Math.random() * Math.PI * 2;
    const surroundRadius = singleTargetBurst ? ROOT_RADIUS * 1.85 : ROOT_RADIUS * 2.15;
    for (let i = 0; i < remaining; i++) {
      const a = baseAngle + (Math.PI * 2 * i) / remaining;
      placed.push({
        x: primaryPos.x + Math.cos(a) * surroundRadius,
        y: primaryPos.y + Math.sin(a) * surroundRadius
      });
    }
  }

  for (let i = 0; i < placed.length; i++) {
    boss.roots.push({
      id: 'root:' + now + ':' + i + ':' + Math.random().toString(36).slice(2, 6),
      x: placed[i].x,
      y: placed[i].y,
      radius: ROOT_RADIUS,
      startTime: now,
      delayMs: upg.rootDelayMs,
      nextTickAt: now + upg.rootDelayMs,
      expiresAt: now + upg.rootDelayMs + 1500
    });
  }
}

export function spawnThornLine(boss, target, now, players = null, singleTargetBurst = false) {
  const upg = boss.upgrades;
  const count = upg.lineCount || 1;
  const angles = [];

  const getAimAngle = (p) => {
    const vel = upg.predictLine && p.id ? estimatePlayerVelocity(p) : { vx: 0, vy: 0 };
    return Math.atan2(p.y + vel.vy - boss.y, p.x + vel.vx - boss.x);
  };

  // 1. Primary line at main target
  const baseAngle = getAimAngle(target);
  boss.facingAngle = baseAngle;
  angles.push(baseAngle);

  // 2. Unless bursting one target, aim extra Roots lines at other living players
  if (!singleTargetBurst && players) {
    const otherPlayers = Array.from(players.values()).filter(
      (p) => p.id !== target.id && !(p.deadUntil > now) && p.x > -1000
    );
    for (const other of otherPlayers) {
      if (angles.length >= count) break;
      const a = getAimAngle(other);
      if (angles.every((existing) => Math.abs(Math.atan2(Math.sin(a - existing), Math.cos(a - existing))) >= 0.16)) {
        angles.push(a);
      }
    }
  }

  // 3. Flanking spread around primary target for remaining lines (tighter pincer during a burst)
  const spreadStep = singleTargetBurst ? 0.28 : 0.42;
  let flankIdx = 1;
  while (angles.length < count) {
    const side = flankIdx % 2 === 1 ? 1 : -1;
    const tier = Math.ceil(flankIdx / 2);
    angles.push(baseAngle + side * tier * spreadStep);
    flankIdx++;
  }

  for (let i = 0; i < angles.length; i++) {
    const angle = angles[i];
    boss.lines.push({
      id: 'line:' + now + ':' + i + ':' + Math.random().toString(36).slice(2, 6),
      x1: boss.x + Math.cos(angle) * (boss.radius + 6),
      y1: boss.y + Math.sin(angle) * (boss.radius + 6),
      x2: boss.x + Math.cos(angle) * 560,
      y2: boss.y + Math.sin(angle) * 560,
      angle,
      startTime: now,
      delayMs: 1000,
      fired: false,
      expiresAt: now + 1240
    });
  }
}

export function triggerPrisonUltimate(boss, players, now) {
  const walls = [];
  const count = 12;
  const weakIndex = Math.floor(Math.random() * count);
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    const isWeak = i === weakIndex;
    walls.push({
      id: 'prison-wall-' + i,
      x: boss.x + Math.cos(a) * 175,
      y: boss.y + Math.sin(a) * 175,
      radius: isWeak ? 22 : 32,
      hp: isWeak ? 5 : 20,
      maxHp: isWeak ? 5 : 20,
      isWeak,
      hitUntil: 0
    });
  }
  let idx = 0;
  for (const p of players.values()) {
    if (p.deadUntil > now) continue;
    const a = (Math.PI * 2 * idx++) / Math.max(1, players.size);
    p.x = boss.x + Math.cos(a) * 85;
    p.y = boss.y + Math.sin(a) * 85;
  }
  boss.prison = { startTime: now, durationMs: 5000, radius: 175, walls };
}
export function triggerCageUltimate(boss, target, now) {
  if (!target) return;
  boss.cage = {
    targetId: target.id, x: target.x, y: target.y,
    startTime: now, durationMs: 4000, hp: 7, maxHp: 7, hitUntil: 0
  };
}

export function processDestructibleHits(boss, now) {
  const structs = [];
  if (boss.prison) structs.push(...boss.prison.walls.filter((w) => w.hp > 0));
  if (boss.cage && boss.cage.hp > 0) structs.push({ ...boss.cage, radius: 34, _isCage: true });
  if (!structs.length) return;

  const hitStruct = (st) => {
    if (st._isCage && boss.cage) {
      boss.cage.hp = Math.max(0, boss.cage.hp - 1);
      boss.cage.hitUntil = now + 140;
      if (boss.cage.hp <= 0) boss.cage = null;
    } else {
      st.hp = Math.max(0, st.hp - 1);
      st.hitUntil = now + 140;
    }
  };

  for (const [arcId, arc] of state.arcProjectiles) {
    const hit = structs.find((st) => Math.hypot(arc.x - st.x, arc.y - st.y) <= st.radius + PROJECTILE_RADIUS + 4);
    if (hit) { hitStruct(hit); state.arcProjectiles.delete(arcId); }
  }
  for (const [aoeId, aoe] of state.aoes) {
    for (const st of structs) {
      const key = aoeId + ':' + (st.id || 'cage');
      if (!boss.consumedHitIds.has(key) && Math.hypot(aoe.x - st.x, aoe.y - st.y) <= st.radius + aoe.radius) {
        boss.consumedHitIds.add(key);
        hitStruct(st);
      }
    }
  }
  if (now - (boss._lastStructBeamTick || 0) >= 250) {
    const { segments } = computeBeams(now);
    let anyHit = false;
    for (const seg of segments) {
      for (const st of structs) {
        if (pointToSegmentDist(st.x, st.y, seg.startX, seg.startY, seg.endX, seg.endY) <= st.radius + BEAM_RADIUS + 4) {
          hitStruct(st);
          anyHit = true;
        }
      }
    }
    if (anyHit) boss._lastStructBeamTick = now;
  }
}

export function updateEvasionMovement(boss, players, bounds, dt, now) {
  let dodgeX = 0;
  let dodgeY = 0;

  const cx = bounds.width / 2;
  const cy = bounds.height / 2;
  const toCenterX = cx - boss.x;
  const toCenterY = cy - boss.y;
  const centerDist = Math.hypot(toCenterX, toCenterY) || 1;
  const centerDirX = toCenterX / centerDist;
  const centerDirY = toCenterY / centerDist;

  const edgeMargin = Math.min(
    boss.x - boss.radius,
    bounds.width - boss.radius - boss.x,
    boss.y - boss.radius,
    bounds.height - boss.radius - boss.y
  );
  const cornerUrgency = edgeMargin < 240 ? Math.pow((240 - Math.max(0, edgeMargin)) / 240, 1.5) * 4.2 : 0.25;

  if (boss.upgrades.evadeSpells) {
    // 1. Exit AoEs immediately or steer around AoEs along path
    for (const aoe of state.aoes.values()) {
      if (now - aoe.startTime >= aoe.duration) continue;
      const dx = boss.x - aoe.x;
      const dy = boss.y - aoe.y;
      const dist = Math.hypot(dx, dy);
      const safeDist = aoe.radius + boss.radius + 36;
      if (dist < safeDist) {
        const nx = dist > 1 ? dx / dist : centerDirX;
        const ny = dist > 1 ? dy / dist : centerDirY;
        const inside = dist <= aoe.radius + boss.radius;
        const weight = inside ? 3.4 : 2.1 * (1 - dist / safeDist);
        dodgeX += nx * weight;
        dodgeY += ny * weight;
      }
    }

    // 2. Avoid Fire Walls & steer around solid Ice/Earth Walls
    for (const wall of state.walls.values()) {
      if (now - wall.startTime >= wall.duration) continue;
      const dx = boss.x - wall.x;
      const dy = boss.y - wall.y;
      const dist = Math.hypot(dx, dy);
      const safeDist = wall.radius + boss.radius + (wall.element === 'fire' ? 42 : 30);
      if (dist < safeDist && dist > 0.1) {
        const nx = dx / dist;
        const ny = dy / dist;
        const tangentX = -ny;
        const tangentY = nx;
        const side = (tangentX * centerDirX + tangentY * centerDirY) >= 0 ? 1 : -1;
        const weight = (wall.element === 'fire' ? 2.8 : 2.2) * (1 - dist / safeDist);
        dodgeX += (nx * 0.7 + tangentX * side * 0.8) * weight;
        dodgeY += (ny * 0.7 + tangentY * side * 0.8) * weight;
      }
    }

    // 3. Dodge incoming arc projectiles
    for (const arc of state.arcProjectiles.values()) {
      const dx = boss.x - arc.x;
      const dy = boss.y - arc.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 260 && dist > 1) {
        const vx = arc.targetX - arc.startX;
        const vy = arc.targetY - arc.startY;
        const px = -vy / (Math.hypot(vx, vy) || 1);
        const py = vx / (Math.hypot(vx, vy) || 1);
        const side = (dx * px + dy * py) >= 0 ? 1 : -1;
        dodgeX += (px * side + dx / dist) * 1.5;
        dodgeY += (py * side + dy / dist) * 1.5;
      }
    }

    // 4. Sidestep active player beams
    for (const seg of computeBeams(now).segments) {
      if (pointToSegmentDist(boss.x, boss.y, seg.startX, seg.startY, seg.endX, seg.endY) < boss.radius + 55) {
        const side = ((boss.x - seg.startX) * -seg.dy + (boss.y - seg.startY) * seg.dx) >= 0 ? 1 : -1;
        dodgeX += -seg.dy * side * 1.9;
        dodgeY += seg.dx * side * 1.9;
      }
    }
  }

  const target = selectTargetPlayer(boss, players, now);
  if (target) {
    const dx = target.x - boss.x;
    const dy = target.y - boss.y;
    const dist = Math.hypot(dx, dy) || 1;
    boss.facingAngle = Math.atan2(dy, dx);
    if (dist < 220 && edgeMargin > 220) { dodgeX -= (dx / dist) * 0.75; dodgeY -= (dy / dist) * 0.75; }
    else if (dist > 440) { dodgeX += (dx / dist) * 0.75; dodgeY += (dy / dist) * 0.75; }
  }

  // 5. Anti-corner return-to-center pull (overrides retreat when near edges/corners)
  dodgeX += centerDirX * cornerUrgency;
  dodgeY += centerDirY * cornerUrgency;

  const len = Math.hypot(dodgeX, dodgeY);
  if (len > 0.05 && !boss.prison && !boss.shockwave) {
    const speed = boss.upgrades.evadeSpells ? boss.moveSpeed * 1.35 : boss.moveSpeed * 0.75;
    const pad = boss.radius + 24;
    boss.x = Math.max(pad, Math.min(bounds.width - pad, boss.x + (dodgeX / len) * speed * dt));
    boss.y = Math.max(pad, Math.min(bounds.height - pad, boss.y + (dodgeY / len) * speed * dt));
  }
  resolveDruidWallCollisions(boss, now);
}
