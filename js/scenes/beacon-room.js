import { PLAYER_HIT_RADIUS, PLAYER_SIZE } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';

const BEACON_WIDTH = 2400;
const BEACON_HEIGHT = 1600;
const CENTER = { x: BEACON_WIDTH / 2, y: BEACON_HEIGHT / 2, r: 145 };
const SPAWN = { x: 190, y: BEACON_HEIGHT / 2 };
const EXIT = { x: BEACON_WIDTH - 170, y: BEACON_HEIGHT / 2, r: 90 };

const CHASMS = [
  { x: 580, y: 180, w: 180, h: BEACON_HEIGHT - 360 },
  { x: BEACON_WIDTH - 760, y: 180, w: 180, h: BEACON_HEIGHT - 360 }
];

const BRIDGES = [
  { x: 565, y: 365, w: 210, h: 85 },
  { x: 565, y: BEACON_HEIGHT - 450, w: 210, h: 85 },
  { x: BEACON_WIDTH - 775, y: 365, w: 210, h: 85 },
  { x: BEACON_WIDTH - 775, y: BEACON_HEIGHT - 450, w: 210, h: 85 }
];

const BASE_TRAPS = [
  ...BRIDGES.map((b, i) => ({ x: b.x + 65, y: b.y + 8, w: 80, h: b.h - 16, phaseOffset: i * 1.1 })),
  { x: 630, y: 60, w: 80, h: 85, phaseOffset: 0.5 },
  { x: 630, y: BEACON_HEIGHT - 145, w: 80, h: 85, phaseOffset: 2.0 },
  { x: BEACON_WIDTH - 710, y: 60, w: 80, h: 85, phaseOffset: 1.5 },
  { x: BEACON_WIDTH - 710, y: BEACON_HEIGHT - 145, w: 80, h: 85, phaseOffset: 0.2 }
];

const TRAP_PERIOD_SEC = 3.6;
const TRAP_ACTIVE_RATIO = 0.42;

function rectCircleCollide(rx, ry, rw, rh, cx, cy, cr) {
  const testX = Math.max(rx, Math.min(cx, rx + rw));
  const testY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - testX;
  const dy = cy - testY;
  return dx * dx + dy * dy <= cr * cr;
}

function isOverChasm(x, y, r = 0) {
  for (const b of BRIDGES) {
    if (x >= b.x - r * 0.4 && x <= b.x + b.w + r * 0.4 && y >= b.y - r * 0.4 && y <= b.y + b.h + r * 0.4) {
      return false;
    }
  }
  return CHASMS.some((c) => rectCircleCollide(c.x, c.y, c.w, c.h, x, y, r));
}

function buildPillars() {
  const list = [];
  const ringCount = 10;
  const ringRadius = 330;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2;
    if (Math.abs(Math.cos(a)) > 0.92 || Math.abs(Math.sin(a)) > 0.92) continue;
    const px = CENTER.x + Math.cos(a) * ringRadius;
    const py = CENTER.y + Math.sin(a) * ringRadius;
    if (!isOverChasm(px, py, 50)) list.push({ x: px, y: py, radius: 32, kind: 'pillar' });
  }
  const extra = [
    { x: 390, y: 450, radius: 34 }, { x: 390, y: BEACON_HEIGHT - 450, radius: 34 },
    { x: 930, y: 300, radius: 34 }, { x: 930, y: BEACON_HEIGHT - 300, radius: 34 },
    { x: BEACON_WIDTH - 930, y: 300, radius: 34 }, { x: BEACON_WIDTH - 930, y: BEACON_HEIGHT - 300, radius: 34 }
  ];
  for (const p of extra) {
    if (!isOverChasm(p.x, p.y, p.radius + 16)) list.push({ ...p, kind: 'pillar' });
  }
  return list;
}

function getMeleeWaypoint(ex, ey, tx, ty) {
  for (const c of CHASMS) {
    const left = c.x - 30;
    const right = c.x + c.w + 30;
    if ((ex < left && tx > right) || (ex > right && tx < left)) {
      const midX = c.x + c.w / 2;
      const passes = [
        { x: midX, y: 100 },
        { x: midX, y: 407 },
        { x: midX, y: BEACON_HEIGHT - 407 },
        { x: midX, y: BEACON_HEIGHT - 100 }
      ];
      let best = passes[0];
      let bestDist = Infinity;
      for (const pt of passes) {
        const d = Math.hypot(ex - pt.x, ey - pt.y) + Math.hypot(tx - pt.x, ty - pt.y);
        if (d < bestDist) { bestDist = d; best = pt; }
      }
      return best;
    }
  }
  return { x: tx, y: ty };
}

let charge = 0;
let won = false;
let lastUpdateAt = 0;
let enemyBullets = [];

function createBeaconEnemies() {
  return [
    {
      id: 'beacon-melee', role: 'melee', name: 'Vanguard',
      x: CENTER.x, y: CENTER.y - 390, radius: 22, speed: 195,
      hp: 8, maxHp: 8, cdUntil: 0, hitUntil: 0
    },
    {
      id: 'beacon-shooter', role: 'shooter', name: 'Gunner',
      x: CENTER.x + 360, y: CENTER.y + 240, radius: 21, speed: 105,
      hp: 6, maxHp: 6, cdUntil: 0, hitUntil: 0
    },
    {
      id: 'beacon-sniper', role: 'sniper', name: 'Sniper',
      x: BEACON_WIDTH - 260, y: 240, radius: 23, speed: 0,
      hp: 7, maxHp: 7, aimTime: 0, aimAngle: Math.PI, locked: false, hitUntil: 0
    }
  ];
}
function enforcePlayerChasmBarrier(player) {
  if (!player || !isOverChasm(player.x, player.y, PLAYER_HIT_RADIUS * 0.7)) return;
  const safeX = Number.isFinite(player.lastSafeX) ? player.lastSafeX : SPAWN.x;
  const safeY = Number.isFinite(player.lastSafeY) ? player.lastSafeY : SPAWN.y;
  if (!isOverChasm(player.x, safeY, PLAYER_HIT_RADIUS * 0.7)) {
    player.y = safeY;
  } else if (!isOverChasm(safeX, player.y, PLAYER_HIT_RADIUS * 0.7)) {
    player.x = safeX;
  } else {
    player.x = safeX;
    player.y = safeY;
  }
}

export const beaconRoomScene = {
  id: 'beacon',
  name: 'Beacon',
  folder: 'Rooms',
  width: BEACON_WIDTH,
  height: BEACON_HEIGHT,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpawnPoint(index = 0) {
    return { x: SPAWN.x, y: SPAWN.y + (index % 3 - 1) * 48 };
  },

  onEnter() {
    charge = 0;
    won = false;
    lastUpdateAt = performance.now();
    enemyBullets = [];
    this.obstacles = buildPillars();
    this.targets = createBeaconEnemies();
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target || target.hp <= 0) return;
    target.hp = Math.max(0, target.hp - 1);
    target.hitUntil = now + 180;
    if (target.hp <= 0) {
      this.targets = this.targets.filter((t) => t.id !== target.id);
    }
  },

  update(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - (lastUpdateAt || now)) / 1000));
    lastUpdateAt = now;

    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        p.x = SPAWN.x;
        p.y = SPAWN.y;
        p.hp = 10;
        p.deadUntil = 0;
        p.petrifiedUntil = 0;
      }
      enforcePlayerChasmBarrier(p);
      if (!isOverChasm(p.x, p.y, PLAYER_HIT_RADIUS * 0.7)) {
        p.lastSafeX = p.x;
        p.lastSafeY = p.y;
      }
    }

    const alivePlayers = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));
    const sec = now / 1000;

    // Timed traps on bridges and flanks
    for (const tr of BASE_TRAPS) {
      const active = ((sec + tr.phaseOffset) % TRAP_PERIOD_SEC) < TRAP_PERIOD_SEC * TRAP_ACTIVE_RATIO;
      if (!active) continue;
      for (const p of alivePlayers) {
        if (rectCircleCollide(tr.x, tr.y, tr.w, tr.h, p.x, p.y, PLAYER_HIT_RADIUS) && now >= (p.trapTickUntil || 0)) {
          p.trapTickUntil = now + 450;
          p.hp = Math.max(0, (p.hp ?? 10) - 1);
          p.hitUntil = now + 180;
          if (p.hp <= 0) p.deadUntil = now + 2000;
        }
      }
    }

    // Central Beacon charging
    const anyInCenter = alivePlayers.some((p) => Math.hypot(p.x - CENTER.x, p.y - CENTER.y) <= CENTER.r);
    if (anyInCenter) charge = Math.min(100, charge + 7.5 * dt);
    else if (!won) charge = Math.max(0, charge - 3.5 * dt);

    if (charge >= 100 && alivePlayers.some((p) => Math.hypot(p.x - EXIT.x, p.y - EXIT.y) <= EXIT.r)) {
      won = true;
    }

    // Update the 3 enemies
    for (const e of this.targets) {
      let nearest = null;
      let bestDist = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < bestDist) { bestDist = d; nearest = p; }
      }
      if (!nearest) continue;

      if (e.role === 'melee') {
        const wp = getMeleeWaypoint(e.x, e.y, nearest.x, nearest.y);
        const ang = Math.atan2(wp.y - e.y, wp.x - e.x);
        const nx = e.x + Math.cos(ang) * e.speed * dt;
        const ny = e.y + Math.sin(ang) * e.speed * dt;
        if (!isOverChasm(nx, e.y, e.radius)) e.x = nx;
        if (!isOverChasm(e.x, ny, e.radius)) e.y = ny;
        resolveSceneObstacleCollisions(e, e.radius);
        if (bestDist <= e.radius + PLAYER_HIT_RADIUS + 8 && now >= e.cdUntil) {
          e.cdUntil = now + 900;
          nearest.hp = Math.max(0, (nearest.hp ?? 10) - 1);
          nearest.hitUntil = now + 180;
          if (nearest.hp <= 0) nearest.deadUntil = now + 2000;
        }
      } else if (e.role === 'shooter') {
        if (bestDist < 850 && now >= e.cdUntil) {
          e.cdUntil = now + 1400;
          const ang = Math.atan2(nearest.y - e.y, nearest.x - e.x);
          enemyBullets.push({ x: e.x + Math.cos(ang) * 26, y: e.y + Math.sin(ang) * 26, vx: Math.cos(ang) * 420, vy: Math.sin(ang) * 420, r: 6 });
        }
      } else if (e.role === 'sniper') {
        if (bestDist < 1350) {
          e.locked = true;
          e.aimTime += dt;
          e.aimAngle = Math.atan2(nearest.y - e.y, nearest.x - e.x);
          if (e.aimTime >= 2.2) {
            e.aimTime = 0;
            enemyBullets.push({ x: e.x + Math.cos(e.aimAngle) * 28, y: e.y + Math.sin(e.aimAngle) * 28, vx: Math.cos(e.aimAngle) * 1050, vy: Math.sin(e.aimAngle) * 1050, r: 5 });
          }
        } else {
          e.locked = false;
          e.aimTime = Math.max(0, e.aimTime - dt);
        }
      }
    }

    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < 0 || b.x > BEACON_WIDTH || b.y < 0 || b.y > BEACON_HEIGHT || this.obstacles.some((o) => Math.hypot(b.x - o.x, b.y - o.y) <= o.radius + b.r)) {
        enemyBullets.splice(i, 1);
        continue;
      }
      const hitP = alivePlayers.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP) {
        hitP.hp = Math.max(0, (hitP.hp ?? 10) - 1);
        hitP.hitUntil = now + 180;
        if (hitP.hp <= 0) hitP.deadUntil = now + 2000;
        enemyBullets.splice(i, 1);
      }
    }
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#141824';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.fillStyle = '#07090e';
    for (const c of CHASMS) {
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = '#29324d';
      ctx.lineWidth = 3;
      ctx.strokeRect(c.x, c.y, c.w, c.h);
    }

    for (const b of BRIDGES) {
      ctx.fillStyle = '#262d42';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#4a567d';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }

    const sec = now / 1000;
    for (const tr of BASE_TRAPS) {
      const active = ((sec + tr.phaseOffset) % TRAP_PERIOD_SEC) < TRAP_PERIOD_SEC * TRAP_ACTIVE_RATIO;
      ctx.fillStyle = active ? 'rgba(239, 83, 80, 0.72)' : 'rgba(239, 83, 80, 0.16)';
      ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
      ctx.strokeStyle = active ? '#ff8a80' : '#5c2b2b';
      ctx.strokeRect(tr.x, tr.y, tr.w, tr.h);
    }

    // Central Beacon Zone
    ctx.beginPath();
    ctx.arc(CENTER.x, CENTER.y, CENTER.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(79, 195, 247, 0.12)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#4fc3f7';
    ctx.stroke();

    if (charge > 0) {
      ctx.beginPath();
      ctx.arc(CENTER.x, CENTER.y, CENTER.r * (charge / 100), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(102, 187, 106, 0.24)';
      ctx.fill();
    }

    // Exit Zone
    ctx.beginPath();
    ctx.arc(EXIT.x, EXIT.y, EXIT.r, 0, Math.PI * 2);
    ctx.fillStyle = charge >= 100 ? 'rgba(102, 187, 106, 0.35)' : 'rgba(120, 130, 150, 0.12)';
    ctx.fill();
    ctx.strokeStyle = charge >= 100 ? '#66bb6a' : '#546e7a';
    ctx.stroke();

    for (const p of this.obstacles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#37415c';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#5c6b94';
      ctx.stroke();
    }

    for (const e of this.targets) {
      if (e.role === 'sniper' && e.locked) {
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimAngle) * 1350, e.y + Math.sin(e.aimAngle) * 1350);
        ctx.strokeStyle = `rgba(255, 23, 68, ${0.2 + (e.aimTime / 2.2) * 0.7})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'melee' ? '#ff7043' : (e.role === 'shooter' ? '#ab47bc' : '#ff1744');
      ctx.fill();
    }

    for (const b of enemyBullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = '#ff5252';
      ctx.fill();
    }

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, this.width, this.height);
  },

  drawHud(ctx) {
    ctx.fillStyle = won ? '#4ade80' : '#38bdf8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 15px system-ui, sans-serif';
    const status = won
      ? 'BEACON CAPTURED & EXIT REACHED!'
      : (charge >= 100 ? 'BEACON 100% — REACH THE EXIT ON THE RIGHT!' : `ROOMS / BEACON  •  Charge: ${Math.floor(charge)}%`);
    ctx.fillText(status, 18, 14);
  },

  serialize() {
    return {
      charge,
      won,
      targets: this.targets.map((e) => ({ id: e.id, role: e.role, x: e.x, y: e.y, hp: e.hp, aimAngle: e.aimAngle, aimTime: e.aimTime, locked: e.locked }))
    };
  },

  sync(data) {
    if (!data || typeof data !== 'object') return;
    if (Number.isFinite(data.charge)) charge = data.charge;
    if (typeof data.won === 'boolean') won = data.won;
    if (Array.isArray(data.targets)) {
      this.targets = data.targets.map((item) => ({
        radius: item.role === 'sniper' ? 23 : (item.role === 'melee' ? 22 : 21),
        maxHp: 8,
        ...item
      }));
    }
  }
};
