import { PLAYER_HIT_RADIUS, PLAYER_SIZE } from '../config.js';
import { state } from '../state.js';

const PVP_WIDTH = 1920; // 4x area of 960x540 (2x width * 2x height)
const PVP_HEIGHT = 1080;

const RESPAWN_ZONES = [
  { id: 'spawn-nw', x: 185, y: 175, radius: 95 },
  { id: 'spawn-se', x: 1735, y: 905, radius: 95 }
];

const ROCKS = [
  { id: 'rock-big-w', x: 255, y: 520, radius: 52, size: 'big' },
  { id: 'rock-big-e', x: 1655, y: 520, radius: 52, size: 'big' },
  { id: 'rock-small-w', x: 765, y: 690, radius: 26, size: 'small' },
  { id: 'rock-small-e', x: 1185, y: 345, radius: 26, size: 'small' }
];

const TREE_LAYOUT = [
  { id: 'tree-1', x: 560, y: 260 },
  { id: 'tree-2', x: 695, y: 280 },
  { id: 'tree-3', x: 615, y: 400 },
  { id: 'tree-4', x: 1320, y: 400 },
  { id: 'tree-5', x: 1255, y: 530 },
  { id: 'tree-6', x: 1390, y: 565 },
  { id: 'tree-7', x: 1745, y: 155 },
  { id: 'tree-8', x: 120, y: 935 }
];

const CRATE_LAYOUT = [
  { id: 'crate-n1', x: 965, y: 165 },
  { id: 'crate-n2', x: 945, y: 205 },
  { id: 'crate-n3', x: 988, y: 205 },
  { id: 'crate-s1', x: 1135, y: 725 },
  { id: 'crate-s2', x: 1115, y: 765 },
  { id: 'crate-s3', x: 1158, y: 765 }
];

const RIVER_POINTS = [
  { y: 0, x: 1180, halfW: 115 },
  { y: 240, x: 1090, halfW: 92 },
  { y: 540, x: 960, halfW: 78 },
  { y: 840, x: 845, halfW: 112 },
  { y: 1080, x: 765, halfW: 145 }
];

const BRIDGES = [
  { id: 'bridge-top', x1: 990, y1: 75, x2: 1440, y2: 115, halfWidth: 34 },
  { id: 'bridge-bottom', x1: 565, y1: 790, x2: 1120, y2: 945, halfWidth: 42 }
];

const trees = TREE_LAYOUT.map((t) => ({
  ...t,
  radius: 30,
  state: 'healthy', // 'healthy' | 'ignited' | 'burned'
  ignitedAt: 0,
  frozenUntil: 0,
  restoreAt: 0
}));

const crates = CRATE_LAYOUT.map((c) => ({
  ...c,
  radius: 17,
  destroyed: false,
  respawnAt: 0
}));

function sampleRiverAtY(y) {
  const clampedY = Math.max(0, Math.min(PVP_HEIGHT, y));
  for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
    const a = RIVER_POINTS[i];
    const b = RIVER_POINTS[i + 1];
    if (clampedY >= a.y && clampedY <= b.y) {
      const t = (clampedY - a.y) / (b.y - a.y);
      return {
        x: a.x + (b.x - a.x) * t,
        halfW: a.halfW + (b.halfW - a.halfW) * t
      };
    }
  }
  const last = RIVER_POINTS[RIVER_POINTS.length - 1];
  return { x: last.x, halfW: last.halfW };
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

export function isOnPvpBridge(x, y) {
  return BRIDGES.some((b) => pointToSegmentDist(x, y, b.x1, b.y1, b.x2, b.y2) <= b.halfWidth);
}

export function isInPvpRiver(x, y) {
  if (isOnPvpBridge(x, y)) return false;
  const river = sampleRiverAtY(y);
  return Math.abs(x - river.x) <= river.halfW;
}

export function resolveBridgeRiverWalkBarrier(prevX, prevY, player) {
  if (state.activeSceneId !== 'pvp-arena' || !player) return;
  const wasBridge = isOnPvpBridge(prevX, prevY);
  const wasRiver = isInPvpRiver(prevX, prevY);
  const nowBridge = isOnPvpBridge(player.x, player.y);
  const nowRiver = isInPvpRiver(player.x, player.y);

  if ((wasBridge && nowRiver) || (wasRiver && nowBridge)) {
    const tryXValid = !((wasBridge && isInPvpRiver(player.x, prevY)) || (wasRiver && isOnPvpBridge(player.x, prevY)));
    const tryYValid = !((wasBridge && isInPvpRiver(prevX, player.y)) || (wasRiver && isOnPvpBridge(prevX, player.y)));
    if (tryXValid) {
      player.y = prevY;
    } else if (tryYValid) {
      player.x = prevX;
    } else {
      player.x = prevX;
      player.y = prevY;
    }
  }
}
function rebuildObstacles(scene) {
  const activeRocks = ROCKS.map((r) => ({ x: r.x, y: r.y, radius: r.radius, kind: 'rock' }));
  const activeTrees = trees
    .filter((t) => t.state !== 'burned')
    .map((t) => ({ x: t.x, y: t.y, radius: t.radius, kind: 'tree', ref: t }));
  const activeCrates = crates
    .filter((c) => !c.destroyed)
    .map((c) => ({ x: c.x, y: c.y, radius: c.radius, kind: 'crate', ref: c }));
  scene.obstacles = [...activeRocks, ...activeTrees, ...activeCrates];
}

export function damagePvpPlayer(targetPlayer, ownerId, element, hitX, hitY, now, amount = 1) {
  if (state.activeSceneId !== 'pvp-arena') return false;
  if (!targetPlayer || targetPlayer.id === ownerId || targetPlayer.deadUntil > now) return false;

  targetPlayer.hp = Math.max(0, (targetPlayer.hp ?? 10) - amount);
  targetPlayer.hitUntil = now + 220;

  const hitId = `pvp:${targetPlayer.id}:${++state.bossHitCount}`;
  state.floatingDamage.set(hitId, {
    id: hitId,
    element,
    x: hitX,
    y: hitY,
    startTime: now,
    duration: 900
  });

  if (targetPlayer.hp <= 0) {
    targetPlayer.deadUntil = now + 2000;
    targetPlayer.isBeaming = false;
    targetPlayer.isCharging = false;
    targetPlayer.chargeRatio = 0;
    if (targetPlayer.id === state.myId) {
      state.isBeaming = false;
      state.chargeStartedAt = null;
      state.isAimingArc = false;
    }
  }
  return true;
}

export function hitPvpPropAt(x, y, radius, element, now) {
  if (state.activeSceneId !== 'pvp-arena') return false;

  for (const rock of ROCKS) {
    if (Math.hypot(x - rock.x, y - rock.y) <= rock.radius + radius) return true;
  }

  for (const tree of trees) {
    if (tree.state === 'burned') {
      if (element === 'earth' && tree.restoreAt === 0 && Math.hypot(x - tree.x, y - tree.y) <= tree.radius + radius) {
        tree.restoreAt = now + 3000;
        rebuildObstacles(pvpArenaScene);
        return true;
      }
      continue;
    }

    if (Math.hypot(x - tree.x, y - tree.y) <= tree.radius + radius) {
      if (element === 'fire') {
        if (tree.frozenUntil > now) {
          tree.frozenUntil = 0;
        } else if (tree.state === 'healthy') {
          tree.state = 'ignited';
          tree.ignitedAt = now;
        }
      } else if (element === 'water') {
        if (tree.state === 'ignited') {
          tree.state = 'healthy';
          tree.ignitedAt = 0;
        } else {
          tree.frozenUntil = now + 5000;
        }
      }
      rebuildObstacles(pvpArenaScene);
      return true;
    }
  }

  for (const crate of crates) {
    if (!crate.destroyed && Math.hypot(x - crate.x, y - crate.y) <= crate.radius + radius) {
      crate.destroyed = true;
      crate.respawnAt = now + 10000;
      rebuildObstacles(pvpArenaScene);
      return true;
    }
  }

  return false;
}

function drawPentagon(ctx, x, y, radius) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / 5;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawTree(ctx, tree, now) {
  ctx.save();
  if (tree.state === 'burned') {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (tree.restoreAt > now) {
      ctx.fillStyle = '#4ade80';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${((tree.restoreAt - now) / 1000).toFixed(1)}s`, tree.x, tree.y - 22);
    }
    ctx.restore();
    return;
  }

  const frozen = tree.frozenUntil > now;
  const ignited = tree.state === 'ignited';
  ctx.fillStyle = frozen ? '#38bdf8' : ignited ? '#f97316' : '#16a34a';
  ctx.strokeStyle = frozen ? '#e0f2fe' : ignited ? '#fef08a' : '#4ade80';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(tree.x, tree.y, tree.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (frozen || ignited) {
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const rem = frozen ? (tree.frozenUntil - now) / 1000 : Math.max(0, 1.5 - (now - tree.ignitedAt) / 1000);
    ctx.fillText(frozen ? `FROZEN ${rem.toFixed(1)}s` : `BURN ${rem.toFixed(1)}s`, tree.x, tree.y - tree.radius - 6);
  }
  ctx.restore();
}
export const pvpArenaScene = {
  id: 'pvp-arena',
  name: 'PvP River Arena',
  folder: 'Rooms',
  width: PVP_WIDTH,
  height: PVP_HEIGHT,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpeedMultiplier(player) {
    return isInPvpRiver(player.x, player.y) ? 0.3 : 1;
  },

  getSpawnPoint(index = 0) {
    const zone = RESPAWN_ZONES[index % RESPAWN_ZONES.length];
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * 35;
    return { x: zone.x + Math.cos(angle) * dist, y: zone.y + Math.sin(angle) * dist };
  },

  onEnter() {
    for (const t of trees) {
      t.state = 'healthy';
      t.ignitedAt = 0;
      t.frozenUntil = 0;
      t.restoreAt = 0;
    }
    for (const c of crates) {
      c.destroyed = false;
      c.respawnAt = 0;
    }
    rebuildObstacles(this);
  },

  update(now) {
    let dirty = false;
    for (const tree of trees) {
      if (tree.state === 'ignited' && now - tree.ignitedAt >= 1500) {
        tree.state = 'burned';
        tree.ignitedAt = 0;
        dirty = true;
      }
      if (tree.state === 'burned' && tree.restoreAt > 0 && now >= tree.restoreAt) {
        tree.state = 'healthy';
        tree.restoreAt = 0;
        dirty = true;
      }
    }
    for (const crate of crates) {
      if (crate.destroyed && now >= crate.respawnAt) {
        crate.destroyed = false;
        crate.respawnAt = 0;
        dirty = true;
      }
    }
    if (dirty) rebuildObstacles(this);

    let idx = 0;
    for (const player of state.players.values()) {
      if (player.deadUntil > 0 && now >= player.deadUntil) {
        const spawn = this.getSpawnPoint(idx);
        player.x = spawn.x;
        player.y = spawn.y;
        player.hp = 10;
        player.deadUntil = 0;
        player.petrifiedUntil = 0;
        if (player.id === state.myId) state.hasAuthoritativePlayerState = false;
      }
      idx++;
    }
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#181d26';
    ctx.fillRect(0, 0, this.width, this.height);

    // River
    ctx.save();
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 5;
    ctx.beginPath();
    RIVER_POINTS.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x - p.halfW, p.y) : ctx.lineTo(p.x - p.halfW, p.y)));
    for (let i = RIVER_POINTS.length - 1; i >= 0; i--) {
      const p = RIVER_POINTS[i];
      ctx.lineTo(p.x + p.halfW, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Bridges
    for (const b of BRIDGES) {
      ctx.save();
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = b.halfWidth * 2;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 3;
      const nx = -(b.y2 - b.y1) / Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
      const ny = (b.x2 - b.x1) / Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(b.x1 + nx * b.halfWidth * side, b.y1 + ny * b.halfWidth * side);
        ctx.lineTo(b.x2 + nx * b.halfWidth * side, b.y2 + ny * b.halfWidth * side);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Respawn zones
    for (const z of RESPAWN_ZONES) {
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Respawn', z.x, z.y);
      ctx.restore();
    }

    // Pentagon rocks
    for (const r of ROCKS) {
      ctx.save();
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      drawPentagon(ctx, r.x, r.y, r.radius);
      ctx.fill();
      ctx.stroke();
      if (r.size === 'big') {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Stone', r.x, r.y);
      }
      ctx.restore();
    }

    // Crates
    for (const c of crates) {
      if (c.destroyed) continue;
      ctx.save();
      ctx.fillStyle = '#ca8a04';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.fillRect(c.x - c.radius, c.y - c.radius, c.radius * 2, c.radius * 2);
      ctx.strokeRect(c.x - c.radius, c.y - c.radius, c.radius * 2, c.radius * 2);
      ctx.restore();
    }

    // Trees
    for (const t of trees) drawTree(ctx, t, now);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, this.width, this.height);
  },

  drawHud(ctx) {
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('ROOMS / PVP RIVER ARENA  •  4x Map  •  Friendly Fire ON (No Self-Damage)', 18, 14);
  },

  serialize(now) {
    return {
      trees: trees.map((t) => ({
        id: t.id,
        state: t.state,
        frozenFor: Math.max(0, t.frozenUntil - now),
        restoreIn: t.restoreAt > 0 ? Math.max(0, t.restoreAt - now) : 0
      })),
      crates: crates.map((c) => ({ id: c.id, destroyed: c.destroyed }))
    };
  },

  sync(data, now) {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data.trees)) {
      for (const item of data.trees) {
        const t = trees.find((tr) => tr.id === item?.id);
        if (!t) continue;
        t.state = item.state || 'healthy';
        t.frozenUntil = item.frozenFor > 0 ? now + item.frozenFor : 0;
        t.restoreAt = item.restoreIn > 0 ? now + item.restoreIn : 0;
      }
    }
    if (Array.isArray(data.crates)) {
      for (const item of data.crates) {
        const c = crates.find((cr) => cr.id === item?.id);
        if (c) c.destroyed = Boolean(item.destroyed);
      }
    }
    rebuildObstacles(this);
  }
};
