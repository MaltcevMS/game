import {
  PLAYER_SIZE, PLAYER_HIT_RADIUS, MOVE_SPEED,
  PROJECTILE_RADIUS, MAX_CHARGE_RADIUS, PROJECTILE_SPEED, PROJECTILE_LIFETIME,
  BEAM_RADIUS, BEAM_TICK_MS,
  ELEMENT_COLORS, ELEMENT_ORDER, DEFAULT_PLAYER_COLOR
} from './config.js';
import { state, isPetrified, currentChargeRatio, getPlayerElements } from './state.js';
import { getActiveScene, resolveSceneObstacleCollisions } from './scenes/scene-manager.js';

export function createPlayer(id) {
  const scene = getActiveScene();
  const bossRadius = scene.boss?.radius ?? 45;
  const angle = Math.random() * Math.PI * 2;
  const distance = bossRadius + PLAYER_HIT_RADIUS + 20 + Math.random() * 60;
  const player = {
    id,
    name: id === state.myId ? state.playerName : '',
    color: id === state.myId ? state.playerColor : DEFAULT_PLAYER_COLOR,
    x: scene.width / 2 + Math.cos(angle) * distance,
    y: scene.height / 2 + Math.sin(angle) * distance,
    angle: 0,
    hp: 10,
    petrifiedUntil: 0,
    hitUntil: 0,
    chargeElement: 'fire',
    isCharging: false,
    chargeRatio: 0,
    comboElements: [],
    isBeaming: false,
    beamElement: 'fire'
  };
  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
  return player;
}

export function updatePlayer(deltaSeconds, now) {
  const player = state.players.get(state.myId);
  if (!player) return;
  const scene = getActiveScene();

  if (isPetrified(player, now)) {
    state.isBeaming = false;
    player.isBeaming = false;
    state.camera.x = player.x;
    state.camera.y = player.y;
    return;
  }

  player.angle = Math.atan2(state.mouse.y - player.y, state.mouse.x - player.x);
  const horizontal = Number(state.keys.has('KeyD') || state.keys.has('ArrowRight'))
    - Number(state.keys.has('KeyA') || state.keys.has('ArrowLeft'));
  const vertical = Number(state.keys.has('KeyS') || state.keys.has('ArrowDown'))
    - Number(state.keys.has('KeyW') || state.keys.has('ArrowUp'));
  const length = Math.hypot(horizontal, vertical) || 1;

  player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, player.x + (horizontal / length) * MOVE_SPEED * deltaSeconds));
  player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, player.y + (vertical / length) * MOVE_SPEED * deltaSeconds));
  resolveSceneObstacleCollisions(player, PLAYER_HIT_RADIUS);
  player.x = Math.max(PLAYER_SIZE / 2, Math.min(scene.width - PLAYER_SIZE / 2, player.x));
  player.y = Math.max(PLAYER_SIZE / 2, Math.min(scene.height - PLAYER_SIZE / 2, player.y));

  state.camera.x = player.x;
  state.camera.y = player.y;
  player.angle = Math.atan2(state.mouse.y - player.y, state.mouse.x - player.x);
}

export function updateLocalChargeState(now) {
  const player = state.players.get(state.myId);
  if (!player) return;
  player.chargeElement = state.selectedElement;
  player.isCharging = state.chargeStartedAt !== null;
  player.chargeRatio = currentChargeRatio(now);
  player.beamElement = state.selectedElement;
  player.isBeaming = state.isBeaming && !isPetrified(player, now);
}

export function updateElementCombinations() {
  const chargedPlayers = Array.from(state.players.values()).filter(
    (p) => p.isCharging && p.chargeRatio >= 1 && Object.hasOwn(ELEMENT_COLORS, p.chargeElement)
  );
  const neighbors = new Map(chargedPlayers.map((p) => [p.id, []]));

  for (let i = 0; i < chargedPlayers.length; i++) {
    for (let j = i + 1; j < chargedPlayers.length; j++) {
      const first = chargedPlayers[i];
      const second = chargedPlayers[j];
      if (first.chargeElement === second.chargeElement
        || Math.hypot(first.x - second.x, first.y - second.y) > MAX_CHARGE_RADIUS * 2) continue;
      neighbors.get(first.id).push(second);
      neighbors.get(second.id).push(first);
    }
  }

  const visited = new Set();
  for (const player of chargedPlayers) {
    if (visited.has(player.id) || neighbors.get(player.id).length === 0) continue;
    const group = [];
    const pending = [player];
    const elements = new Set();
    while (pending.length) {
      const member = pending.pop();
      if (visited.has(member.id)) continue;
      visited.add(member.id);
      group.push(member);
      for (const el of getPlayerElements(member)) elements.add(el);
      for (const neighbor of neighbors.get(member.id)) pending.push(neighbor);
    }
    if (elements.size < 2) continue;
    const combined = ELEMENT_ORDER.filter((el) => elements.has(el));
    for (const member of group) member.comboElements = combined;
  }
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

function traceBeamRay(ox, oy, dx, dy, scene) {
  let bestDist = rayBoundsDistance(ox, oy, dx, dy, scene.width, scene.height);
  let hitBoss = false;
  let hitTarget = null;

  for (const obs of scene.obstacles) {
    const dist = rayCircleDistance(ox, oy, dx, dy, obs.x, obs.y, obs.radius + BEAM_RADIUS);
    if (dist !== null && dist < bestDist) {
      bestDist = dist;
      hitBoss = false;
      hitTarget = null;
    }
  }

  for (const target of scene.targets || []) {
    const dist = rayCircleDistance(ox, oy, dx, dy, target.x, target.y, target.radius + BEAM_RADIUS);
    if (dist !== null && dist < bestDist) {
      bestDist = dist;
      hitBoss = false;
      hitTarget = target;
    }
  }

  if (scene.boss) {
    const dist = rayCircleDistance(ox, oy, dx, dy, scene.boss.x, scene.boss.y, scene.boss.radius + BEAM_RADIUS);
    if (dist !== null && dist < bestDist) {
      bestDist = dist;
      hitBoss = true;
      hitTarget = null;
    }
  }

  return {
    endX: ox + dx * bestDist,
    endY: oy + dy * bestDist,
    distance: bestDist,
    hitBoss,
    hitTarget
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
    return {
      x: ax + t * rX,
      y: ay + t * rY,
      t,
      u
    };
  }
  return null;
}

export function computeBeams(now = performance.now()) {
  const scene = getActiveScene();
  const segments = [];
  const junctions = [];

  for (const player of state.players.values()) {
    const active = player.id === state.myId ? state.isBeaming : player.isBeaming;
    if (!active || isPetrified(player, now)) continue;
    const element = player.id === state.myId ? state.selectedElement : player.beamElement;
    if (!Object.hasOwn(ELEMENT_COLORS, element)) continue;

    const dx = Math.cos(player.angle);
    const dy = Math.sin(player.angle);
    const startX = player.x + dx * (PLAYER_SIZE / 2);
    const startY = player.y + dy * (PLAYER_SIZE / 2);
    const trace = traceBeamRay(startX, startY, dx, dy, scene);

    segments.push({
      startX,
      startY,
      endX: trace.endX,
      endY: trace.endY,
      dx,
      dy,
      elements: [element],
      hitBoss: trace.hitBoss,
      hitTarget: trace.hitTarget,
      merged: false
    });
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
        if (a.merged || b.merged) continue;
        const hit = intersectSegments(a.startX, a.startY, a.endX, a.endY, b.startX, b.startY, b.endX, b.endY);
        if (!hit) continue;
        const score = Math.min(hit.t, hit.u);
        if (!closest || score < closest.score) {
          closest = { i, j, hit, score };
        }
      }
    }

    if (closest) {
      const a = segments[closest.i];
      const b = segments[closest.j];
      const { x, y } = closest.hit;

      a.endX = x;
      a.endY = y;
      a.hitBoss = false;
      a.hitTarget = null;
      a.merged = true;

      b.endX = x;
      b.endY = y;
      b.hitBoss = false;
      b.hitTarget = null;
      b.merged = true;

      const combinedElements = [...a.elements, ...b.elements];
      junctions.push({ x, y, elements: combinedElements });

      const sumX = a.dx + b.dx;
      const sumY = a.dy + b.dy;
      const sumLen = Math.hypot(sumX, sumY);
      if (sumLen > 0.05) {
        const ndx = sumX / sumLen;
        const ndy = sumY / sumLen;
        const trace = traceBeamRay(x, y, ndx, ndy, scene);
        segments.push({
          startX: x,
          startY: y,
          endX: trace.endX,
          endY: trace.endY,
          dx: ndx,
          dy: ndy,
          elements: combinedElements,
          hitBoss: trace.hitBoss,
          hitTarget: trace.hitTarget,
          merged: false
        });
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
  const hittingSegments = segments.filter((seg) => seg.hitBoss || seg.hitTarget);
  if (!hittingSegments.length) return;

  state.lastBeamTickAt = now;
  const scene = getActiveScene();

  for (const seg of hittingSegments) {
    seg.elements.forEach((element, idx) => {
      const offset = (idx - (seg.elements.length - 1) / 2) * 14;
      const hitX = seg.endX - seg.dy * offset;
      const hitY = seg.endY + seg.dx * offset;
      const blocked = seg.hitBoss
        ? scene.onProjectileHitBoss?.({ element, x: hitX, y: hitY }, now)
        : scene.onProjectileHitTarget?.(seg.hitTarget, { element, x: hitX, y: hitY }, now);
      if (!blocked) {
        const hitId = `beam:${++state.bossHitCount}:${idx}`;
        state.floatingDamage.set(hitId, {
          id: hitId,
          element,
          x: hitX,
          y: hitY,
          startTime: now,
          duration: 900
        });
      }
    });
  }
}

export function spawnProjectile(player, element, angle, chargeRatio, volleyIndex = 0, volleySize = 1) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element)
    || !Number.isFinite(angle) || !Number.isFinite(chargeRatio)) return false;
  chargeRatio = Math.max(0, Math.min(1, chargeRatio));
  player.angle = angle;
  const shotNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, shotNumber);

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const distance = PLAYER_SIZE / 2 + PROJECTILE_RADIUS;
  const id = `${player.id}:${shotNumber}`;
  const originX = player.x + dirX * distance;
  const originY = player.y + dirY * distance;

  state.projectiles.set(id, {
    id,
    x: originX,
    y: originY,
    originX,
    originY,
    age: 0,
    spiralPhase: (Math.PI * 2 * volleyIndex) / volleySize,
    spiralRadius: volleySize > 1 ? PLAYER_SIZE * 0.9 : 0,
    spiral: volleySize > 1,
    spin: volleySize > 1 ? Math.PI * 2 : 0,
    vx: dirX * PROJECTILE_SPEED * (1 + chargeRatio),
    vy: dirY * PROJECTILE_SPEED * (1 + chargeRatio),
    life: PROJECTILE_LIFETIME,
    element,
    radius: PROJECTILE_RADIUS
  });
  return true;
}

export function spawnVolley(player, elements, angle, chargeRatio) {
  const volleyElements = ELEMENT_ORDER.filter((el) => elements.includes(el));
  if (!volleyElements.length) return false;
  let spawned = true;
  volleyElements.forEach((el, idx) => {
    spawned = spawnProjectile(player, el, angle, chargeRatio, idx, volleyElements.length) && spawned;
  });
  return spawned;
}

export function updateProjectiles(deltaSeconds, now) {
  const scene = getActiveScene();
  const boss = scene.boss;

  for (const [id, proj] of state.projectiles) {
    if (proj.spiral) {
      proj.age += deltaSeconds;
      const growth = Math.min(proj.age / 0.8, 1);
      const phase = proj.spiralPhase + proj.spin * proj.age;
      const orbitRadius = proj.spiralRadius * growth;
      proj.x = proj.originX + proj.vx * proj.age + Math.cos(phase) * orbitRadius;
      proj.y = proj.originY + proj.vy * proj.age + Math.sin(phase) * orbitRadius;
    } else {
      proj.x += proj.vx * deltaSeconds;
      proj.y += proj.vy * deltaSeconds;
    }

    if (scene.obstacles.some((obs) => Math.hypot(proj.x - obs.x, proj.y - obs.y) <= obs.radius + proj.radius)) {
      state.projectiles.delete(id);
      continue;
    }

    const hitTarget = !state.hostConn && (scene.targets || []).find(
      (t) => Math.hypot(proj.x - t.x, proj.y - t.y) <= t.radius + proj.radius
    );
    if (hitTarget) {
      scene.onProjectileHitTarget?.(hitTarget, proj, now);
      const hitId = `${proj.id}:${++state.bossHitCount}`;
      state.floatingDamage.set(hitId, {
        id: hitId,
        element: proj.element,
        x: proj.x,
        y: proj.y,
        startTime: now,
        duration: 900
      });
      state.projectiles.delete(id);
      continue;
    }

    if (!state.hostConn && boss && Math.hypot(proj.x - boss.x, proj.y - boss.y) <= boss.radius + proj.radius) {
      const blocked = scene.onProjectileHitBoss?.(proj, now);
      if (!blocked) {
        const hitId = `${proj.id}:${++state.bossHitCount}`;
        state.floatingDamage.set(hitId, {
          id: hitId,
          element: proj.element,
          x: proj.x,
          y: proj.y,
          startTime: now,
          duration: 900
        });
      }
      state.projectiles.delete(id);
      continue;
    }

    proj.life -= deltaSeconds;
    if (proj.life <= 0 || proj.x < -PROJECTILE_RADIUS || proj.x > scene.width + PROJECTILE_RADIUS
      || proj.y < -PROJECTILE_RADIUS || proj.y > scene.height + PROJECTILE_RADIUS) {
      state.projectiles.delete(id);
    }
  }

  for (const [id, hit] of state.floatingDamage) {
    if (now - hit.startTime >= hit.duration) state.floatingDamage.delete(id);
  }
}
