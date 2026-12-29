import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { applyElementStatus } from '../spells/status-effects.js';

const W = 1560;
const H = 560;
const ALCOVES = Array.of(
  { x: 460, y: 40, w: 170, h: 115 },
  { x: 920, y: H - 155, w: 170, h: 115 }
);
const CHOKE = { x: 1320, y: 205, w: 160, h: 150 };
const EXIT = { x: 1480, y: 215, w: 42, h: 130 };

const fuse = {
  fireX: 0,
  fireSpeed: 74,
  bullets: Array.of(),
  outcome: null, // null | 'win'
  lastAt: 0
};

function isInsideWalkable(x, y, r) {
  // Main corridor (y: 155..405), two side alcoves, and narrow exit choke (x >= 1320, y: 205..355)
  const inMain = x >= 40 && x <= 1320 && y >= 155 + r && y <= 405 - r;
  const inChoke = x >= 1300 && x <= W - 30 - r && y >= CHOKE.y + r && y <= CHOKE.y + CHOKE.h - r;
  const inAlcove = ALCOVES.some((a) => x >= a.x + r && x <= a.x + a.w - r && y >= a.y + r && y <= a.y + a.h - r);
  return inMain || inChoke || inAlcove;
}

function clampToCorridor(ent, r) {
  if (isInsideWalkable(ent.x, ent.y, r)) return;
  // Project onto nearest valid corridor bounds
  const inAlcoveCol = ALCOVES.find((a) => ent.x >= a.x + r && ent.x <= a.x + a.w - r);
  if (inAlcoveCol) {
    const minY = inAlcoveCol.y < 155 ? inAlcoveCol.y + r : 155 + r;
    const maxY = inAlcoveCol.y < 155 ? 405 - r : inAlcoveCol.y + inAlcoveCol.h - r;
    ent.y = Math.max(minY, Math.min(maxY, ent.y));
    return;
  }
  ent.x = Math.max(40 + r, Math.min(W - 30 - r, ent.x));
  if (ent.x > 1320) {
    ent.y = Math.max(CHOKE.y + r, Math.min(CHOKE.y + CHOKE.h - r, ent.y));
  } else {
    ent.y = Math.max(155 + r, Math.min(405 - r, ent.y));
  }
}

export const fuseScene = {
  id: 'fuse',
  name: 'The Fuse',
  folder: 'Rooms',
  width: W,
  height: H,
  useCamera: true,
  boss: null,
  targets: Array.of(),
  obstacles: Array.of(),

  getSpawnPoint(index = 0) {
    return { x: 110, y: 245 + (index % 2) * 70 };
  },

  onEnter(now = performance.now()) {
    fuse.fireX = 0;
    fuse.bullets = Array.of();
    fuse.outcome = null;
    fuse.lastAt = now;
    this.targets = Array.of(
      { id: 'fuse-retreat-1', role: 'retreater', x: 680, y: 230, radius: 17, hp: 7, maxHp: 7, cd: 1.1, statuses: {} },
      { id: 'fuse-retreat-2', role: 'retreater', x: 1020, y: 330, radius: 17, hp: 7, maxHp: 7, cd: 1.4, statuses: {} },
      { id: 'fuse-choke-hound', role: 'hound', x: 1410, y: 280, radius: 18, hp: 8, maxHp: 8, cd: 0, statuses: {} }
    );
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target || target.hp <= 0) return { blocked: true };
    target.hp = Math.max(0, target.hp - 1);
    target.hitUntil = now + 180;
    if (proj?.element === 'water') applyElementStatus(target, 'water', now, { slowMs: 3200 });
    if (proj?.element === 'earth') target.petrifiedUntil = now + 2200;
    if (target.hp <= 0) this.targets = this.targets.filter((t) => t.id !== target.id);
    return { dealt: 1 };
  },

  update(now) {
    if (fuse.lastAt === 0) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - fuse.lastAt) / 1000));
    fuse.lastAt = now;

    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        const sp = this.getSpawnPoint(idx);
        p.x = Math.max(sp.x, fuse.fireX + 55); p.y = sp.y; p.hp = 10; p.deadUntil = 0;
      }
      clampToCorridor(p, PLAYER_HIT_RADIUS);
      idx++;
    }
    if (fuse.outcome === 'win') return;

    const alive = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    // Unstoppable wall of fire advances from entrance
    fuse.fireX = Math.min(W - 40, fuse.fireX + fuse.fireSpeed * dt);
    for (const p of alive) {
      const inAlcove = ALCOVES.some((a) => p.x >= a.x && p.x <= a.x + a.w && (p.y < 155 || p.y > 405));
      // Alcove shelters briefly until the fire passes the alcove's far edge
      const effectiveFireX = inAlcove ? fuse.fireX - 95 : fuse.fireX;
      if (p.x - PLAYER_HIT_RADIUS <= effectiveFireX) {
        p.hp = Math.max(0, (p.hp ?? 10) - 7 * dt);
        p.hitUntil = now + 140;
        if (p.hp <= 0) p.deadUntil = now + 2500;
      }
    }

    // Reaching open exit door wins
    if (alive.some((p) => p.x >= EXIT.x - 14 && Math.abs(p.y - (EXIT.y + EXIT.h / 2)) <= EXIT.h / 2)) {
      fuse.outcome = 'win';
      return;
    }

    // Enemy AI: Retreaters fall back to plug the exit choke; Hound holds the choke & bites entrants
    for (const e of this.targets) {
      if (e.petrifiedUntil > now || alive.length === 0) continue;
      e.cd -= dt;
      const near = alive.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
      const d = Math.hypot(near.x - e.x, near.y - e.y);
      const spd = ((e.statuses?.slowUntil || 0) > now ? 0.4 : 1) * 145;

      if (e.role === 'retreater') {
        if (d < 360 && e.x < 1375) {
          const tx = 1375, ty = 280;
          const td = Math.hypot(tx - e.x, ty - e.y) || 1;
          e.x += ((tx - e.x) / td) * spd * dt;
          e.y += ((ty - e.y) / td) * spd * dt;
        }
        if (e.cd <= 0 && d < 540) {
          e.cd = 1.45;
          const a = Math.atan2(near.y - e.y, near.x - e.x);
          fuse.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 390, vy: Math.sin(a) * 390, r: 6, life: 1.6 });
        }
      } else if (e.role === 'hound') {
        const entrant = alive.find((p) => p.x >= CHOKE.x - 16);
        if (entrant && d > 24) {
          e.x += ((entrant.x - e.x) / d) * 165 * dt;
          e.y += ((entrant.y - e.y) / d) * 165 * dt;
        }
        if (entrant && d <= 36 && e.cd <= 0 && !state.shields.has(entrant.id)) {
          e.cd = 1.25;
          entrant.hp = Math.max(0, entrant.hp - 2);
          if (entrant.hp <= 0) entrant.deadUntil = now + 2500;
        }
      }
      clampToCorridor(e, e.radius);
    }

    for (let i = fuse.bullets.length - 1; i >= 0; i--) {
      const b = fuse.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const hitWall = Array.from(state.walls.values()).some((w) => !w.passable && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      const hitP = alive.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP && !state.shields.has(hitP.id)) { hitP.hp = Math.max(0, hitP.hp - 2); if (hitP.hp <= 0) hitP.deadUntil = now + 2500; }
      if (b.life <= 0 || hitWall || hitP) fuse.bullets.splice(i, 1);
    }
  },

  drawFloor(ctx) {
    ctx.fillStyle = '#11141d'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b2234';
    ctx.fillRect(40, 155, 1280, 250);
    ctx.fillRect(1320, CHOKE.y, 210, CHOKE.h);
    for (const a of ALCOVES) ctx.fillRect(a.x, a.y, a.w, a.h);

    // Open Exit Door
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(EXIT.x, EXIT.y, EXIT.w, EXIT.h);

    for (const e of this.targets) {
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'hound' ? '#d97706' : '#e11d48'; ctx.fill();
    }
    for (const b of fuse.bullets) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = '#fca5a5'; ctx.fill();
    }

    // Advancing Wall of Fire
    const grad = ctx.createLinearGradient(Math.max(0, fuse.fireX - 90), 0, fuse.fireX + 12, 0);
    grad.addColorStop(0, 'rgba(234, 88, 12, 0.85)');
    grad.addColorStop(1, 'rgba(249, 115, 22, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, fuse.fireX, H);
  },

  drawHud(ctx) {
    const pct = Math.min(100, Math.round((fuse.fireX / EXIT.x) * 100));
    ctx.fillStyle = fuse.outcome === 'win' ? '#4ade80' : '#fb923c';
    ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(fuse.outcome === 'win' ? 'ESCAPED THE FUSE — ROOM CLEARED!' : `ROOMS / THE FUSE  •  Fire Wall Progress: ${pct}%  •  Run to Exit!`, 18, 14);
  },

  serialize() { return { fireX: fuse.fireX, bullets: fuse.bullets, outcome: fuse.outcome, targets: this.targets }; },
  sync(d) {
    if (!d) return;
    fuse.fireX = d.fireX ?? 0;
    if (Array.isArray(d.bullets)) fuse.bullets = d.bullets;
    fuse.outcome = d.outcome ?? null;
    if (Array.isArray(d.targets)) this.targets = d.targets;
  }
};