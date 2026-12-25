import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';

const ESCORT_WIDTH = 3200;
const ESCORT_HEIGHT = 950;

const RAIL_POINTS = [
  { x: 180, y: 475 },
  { x: 650, y: 475 },
  { x: 1050, y: 340 },
  { x: 1550, y: 340 },
  { x: 1950, y: 610 },
  { x: 2450, y: 610 },
  { x: 2980, y: 475 }
];

const STATIC_BOXES = [
  { x: 1080, y: 40, w: 35, h: 155, kind: 'wall' },
  { x: 1470, y: 40, w: 35, h: 155, kind: 'wall' },
  { x: 1980, y: ESCORT_HEIGHT - 195, w: 35, h: 155, kind: 'wall' },
  { x: 2370, y: ESCORT_HEIGHT - 195, w: 35, h: 155, kind: 'wall' },
  { x: 780, y: 260, w: 45, h: 45, kind: 'pillar' },
  { x: 1720, y: 450, w: 45, h: 45, kind: 'pillar' },
  { x: 2620, y: 380, w: 45, h: 45, kind: 'pillar' }
];

const BALCONIES = [
  { x: 760, y: 55, w: 240, h: 110, sniperX: 880, sniperY: 110 },
  { x: 1580, y: 55, w: 260, h: 110, sniperX: 1710, sniperY: 110 },
  { x: 1520, y: ESCORT_HEIGHT - 165, w: 280, h: 110, sniperX: 1660, sniperY: ESCORT_HEIGHT - 110 },
  { x: 2480, y: ESCORT_HEIGHT - 165, w: 260, h: 110, sniperX: 2610, sniperY: ESCORT_HEIGHT - 110 }
];

const POCKETS = [
  { x: 1115, y: 45, w: 355, h: 145, label: 'BLIND POCKET 1' },
  { x: 2015, y: ESCORT_HEIGHT - 190, w: 355, h: 145, label: 'BLIND POCKET 2' }
];

const SOLID_RECTS = [...STATIC_BOXES, ...BALCONIES];

function calcRailLength() {
  let len = 0;
  for (let i = 0; i < RAIL_POINTS.length - 1; i++) {
    len += Math.hypot(RAIL_POINTS[i + 1].x - RAIL_POINTS[i].x, RAIL_POINTS[i + 1].y - RAIL_POINTS[i].y);
  }
  return len;
}

const TOTAL_RAIL_LENGTH = calcRailLength();

function circleRectCollide(cx, cy, cr, rx, ry, rw, rh) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < cr * cr;
}

function resolveCircleRect(ent, radius, rect) {
  const closestX = Math.max(rect.x, Math.min(ent.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(ent.y, rect.y + rect.h));
  const dx = ent.x - closestX;
  const dy = ent.y - closestY;
  const dist = Math.hypot(dx, dy);
  if (dist < radius && dist > 0.0001) {
    const overlap = radius - dist;
    ent.x += (dx / dist) * overlap;
    ent.y += (dy / dist) * overlap;
  }
}

function castSniperRay(x1, y1, x2, y2, alivePlayers) {
  let bestT = 1.0;
  let hit = null;

  const checkBox = (box, type) => {
    const edges = [
      [box.x, box.y, box.x + box.w, box.y],
      [box.x + box.w, box.y, box.x + box.w, box.y + box.h],
      [box.x + box.w, box.y + box.h, box.x, box.y + box.h],
      [box.x, box.y + box.h, box.x, box.y]
    ];
    for (const [x3, y3, x4, y4] of edges) {
      const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
      if (denom === 0) continue;
      const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
      const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
      if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1 && ua < bestT) {
        bestT = ua;
        hit = { type, obj: box };
      }
    }
  };

  for (const w of STATIC_BOXES) checkBox(w, 'wall');

  for (const [wallId, wall] of state.walls) {
    if (wall.element !== 'water') continue;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((wall.x - x1) * dx + (wall.y - y1) * dy) / len2));
    const px = x1 + t * dx;
    const py = y1 + t * dy;
    if (Math.hypot(wall.x - px, wall.y - py) <= wall.radius + 4 && t < bestT) {
      bestT = t;
      hit = { type: 'iceWall', wallId, obj: wall };
    }
  }

  for (const p of alivePlayers) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / len2));
    const px = x1 + t * dx;
    const py = y1 + t * dy;
    if (Math.hypot(p.x - px, p.y - py) <= PLAYER_HIT_RADIUS && t < bestT) {
      bestT = t;
      hit = { type: 'player', obj: p };
    }
  }

  return { x: x1 + (x2 - x1) * bestT, y: y1 + (y2 - y1) * bestT, hit };
}
let relic = null;
let snipers = [];
let enemyBullets = [];
let spawnTimer = 1.5;
let outcome = null; // null | 'win' | 'lose'
let lastUpdateAt = 0;
let nextEnemyId = 1;

function createRelic() {
  return {
    x: RAIL_POINTS[0].x,
    y: RAIL_POINTS[0].y,
    r: 22,
    hp: 300,
    maxHp: 300,
    segment: 0,
    speed: 44,
    blocked: false,
    traveled: 0,
    hitUntil: 0
  };
}

function makeEnemy(role, x, y) {
  const isHound = role === 'hound';
  return {
    id: `escort-${role}-${nextEnemyId++}`,
    role,
    x,
    y,
    radius: isHound ? 15 : 16,
    speed: isHound ? 145 : 125,
    hp: isHound ? 3 : 3,
    maxHp: 3,
    cdUntil: 0,
    hitUntil: 0
  };
}

export const escortRelicScene = {
  id: 'escort-relic',
  name: 'Escort Relic',
  folder: 'Rooms',
  width: ESCORT_WIDTH,
  height: ESCORT_HEIGHT,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpawnPoint(index = 0) {
    return { x: 240, y: 420 + (index % 2) * 110 };
  },

  onEnter(now = performance.now()) {
    relic = createRelic();
    snipers = BALCONIES.map((b, i) => ({
      id: i,
      x: b.sniperX,
      y: b.sniperY,
      r: 16,
      aimTimer: 0,
      maxAim: 2.3,
      targetPos: null
    }));
    enemyBullets = [];
    spawnTimer = 1.5;
    outcome = null;
    lastUpdateAt = now;
    this.obstacles = [];
    this.targets = [makeEnemy('hound', 680, 320), makeEnemy('shooter', 740, 220)];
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
    if (!relic) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - (lastUpdateAt || now)) / 1000));
    lastUpdateAt = now;

    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        p.x = Math.max(120, relic.x - 90);
        p.y = relic.y;
        p.hp = 10;
        p.deadUntil = 0;
        p.petrifiedUntil = 0;
      }
      for (const rect of SOLID_RECTS) resolveCircleRect(p, PLAYER_HIT_RADIUS, rect);
    }

    if (outcome) return;

    const alivePlayers = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    // Relic movement along rail
    const stopRadius = relic.r + 26;
    relic.blocked = this.targets.some((e) => Math.hypot(e.x - relic.x, e.y - relic.y) <= stopRadius);

    if (!relic.blocked && relic.segment < RAIL_POINTS.length - 1) {
      const target = RAIL_POINTS[relic.segment + 1];
      const dx = target.x - relic.x;
      const dy = target.y - relic.y;
      const dist = Math.hypot(dx, dy);
      const step = relic.speed * dt;

      if (dist <= step) {
        relic.x = target.x;
        relic.y = target.y;
        relic.traveled += dist;
        relic.segment++;
        if (relic.segment >= RAIL_POINTS.length - 1) {
          outcome = 'win';
          return;
        }
      } else {
        relic.x += (dx / dist) * step;
        relic.y += (dy / dist) * step;
        relic.traveled += step;
      }
    }

    // Periodic waves ahead of Relic
    spawnTimer -= dt;
    if (spawnTimer <= 0 && this.targets.length < 8) {
      spawnTimer = 5.5;
      const aheadX = Math.min(ESCORT_WIDTH - 140, relic.x + 380 + Math.random() * 240);
      const topSide = Math.random() < 0.5;
      const spawnY = topSide ? 220 : ESCORT_HEIGHT - 220;
      this.targets.push(makeEnemy('hound', aheadX, spawnY));
      this.targets.push(makeEnemy('shooter', aheadX + 75, topSide ? 265 : ESCORT_HEIGHT - 265));
    }
    // Update Hounds & Shooters
    for (const e of this.targets) {
      if (e.role === 'hound') {
        const dx = relic.x - e.x;
        const dy = relic.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > relic.r + e.radius + 4) {
          e.x += (dx / dist) * e.speed * dt;
          e.y += (dy / dist) * e.speed * dt;
        } else if (now >= e.cdUntil) {
          e.cdUntil = now + 850;
          relic.hp = Math.max(0, relic.hp - 12);
          relic.hitUntil = now + 180;
        }
      } else if (e.role === 'shooter') {
        let nearest = null;
        let bestDist = Infinity;
        for (const p of alivePlayers) {
          const d = Math.hypot(p.x - e.x, p.y - e.y);
          if (d < bestDist) { bestDist = d; nearest = p; }
        }
        if (nearest) {
          const dx = nearest.x - e.x;
          const dy = nearest.y - e.y;
          if (bestDist < 220) {
            e.x -= (dx / bestDist) * e.speed * dt;
            e.y -= (dy / bestDist) * e.speed * dt;
          } else if (bestDist > 340) {
            e.x += (dx / bestDist) * (e.speed * 0.75) * dt;
            e.y += (dy / bestDist) * (e.speed * 0.75) * dt;
          }
          if (bestDist < 480 && now >= e.cdUntil) {
            e.cdUntil = now + 1650;
            const ang = Math.atan2(dy, dx);
            enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 340, vy: Math.sin(ang) * 340, r: 5 });
          }
        }
      }

      for (const rect of SOLID_RECTS) resolveCircleRect(e, e.radius, rect);
      resolveSceneObstacleCollisions(e, e.radius);
    }

    // Balcony Snipers targeting Relic
    for (const s of snipers) {
      if (Math.hypot(relic.x - s.x, relic.y - s.y) > 760) {
        s.aimTimer = 0;
        s.targetPos = null;
        continue;
      }
      const ray = castSniperRay(s.x, s.y, relic.x, relic.y, alivePlayers);
      const canAim = !ray.hit || ray.hit.type === 'player' || ray.hit.type === 'iceWall';
      if (canAim) {
        s.targetPos = { x: ray.x, y: ray.y };
        s.aimTimer += dt;
        if (s.aimTimer >= s.maxAim) {
          s.aimTimer = 0;
          if (!ray.hit) {
            relic.hp = Math.max(0, relic.hp - 36);
            relic.hitUntil = now + 220;
          } else if (ray.hit.type === 'iceWall') {
            state.walls.delete(ray.hit.wallId);
          } else if (ray.hit.type === 'player') {
            const p = ray.hit.obj;
            if (!state.shields.has(p.id)) {
              p.hp = Math.max(0, (p.hp ?? 10) - 3);
              p.hitUntil = now + 220;
              if (p.hp <= 0) p.deadUntil = now + 2000;
            }
          }
        }
      } else {
        s.aimTimer = Math.max(0, s.aimTimer - dt * 1.5);
        s.targetPos = null;
      }
    }

    // Enemy Projectiles
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const hitWall = SOLID_RECTS.some((r) => circleRectCollide(b.x, b.y, b.r, r.x, r.y, r.w, r.h))
        || Array.from(state.walls.values()).some((w) => w.element === 'water' && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      if (hitWall || b.x < 0 || b.x > ESCORT_WIDTH || b.y < 0 || b.y > ESCORT_HEIGHT) {
        enemyBullets.splice(i, 1);
        continue;
      }
      const hitP = alivePlayers.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP) {
        if (!state.shields.has(hitP.id)) {
          hitP.hp = Math.max(0, (hitP.hp ?? 10) - 1);
          hitP.hitUntil = now + 180;
          if (hitP.hp <= 0) hitP.deadUntil = now + 2000;
        }
        enemyBullets.splice(i, 1);
      }
    }

    if (relic.hp <= 0) outcome = 'lose';
  },

  drawFloor(ctx, now) {
    if (!relic) return;
    ctx.fillStyle = '#141923';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = '#1e2634';
    ctx.lineWidth = 1;
    for (let x = 0; x < this.width; x += 50) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke();
    }
    for (let y = 0; y < this.height; y += 50) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke();
    }

    // Blind Pockets
    for (const pk of POCKETS) {
      ctx.fillStyle = 'rgba(56, 178, 172, 0.08)';
      ctx.fillRect(pk.x, pk.y, pk.w, pk.h);
      ctx.strokeStyle = 'rgba(56, 178, 172, 0.35)';
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(pk.x, pk.y, pk.w, pk.h);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(129, 230, 217, 0.45)';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(pk.label, pk.x + 14, pk.y + 24);
    }

    // Rail Track & Exit Door
    ctx.strokeStyle = '#4a5568';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    RAIL_POINTS.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();

    ctx.strokeStyle = '#ecc94b';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    const endPt = RAIL_POINTS[RAIL_POINTS.length - 1];
    ctx.fillStyle = '#2f855a';
    ctx.fillRect(endPt.x - 10, endPt.y - 55, 36, 110);
    ctx.fillStyle = '#c6f6d5';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText('DOOR', endPt.x - 6, endPt.y - 62);

    // Static Walls & Pillars
    ctx.fillStyle = '#2d3748';
    ctx.strokeStyle = '#4a5568';
    ctx.lineWidth = 2;
    for (const w of STATIC_BOXES) {
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    }

    // Sniper Balconies
    for (const b of BALCONIES) {
      ctx.fillStyle = '#232738';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = '#805ad5';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#b794f4';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('SNIPER BALCONY', b.x + 10, b.y + 18);
    }

    // Snipers & Laser Sights
    for (const s of snipers) {
      if (s.targetPos) {
        const ratio = s.aimTimer / s.maxAim;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.targetPos.x, s.targetPos.y);
        ctx.strokeStyle = `rgba(245, 101, 101, ${0.25 + ratio * 0.75})`;
        ctx.lineWidth = 1.5 + ratio * 3.5;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = '#9b2c2c';
      ctx.fill();
      ctx.strokeStyle = '#feb2b2';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Escort Relic
    ctx.beginPath();
    ctx.arc(relic.x, relic.y, relic.r + 26, 0, Math.PI * 2);
    ctx.strokeStyle = relic.blocked ? 'rgba(252, 129, 129, 0.45)' : 'rgba(56, 178, 172, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(relic.x, relic.y, relic.r, 0, Math.PI * 2);
    ctx.fillStyle = relic.hitUntil > now ? '#f87171' : '#319795';
    ctx.fill();
    ctx.strokeStyle = '#e6fffa';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Relic HP Bar
    ctx.fillStyle = '#1a202c';
    ctx.fillRect(relic.x - 24, relic.y - relic.r - 12, 48, 5);
    ctx.fillStyle = '#38b2ac';
    ctx.fillRect(relic.x - 24, relic.y - relic.r - 12, 48 * (relic.hp / relic.maxHp), 5);

    // Enemies & Bullets
    for (const e of this.targets) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'hound' ? '#dd6b20' : '#e53e3e';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    for (const b of enemyBullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = '#fc8181';
      ctx.fill();
    }

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, this.width, this.height);
  },

  drawHud(ctx) {
    if (!relic) return;
    const pct = Math.min(100, Math.round((relic.traveled / TOTAL_RAIL_LENGTH) * 100));
    ctx.fillStyle = outcome === 'win' ? '#4ade80' : outcome === 'lose' ? '#f87171' : '#38bdf8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 15px system-ui, sans-serif';
    const status = outcome === 'win'
      ? 'RELIC ESCORTED TO THE DOOR!'
      : outcome === 'lose'
        ? 'RELIC DESTROYED — SWITCH ROOM TO RETRY'
        : `ROOMS / ESCORT RELIC  •  Relic HP: ${Math.ceil(relic.hp)}/${relic.maxHp}  •  Progress: ${pct}%${relic.blocked ? ' (BLOCKED!)' : ''}`;
    ctx.fillText(status, 18, 14);
  },

  serialize() {
    return {
      relic,
      outcome,
      targets: this.targets.map((e) => ({ id: e.id, role: e.role, x: e.x, y: e.y, hp: e.hp })),
      snipers: snipers.map((s) => ({ id: s.id, aimTimer: s.aimTimer, targetPos: s.targetPos }))
    };
  },

  sync(data) {
    if (!data || typeof data !== 'object') return;
    if (data.relic && relic) Object.assign(relic, data.relic);
    if ('outcome' in data) outcome = data.outcome;
    if (Array.isArray(data.targets)) {
      this.targets = data.targets.map((item) => ({ radius: item.role === 'hound' ? 15 : 16, maxHp: 3, ...item }));
    }
    if (Array.isArray(data.snipers)) {
      for (const item of data.snipers) {
        const s = snipers.find((sn) => sn.id === item?.id);
        if (s) { s.aimTimer = item.aimTimer || 0; s.targetPos = item.targetPos || null; }
      }
    }
  }
};
