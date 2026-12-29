import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { applyElementStatus } from '../spells/status-effects.js';

const W = 1040;
const H = 680;
const PLATES = [
  { id: 0, x: 280, y: 180, r: 36, pressed: false },
  { id: 1, x: 280, y: 500, r: 36, pressed: false },
  { id: 2, x: 580, y: 340, r: 36, pressed: false }
];
// Low walls block walking (forcing Hounds around) while projectiles fly over
const LOW_WALLS = [
  { x: 280, y: 340, w: 150, h: 18 },
  { x: 430, y: 240, w: 18, h: 200 }
];
const DOOR = { x: 960, y: 270, w: 40, h: 140 };
const TURRET = { x: 930, y: 180 };

const pp = { doorTimer: 0, bullets: [], outcome: null, lastAt: 0, turretCd: 0 };

function blockLowWalls(ent, r) {
  ent.x = Math.max(r + 14, Math.min(W - r - 14, ent.x));
  ent.y = Math.max(r + 14, Math.min(H - r - 14, ent.y));
  for (const lw of LOW_WALLS) {
    const dx = Math.abs(ent.x - lw.x), dy = Math.abs(ent.y - lw.y);
    if (dx < lw.w / 2 + r && dy < lw.h / 2 + r) {
      const ox = lw.w / 2 + r - dx, oy = lw.h / 2 + r - dy;
      if (ox < oy) ent.x += ent.x >= lw.x ? ox : -ox;
      else ent.y += ent.y >= lw.y ? oy : -oy;
    }
  }
}

export const pressurePlatesScene = {
  id: 'pressure-plates',
  name: 'Pressure Plates',
  folder: 'Rooms',
  width: W,
  height: H,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpawnPoint(index = 0) {
    return { x: 110, y: 290 + (index % 2) * 100 };
  },

  onEnter(now = performance.now()) {
    pp.doorTimer = 0; pp.bullets = []; pp.outcome = null; pp.lastAt = now;
    this.targets = [
      { id: 'pp-hound-1', role: 'hound', x: 420, y: 140, radius: 16, speed: 150, hp: 8, maxHp: 8, cd: 0, statuses: {} },
      { id: 'pp-hound-2', role: 'hound', x: 420, y: 540, radius: 16, speed: 150, hp: 8, maxHp: 8, cd: 0, statuses: {} },
      { id: 'pp-shooter-1', role: 'shooter', x: 740, y: 160, radius: 16, speed: 115, hp: 6, maxHp: 6, cd: 1.2, statuses: {} },
      { id: 'pp-shooter-2', role: 'shooter', x: 740, y: 520, radius: 16, speed: 115, hp: 6, maxHp: 6, cd: 1.5, statuses: {} }
    ];
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target || target.hp <= 0) return { blocked: true };
    target.hp = Math.max(0, target.hp - 1);
    if (proj?.element === 'water') applyElementStatus(target, 'water', now, { slowMs: 3000 });
    if (proj?.element === 'earth') target.petrifiedUntil = now + 2200;
    if (target.hp <= 0) this.targets = this.targets.filter((t) => t.id !== target.id);
    return { dealt: 1 };
  },

  update(now) {
    if (this.targets.length === 0 && !pp.outcome) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - (pp.lastAt || now)) / 1000));
    pp.lastAt = now;

    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) { const sp = this.getSpawnPoint(idx); p.x = sp.x; p.y = sp.y; p.hp = 10; p.deadUntil = 0; }
      blockLowWalls(p, PLAYER_HIT_RADIUS);
      idx++;
    }
    if (pp.outcome === 'win') return;

    const alive = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    // Check 3 plates (weight = any player OR any enemy body)
    for (const pl of PLATES) {
      const pOn = alive.some((p) => Math.hypot(p.x - pl.x, p.y - pl.y) <= pl.r);
      const eOn = this.targets.some((e) => Math.hypot(e.x - pl.x, e.y - pl.y) <= pl.r);
      pl.pressed = pOn || eOn;
    }

    if (PLATES.every((pl) => pl.pressed)) {
      pp.doorTimer = 5.0; // Door opens for 5 seconds when all 3 plates are weighted
    } else {
      pp.doorTimer = Math.max(0, pp.doorTimer - dt);
    }

    // Reaching open door wins
    if (pp.doorTimer > 0 && alive.some((p) => p.x >= DOOR.x - 16 && Math.abs(p.y - (DOOR.y + DOOR.h / 2)) <= DOOR.h / 2)) {
      pp.outcome = 'win';
      return;
    }

    // Door turret sweeps the doorway while open
    pp.turretCd -= dt;
    if (pp.doorTimer > 0 && pp.turretCd <= 0) {
      pp.turretCd = 0.35;
      const sweepY = DOOR.y + ((now * 0.25) % DOOR.h);
      const ang = Math.atan2(sweepY - TURRET.y, DOOR.x - TURRET.x);
      pp.bullets.push({ x: TURRET.x, y: TURRET.y, vx: Math.cos(ang) * 430, vy: Math.sin(ang) * 430, r: 6, life: 1.0 });
    }

    // Enemy AI: Hounds chase nearest player onto plates; Shooters kite away from plates & punish players sitting on plates
    for (const e of this.targets) {
      if (e.petrifiedUntil > now || alive.length === 0) continue;
      const near = alive.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
      const d = Math.hypot(near.x - e.x, near.y - e.y);
      const spd = e.speed * ((e.statuses?.slowUntil || 0) > now ? 0.45 : 1);
      e.cd -= dt;

      if (e.role === 'hound') {
        if (d > 24) { e.x += ((near.x - e.x) / d) * spd * dt; e.y += ((near.y - e.y) / d) * spd * dt; }
        if (d <= 34 && e.cd <= 0 && !state.shields.has(near.id)) { e.cd = 1.4; near.hp = Math.max(0, near.hp - 2); if (near.hp <= 0) near.deadUntil = now + 2500; }
      } else {
        // Shooters avoid plates and keep range
        const goalX = d < 280 ? e.x + 80 : near.x + 260;
        const gDist = Math.hypot(goalX - e.x, near.y - e.y) || 1;
        e.x += ((goalX - e.x) / gDist) * spd * dt;
        e.y += ((near.y - e.y) / gDist) * spd * dt;
        if (e.cd <= 0 && d < 520) {
          e.cd = 1.6;
          const a = Math.atan2(near.y - e.y, near.x - e.x);
          pp.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 370, vy: Math.sin(a) * 370, r: 6, life: 1.6 });
        }
      }
      blockLowWalls(e, e.radius);
    }

    for (let i = pp.bullets.length - 1; i >= 0; i--) {
      const b = pp.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const hitWall = Array.from(state.walls.values()).some((w) => !w.passable && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      const hitP = alive.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP && !state.shields.has(hitP.id)) { hitP.hp = Math.max(0, hitP.hp - 2); if (hitP.hp <= 0) hitP.deadUntil = now + 2500; }
      if (b.life <= 0 || hitWall || hitP) pp.bullets.splice(i, 1);
    }
  },

  drawFloor(ctx) {
    ctx.fillStyle = '#141824'; ctx.fillRect(0, 0, W, H);
    for (const pl of PLATES) {
      ctx.beginPath(); ctx.arc(pl.x, pl.y, pl.r, 0, Math.PI * 2);
      ctx.fillStyle = pl.pressed ? 'rgba(74, 222, 128, 0.35)' : 'rgba(51, 65, 85, 0.5)'; ctx.fill();
      ctx.strokeStyle = pl.pressed ? '#4ade80' : '#94a3b8'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.fillStyle = '#334155';
    for (const lw of LOW_WALLS) ctx.fillRect(lw.x - lw.w / 2, lw.y - lw.h / 2, lw.w, lw.h);

    ctx.fillStyle = pp.doorTimer > 0 ? '#22c55e' : '#ef4444';
    ctx.fillRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h);

    ctx.beginPath(); ctx.arc(TURRET.x, TURRET.y, 14, 0, Math.PI * 2); ctx.fillStyle = '#dc2626'; ctx.fill();
    for (const e of this.targets) {
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'hound' ? '#d97706' : '#e11d48'; ctx.fill();
    }
    for (const b of pp.bullets) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = '#fca5a5'; ctx.fill(); }
  },

  drawHud(ctx) {
    const count = PLATES.filter((p) => p.pressed).length;
    ctx.fillStyle = pp.outcome === 'win' ? '#4ade80' : '#fbbf24';
    ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(pp.outcome === 'win' ? 'DOOR ESCAPED — ROOM CLEARED!' : `ROOMS / PRESSURE PLATES  •  Plates: ${count}/3  •  Door Window: ${pp.doorTimer.toFixed(1)}s`, 18, 14);
  },

  serialize() { return { plates: PLATES.map((p) => p.pressed), doorTimer: pp.doorTimer, bullets: pp.bullets, outcome: pp.outcome, targets: this.targets }; },
  sync(d) {
    if (!d) return;
    if (Array.isArray(d.plates)) d.plates.forEach((v, i) => { if (PLATES[i]) PLATES[i].pressed = v; });
    pp.doorTimer = d.doorTimer ?? 0;
    if (Array.isArray(d.bullets)) pp.bullets = d.bullets;
    pp.outcome = d.outcome ?? null;
    if (Array.isArray(d.targets)) this.targets = d.targets;
  }
};

