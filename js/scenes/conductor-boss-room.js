import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';

const W = 960;
const H = 720;
const BOSS = { x: 480, y: 360, r: 34 };
const PILLARS = [
  { x: 330, y: 230, radius: 30 },
  { x: 630, y: 230, radius: 30 },
  { x: 330, y: 490, radius: 30 },
  { x: 630, y: 490, radius: 30 }
];

const cond = { bossHp: 30, bossMaxHp: 30, shieldDownTimer: 0, respawnTimer: 0, beamAngle: 0, bullets: [], outcome: null, lastAt: 0 };

function segmentCircleHit(x1, y1, x2, y2, cx, cy, cr) {
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / len2));
  return Math.hypot(cx - (x1 + t * dx), cy - (y1 + t * dy)) <= cr;
}

function hasPillarCover(px, py) {
  return PILLARS.some((pil) => segmentCircleHit(BOSS.x, BOSS.y, px, py, pil.x, pil.y, pil.radius + 6));
}

function spawnGuards(scene) {
  const bossTarget = { id: 'conductor-boss', role: 'boss', x: BOSS.x, y: BOSS.y, radius: BOSS.r, hp: cond.bossHp, maxHp: cond.bossMaxHp, statuses: {} };
  scene.targets = [
    bossTarget,
    { id: 'cond-hound-1', role: 'hound', x: 410, y: 300, radius: 16, hp: 5, maxHp: 5, cd: 0, statuses: {} },
    { id: 'cond-hound-2', role: 'hound', x: 550, y: 420, radius: 16, hp: 5, maxHp: 5, cd: 0, statuses: {} },
    { id: 'cond-sniper', role: 'sniper', x: 480, y: 120, radius: 16, hp: 6, maxHp: 6, cd: 1.5, reloadUntil: 0, statuses: {} }
  ];
}

export const conductorBossScene = {
  id: 'conductor-boss',
  name: 'The Conductor',
  folder: 'Bosses',
  width: W,
  height: H,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpawnPoint(index = 0) {
    return { x: 430 + (index % 2) * 100, y: 640 };
  },

  onEnter(now = performance.now()) {
    cond.bossHp = 30; cond.shieldDownTimer = 0; cond.respawnTimer = 0; cond.beamAngle = 0; cond.bullets = []; cond.outcome = null; cond.lastAt = now;
    this.obstacles = [{ x: BOSS.x, y: BOSS.y, radius: BOSS.r, kind: 'boss' }, ...PILLARS.map((p) => ({ ...p, kind: 'pillar' }))];
    spawnGuards(this);
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target) return { blocked: true };
    if (target.role === 'boss') {
      if (cond.shieldDownTimer <= 0) return { blocked: true }; // Shielded while guards live
      cond.bossHp = Math.max(0, cond.bossHp - 1);
      target.hp = cond.bossHp;
      if (cond.bossHp <= 0) { cond.outcome = 'win'; this.targets = []; }
      return { dealt: 1 };
    }
    if (target.role === 'sniper' && target.reloadUntil <= now) return { blocked: true };
    target.hp = Math.max(0, target.hp - 1);
    if (target.hp <= 0) {
      this.targets = this.targets.filter((t) => t.id !== target.id);
      const guardsAlive = this.targets.some((t) => t.role !== 'boss');
      if (!guardsAlive && cond.shieldDownTimer <= 0) {
        cond.shieldDownTimer = 10.0; // Boss shield drops for 10s
        cond.respawnTimer = 10.0;
      }
    }
    return { dealt: 1 };
  },

  update(now) {
    if (this.obstacles.length === 0) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - (cond.lastAt || now)) / 1000));
    cond.lastAt = now;

    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) { const sp = this.getSpawnPoint(idx); p.x = sp.x; p.y = sp.y; p.hp = 10; p.deadUntil = 0; }
      idx++;
    }
    if (cond.outcome === 'win') return;

    const alive = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    // Rotating 6-beam sweep blocked by pillars
    cond.beamAngle = (cond.beamAngle + dt * 0.42) % (Math.PI * 2);
    for (let i = 0; i < 6; i++) {
      const a = cond.beamAngle + (i * Math.PI) / 3;
      const endX = BOSS.x + Math.cos(a) * 440, endY = BOSS.y + Math.sin(a) * 440;
      const blockedByPillar = PILLARS.some((pil) => segmentCircleHit(BOSS.x, BOSS.y, endX, endY, pil.x, pil.y, pil.radius));
      if (!blockedByPillar) {
        for (const p of alive) {
          if (segmentCircleHit(BOSS.x, BOSS.y, endX, endY, p.x, p.y, PLAYER_HIT_RADIUS) && !state.shields.has(p.id)) {
            p.hp = Math.max(0, p.hp - 4 * dt);
            if (p.hp <= 0) p.deadUntil = now + 2500;
          }
        }
      }
    }

    // Shield downtime & guard respawn cycle
    if (cond.shieldDownTimer > 0) {
      cond.shieldDownTimer = Math.max(0, cond.shieldDownTimer - dt);
      if (cond.shieldDownTimer <= 0 && cond.bossHp > 0) spawnGuards(this);
    }

    // Guard AI: Hounds chase whoever is closest to BOSS; Sniper shoots exposed players without pillar cover
    const closestToBoss = alive.length
      ? alive.reduce((a, b) => (Math.hypot(a.x - BOSS.x, a.y - BOSS.y) < Math.hypot(b.x - BOSS.x, b.y - BOSS.y) ? a : b))
      : null;

    for (const e of this.targets) {
      if (e.role === 'boss') continue;
      e.cd -= dt;
      if (e.role === 'hound' && closestToBoss) {
        const dx = closestToBoss.x - e.x, dy = closestToBoss.y - e.y, d = Math.hypot(dx, dy);
        if (d > 24) { e.x += (dx / d) * 145 * dt; e.y += (dy / d) * 145 * dt; }
        if (d <= 34 && e.cd <= 0 && !state.shields.has(closestToBoss.id)) {
          e.cd = 1.3; closestToBoss.hp = Math.max(0, closestToBoss.hp - 2);
          if (closestToBoss.hp <= 0) closestToBoss.deadUntil = now + 2500;
        }
        resolveSceneObstacleCollisions(e, e.radius);
      } else if (e.role === 'sniper' && e.cd <= 0) {
        const exposed = alive.find((p) => !hasPillarCover(p.x, p.y));
        if (exposed) {
          e.cd = 2.5; e.reloadUntil = now + 1700;
          const a = Math.atan2(exposed.y - e.y, exposed.x - e.x);
          cond.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 400, vy: Math.sin(a) * 400, r: 6, life: 1.6 });
        }
      }
    }

    for (let i = cond.bullets.length - 1; i >= 0; i--) {
      const b = cond.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const hitPil = PILLARS.some((pil) => Math.hypot(b.x - pil.x, b.y - pil.y) <= pil.radius + b.r);
      const hitP = alive.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP && !state.shields.has(hitP.id)) { hitP.hp = Math.max(0, hitP.hp - 2); if (hitP.hp <= 0) hitP.deadUntil = now + 2500; }
      if (b.life <= 0 || hitPil || hitP) cond.bullets.splice(i, 1);
    }
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#111622'; ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(BOSS.x, BOSS.y, 330, 0, Math.PI * 2); ctx.strokeStyle = '#334155'; ctx.lineWidth = 4; ctx.stroke();

    // 6 rotating beams
    for (let i = 0; i < 6; i++) {
      const a = cond.beamAngle + (i * Math.PI) / 3;
      let len = 330;
      for (const pil of PILLARS) {
        const d = Math.hypot(pil.x - BOSS.x, pil.y - BOSS.y);
        if (segmentCircleHit(BOSS.x, BOSS.y, BOSS.x + Math.cos(a) * 330, BOSS.y + Math.sin(a) * 330, pil.x, pil.y, pil.radius)) len = Math.min(len, d);
      }
      ctx.beginPath(); ctx.moveTo(BOSS.x, BOSS.y); ctx.lineTo(BOSS.x + Math.cos(a) * len, BOSS.y + Math.sin(a) * len);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)'; ctx.lineWidth = 8; ctx.stroke();
    }

    for (const pil of PILLARS) { ctx.beginPath(); ctx.arc(pil.x, pil.y, pil.radius, 0, Math.PI * 2); ctx.fillStyle = '#334155'; ctx.fill(); }

    // Boss & Shield
    ctx.beginPath(); ctx.arc(BOSS.x, BOSS.y, BOSS.r, 0, Math.PI * 2); ctx.fillStyle = '#7e22ce'; ctx.fill();
    if (cond.shieldDownTimer <= 0) {
      ctx.beginPath(); ctx.arc(BOSS.x, BOSS.y, BOSS.r + 10, 0, Math.PI * 2); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4; ctx.stroke();
    }

    for (const e of this.targets) {
      if (e.role === 'boss') continue;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'hound' ? '#d97706' : (e.reloadUntil > now ? '#facc15' : '#e11d48'); ctx.fill();
    }
    for (const b of cond.bullets) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = '#fb7185'; ctx.fill(); }
  },

  drawHud(ctx) {
    ctx.fillStyle = cond.outcome === 'win' ? '#4ade80' : '#c084fc';
    ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(cond.outcome === 'win' ? 'THE CONDUCTOR DEFEATED!' : `BOSSES / THE CONDUCTOR  •  Boss HP: ${cond.bossHp}/${cond.bossMaxHp}  •  ${cond.shieldDownTimer > 0 ? `SHIELD DOWN: ${cond.shieldDownTimer.toFixed(1)}s` : 'SHIELDED (Defeat Guards)'}`, 18, 14);
  },

  serialize() { return { bossHp: cond.bossHp, shieldDownTimer: cond.shieldDownTimer, beamAngle: cond.beamAngle, bullets: cond.bullets, outcome: cond.outcome, targets: this.targets }; },
  sync(d) {
    if (!d) return;
    cond.bossHp = d.bossHp ?? cond.bossHp;
    cond.shieldDownTimer = d.shieldDownTimer ?? 0;
    cond.beamAngle = d.beamAngle ?? 0;
    if (Array.isArray(d.bullets)) cond.bullets = d.bullets;
    cond.outcome = d.outcome ?? null;
    if (Array.isArray(d.targets)) this.targets = d.targets;
  }
};

