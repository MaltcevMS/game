import { ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { applyElementStatus } from '../spells/status-effects.js';

const W = 1140;
const H = 560;
const NECK = { x: 520, y: 215, w: 100, h: 130 };
const NAVES = [
  { index: 0, element: 'fire', minX: 40, maxX: 520, crystal: { x: 210, y: 280, r: 28 }, pillar: { x: 380, y: 280, r: 34 }, shooterHome: { x: 130, y: 130 }, shooterCover: { x: 330, y: 280 }, houndHome: { x: 260, y: 440 } },
  { index: 1, element: 'water', minX: 620, maxX: 1100, crystal: { x: 930, y: 280, r: 28 }, pillar: { x: 760, y: 280, r: 34 }, shooterHome: { x: 1010, y: 130 }, shooterCover: { x: 810, y: 280 }, houndHome: { x: 880, y: 440 } }
];

const twin = { progress: 0, sticky: Array.of(0, 0), lightningTimer: 0, lightningActive: false, bullets: [], outcome: null, lastAt: 0 };



function inNeck(x, y) {
  return x >= NECK.x && x <= NECK.x + NECK.w && y >= NECK.y && y <= NECK.y + NECK.h;
}

function clampToNaves(ent, r) {
  if (inNeck(ent.x, ent.y)) {
    ent.y = Math.max(NECK.y + r, Math.min(NECK.y + NECK.h - r, ent.y));
    return;
  }
  const n = ent.x < W / 2 ? NAVES[0] : NAVES[1];
  ent.x = Math.max(n.minX + r, Math.min(n.maxX - r, ent.x));
  ent.y = Math.max(40 + r, Math.min(H - 40 - r, ent.y));
}

function damagePlayer(p, amt, now) {
  if (!p || p.deadUntil > now || state.shields.has(p.id)) return;
  p.hp = Math.max(0, (p.hp ?? 10) - amt);
  p.hitUntil = now + 180;
  if (p.hp <= 0) p.deadUntil = now + 2500;
}

export const twinNavesScene = {
  id: 'twin-naves',
  name: 'Twin Naves',
  folder: 'Rooms',
  width: W,
  height: H,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpawnPoint(index = 0) {
    return { x: 470, y: 255 + (index % 2) * 50 };
  },

  onEnter(now = performance.now()) {
    twin.progress = 0;
    twin.sticky = Array.of(0, 0);
    twin.lightningTimer = 0;
    twin.lightningActive = false;
    twin.bullets = [];
    twin.outcome = null;
    twin.lastAt = now;
    this.obstacles = NAVES.map((n) => ({ x: n.pillar.x, y: n.pillar.y, radius: n.pillar.r, kind: 'pillar' }));
    this.targets = [];
    for (const n of NAVES) {
      this.targets.push(
        { id: `tn-sniper-${n.index}`, role: 'sniper', nave: n.index, x: n.shooterHome.x, y: n.shooterHome.y, radius: 16, hp: 6, maxHp: 6, cd: 1.5, reloadUntil: 0, hitUntil: 0, statuses: {} },
        { id: `tn-hound-${n.index}`, role: 'hound', nave: n.index, x: n.houndHome.x, y: n.houndHome.y, radius: 16, hp: 6, maxHp: 6, cd: 0, hitUntil: 0, statuses: {} }
      );
    }
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target || target.hp <= 0) return { blocked: true };
    if (target.role === 'sniper' && target.reloadUntil <= now) return { blocked: true };
    target.hp = Math.max(0, target.hp - 1);
    target.hitUntil = now + 180;
    if (proj?.element === 'water') applyElementStatus(target, 'water', now, { slowMs: 3200 });
    if (proj?.element === 'earth') target.petrifiedUntil = now + 1800;
    if (target.hp <= 0) this.targets = this.targets.filter((t) => t.id !== target.id);
    return { dealt: 1 };
  },

  update(now) {
    if (this.obstacles.length === 0) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - (twin.lastAt || now)) / 1000));
    twin.lastAt = now;

    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        const sp = this.getSpawnPoint(idx);
        p.x = sp.x; p.y = sp.y; p.hp = 10; p.deadUntil = 0;
      }
      clampToNaves(p, PLAYER_HIT_RADIUS);
      idx++;
    }
    if (twin.outcome === 'win') return;

    const alive = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));
    const channelers = [null, null];
    for (let i = 0; i < 2; i++) {
      const c = NAVES[i].crystal;
      channelers[i] = alive.find((p) => Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 12) || null;
      if (channelers[i]) twin.sticky[i] = 2.5;
      else twin.sticky[i] = Math.max(0, twin.sticky[i] - dt);
    }

    const bothActive = twin.sticky[0] > 0 && twin.sticky[1] > 0;
    twin.progress = Math.max(0, Math.min(100, twin.progress + (bothActive ? 11 : -8) * dt));
    if (twin.progress >= 100) { twin.outcome = 'win'; return; }

    if (!bothActive) {
      twin.lightningTimer = (twin.lightningTimer + dt) % 2.8;
      twin.lightningActive = twin.lightningTimer > 1.7;
      if (twin.lightningActive) {
        for (const p of alive) if (inNeck(p.x, p.y)) damagePlayer(p, 5 * dt, now);
      }
    } else {
      twin.lightningActive = false;
    }

    for (const e of this.targets) {
      const n = NAVES[e.nave];
      const target = channelers[e.nave];
      const spd = ((e.statuses?.slowUntil || 0) > now ? 0.45 : 1) * (e.role === 'hound' ? 140 : 120);
      if (e.petrifiedUntil > now) continue;

      if (e.role === 'sniper') {
        const reloading = e.reloadUntil > now;
        const goal = reloading ? n.shooterCover : n.shooterHome;
        const dx = goal.x - e.x, dy = goal.y - e.y, d = Math.hypot(dx, dy);
        if (d > 4) { e.x += (dx / d) * spd * dt; e.y += (dy / d) * spd * dt; }
        e.cd -= dt;
        if (target && !reloading && e.cd <= 0) {
          e.cd = 2.6;
          e.reloadUntil = now + 1800;
          const a = Math.atan2(target.y - e.y, target.x - e.x);
          twin.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, r: 6, nave: e.nave, life: 1.5 });
        }
      } else if (e.role === 'hound') {
        const goal = target || n.houndHome;
        const dx = goal.x - e.x, dy = goal.y - e.y, d = Math.hypot(dx, dy);
        if (d > 24) { e.x += (dx / d) * spd * dt; e.y += (dy / d) * spd * dt; }
        e.cd -= dt;
        if (target && d <= 36 && e.cd <= 0) {
          e.cd = 1.3;
          damagePlayer(target, 2, now);
        }
      }
      e.x = Math.max(n.minX + 16, Math.min(n.maxX - 16, e.x));
    }

    for (let i = twin.bullets.length - 1; i >= 0; i--) {
      const b = twin.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const hitPillar = this.obstacles.some((o) => Math.hypot(b.x - o.x, b.y - o.y) <= o.radius + b.r);
      const hitWall = Array.from(state.walls.values()).some((w) => !w.passable && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      const hitP = alive.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP) damagePlayer(hitP, 2, now);
      if (b.life <= 0 || hitPillar || hitWall || hitP) twin.bullets.splice(i, 1);
    }
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#111520'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#181f30';
    for (const n of NAVES) ctx.fillRect(n.minX, 40, n.maxX - n.minX, H - 80);
    ctx.fillRect(NECK.x, NECK.y, NECK.w, NECK.h);

    if (twin.lightningActive) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.fillRect(NECK.x, NECK.y, NECK.w, NECK.h);
    }

    for (let i = 0; i < 2; i++) {
      const n = NAVES[i];
      const col = ELEMENT_COLORS[n.element];
      ctx.beginPath(); ctx.arc(n.crystal.x, n.crystal.y, n.crystal.r, 0, Math.PI * 2);
      ctx.fillStyle = twin.sticky[i] > 0 ? col : col + '44'; ctx.fill();
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.5; ctx.stroke();

      ctx.beginPath(); ctx.arc(n.pillar.x, n.pillar.y, n.pillar.r, 0, Math.PI * 2);
      ctx.fillStyle = '#334155'; ctx.fill(); ctx.strokeStyle = '#64748b'; ctx.stroke();
    }

    for (const e of this.targets) {
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'sniper' ? (e.reloadUntil > now ? '#facc15' : '#e11d48') : '#d97706';
      ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    for (const b of twin.bullets) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = '#fb7185'; ctx.fill();
    }
  },

  drawHud(ctx) {
    ctx.fillStyle = twin.outcome === 'win' ? '#4ade80' : '#38bdf8';
    ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(twin.outcome === 'win' ? 'TWIN NAVES SYNCHRONIZED — ROOM CLEARED!' : `ROOMS / TWIN NAVES  •  Shared Ritual: ${Math.round(twin.progress)}%`, 18, 14);
  },

  serialize() { return { progress: twin.progress, sticky: twin.sticky, lightningActive: twin.lightningActive, bullets: twin.bullets, outcome: twin.outcome, targets: this.targets }; },
  sync(d) {
    if (!d) return;
    twin.progress = d.progress ?? twin.progress;
    if (Array.isArray(d.sticky)) twin.sticky = d.sticky;
    twin.lightningActive = Boolean(d.lightningActive);
    if (Array.isArray(d.bullets)) twin.bullets = d.bullets;
    twin.outcome = d.outcome ?? null;
    if (Array.isArray(d.targets)) this.targets = d.targets;
  }
};
