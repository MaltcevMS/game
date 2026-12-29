import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';
import { applyElementStatus } from '../spells/status-effects.js';

const W = 1360;
const H = 620;
const DAMAGE_LIMIT = 12;
const EXIT = { x: 1290, y: 240, w: 46, h: 140 };
const LANES_Y = Array.of(135, 310, 485);
const PILLARS = Array.of(
  { x: 420, y: 222, radius: 28 },
  { x: 420, y: 398, radius: 28 },
  { x: 840, y: 222, radius: 28 },
  { x: 840, y: 398, radius: 28 }
);

const gal = {
  damageTaken: 0,
  mines: Array.of(),
  bullets: Array.of(),
  turrets: Array.of(),
  houndCd: 0,
  outcome: null, // null | 'win' | 'locked'
  lastAt: 0
};

function buildMines() {
  // Readable rhythm per lane: safe, mine, safe, mine, mine (step = 64px)
  const pattern = Array.of(false, true, false, true, true);
  const mines = Array.of();
  let id = 1;
  for (let lane = 0; lane < 3; lane++) {
    for (let col = 0; col < 15; col++) {
      if (!pattern[col % pattern.length]) continue;
      mines.push({
        id: id++,
        x: 230 + col * 66,
        y: LANES_Y[lane],
        r: 16,
        triggeredAt: 0,
        exploded: false
      });
    }
  }
  return mines;
}

function recordRoomDamage(player, amount, now) {
  if (!player || player.deadUntil > now || state.shields.has(player.id)) return;
  player.hp = Math.max(0, (player.hp ?? 10) - amount);
  player.hitUntil = now + 180;
  gal.damageTaken += amount;
  if (gal.damageTaken > DAMAGE_LIMIT && gal.outcome === null) {
    gal.outcome = 'locked';
  }
  if (player.hp <= 0) player.deadUntil = now + 2500;
}

function detonateMine(mine, now, alivePlayers) {
  if (!mine || mine.exploded) return;
  mine.exploded = true;
  mine.triggeredAt = now;
  for (const p of alivePlayers) {
    if (Math.hypot(p.x - mine.x, p.y - mine.y) <= 52) recordRoomDamage(p, 3, now);
  }
  // Chain reaction to adjacent mines
  for (const other of gal.mines) {
    if (!other.exploded && Math.hypot(other.x - mine.x, other.y - mine.y) <= 78) {
      other.chainAt = now + 180;
    }
  }
}

export const galleryScene = {
  id: 'gallery',
  name: 'The Gallery',
  folder: 'Rooms',
  width: W,
  height: H,
  useCamera: true,
  boss: null,
  targets: Array.of(),
  obstacles: Array.of(),

  getSpawnPoint(index = 0) {
    return { x: 95, y: 250 + (index % 2) * 120 };
  },

  onEnter(now = performance.now()) {
    gal.damageTaken = 0;
    gal.mines = buildMines();
    gal.bullets = Array.of();
    gal.houndCd = 0;
    gal.outcome = null;
    gal.lastAt = now;
    gal.turrets = Array.of(
      { x: 640, y: 42, angle: Math.PI / 2, dir: 1, cd: 0.4 },
      { x: 640, y: H - 42, angle: -Math.PI / 2, dir: -1, cd: 0.7 }
    );
    this.obstacles = PILLARS.map((p) => ({ ...p, kind: 'pillar' }));
    this.targets = Array.of({
      id: 'gal-chain-shooter',
      role: 'shooter',
      x: 1120,
      y: 310,
      radius: 17,
      hp: 6,
      maxHp: 6,
      cd: 1.4,
      statuses: {}
    });
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target || target.hp <= 0) return { blocked: true };
    target.hp = Math.max(0, target.hp - 1);
    target.hitUntil = now + 180;
    if (proj?.element === 'water') applyElementStatus(target, 'water', now, { slowMs: 3000 });
    if (proj?.element === 'earth') target.petrifiedUntil = now + 2200;
    if (target.hp <= 0) this.targets = this.targets.filter((t) => t.id !== target.id);
    return { dealt: 1 };
  },

  update(now) {
    if (this.obstacles.length === 0) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - (gal.lastAt || now)) / 1000));
    gal.lastAt = now;
    gal.houndCd = Math.max(0, gal.houndCd - dt);

    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        const sp = this.getSpawnPoint(idx);
        p.x = sp.x; p.y = sp.y; p.hp = 10; p.deadUntil = 0;
      }
      if (p.lastIdleX === undefined || Math.hypot(p.x - p.lastIdleX, p.y - p.lastIdleY) > 14) {
        p.lastIdleX = p.x; p.lastIdleY = p.y; p.idleStillFor = 0;
      } else {
        p.idleStillFor += dt;
      }
      idx++;
    }

    const alive = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    // Exit check (locked forever once damage threshold is exceeded)
    if (gal.outcome === null && alive.some((p) => p.x >= EXIT.x - 16 && Math.abs(p.y - (EXIT.y + EXIT.h / 2)) <= EXIT.h / 2)) {
      gal.outcome = 'win';
      return;
    }

    // Mines & chain explosions
    for (const m of gal.mines) {
      if (m.exploded) continue;
      if (m.chainAt && now >= m.chainAt) { detonateMine(m, now, alive); continue; }
      if (alive.some((p) => Math.hypot(p.x - m.x, p.y - m.y) <= m.r + PLAYER_HIT_RADIUS - 4)) {
        detonateMine(m, now, alive);
      }
    }

    // Blind rotating lane turrets (readable barrel sweep)
    for (const t of gal.turrets) {
      t.angle += t.dir * 0.85 * dt;
      if (t.angle > 2.45 || t.angle < 0.69) t.dir *= -1;
      t.cd -= dt;
      if (t.cd <= 0) {
        t.cd = 0.55;
        const a = t.y < H / 2 ? t.angle : -t.angle;
        gal.bullets.push({ x: t.x, y: t.y, vx: Math.cos(a) * 390, vy: Math.sin(a) * 390, r: 6, life: 1.4 });
      }
    }

    // Ambush Hound spawns if a player camps a safe tile > 2.0s
    const camper = alive.find((p) => p.idleStillFor >= 2.0 && p.x > 180 && p.x < 1160);
    if (camper && gal.houndCd <= 0 && !this.targets.some((e) => e.role === 'hound')) {
      gal.houndCd = 5.5;
      camper.idleStillFor = 0;
      this.targets.push({ id: `gal-hound-${Math.round(now)}`, role: 'hound', x: Math.min(W - 80, camper.x + 210), y: camper.y, radius: 15, hp: 4, maxHp: 4, cd: 0, statuses: {} });
    }

    // Enemy AI: Center shooter fires at a mine near the player; Hound rushes campers
    for (const e of this.targets) {
      if (e.petrifiedUntil > now || alive.length === 0) continue;
      e.cd -= dt;
      const near = alive.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
      if (e.role === 'shooter' && e.cd <= 0) {
        e.cd = 2.1;
        const targetMine = gal.mines
          .filter((m) => !m.exploded && Math.hypot(m.x - near.x, m.y - near.y) <= 130)
          .sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y))[0];
        const aim = targetMine || near;
        const a = Math.atan2(aim.y - e.y, aim.x - e.x);
        gal.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 440, vy: Math.sin(a) * 440, r: 6, targetMineId: targetMine?.id || null, life: 2.2 });
      } else if (e.role === 'hound') {
        const dx = near.x - e.x, dy = near.y - e.y, d = Math.hypot(dx, dy);
        const spd = ((e.statuses?.slowUntil || 0) > now ? 0.45 : 1) * 185;
        if (d > 24) { e.x += (dx / d) * spd * dt; e.y += (dy / d) * spd * dt; }
        if (d <= 34 && e.cd <= 0) { e.cd = 1.3; recordRoomDamage(near, 2, now); }
        resolveSceneObstacleCollisions(e, e.radius);
      }
    }

    // Bullets hit pillars, Ice/Water walls, targeted mines, or players
    for (let i = gal.bullets.length - 1; i >= 0; i--) {
      const b = gal.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const hitPil = PILLARS.some((p) => Math.hypot(b.x - p.x, b.y - p.y) <= p.radius + b.r);
      const hitWall = Array.from(state.walls.values()).some((w) => !w.passable && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      let hitMine = false;
      if (b.targetMineId) {
        const m = gal.mines.find((x) => x.id === b.targetMineId && !x.exploded);
        if (m && Math.hypot(b.x - m.x, b.y - m.y) <= m.r + b.r) { detonateMine(m, now, alive); hitMine = true; }
      }
      const hitP = alive.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP) recordRoomDamage(hitP, 2, now);
      if (b.life <= 0 || hitPil || hitWall || hitMine || hitP) gal.bullets.splice(i, 1);
    }
  },

  drawFloor(ctx) {
    ctx.fillStyle = '#121622'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#192032';
    for (const ly of LANES_Y) ctx.fillRect(60, ly - 52, W - 120, 104);

    for (const m of gal.mines) {
      if (m.exploded) continue;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = m.chainAt ? '#facc15' : '#991b1b'; ctx.fill();
      ctx.strokeStyle = '#f87171'; ctx.lineWidth = 2; ctx.stroke();
    }

    for (const p of PILLARS) {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#334155'; ctx.fill(); ctx.strokeStyle = '#64748b'; ctx.stroke();
    }

    // Turrets with readable aim sightlines
    for (const t of gal.turrets) {
      const a = t.y < H / 2 ? t.angle : -t.angle;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + Math.cos(a) * 140, t.y + Math.sin(a) * 140);
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.35)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(t.x, t.y, 16, 0, Math.PI * 2); ctx.fillStyle = '#dc2626'; ctx.fill();
    }

    ctx.fillStyle = gal.outcome === 'locked' ? '#ef4444' : '#22c55e';
    ctx.fillRect(EXIT.x, EXIT.y, EXIT.w, EXIT.h);

    for (const e of this.targets) {
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'hound' ? '#d97706' : '#a855f7'; ctx.fill();
    }
    for (const b of gal.bullets) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = '#fca5a5'; ctx.fill();
    }
  },

drawHud(ctx) {
    const rem = Math.max(0, DAMAGE_LIMIT - gal.damageTaken);
    ctx.fillStyle = gal.outcome === 'win' ? '#4ade80' : gal.outcome === 'locked' ? '#f87171' : '#fbbf24';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const msg = gal.outcome === 'win'
      ? 'THE GALLERY CLEARED!'
      : gal.outcome === 'locked'
        ? 'DAMAGE THRESHOLD EXCEEDED — EXIT DOOR SEALED!'
        : `ROOMS / THE GALLERY  •  Damage Budget Remaining: ${rem}/${DAMAGE_LIMIT} HP`;
    ctx.fillText(msg, 18, 14);
  },

  serialize() {
    return { damageTaken: gal.damageTaken, outcome: gal.outcome, mines: gal.mines, turrets: gal.turrets, bullets: gal.bullets, targets: this.targets };
  },

  sync(d) {
    if (!d) return;
    gal.damageTaken = d.damageTaken ?? 0;
    gal.outcome = d.outcome ?? null;
    if (Array.isArray(d.mines)) gal.mines = d.mines;
    if (Array.isArray(d.turrets)) gal.turrets = d.turrets;
    if (Array.isArray(d.bullets)) gal.bullets = d.bullets;
    if (Array.isArray(d.targets)) this.targets = d.targets;
  }
};